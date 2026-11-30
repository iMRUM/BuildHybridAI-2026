#!/usr/bin/env python3
"""Narration for the P19 video: Gemini TTS on Vertex AI (global endpoint), one WAV per `kind: tts` entry.

  python3 video/tts.py [--force] [name ...]

Billed on TTS_PROJECT (default hearthguard-2026; the Sprint 3 quota project was deleted on
2026-11-29). About 25 audio tokens per second at $20/M: the whole narration costs about $0.10.
Existing outputs are skipped unless --force. Writes video/raw/gen/<name>.wav.
"""
import argparse, base64, json, os, subprocess, sys, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPTS = HERE / "prompts.json"
OUT = Path(os.environ.get("TTS_OUT", HERE / "raw" / "gen"))
PROJECT = os.environ.get("TTS_PROJECT", "hearthguard-2026")
MODEL = os.environ.get("TTS_MODEL", "gemini-3.8-flash-lite-tts")
URL = (f"https://aiplatform.googleapis.com/v1/projects/{PROJECT}/locations/global/"
       f"publishers/google/models/{MODEL}:generateContent")


def body(clip: dict) -> dict:
    # Plain text only: a style instruction in front gets read aloud by the TTS model.
    prompt = clip.get("prompt") or clip["text"]
    return {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": clip["voice"]}}}}}


def synth(token: str, clip: dict) -> bytes:
    req = urllib.request.Request(URL, data=json.dumps(body(clip)).encode(), method="POST", headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.load(r)
    part = d["candidates"][0]["content"]["parts"][0]["inlineData"]
    if part.get("mimeType") != "audio/wav":
        raise RuntimeError(f"{clip['name']}: expected audio/wav, got {part.get('mimeType')}")
    return base64.b64decode(part["data"])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("names", nargs="*")
    a = ap.parse_args()
    clips = [c for c in json.loads(PROMPTS.read_text())["clips"] if c.get("kind") == "tts"]
    if a.names:
        clips = [c for c in clips if c["name"] in a.names]
    OUT.mkdir(parents=True, exist_ok=True)
    token = subprocess.run(["gcloud", "auth", "print-access-token"], capture_output=True, text=True,
                           check=True).stdout.strip()
    for c in clips:
        dest = OUT / f"{c['name']}.wav"
        if dest.exists() and not a.force:
            print(f"exists: {dest}")
            continue
        dest.write_bytes(synth(token, c))
        print(f"wrote {dest}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
