"""Builds src/data/verbs/sentences-<lang>.json from scripts/verbs/sentences_<lang>.py, checking every sentence.

Usage: python -I scripts/verbs/build_sentences.py en|de

Each verb gets three sentences: one with the infinitive, one with the past (English past, German Präteritum),
one with the participle (English past participle, German Perfekt). The words of the form must be in the sentence,
as whole words: they are the ones shown in bold.
"""

import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
SLOTS = ("inf", "past", "part")


def words(text: str) -> list[str]:
    return re.findall(r"[\wäöüßÄÖÜ'’-]+", text.lower())


def slot_form(verb: dict, slot: str) -> str:
    if slot == "inf":
        return verb["name"]
    forms = verb["forms"]
    return forms[-2] if slot == "past" else forms[-1]


def main(lang: str) -> None:
    spec = importlib.util.spec_from_file_location("sentences", ROOT / "scripts" / "verbs" / f"sentences_{lang}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    verbs = {verb["name"]: verb for family in json.loads((ROOT / "src" / "data" / "verbs" / f"{lang}.json").read_text(encoding="utf-8"))["families"] for verb in family["verbs"]}

    errors: list[str] = []
    out: dict[str, list[dict]] = {}
    seen_texts: set[str] = set()
    for row in module.SENTENCES:
        name, rest = row[0], row[1:]
        if name not in verbs:
            errors.append(f"{name}: not a verb of the list")
            continue
        if name in out:
            errors.append(f"{name}: twice")
        if len(rest) != 6:
            errors.append(f"{name}: expected 6 strings, got {len(rest)}")
            continue
        entries = []
        for index, slot in enumerate(SLOTS):
            text, fr = rest[2 * index], rest[2 * index + 1]
            form = slot_form(verbs[name], slot).split()
            have = words(text)
            missing = [word for word in form if word.lower() not in have]
            if missing:
                errors.append(f"{name} [{slot}] « {text} » lacks {' '.join(missing)}")
            if not text.strip() or not fr.strip() or text[-1] not in ".?!" or fr[-1] not in ".?!":
                errors.append(f"{name} [{slot}]: empty or unpunctuated sentence")
            if text in seen_texts:
                errors.append(f"{name} [{slot}]: « {text} » used twice")
            seen_texts.add(text)
            entries.append({"slot": slot, "text": text, "fr": fr, "words": form})
        out[name] = entries
    for name in verbs:
        if name not in out:
            errors.append(f"{name}: no sentences")
    if errors:
        print("\n".join(errors))
        sys.exit(f"{len(errors)} error(s)")
    target = ROOT / "src" / "data" / "verbs" / f"sentences-{lang}.json"
    target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(out)} verbs, {sum(len(v) for v in out.values())} sentences -> {target.relative_to(ROOT)}")


if __name__ == "__main__":
    main(sys.argv[1])
