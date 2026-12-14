#!/usr/bin/env python3
"""Convert hasaneyldrm/exercises-dataset into the compact file coach embeds.

Usage: python3 -I scripts/import_exercises.py path/to/exercises.json

Only the MIT-licensed text data is imported (names, body part, equipment, target,
secondary muscles, English instruction steps). The images/GIFs in that repository
are (c) Gym visual and are NOT licensed for reuse, so no media references are kept.
"""
import json
import sys

SMALL = {"with", "on", "and", "of", "to", "the", "a", "in", "at", "for", "or", "v"}


def title(name: str) -> str:
    words = name.strip().split(" ")
    out = []
    for i, w in enumerate(words):
        if i > 0 and w in SMALL:
            out.append(w)
        elif w[:1].isalpha():
            out.append(w[0].upper() + w[1:])
        else:
            out.append(w)
    return " ".join(out)


def main(src: str, dst: str) -> None:
    with open(src, encoding="utf-8") as f:
        data = json.load(f)
    out = []
    for x in data:
        steps = [s.strip() for s in x["instruction_steps"]["en"] if s.strip()]
        out.append({
            "id": x["id"],
            "name": title(x["name"]),
            "body_part": x["body_part"],
            "equipment": x["equipment"],
            "target": x["target"],
            "secondary": x.get("secondary_muscles", []),
            "steps": steps,
        })
    out.sort(key=lambda e: e["id"])
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {len(out)} exercises to {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "internal/coach/dataset/exercises.json")
