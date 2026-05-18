import requests

temp_session = requests.Session()
path = "backend/src/python/cookies.txt"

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

print(f"Loaded {valid_cookies} cookies")

# Test if cookies are sent
req = requests.Request('GET', 'https://www.youtube.com/watch?v=cXcgyzuljyY')
prepared = temp_session.prepare_request(req)
print("Headers that will be sent:")
print(prepared.headers.get("Cookie", "No cookies"))
