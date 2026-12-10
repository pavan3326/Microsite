"""Build the sanitised review ZIP for independent review.

Copies the assessment folder to a staging area, leaves out server logs and throwaway agent scripts,
redacts session tokens and the repo's demo sign-in password in every text file, re-scans the staged
copy, and only then writes the ZIP beside the assessment folder. Refuses to write if the scan finds anything.
"""
import re, shutil, sys, zipfile
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
OUT = SRC.parent / "Deal_Studio_UX_Assessment_review_2026-12-10.zip"
STAGE = SRC.parent / "_zip_stage"

EXCLUDE_DIRS = {"scripts", "__pycache__"}
EXCLUDE_SUFFIX = {".log", ".jsonl"}
EXCLUDE_NAMES = {"build_findings.py", "build_trace.py", ".idx", ".dsh"}
TEXT = {".md", ".csv", ".json", ".html", ".txt", ".py", ".mjs"}

REDACT = [
    (re.compile(r'(\\?"token\\?"\s*:\s*\\?")[^"\\]+'), r"\1[REDACTED]"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{10,}(?:\.[A-Za-z0-9_-]+){0,2}"), "[REDACTED]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._-]{12,}"), r"\1[REDACTED]"),
    (re.compile(r"deal-room-demo"), "[demo password redacted]"),
    # internal locations named in our own rules: replace with generic wording for an outside reviewer
    (re.compile(r"[A-Za-z]:[\\/][^\s`'\"]*?runtime[\\/]secrets[\\/]local\.env|local\.env"), "the secrets file"),
    (re.compile(r"[A-Za-z]:[\\/]Microsite[\\/]_local_demo_pack|_local_demo_pack"), "the local demo pack"),
    (re.compile(r"[A-Za-z]:[\\/]Microsite[\\/]DB Details\.txt|DB Details(?:\.txt)?"), "the database details file"),
]
SCAN = re.compile(r'(?i)(\\?"token\\?"\s*:\s*\\?"(?!\[REDACTED\])[^"\\]{8,}|eyJ[A-Za-z0-9_-]{10,}|bearer\s+[A-Za-z0-9._-]{12,}|deal-room-demo|jdbc:oracle|local\.env|_local_demo_pack|DB Details|rwanda|bk capital|kigali|dubai islamic|\bDIB\b|hsbc|maybank|metro bank|eastspring)')


def keep(p: Path) -> bool:
    rel = p.relative_to(SRC)
    if any(part in EXCLUDE_DIRS for part in rel.parts):
        return False
    return p.suffix not in EXCLUDE_SUFFIX and p.name not in EXCLUDE_NAMES


def redact(text: str) -> str:
    for rx, rep in REDACT:
        text = rx.sub(rep, text)
    return text


def main():
    fix_in_place = "--redact-source" in sys.argv
    if STAGE.exists():
        shutil.rmtree(STAGE)
    files = [p for p in SRC.rglob("*") if p.is_file() and keep(p)]
    hits = []
    for p in files:
        dst = STAGE / p.relative_to(SRC)
        dst.parent.mkdir(parents=True, exist_ok=True)
        if p.suffix in TEXT:
            raw = p.read_text(encoding="utf-8", errors="replace")
            clean = redact(raw)
            if fix_in_place and clean != raw and p.suffix == ".json" and "evidence" in p.parts:
                p.write_text(clean, encoding="utf-8")  # tokens out of the working copy too
            dst.write_text(clean, encoding="utf-8")
            if p.name != "build_zip.py":
                for m in SCAN.finditer(clean):
                    hits.append(f"{p.relative_to(SRC)}: {m.group(0)[:60]}")
        else:
            shutil.copy2(p, dst)
    if hits:
        print("REFUSED: sensitive strings remain after redaction:")
        print("\n".join(hits[:40]))
        sys.exit(1)
    if OUT.exists():
        OUT.unlink()
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(STAGE.rglob("*")):
            if p.is_file():
                z.write(p, Path("ux-excellence") / p.relative_to(STAGE))
    n = sum(1 for p in STAGE.rglob("*") if p.is_file())
    shutil.rmtree(STAGE)
    print(f"ZIP written: {OUT} ({OUT.stat().st_size/1e6:.1f} MB, {n} files, {len(files)} considered)")


if __name__ == "__main__":
    main()
