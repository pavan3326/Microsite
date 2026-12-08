"""Rendered raw-key crawl (WS-17).

Visits every route in the screen catalogue against a running dev server and reports any text key
(for example `leads.form.title`) that reached the screen untranslated, in visible text or in the
aria-label, title and placeholder attributes. The source gate (tools/i18n-check.mjs) cannot see
these: they come from bundles loading late, overlays that never load their scope, or keys passed
to components that do not translate them.

Usage (dev server on http://localhost:4200):
    python tools/keycrawl.py [--base http://localhost:4200] [--out keycrawl.json]
    python tools/keycrawl.py --app studio --base http://localhost:4240 --routes /home,/presales

--app reads the key scopes from that application's bundles (projects/<app>/public/i18n: the root
bundle's top-level keys plus one scope per folder). --routes visits the given routes instead of the
screen catalogue (eMACH PMS has no catalogue yet). eMACH PMS, 6 Oct 2026; see docs/dev/TOOLS.md.
Exit code 1 when any route shows a raw key or fails to load. Needs Python Playwright (Chromium).
"""
import argparse, json, re, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
CATALOGUE = ROOT / "docs" / "ux" / "02_SCREEN_CATALOGUE.md"
SCOPES = "nav|common|wc|val|today|assistant|clients|record|discover|plan|advise|serve|leads|onboarding|meetings|resources|practice|transitions"
# Deal Studio scopes (8 Dec 2026); with --app studio they are read from the bundle folders anyway.
SCOPES += "|home|screens"


def key_pattern(scopes):
    return re.compile(rf"(?<![\w/.@-])(?:{scopes})\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?![\w/@-])")


def app_scopes(app):
    """Scopes of one application: the root bundle's top-level keys plus its scope folders."""
    i18n = ROOT / "projects" / app / "public" / "i18n"
    scopes = set(json.loads((i18n / "en-GB.json").read_text(encoding="utf-8")).keys())
    scopes |= {d.name for d in i18n.iterdir() if d.is_dir() and not d.name.startswith("_")}
    return "|".join(sorted(scopes))


KEY = key_pattern(SCOPES)
# Seeded ids that make each parameterised route render real data.
SUBS = {":householdId": "HH-1001", ":caseId": "CASE-4233", ":leadId": "LD-3001", ":meetingId": "MTG-5010",
        ":goalId": "GL-1001-1", ":taskId": "TSK-0001", ":reportId": "SR-0001", ":orderId": "ORD-0897",
        ":planId": "RCP-10231", ":documentId": "DOC-0001", ":findingId": "FND-3101", ":queue": "reviews",
        ":itemId": "QI-0001", ":assetId": "HA-0001", ":liabilityId": "LB-0001", ":introductionId": "INT-0001",
        ":signalId": "SIG-0001", ":checkId": "FC-0001", ":resourceId": "RES-0001"}
COLLECT = """() => { const parts = [document.body.innerText];
  for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]'))
    for (const a of ['aria-label', 'title', 'placeholder']) { const v = el.getAttribute(a); if (v) parts.push(v); }
  return parts.join(' | '); }"""


def catalogue_routes():
    blocks = re.split(r"^#### (PP-[A-Z]+-\d+)[^\n]*$", CATALOGUE.read_text(encoding="utf-8"), flags=re.M)
    for i in range(1, len(blocks), 2):
        m = re.search(r"\*\*Route\*\* `([^`]+)`", blocks[i + 1])
        if not m or not m.group(1).startswith("/"):
            continue
        r = m.group(1).split(" ")[0]
        for k, v in SUBS.items():
            r = r.replace(k, v)
        yield blocks[i], re.sub(r":[A-Za-z]+", "X", r)


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", default="http://localhost:4200")
    ap.add_argument("--out", default="keycrawl.json")
    ap.add_argument("--settle", type=int, default=3500, help="ms to wait after load")
    ap.add_argument("--app", help="application whose bundles define the key scopes")
    ap.add_argument("--routes", help="comma-separated routes to visit instead of the screen catalogue")
    args = ap.parse_args()
    global KEY
    if args.app:
        KEY = key_pattern(app_scopes(args.app))
    routes = [(r, r) for r in args.routes.split(",")] if args.routes else list(catalogue_routes())
    found = {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1366, "height": 900})
        for sid, r in routes:
            try:
                page.goto(args.base + r, wait_until="load", timeout=45000)
                page.wait_for_timeout(args.settle)
                keys = sorted(set(KEY.findall(page.evaluate(COLLECT))))
                if keys:
                    found[f"{sid} {r}"] = keys
            except Exception as e:  # a route that fails to load is a failure too
                found[f"{sid} {r}"] = [f"ERROR {str(e)[:80]}"]
        browser.close()
    Path(args.out).write_text(json.dumps(found, indent=1), encoding="utf-8")
    distinct = {k for v in found.values() for k in v}
    print(f"routes visited: {len(routes)} · routes with raw keys: {len(found)} · distinct keys: {len(distinct)}")
    for k, v in found.items():
        print(f"  {k} -> {', '.join(v[:4])}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
