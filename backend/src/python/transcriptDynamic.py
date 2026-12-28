"""
YouTube Transcript Extractor (Dynamic Time Window Support)
========================================================
Fetches transcripts via youtube-transcript-api with a MongoDB caching layer.
Optionally enriches documents with YouTube Data API v3 metadata.
"""

import math
import os
import re
import sys
import json as _json
from datetime import datetime, timezone
from typing import Optional, Tuple
from urllib.parse import urlparse, parse_qs

# ── Windows UTF-8 fix ─────────────────────────────────────────────────────────
if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass

# ── .env loader ───────────────────────────────────────────────────────────────
try:
    from pathlib import Path
    from dotenv import load_dotenv
    _this_file     = Path(__file__).resolve()
    _backend_dir   = _this_file.parent.parent.parent
    _project_root  = _this_file.parent.parent.parent.parent

    _loaded = False
    for _env_path in [
        _backend_dir / ".env",
        _project_root / "backend" / ".env",
        _project_root / ".env",
        Path(".env"),
    ]:
        if _env_path.exists():
            load_dotenv(dotenv_path=_env_path, override=False)
            _loaded = True
            break

    load_dotenv(override=False)
except ImportError:
    pass

# ── youtube-transcript-api (v1.2+) ───────────────────────────────────────────
try:
    from youtube_transcript_api import YouTubeTranscriptApi
    from youtube_transcript_api._errors import (
        TranscriptsDisabled,
        NoTranscriptFound,
        VideoUnavailable,
        IpBlocked,
        RequestBlocked,
    )
    import requests

    cookie_paths = [
        os.path.join(os.path.dirname(__file__), "cookies.txt"),
        "/etc/secrets/cookies.txt",
        "cookies.txt",
        os.path.join(os.path.dirname(__file__), "..", "..", "cookies.txt")
    ]

    session = None
    for path in cookie_paths:
        if os.path.exists(path):
            try:
                temp_session = requests.Session()
                valid_cookies = 0
                with open(path, "r", encoding="utf-8") as f:
                    for line in f:
                        if not line.strip() or line.strip().startswith("#"):
                            continue
                        parts = line.strip().split("\t")
                        if len(parts) >= 7:
                            domain, flag, path_str, secure, expiry, name, value = parts[:7]
                            if "youtube.com" in domain:
                                temp_session.cookies.set(name, value, domain=domain, path=path_str)
                                valid_cookies += 1

                if valid_cookies > 0:
                    temp_session.headers.update({
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
                        "Accept-Language": "en-US,en;q=0.9",
                        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
                    })
                    session = temp_session
                    print(f"[YT-API] Loaded {valid_cookies} cookies from {path}", file=sys.stderr)
                    break
                else:
                    print(f"[YT-API] Found {path} but it contained no valid cookies", file=sys.stderr)
            except Exception as e:
                print(f"[YT-API] Failed to parse cookies from {path}: {e}", file=sys.stderr)

    if session:
        _yta = YouTubeTranscriptApi(http_client=session)
    else:
        _yta = YouTubeTranscriptApi()
except ImportError:
    print("[ERROR] Missing: pip install youtube-transcript-api requests", file=sys.stderr)
    sys.exit(1)

# ── YouTube Data API v3 (optional) ───────────────────────────────────────────
try:
    from googleapiclient.discovery import build as _yt_build
    YOUTUBE_DATA_API_AVAILABLE = True
except ImportError:
    YOUTUBE_DATA_API_AVAILABLE = False

# ── pymongo ───────────────────────────────────────────────────────────────────
try:
    from pymongo import MongoClient, ASCENDING
    from pymongo.errors import PyMongoError
    MONGODB_AVAILABLE = True
except ImportError:
    print("[WARN] pymongo not installed — caching disabled.", file=sys.stderr)
    MONGODB_AVAILABLE = False

# ── Constants ─────────────────────────────────────────────────────────────────
DB_NAME         = "resync"
COLLECTION_NAME = "transcripts"
MIN_WORDS       = 10


# ══════════════════════════════════════════════════════════════════════════════
# MongoDB Cache
# ══════════════════════════════════════════════════════════════════════════════

_mongo_client = None


def _get_collection():
    global _mongo_client
    if not MONGODB_AVAILABLE:
        return None
    uri = os.getenv("MONGODB_URI", "").strip()
    if not uri:
        print("[MONGO] MONGODB_URI not set — caching disabled", file=sys.stderr)
        return None
    try:
        if _mongo_client is None:
            _mongo_client = MongoClient(uri, serverSelectionTimeoutMS=5000)
            _mongo_client[DB_NAME][COLLECTION_NAME].create_index(
                [("videoId", ASCENDING)], unique=True, background=True
            )
        return _mongo_client[DB_NAME][COLLECTION_NAME]
    except PyMongoError as e:
        print(f"[MONGO] Connection error: {e}", file=sys.stderr)
        return None


def _cache_get(video_id: str) -> Optional[Tuple[str, str]]:
    """Return (transcript, source) from MongoDB cache, or None."""
    col = _get_collection()
    if col is None:
        return None
    try:
        doc = col.find_one({"videoId": video_id}, {"transcript": 1, "source": 1})
        if doc and doc.get("transcript"):
            print(f"[MONGO] ✅ Cache hit: {video_id}", file=sys.stderr)
            return doc["transcript"], doc.get("source", "cache")
    except PyMongoError as e:
        print(f"[MONGO] Read error: {e}", file=sys.stderr)
    return None


def _cache_get_segments(video_id: str) -> Optional[list]:
    """
    Return cached timestamped segments from MongoDB, or None.
    Segments are stored as: [{"start": float, "duration": float, "text": str}, ...]
    """
    col = _get_collection()
    if col is None:
        return None
    try:
        doc = col.find_one({"videoId": video_id}, {"segments": 1})
        if doc and doc.get("segments"):
            print(f"[MONGO] ✅ Segment cache hit: {video_id}", file=sys.stderr)
            return doc["segments"]
    except PyMongoError as e:
        print(f"[MONGO] Read error: {e}", file=sys.stderr)
    return None


def _cache_set(video_id: str, transcript: str, source: str, metadata: dict = None, segments: list = None) -> None:
    """
    Upsert a transcript + optional metadata + optional segments into MongoDB.
    """
    col = _get_collection()
    if col is None:
        return
    try:
        doc = {
            "videoId":   video_id,
            "videoUrl":  f"https://www.youtube.com/watch?v={video_id}",
            "transcript": transcript,
            "source":    source,
            "wordCount": len(transcript.split()),
            "fetchedAt": datetime.now(timezone.utc),
        }
        if metadata:
            doc.update(metadata)
        # Always cache full segments alongside the full transcript
        if segments:
            doc["segments"] = segments

        col.update_one({"videoId": video_id}, {"$set": doc}, upsert=True)
        seg_info = f", {len(segments)} segments" if segments else ""
        print(f"[MONGO] 💾 Cached: {video_id} ({len(transcript.split()):,} words{seg_info})", file=sys.stderr)
    except PyMongoError as e:
        print(f"[MONGO] Write error: {e}", file=sys.stderr)


# ══════════════════════════════════════════════════════════════════════════════
# Video ID Parsing
# ══════════════════════════════════════════════════════════════════════════════

YOUTUBE_ID_PATTERN = re.compile(r'^[A-Za-z0-9_-]{11}$')
YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
}
YOUTU_BE_HOSTS = {"youtu.be", "www.youtu.be"}


def extract_video_id(url: str) -> Optional[str]:
    """
    Extract and validate an 11-char YouTube video ID from a strict YouTube URL or raw ID.
    """
    if not url or not isinstance(url, str):
        return None
    url = url.strip()

    if YOUTUBE_ID_PATTERN.fullmatch(url):
        return url

    try:
        parsed = urlparse(url)
    except Exception:
        return None

    if parsed.scheme not in ("http", "https"):
        return None

    host = (parsed.hostname or "").lower()
    candidate = None

    if host in YOUTUBE_HOSTS:
        if parsed.path == "/watch":
            candidate = parse_qs(parsed.query).get("v", [None])[0]
        else:
            for prefix in ("/embed/", "/v/", "/shorts/"):
                if parsed.path.startswith(prefix):
                    candidate = parsed.path[len(prefix):].split("/")[0].split("?")[0]
                    break
    elif host in YOUTU_BE_HOSTS:
        candidate = parsed.path.lstrip("/").split("/")[0].split("?")[0]

    if candidate and YOUTUBE_ID_PATTERN.fullmatch(candidate):
        return candidate

    return None


# ══════════════════════════════════════════════════════════════════════════════
# Transcript Cleaning & Validation
# ══════════════════════════════════════════════════════════════════════════════

def is_english_text(text: str) -> bool:
    if not text:
        return False
    sample = text[:500]
    non_whitespace = "".join(sample.split())
    if not non_whitespace:
        return False
    ascii_count = sum(1 for c in non_whitespace if ord(c) < 128)
    return (ascii_count / len(non_whitespace)) >= 0.65


def clean_transcript(text: str) -> str:
    if not text:
        return ""
    text = re.sub(r'\[.*?\]', '', text)
    text = re.sub(r'\(.*?\)', '', text)
    text = (
        text.replace("&amp;",  "&")
            .replace("&lt;",   "<")
            .replace("&gt;",   ">")
            .replace("&quot;", '"')
            .replace("&#39;",  "'")
    )
    return re.sub(r'\s+', ' ', text).strip()


# ══════════════════════════════════════════════════════════════════════════════
# Segment Filtering by Time Window
# ══════════════════════════════════════════════════════════════════════════════

def _filter_segments_by_time(
    segments: list,
    start_time: float = 0.0,
    end_time: Optional[float] = None,
) -> list:
    """
    Filter a list of timestamped segments to only those within [start_time, end_time].

    A segment is included if it STARTS before end_time and ENDS after start_time.
    This handles segments that partially overlap the window boundaries.

    Args:
        segments:   List of {"start": float, "duration": float, "text": str}
        start_time: Window start in seconds (default 0 = beginning)
        end_time:   Window end in seconds (default None = no limit)

    Returns:
        Filtered list of segments within the window.
    """
    result = []
    for seg in segments:
        seg_start = seg.get("start", 0.0)
        seg_end   = seg_start + seg.get("duration", 0.0)

        # Skip segments entirely before our start
        if seg_end <= start_time:
            continue

        # Skip segments starting at or after end_time, without assuming strict monotonic sorting
        if end_time is not None and seg_start >= end_time:
            continue

        result.append(seg)

    return result


def _segments_to_text(segments: list) -> str:
    """Join segment texts into a single clean string."""
    return " ".join(seg["text"] for seg in segments if seg.get("text", "").strip())


def _fmt_time(seconds: float) -> str:
    """Format seconds as MM:SS or HH:MM:SS for display."""
    seconds = int(seconds)
    h, rem = divmod(seconds, 3600)
    m, s   = divmod(rem, 60)
    if h:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


# ══════════════════════════════════════════════════════════════════════════════
# YouTube Data API v3 — Video & Channel Metadata
# ══════════════════════════════════════════════════════════════════════════════

def _get_youtube_client():
    api_key = os.getenv("YOUTUBE_API_KEY", "").strip()
    if not api_key or not YOUTUBE_DATA_API_AVAILABLE:
        return None
    try:
        return _yt_build("youtube", "v3", developerKey=api_key)
    except Exception as e:
        print(f"[YT-DATA] Client build failed: {e}", file=sys.stderr)
        return None


def _fetch_video_metadata(youtube, video_id: str) -> dict:
    try:
        response = youtube.videos().list(
            part="snippet,statistics",
            id=video_id,
        ).execute()

        items = response.get("items", [])
        if not items:
            return {}

        video   = items[0]
        snippet = video.get("snippet", {})
        stats   = video.get("statistics", {})

        pub_raw = snippet.get("publishedAt", "")
        try:
            pub_date = datetime.fromisoformat(
                pub_raw.replace("Z", "+00:00")
            ).strftime("%Y-%m-%d")
        except Exception:
            pub_date = "Unknown"

        result = {
            "title":         snippet.get("title", "Unknown Title"),
            "channelName":   snippet.get("channelTitle", "Unknown Channel"),
            "channelId":     snippet.get("channelId", ""),
            "publishedDate": pub_date,
            "description":   snippet.get("description", ""),
            "viewCount":     int(stats.get("viewCount",    0)),
            "likeCount":     int(stats.get("likeCount",    0)),
            "commentCount":  int(stats.get("commentCount", 0)),
        }

        print(f"[YT-DATA] ✅ Title  : {result['title'][:60]}", file=sys.stderr)
        print(f"[YT-DATA] ✅ Channel: {result['channelName']}", file=sys.stderr)
        print(f"[YT-DATA] ✅ Views  : {result['viewCount']:,}", file=sys.stderr)
        return result

    except Exception as e:
        print(f"[YT-DATA] Video metadata failed: {e}", file=sys.stderr)
        return {}


def _fetch_channel_info(youtube, channel_id: str) -> dict:
    if not channel_id:
        return {}
    try:
        response = youtube.channels().list(
            part="snippet,statistics",
            id=channel_id,
        ).execute()

        items = response.get("items", [])
        if not items:
            return {}

        ch     = items[0]
        stats  = ch.get("statistics", {})
        hidden = stats.get("hiddenSubscriberCount", False)
        subs   = 0 if hidden else int(stats.get("subscriberCount", 0))

        result = {
            "subscriberCount": subs,
            "totalVideos":     int(stats.get("videoCount", 0)),
            "totalViews":      int(stats.get("viewCount",  0)),
        }
        print(f"[YT-DATA] ✅ Subs   : {subs:,}", file=sys.stderr)
        return result

    except Exception as e:
        print(f"[YT-DATA] Channel info failed: {e}", file=sys.stderr)
        return {}


def _analyze_description(description: str) -> dict:
    if not description:
        return {"citationLinks": 0, "hasDisclaimer": False, "spamSignals": 0, "totalUrls": 0}

    desc_lower = description.lower()

    academic_patterns = [
        r'pubmed\.ncbi\.nlm\.nih\.gov', r'doi\.org/10\.',
        r'ncbi\.nlm\.nih\.gov',         r'scholar\.google\.com',
        r'nature\.com/articles',        r'thelancet\.com',
        r'nejm\.org',                   r'jamanetwork\.com',
    ]
    citation_links = sum(
        len(re.findall(p, desc_lower)) for p in academic_patterns
    )

    disclaimer_phrases = [
        "not medical advice", "consult a doctor", "for educational purposes",
        "informational purposes only", "healthcare professional",
        "not a substitute", "always consult", "not intended to diagnose",
    ]
    has_disclaimer = any(p in desc_lower for p in disclaimer_phrases)

    spam_signals = [
        "use my code", "promo code", "discount", "affiliate",
        "sponsored", "buy now", "limited time offer", "link in bio",
    ]
    spam_count = sum(1 for s in spam_signals if s in desc_lower)

    return {
        "citationLinks": citation_links,
        "hasDisclaimer": has_disclaimer,
        "spamSignals":   spam_count,
        "totalUrls":     len(re.findall(r'https?://', description)),
    }


def _fetch_enriched_metadata(video_id: str) -> dict:
    youtube = _get_youtube_client()
    if not youtube:
        return {}

    print(f"[YT-DATA] Fetching metadata for: {video_id}", file=sys.stderr)
    video_meta   = _fetch_video_metadata(youtube, video_id)
    if not video_meta:
        return {}

    channel_info = _fetch_channel_info(youtube, video_meta.get("channelId", ""))
    desc_analysis = _analyze_description(video_meta.get("description", ""))

    return {
        **video_meta,
        **channel_info,
        "descAnalysis": desc_analysis,
    }


# ══════════════════════════════════════════════════════════════════════════════
# Transcript Fetch — youtube-transcript-api (returns raw segments)
# ══════════════════════════════════════════════════════════════════════════════

MAX_LANG_SCAN = 5


def _extract_snippet_fields(entry) -> Tuple[float, float, str]:
    """Safely extract (start, duration, text) from either a FetchedTranscriptSnippet or a dict."""
    if isinstance(entry, dict):
        start = entry.get("start", 0.0)
        duration = entry.get("duration", 0.0)
        text = entry.get("text", "")
    else:
        start = getattr(entry, "start", None)
        duration = getattr(entry, "duration", None)
        text = getattr(entry, "text", None)

    return (
        0.0 if start is None else start,
        0.0 if duration is None else duration,
        "" if text is None else text,
    )


def _fetch_segments_via_official_api(video_id: str) -> Tuple[list, str]:
    """
    Fetch ALL transcript segments (with timestamps) using youtube-transcript-api.

    Returns:
        (segments, "official") on success
        ([],        status)    where status in {"blocked", "disabled", "unavailable", "no_transcript", "failed"}
    """
    print(f"[YT-API] Fetching: {video_id}", file=sys.stderr)

    try:
        transcript_list = _yta.list(video_id)
    except (IpBlocked, RequestBlocked):
        if session:
            print("[YT-API] ❌ IP/Request blocked (cookies loaded; refresh cookies.txt or use Supadata)", file=sys.stderr)
        else:
            print("[YT-API] ❌ IP/Request blocked — add cookies.txt to bypass", file=sys.stderr)
        return [], "blocked"
    except TranscriptsDisabled:
        print("[YT-API] Transcripts disabled for this video", file=sys.stderr)
        return [], "disabled"
    except VideoUnavailable:
        print("[YT-API] Video unavailable", file=sys.stderr)
        return [], "unavailable"
    except NoTranscriptFound:
        print("[YT-API] No transcript tracks found", file=sys.stderr)
        return [], "no_transcript"
    except Exception as e:
        print(f"[YT-API] List unavailable: {type(e).__name__}", file=sys.stderr)
        return [], "failed"

    transcript = None
    entries    = []

    # 1. Try English directly
    try:
        candidate         = transcript_list.find_transcript(["en", "en-US", "en-GB"])
        candidate_entries = candidate.fetch()
        candidate_text    = " ".join(
            str(_extract_snippet_fields(e)[2]) for e in candidate_entries
        ).strip()

        if is_english_text(candidate_text):
            transcript = candidate
            entries    = candidate_entries
        else:
            print(f"[YT-API] Transcript tagged as '{candidate.language}' is not actually English.", file=sys.stderr)
    except NoTranscriptFound:
        pass
    except Exception as e:
        print(f"[YT-API] English candidate fetch failed: {type(e).__name__}", file=sys.stderr)

    # 2. Scan up to MAX_LANG_SCAN tracks for genuine English (prevents timeout on 30+ tracks)
    if not entries:
        print("[YT-API] Searching transcripts for valid English text...", file=sys.stderr)
        for idx, t in enumerate(transcript_list):
            if idx >= MAX_LANG_SCAN:
                print(f"[YT-API] Stopping language scan after {MAX_LANG_SCAN} tracks", file=sys.stderr)
                break
            try:
                t_entries = t.fetch()
                t_text    = " ".join(
                    str(_extract_snippet_fields(e)[2]) for e in t_entries
                ).strip()
                if is_english_text(t_text):
                    transcript = t
                    entries    = t_entries
                    print(f"[YT-API] Found genuine English in transcript tagged '{t.language}'", file=sys.stderr)
                    break
            except Exception:
                continue

    # 3. Translate if still nothing
    if not entries:
        print("[YT-API] No genuine English transcript found. Translating...", file=sys.stderr)
        try:
            translatable = [t for t in transcript_list if t.is_translatable]
            if translatable:
                manuals = [t for t in translatable if not t.is_generated]
                base    = manuals[0] if manuals else translatable[0]

                if base.language_code.startswith("en"):
                    entries    = base.fetch()
                    transcript = base
                else:
                    translated = base.translate("en")
                    entries    = translated.fetch()
                    transcript = translated
        except Exception as e:
            print(f"[YT-API] Translation fallback failed: {type(e).__name__}", file=sys.stderr)

    if not entries:
        return [], "no_transcript"

    # Normalise entries → [{start, duration, text}]
    segments = []
    for e in entries:
        raw_start, raw_duration, raw_text = _extract_snippet_fields(e)
        cleaned = clean_transcript(str(raw_text))
        if cleaned:
            try:
                segments.append({
                    "start":    round(float(raw_start), 2),
                    "duration": round(float(raw_duration), 2),
                    "text":     cleaned,
                })
            except (TypeError, ValueError):
                continue

    if len(segments) < 1:
        return [], "no_transcript"

    gen_tag = "Auto-Generated" if transcript.is_generated else "Manual"
    total_words = len(_segments_to_text(segments).split())
    print(f"[YT-API] ✅ {gen_tag}  segments={len(segments)}  words={total_words:,}", file=sys.stderr)
    return segments, "official"


# ══════════════════════════════════════════════════════════════════════════════
# Supadata API fallback (cloud-safe)
# ══════════════════════════════════════════════════════════════════════════════

def _fetch_via_supadata(video_id: str) -> Tuple[str, str]:
    """
    Fetch transcript via Supadata API — a cloud-safe fallback.
    Note: Supadata returns plain text only (no timestamps).
    """
    api_key = os.getenv("SUPADATA_API_KEY", "").strip()
    if not api_key:
        print("[SUPADATA] SUPADATA_API_KEY not set — skipping", file=sys.stderr)
        return "", "failed"

    print(f"[SUPADATA] Trying fallback for: {video_id}", file=sys.stderr)
    try:
        import requests as _req
        resp = _req.get(
            "https://api.supadata.ai/v1/youtube/transcript",
            params={"videoId": video_id, "text": "true"},
            headers={"x-api-key": api_key},
            timeout=30,
        )
        if resp.status_code != 200:
            print(f"[SUPADATA] ❌ HTTP {resp.status_code}: {resp.text[:200]}", file=sys.stderr)
            return "", "failed"

        data = resp.json()
        text = data.get("content", "") or ""
        if not text:
            segments = data.get("transcript", data.get("segments", []))
            if isinstance(segments, list):
                text = " ".join(s.get("text", "") for s in segments)

        if text and len(text.split()) > MIN_WORDS:
            print(f"[SUPADATA] ✅ words={len(text.split()):,}", file=sys.stderr)
            return text.strip(), "supadata"
        else:
            print("[SUPADATA] ❌ Empty transcript", file=sys.stderr)
            return "", "failed"
    except Exception as e:
        print(f"[SUPADATA] ❌ Error: {e}", file=sys.stderr)
        return "", "failed"


# ══════════════════════════════════════════════════════════════════════════════
# Public API
# ══════════════════════════════════════════════════════════════════════════════

def get_transcript(url: str) -> Tuple[str, str]:
    text, source, _, _ = _get_transcript_internal(url, start_time=0.0, end_time=None)
    return text, source


def get_transcript_window(
    url: str,
    start_time: float = 0.0,
    end_time: Optional[float] = None,
) -> Tuple[str, str]:
    text, source, _, _ = _get_transcript_internal(url, start_time=start_time, end_time=end_time)
    return text, source


def _get_transcript_internal(
    url: str,
    start_time: float = 0.0,
    end_time: Optional[float] = None,
) -> Tuple[str, str, list, str]:
    """
    Internal implementation. Returns (text, source, all_segments, status_code).
    """
    video_id = extract_video_id(url)
    if not video_id:
        print(f"[ERROR] Cannot parse video ID from: {url}", file=sys.stderr)
        return "", "none", [], "INVALID_INPUT"

    canonical_url = f"https://www.youtube.com/watch?v={video_id}"
    windowed = end_time is not None or start_time > 0

    print(f"\n{'─'*52}", file=sys.stderr)
    print(f"  video_id   : {video_id}", file=sys.stderr)
    print(f"  url        : {canonical_url}", file=sys.stderr)
    if windowed:
        window_label = f"{_fmt_time(start_time)} → {_fmt_time(end_time) if end_time else 'end'}"
        print(f"  window     : {window_label}", file=sys.stderr)
    print(f"{'─'*52}", file=sys.stderr)

    # ── 0. MongoDB segment cache ──────────────────────────────────────────────
    cached_segments = _cache_get_segments(video_id)
    if cached_segments:
        filtered = _filter_segments_by_time(cached_segments, start_time, end_time)
        text     = _segments_to_text(filtered)
        if windowed:
            if text.strip():
                _log_window_result(filtered, start_time, end_time)
                return text, "cache", cached_segments, "OK"
            return "", "empty_window", cached_segments, "EMPTY_WINDOW"
        if text and len(text.split()) > MIN_WORDS:
            _log_window_result(filtered, start_time, end_time)
            return text, "cache", cached_segments, "OK"

    # ── 1. MongoDB flat-text cache (no timestamps — non-windowed only) ──────
    if not windowed:
        cached = _cache_get(video_id)
        if cached:
            text, source = cached
            if text and len(text.split()) > MIN_WORDS:
                return text, source, [], "OK"

    # ── 2. youtube-transcript-api (timestamped segments) ─────────────────────
    segments, source_or_err = _fetch_segments_via_official_api(video_id)
    if segments:
        full_text = _segments_to_text(segments)
        if len(full_text.split()) > MIN_WORDS:
            metadata = _fetch_enriched_metadata(video_id)
            _cache_set(video_id, full_text, source_or_err, metadata, segments=segments)

            filtered = _filter_segments_by_time(segments, start_time, end_time)
            text     = _segments_to_text(filtered)
            if windowed and not text.strip():
                return "", "empty_window", segments, "EMPTY_WINDOW"
            _log_window_result(filtered, start_time, end_time)
            return text, source_or_err, segments, "OK"

    if source_or_err == "disabled":
        return "", "disabled", [], "DISABLED"
    if source_or_err == "unavailable":
        return "", "unavailable", [], "UNAVAILABLE"

    # ── 3. Supadata fallback (plain text, no timestamps) ─────────────────────
    if windowed:
        # Supadata lacks timestamps; refuse to silently return full-video spoilers for a partial watch window
        if source_or_err == "blocked":
            return "", "window_unavailable", [], "WINDOW_UNAVAILABLE"
        return "", "window_unavailable", [], "WINDOW_UNAVAILABLE"

    print("[RESULT] Direct fetch failed — trying Supadata fallback...", file=sys.stderr)
    text, source = _fetch_via_supadata(video_id)
    if text and len(text.split()) > MIN_WORDS:
        cleaned = clean_transcript(text)
        _cache_set(video_id, cleaned, source)
        return cleaned, source, [], "OK"

    if source_or_err == "blocked":
        return "", "blocked", [], "IP_BLOCKED"

    print("[RESULT] No transcript retrieved", file=sys.stderr)
    return "", "none", [], "NOT_FOUND"


def _log_window_result(filtered: list, start_time: float, end_time: Optional[float]) -> None:
    """Log how many segments/words were returned for the requested window."""
    words = len(_segments_to_text(filtered).split())
    if end_time is not None or start_time > 0:
        window_label = f"{_fmt_time(start_time)} → {_fmt_time(end_time) if end_time else 'end'}"
        print(f"[WINDOW] ✅ {window_label}  segments={len(filtered)}  words={words:,}", file=sys.stderr)
    else:
        print(f"[WINDOW] ✅ Full video  segments={len(filtered)}  words={words:,}", file=sys.stderr)


def get_transcript_with_timestamps(url: str) -> list:
    """
    Return transcript as timestamped segments (English only).

    Each segment: {"start": float, "duration": float, "text": str}

    Returns:
        List of segment dicts, or [] on failure
    """
    video_id = extract_video_id(url)
    if not video_id:
        return []

    # Try cache first
    cached = _cache_get_segments(video_id)
    if cached:
        return cached

    segments, source = _fetch_segments_via_official_api(video_id)
    if segments:
        full_text = _segments_to_text(segments)
        _cache_set(video_id, full_text, source, segments=segments)
    return segments


# ══════════════════════════════════════════════════════════════════════════════
# CLI / Node.js bridge
# ══════════════════════════════════════════════════════════════════════════════

def _parse_time_arg(val: str) -> float:
    """
    Parse a non-negative finite time argument:
      - Plain seconds: "300"
      - MM:SS format:  "5:00"
      - HH:MM:SS:      "1:05:00"
    """
    val = val.strip()
    if ":" in val:
        parts = [float(p) for p in val.split(":")]
        if len(parts) == 2:
            seconds = parts[0] * 60 + parts[1]
        elif len(parts) == 3:
            seconds = parts[0] * 3600 + parts[1] * 60 + parts[2]
        else:
            raise ValueError("Invalid time format")
    else:
        seconds = float(val)

    if not math.isfinite(seconds) or seconds < 0:
        raise ValueError("Time must be a finite non-negative number")
    return seconds


def _exit_json(payload: dict, code: int = 0):
    """Write a single JSON line to stdout and exit."""
    print(_json.dumps(payload))
    sys.exit(code)


ERROR_MESSAGES = {
    "INVALID_INPUT": "Invalid YouTube URL or time window",
    "DISABLED": "Transcripts are disabled for this video",
    "UNAVAILABLE": "Video is unavailable or private",
    "EMPTY_WINDOW": "No spoken captions were found in the watched time range",
    "WINDOW_UNAVAILABLE": "Timestamped captions are unavailable for watched-window mode",
    "IP_BLOCKED": "YouTube temporarily blocked transcript requests from this server",
    "NOT_FOUND": "No transcript could be retrieved for this video",
}


if __name__ == "__main__":

    import argparse

    parser = argparse.ArgumentParser(
        description="YouTube Transcript Extractor",
        add_help=True,
    )
    parser.add_argument("url", nargs="?", help="YouTube URL or video ID")
    parser.add_argument("--json",       action="store_true", help="Output as single JSON line (Node.js bridge mode)")
    parser.add_argument("--start-time", type=str, default="0",  help="Window start in seconds or MM:SS (default: 0)")
    parser.add_argument("--end-time",   type=str, default=None, help="Window end in seconds or MM:SS (default: full video)")

    args = parser.parse_args()

    # ── JSON mode — called by Node.js transcriptController ───────────────────
    if args.json:
        try:
            start_time = _parse_time_arg(args.start_time)
            end_time   = _parse_time_arg(args.end_time) if args.end_time is not None else None
        except ValueError:
            _exit_json({"error": ERROR_MESSAGES["INVALID_INPUT"], "code": "INVALID_INPUT"}, code=1)

        if end_time is not None and end_time <= start_time:
            _exit_json({"error": "End time must be greater than start time", "code": "INVALID_INPUT"}, code=1)

        windowed = end_time is not None or start_time > 0

        if not args.url:
            _exit_json({"error": "No URL provided", "code": "INVALID_INPUT"}, code=1)

        url = args.url.strip()
        try:
            transcript, source, _, status_code = _get_transcript_internal(url, start_time=start_time, end_time=end_time)
        except Exception as exc:
            print(f"[INTERNAL_ERROR] {type(exc).__name__}: {exc}", file=sys.stderr)
            _exit_json({"error": "Transcript extraction failed", "code": "INTERNAL_ERROR"}, code=1)

        if status_code != "OK" or not transcript:
            err_msg = ERROR_MESSAGES.get(status_code, ERROR_MESSAGES["NOT_FOUND"])
            _exit_json({"error": err_msg, "code": status_code or "NOT_FOUND"}, code=1)

        vid = extract_video_id(url) or ""
        payload = {
            "transcript": transcript,
            "source":     source,
            "videoId":    vid,
            "wordCount":  len(transcript.split()),
        }
        if windowed:
            payload["startTime"] = start_time
            payload["endTime"]   = end_time
        _exit_json(payload)

    start_time = _parse_time_arg(args.start_time)
    end_time   = _parse_time_arg(args.end_time) if args.end_time else None
    windowed   = end_time is not None or start_time > 0

    # ── Interactive / manual mode ─────────────────────────────────────────────
    print("\n" + "=" * 55)
    print("  YouTube Transcript Extractor")
    print("=" * 55)

    url = args.url
    if url:
        print(f"\n  URL: {url}")
    else:
        print("\n  Paste a YouTube URL (or raw video ID):\n")
        url = input("  > ").strip()

    if not url:
        print("  No URL provided. Exiting.")
        sys.exit(0)

    # Prompt for time window if not given via CLI flags
    if not windowed:
        print("\n  Load a time window? (leave blank for full video)")
        start_inp = input("  Start time (seconds or MM:SS, default 0): ").strip()
        end_inp   = input("  End time   (seconds or MM:SS, leave blank for full): ").strip()

        start_time = _parse_time_arg(start_inp) if start_inp else 0.0
        end_time   = _parse_time_arg(end_inp)   if end_inp   else None
        windowed   = end_time is not None or start_time > 0

    transcript, source = get_transcript_window(url, start_time=start_time, end_time=end_time)

    print(f"\n{'='*55}")
    if not transcript:
        print("  ❌ No transcript found.")
        print("       • Captions / auto-captions disabled")
        print("       • Private or age-restricted video")
        print("       • Invalid URL")
        print("       • No cookies.txt — add one to bypass IP blocks")
        sys.exit(1)

    word_count = len(transcript.split())
    char_count = len(transcript)

    print(f"  ✅ Source : {source}")
    if windowed:
        window_label = f"{_fmt_time(start_time)} → {_fmt_time(end_time) if end_time else 'end'}"
        print(f"     Window : {window_label}")
    print(f"     Words  : {word_count:,}")
    print(f"     Chars  : {char_count:,}")
    print(f"{'='*55}\n")

    print("  Preview (first 80 words):")
    print("  " + " ".join(transcript.split()[:80]) + " …\n")

    video_id    = extract_video_id(url)
    window_tag  = f"_{int(start_time)}_{int(end_time)}" if windowed and end_time else ""
    output_path = f"transcript_{video_id}{window_tag}.txt"

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(f"Video : https://www.youtube.com/watch?v={video_id}\n")
        f.write(f"Source: {source}\n")
        if windowed:
            f.write(f"Window: {_fmt_time(start_time)} → {_fmt_time(end_time) if end_time else 'end'}\n")
        f.write(f"Words : {word_count:,}\n")
        f.write("─" * 55 + "\n\n")
        f.write(transcript)

    print(f"  💾 Saved → {output_path}\n")