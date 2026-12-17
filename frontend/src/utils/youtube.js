export const YOUTUBE_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);

const YOUTU_BE_HOSTS = new Set(["youtu.be", "www.youtu.be"]);

export const extractYoutubeVideoId = (rawUrl) => {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  if (YOUTUBE_VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  let candidate = null;

  if (YOUTUBE_HOSTS.has(host)) {
    if (parsed.pathname === "/watch") {
      candidate = parsed.searchParams.get("v");
    } else if (parsed.pathname.startsWith("/embed/")) {
      candidate = parsed.pathname.slice("/embed/".length).split("/")[0];
    } else if (parsed.pathname.startsWith("/shorts/")) {
      candidate = parsed.pathname.slice("/shorts/".length).split("/")[0];
    } else if (parsed.pathname.startsWith("/v/")) {
      candidate = parsed.pathname.slice("/v/".length).split("/")[0];
    }
  } else if (YOUTU_BE_HOSTS.has(host)) {
    candidate = parsed.pathname.replace(/^\/+/, "").split("/")[0];
  }

  return candidate && YOUTUBE_VIDEO_ID_REGEX.test(candidate) ? candidate : null;
};

export const canonicalYoutubeUrl = (videoId) => {
  if (!YOUTUBE_VIDEO_ID_REGEX.test(String(videoId || ""))) {
    return null;
  }
  return `https://www.youtube.com/watch?v=${videoId}`;
};
