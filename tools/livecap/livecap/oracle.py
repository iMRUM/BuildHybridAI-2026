"""The labelling oracle: a stronger Gemini on Vertex AI in the quota project, asked about every rule of a clip."""
import base64
import json
import os
import subprocess
import urllib.error
import urllib.request

PROJECT = os.environ.get("LIVECAP_PROJECT", "fb-ailogic26vrt-3323")
# Strongest documented model the quota project serves (probed 2026-11-22); gemini-4-* codenames are not used.
MODEL = os.environ.get("LIVECAP_ORACLE", "gemini-3.1-pro-preview")
TOKEN_CMD = os.environ.get("LIVECAP_TOKEN_CMD", "gcloud auth print-access-token --configuration hearthguard-quota")


class OracleError(Exception):
    pass


class RateLimited(OracleError):
    pass


class AuthExpired(RateLimited):
    """HTTP 401: the access token expired. Retry with a fresh token; not the clip's fault."""


INSTRUCTIONS = """You are a careful annotator building a ground-truth set from live public webcam footage.
You get one short clip (video, and for some cameras its audio as a separate track). For each rule below, decide
whether the rule's statement is true of this clip. Judge only what can be seen (visual rules) or heard (audio
rules) in the clip itself. Answer "unsure" when the clip does not let a careful person decide (too dark, too
blurry, too far, the view is blocked, frozen or an overlay covers it). Also say whether any person whose face
or identity could be recognised is visible (people_visible); tiny distant figures do not count.
Reply with JSON only: {"rules": {"<rule id>": {"match": true | false | "unsure", "reason": "<= 15 words"}},
"people_visible": true | false}."""


def build_request(rules: list[dict], media: list[tuple[bytes, str]]) -> dict:
    listing = "\n".join(f'- {r["id"]} ({r["modality"]}): {r["detect"]}' for r in rules)
    parts = [{"inlineData": {"mimeType": mime, "data": base64.b64encode(data).decode()}} for data, mime in media]
    parts.append({"text": f"{INSTRUCTIONS}\n\nRules:\n{listing}"})
    return {"contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0, "maxOutputTokens": 4096}}


def parse(resp: dict, rule_ids: list[str]) -> dict:
    if resp.get("promptFeedback", {}).get("blockReason"):
        raise OracleError(f"blocked: {resp['promptFeedback']['blockReason']}")
    cands = resp.get("candidates") or []
    if not cands:
        raise OracleError("no candidates")
    finish = cands[0].get("finishReason", "")
    if finish not in ("STOP", ""):
        raise OracleError(f"finishReason {finish}")
    text = "".join(p.get("text", "") for p in cands[0].get("content", {}).get("parts", []) if not p.get("thought"))
    try:
        obj = json.loads(text)
    except json.JSONDecodeError as e:
        raise OracleError(f"bad JSON: {e}") from None
    rules = obj.get("rules") if isinstance(obj, dict) else None
    if not isinstance(rules, dict):
        raise OracleError("no rules object")
    labels, reasons = {}, {}
    for rid in rule_ids:
        r = rules.get(rid)
        if not isinstance(r, dict) or r.get("match") not in (True, False, "unsure"):
            raise OracleError(f"missing or bad answer for {rid}")
        labels[rid] = r["match"]
        reasons[rid] = str(r.get("reason", ""))[:200]
    if not isinstance(obj.get("people_visible"), bool):
        raise OracleError("people_visible must be true or false")
    return {"labels": labels, "reasons": reasons, "people_visible": obj["people_visible"]}


def token() -> str:
    out = subprocess.run(TOKEN_CMD.split(), capture_output=True, text=True, timeout=60)
    if out.returncode or not out.stdout.strip():
        raise OracleError(f"no access token: {out.stderr.strip()[-200:]}")
    return out.stdout.strip()


def call(req: dict, tok: str, model: str = MODEL, timeout: int = 180) -> dict:
    url = (f"https://aiplatform.googleapis.com/v1/projects/{PROJECT}/locations/global"
           f"/publishers/google/models/{model}:generateContent")
    r = urllib.request.Request(url, data=json.dumps(req).encode(), method="POST",
                               headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        body = e.read()[:300].decode(errors="replace")
        if e.code == 401:
            raise AuthExpired(f"HTTP 401: {body}") from None
        if e.code in (429, 500, 502, 503, 504):
            raise RateLimited(f"HTTP {e.code}: {body}") from None
        raise OracleError(f"HTTP {e.code}: {body}") from None
    except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
        # Network trouble is not the clip's fault: retry with backoff, without using up its attempts.
        raise RateLimited(f"network: {e}") from None
