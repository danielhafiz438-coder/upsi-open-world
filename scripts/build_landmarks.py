"""Validate landmark overrides and copy them into public/ for the browser app.

Input : data/overrides/landmarks.json
Output: public/data/overrides/landmarks.json
"""
import json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "overrides" / "landmarks.json"
DST = ROOT / "public" / "data" / "overrides" / "landmarks.json"
REQUIRED = ("match", "name", "style")
STYLES = {"heritage", "modern", "glass", "mosque", "hall", "industrial", "residential"}
CONF = {"verified", "reference-supported", "estimated", "unknown"}


def main():
    items = json.loads(SRC.read_text(encoding="utf-8"))
    seen = set()
    for i, it in enumerate(items):
        for k in REQUIRED:
            if not it.get(k):
                sys.exit(f"landmark #{i} missing {k}")
        if it["style"] not in STYLES:
            sys.exit(f"landmark #{i} bad style {it['style']}")
        if it.get("confidence") not in CONF:
            sys.exit(f"landmark #{i} bad confidence {it.get('confidence')}")
        if it["match"].lower() in seen:
            sys.exit(f"duplicate landmark match {it['match']}")
        seen.add(it["match"].lower())
    DST.parent.mkdir(parents=True, exist_ok=True)
    DST.write_text(json.dumps(items, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"landmarks: {len(items)} validated and copied to {DST.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
