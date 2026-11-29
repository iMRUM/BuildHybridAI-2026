#!/usr/bin/env python3
"""P84 quality gate: Gemini watches one finished clip and says whether it looks like real camera footage and
whether the camera's rule event is clearly there (spec "Quality gate"). Pass = realism >= 3 (owner, 2026-11-29) and event true.
Any API or parse error fails closed, with `error` set so the runner can tell it from a real rejection.

    python3 tools/clipgen/p84_gate.py <scenario> <clip>
"""
import base64, json, os, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import p84_prompts as pr  # noqa: E402

MODEL = os.environ.get("P84_GATE_MODEL", "gemini-3.1-pro-preview")
MIN_REALISM = int(os.environ.get("P84_MIN_REALISM", "3"))  # owner, 2026-11-29: the approved Veo cat clip scored 3

ASK = """You are checking synthetic test footage for a home and site safety monitor demo. Judge this {what} strictly.
1. realism (1-5): does it look and sound like real, unedited {source}? Deduct for morphing or melting objects,
   impossible physics, objects appearing or vanishing, distorted people or animals, visible seams or jumps, on-screen
   text, logos or timestamps, cartoon or CGI look. 5 = indistinguishable from real footage; 3 = noticeably artificial.
2. event (true/false): is this clearly present for at least the last third of the clip: "{rule}"? {pre}
{static_q}Return JSON only: {{"realism": <1-5>, "event": <true|false>,{static_key} "why": "<one short sentence>"}}"""
# Owner, 2026-11-29: the fall clips' camera followed the person. A fixed home camera never moves.
STATIC_Q = ("3. static (true/false): does the camera stay completely fixed for the whole clip? false if it pans, tilts,\n"
            "   zooms, shakes or follows a person or animal.\n")


def prompt_for(scenario: str, audio: bool) -> str:
    s = pr.SCENARIOS[scenario]
    return ASK.format(what="audio recording" if audio else "video", source="baby-monitor audio" if audio else "security-camera footage",
                      rule=s["rule"], pre=s.get("precondition", ""), static_q="" if audio else STATIC_Q,
                      static_key="" if audio else ' "static": <true|false>,')


def _fail(why: str) -> dict:
    return {"pass": False, "realism": 0, "event": False, "static": False, "why": why, "error": why}


def gate(path: Path, scenario: str, vx) -> dict:
    audio = path.suffix == ".m4a"
    body = {"contents": [{"role": "user", "parts": [
                {"text": prompt_for(scenario, audio)},
                {"inlineData": {"mimeType": "audio/mp4" if audio else "video/mp4", "data": base64.b64encode(path.read_bytes()).decode()}}]}],
            "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
    resp = vx.call("generateContent", body, MODEL)
    if "error" in resp:
        return _fail(f"gate api error: {str(resp['error'].get('message', resp['error']))[:200]}")
    try:
        text = "".join(p.get("text", "") for p in resp["candidates"][0]["content"]["parts"])
        data = json.loads(text)
        if isinstance(data, list) and len(data) == 1:  # Gemini sometimes wraps the object in a list
            data = data[0]
        realism, event = int(data["realism"]), bool(data["event"])
        static = audio or bool(data.get("static", False))  # video: a missing answer fails closed
    except (KeyError, IndexError, ValueError, TypeError) as e:
        return _fail(f"gate bad reply: {e}")
    return {"pass": realism >= MIN_REALISM and event and static, "realism": realism, "event": event, "static": static, "why": str(data.get("why", ""))[:300], "error": ""}


def main() -> int:
    sys.path.insert(0, str(HERE.parent / "mediagen"))
    from critique import GlobalVertex, cg  # Gemini on the quota's global endpoint
    import tempfile
    token = cg.access_token()
    if not token:
        print(cg.SETUP_HINT, file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory() as t:
        print(json.dumps(gate(Path(sys.argv[2]), sys.argv[1], GlobalVertex(token, Path(t)))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
