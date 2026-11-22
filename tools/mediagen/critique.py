#!/usr/bin/env python3
"""Design critique of UI screenshots by Gemini on the quota project (P43).

    python3 tools/mediagen/critique.py --shots <dir of .png> --out <file.json> --brief docs/design/brief.md \
        --refs .claude/skills/impeccable/reference/critique.md .claude/skills/impeccable/reference/polish.md

One generateContent call per screenshot: the image, the design brief and the checklists. Writes
{"model", "date", "findings": [{screen, area, finding, severity, brief_section, suggestion}], "errors": [...]}.
A second critic only: every finding is verified by hand before anything is changed (P43 spec §7.4).
Reuses clipgen's Vertex client and its deadline guard (refuses after 2026-11-23 23:59 PT, exit 3).
"""
import argparse, base64, datetime, importlib.util, json, os, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
MODEL = os.environ.get("MEDIAGEN_CRITIQUE_MODEL", "gemini-3.8-flash")
KEYS = ("area", "finding", "severity", "brief_section", "suggestion")


def load_clipgen():
    spec = importlib.util.spec_from_file_location("clipgen", REPO / "tools" / "clipgen" / "generate.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


cg = load_clipgen()


class GlobalVertex(cg.Vertex):
    """Gemini text models answer on the quota project only through the global endpoint."""

    @staticmethod
    def base_for(model: str) -> str:
        return (f"https://aiplatform.googleapis.com/v1/projects/{cg.PROJECT}"
                f"/locations/global/publishers/google/models/{model}")

INSTRUCTIONS = """You are a senior product designer reviewing one screen of Hearthguard, a private home-safety
monitor (a laptop hub in Chrome plus phones), against its design brief and the attached critique and polish
checklists. The screen name is "{screen}". Report only concrete issues you can see in this screenshot:
hierarchy, spacing and alignment, typography, colour use (teal = on this laptop, blue = cloud, red only for
danger), contrast, states, touch target size, copy, consistency with the brief, and anything that looks like
surveillance or a generic template. Do not suggest a new visual direction. Return JSON only:
{{"findings": [{{"area": "<part of the screen>", "finding": "<what is wrong>", "severity": "high|medium|low",
"brief_section": "<§ of the brief it relates to, or ''>", "suggestion": "<one concrete fix>"}}]}}
Return an empty list when the screen has no real issue."""


def body(screen: str, png: bytes, context: str) -> dict:
    return {"contents": [{"role": "user", "parts": [
                {"text": INSTRUCTIONS.format(screen=screen) + "\n\n" + context},
                {"inlineData": {"mimeType": "image/png", "data": base64.b64encode(png).decode()}}]}],
            "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"}}


def parse(reply: str) -> list:
    data = json.loads(reply)
    items = data.get("findings") if isinstance(data, dict) else None
    if not isinstance(items, list):
        raise ValueError("no findings list")
    return [{k: str(f.get(k, "")) for k in KEYS} for f in items if isinstance(f, dict)]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--shots", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--brief", required=True, type=Path)
    ap.add_argument("--refs", nargs="*", type=Path, default=[])
    a = ap.parse_args()

    shots = sorted(a.shots.glob("*.png"))
    if not shots:
        cg.err(f"no .png files in {a.shots}")
        return 2
    context = "# Design brief\n\n" + a.brief.read_text()
    for ref in a.refs:
        context += f"\n\n# Checklist: {ref.name}\n\n" + ref.read_text()

    cg.check_deadline(cg.now())
    token = cg.access_token()
    if not token:
        cg.err(cg.SETUP_HINT)
        return 1
    findings, errors = [], []
    with tempfile.TemporaryDirectory() as work:
        vx = GlobalVertex(token, Path(work))
        for shot in shots:
            screen = shot.stem
            vx.token = cg.access_token() or vx.token
            print(f"critiquing {screen} with {MODEL} ...", flush=True)
            resp = vx.call("generateContent", body(screen, shot.read_bytes(), context), MODEL)
            text = None
            if "error" in resp:
                why = str(resp["error"].get("message", resp["error"]))
            else:
                cands = resp.get("candidates") or []
                parts = cands[0].get("content", {}).get("parts", []) if cands else []
                text = next((p["text"] for p in parts if "text" in p), None)
                why = "no text returned"
            if text is not None:
                try:
                    findings += [{"screen": screen, **f} for f in parse(text)]
                    continue
                except (ValueError, json.JSONDecodeError) as e:
                    why = f"reply is not JSON findings: {e}"
            cg.err(f"{screen}: {why}")
            errors.append({"screen": screen, "error": why})
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps({"model": MODEL, "date": datetime.date.today().isoformat(),
                                 "findings": findings, "errors": errors}, indent=2) + "\n")
    print(f"wrote {a.out}: {len(findings)} findings, {len(errors)} errors")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
