import requests
from youtube_transcript_api import YouTubeTranscriptApi

temp_session = requests.Session()
path = "backend/src/python/cookies.txt"

with open(path, "r", encoding="utf-8") as f:
    for line in f:
        if not line.strip() or line.strip().startswith("#"):
            continue
        parts = line.strip().split("\t")
        if len(parts) >= 7:
            domain, flag, path_str, secure, expiry, name, value = parts[:7]
            if "youtube.com" in domain:
                temp_session.cookies.set(name, value, domain=domain, path=path_str)

_yta = YouTubeTranscriptApi(http_client=temp_session)
try:
    transcript_list = _yta.list("3EJlovevfcA")
    print("List retrieved")
    t = transcript_list.find_transcript(["en"])
    print("Found en transcript, fetching...")
    t.fetch()
    print("Fetch succeeded")
except Exception as e:
    import traceback
    traceback.print_exc()
