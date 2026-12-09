"""Builds docs/Deal_Studio_Technical.html: the one technical page for Deal Studio.

    python docs/build_technical.py

Audience: our engineers, architects, DBAs and security reviewers. Rules: docs/PAGE_STANDARD.md.
Every number on the page is counted here from the COMMITTED state of the repo (git show master:<path>), never typed,
because other agents may have uncommitted work in app/. The overview diagram replaces the one drawn by
architecture/build_diagram.py, redrawn to what the code has today. The page is one self-contained file: no network,
no external fonts, scripts or images.
"""
import html
import importlib.util
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter, OrderedDict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "Deal_Studio_Technical.html"
REF = "master"
JAVA = "app/api/src/main/java/com/intellect/dealstudio"

# The pilot schema's applied version is not in the repo: the coordinator checks it on Oracle. The builder warns if
# the committed migrations move past it, so the page never claims a version the schema has not reached.
PILOT_APPLIED = 121


# ---------------------------------------------------------------- reading the committed repo
def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, encoding="utf-8",
                          check=True).stdout


def files(prefix):
    return [f for f in git("ls-tree", "-r", "--name-only", REF, prefix).splitlines() if f]


def show(path):
    return git("show", f"{REF}:{path}")


def load_scope_module(name):
    """Loads a committed scope data file (plain data written by us) from a temp copy."""
    tmp = Path(tempfile.mkdtemp())
    for f in ("masters", "screen_policy", "scope_items"):
        try:
            (tmp / f"{f}.py").write_text(show(f"scope/data/{f}.py"), encoding="utf-8")
        except subprocess.CalledProcessError:
            pass
    sys.path.insert(0, str(tmp))
    spec = importlib.util.spec_from_file_location(name, tmp / f"{name}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    sys.path.remove(str(tmp))
    return mod


SHA = git("rev-parse", "--short", REF).strip()
COMMIT_DATE = git("log", "-1", "--format=%cd", "--date=format:%d %b %Y", REF).strip()

# service modules: a package with real classes is built; a package with only package-info is reserved
java_main = [f for f in files(JAVA) if f.endswith(".java")]
pkg_classes = Counter()
for f in java_main:
    rel = f[len(JAVA) + 1:]
    if "/" in rel and not rel.endswith("package-info.java"):
        pkg_classes[rel.split("/")[0]] += 1
reserved = sorted({f[len(JAVA) + 1:].split("/")[0] for f in java_main if f.endswith("package-info.java")}
                  - set(pkg_classes))
java_tests = [f for f in files("app/api/src/test") if f.endswith("Test.java")]
test_by_pkg = Counter(f.split("/dealstudio/")[1].split("/")[0] for f in java_tests)

pom = show("app/api/pom.xml")
BOOT = re.search(r"spring-boot-starter-parent</artifactId>\s*<version>([\d.]+)", pom).group(1)
JAVA_V = re.search(r"<java.version>(\d+)", pom).group(1)
POI = "poi-ooxml" in pom
PDFBOX = "pdfbox" in pom
pkg = json.loads(show("app/ui/package.json"))
deps = {**pkg["dependencies"], **pkg["devDependencies"]}
NG = re.search(r"(\d+)", deps["@angular/core"]).group(1)
HC = deps.get("highcharts", "").strip("^~")
SCRIPTS = pkg["scripts"]

# migrations and tables
migs = [f for f in files("app/db/migration") if f.endswith(".sql")]
mig_loc = Counter(f.split("/")[3] for f in migs)
versions = sorted({int(m.group(1)) for f in migs if (m := re.search(r"/V(\d+)__", f))})
MAX_V = versions[-1]
if MAX_V != PILOT_APPLIED:
    print(f"WARNING: committed migrations reach V{MAX_V}, the page states the pilot schema is at V{PILOT_APPLIED}")
tables = OrderedDict()
for f in migs:
    for t in re.findall(r"CREATE TABLE\s+([A-Z0-9_]+)", show(f), flags=re.I):
        tables[t.upper()] = f.split("/")[-1]
TABLE_N = len(tables)

AREAS = [  # (title, note, rule)
    ("People and access", "Users, roles, permissions, grants at a scope, guests, sign-outs",
     lambda t: t.startswith("DS_IAM_")),
    ("Configuration and policy", "Scopes, versioned settings, lists, screen and field policy",
     lambda t: t.startswith("DS_CFG_")),
    ("Bids and lines", "Bids, team, sections, lines, flags, scales, sign-offs, set-up and import",
     lambda t: t.startswith("DS_BID_") and "SUBMISSION" not in t),
    ("Submission", "The final sign-off decision on a bid", lambda t: "SUBMISSION" in t),
    ("Meetings and actions", "Meetings, attendees, minutes, decisions, actions", lambda t: t.startswith("DS_MTG_")),
    ("Audit", "One insert-only event table", lambda t: t.startswith("DS_AUD_")),
    ("Outbox and jobs", "Events written in the same transaction, and the job queue",
     lambda t: t.startswith("DS_JOB_")),
]
area_tables = [(a, n, [t for t in tables if r(t)]) for a, n, r in AREAS]
assert sum(len(x[2]) for x in area_tables) == TABLE_N, "a table fell outside every area"

# contracts
contract_files = [f for f in files("app/ui/projects/wc-api/contracts") if f.endswith(".yaml")]


def served_paths():
    """Every path the service maps under the API base, class prefix resolved, {vars} normalised to {}."""
    out = set()
    for f in java_main:
        if not f.endswith("Controller.java"):
            continue
        src = show(f).replace("WebConfig.API", "API")
        cls = re.search(r'^@RequestMapping\((API\s*\+\s*)?"([^"]*)"\)', src, flags=re.M)
        cls_api_only = re.search(r"^@RequestMapping\(API\)", src, flags=re.M)
        prefix = cls.group(2) if cls else ""
        class_api = bool(cls and cls.group(1)) or bool(cls_api_only)
        for mm in re.finditer(r'@(?:Get|Put|Post|Delete|Patch)Mapping\((?:value\s*=\s*)?(API\s*\+\s*)?"([^"]*)"', src):
            if class_api or mm.group(1):
                out.add(re.sub(r"\{[^}]+\}", "{}", prefix + mm.group(2)))
        if cls and class_api and not re.search(r'@(?:Get|Put|Post|Delete|Patch)Mapping\((?:value\s*=\s*)?(API\s*\+\s*)?"', src):
            out.add(re.sub(r"\{[^}]+\}", "{}", prefix))
        for mm in re.finditer(r"@(?:Get|Put|Post|Delete|Patch)Mapping(?:\(\s*\)|\s*\n|\((?:consumes|produces))", src):
            if class_api:
                out.add(re.sub(r"\{[^}]+\}", "{}", prefix))
    return out


SERVED = served_paths()
contracts = []
for f in contract_files:
    y = show(f)
    name = Path(f).stem
    ops = len(re.findall(r"^\s+operationId:", y, flags=re.M))
    title = (re.search(r"^  title:\s*(.+)$", y, flags=re.M) or [None, ""])[1].strip().strip("'\"")
    title = re.sub(r"\s*[–—]\s*", ", ", title).replace("Deal Studio, ", "")
    paths = [re.sub(r"\{[^}]+\}", "{}", p) for p in re.findall(r"^  (/[^:]+):", y, flags=re.M)]
    hit = [p for p in paths if p in SERVED]
    if name == "_common":
        title = "Shared schemas, headers and problem bodies"
    contracts.append(dict(name=name, ops=ops, title=title[:1].upper() + title[1:], paths=len(paths), hit=len(hit),
                          missing=[p for p in paths if p not in SERVED],
                          live=bool(paths) and len(hit) == len(paths), partly=0 < len(hit) < len(paths)))
OPS_TOTAL = sum(c["ops"] for c in contracts)
IDEM_IN_SERVICE = any("Idempotency-Key" in show(f) for f in java_main)
IDEM_CONTRACTS = [c["name"] for c in contracts if "Idempotency-Key" in show(
    f"app/ui/projects/wc-api/contracts/{c['name']}.yaml") and c["name"] != "_common"]

# error codes
codes = re.findall(r'^\s+[A-Z_]+\("([A-Z0-9-]+)",\s*HttpStatus\.([A-Z_]+)\)', show(f"{JAVA}/common/ErrorCode.java"),
                   flags=re.M)
HTTP = {"UNAUTHORIZED": 401, "FORBIDDEN": 403, "NOT_FOUND": 404, "CONFLICT": 409, "PRECONDITION_FAILED": 412,
        "UNPROCESSABLE_ENTITY": 422, "SERVICE_UNAVAILABLE": 503, "METHOD_NOT_ALLOWED": 405,
        "UNSUPPORTED_MEDIA_TYPE": 415, "PAYLOAD_TOO_LARGE": 413, "INTERNAL_SERVER_ERROR": 500}
CODE = {c: HTTP.get(s, s) for c, s in codes}

# scope policy model
masters = load_scope_module("masters")
policy = load_scope_module("screen_policy")
PERSONAS = masters.PERSONAS
persona_side = Counter(p[2] for p in PERSONAS)
SCREENS_N = len(policy.SCREENS)
FIELDS_N = len(policy.FIELDS)
field_screens = sorted({f[0] for f in policy.FIELDS})

# web apps
ui = files("app/ui/projects")
routes = show("app/ui/projects/studio/src/app/app.routes.ts")
built_block = re.search(r"BUILT_SCREENS[^{]*\{(.*?)\n\};", routes, flags=re.S).group(1)
BUILT_SCREENS = re.findall(r"'(DS-[A-Z]+-\d+)'", built_block)
room_pages = [f for f in ui if f.startswith("app/ui/projects/deal-room/src/app/features/") and f.endswith(".page.ts")]
studio_pages = [f for f in ui if f.startswith("app/ui/projects/studio/src/app/features/") and f.endswith(".page.ts")]
wcui_components = [f for f in ui if f.startswith("app/ui/projects/wc-ui/src/") and f.endswith(".component.ts")]
wccore_areas = sorted({f.split("/")[6] for f in ui if f.startswith("app/ui/projects/wc-core/src/lib/")
                       and f.count("/") > 6})
policy_files = [f for f in ui if "/studio/src/app/policy/" in f and re.search(r"DS-[A-Z]+-\d+\.policy\.ts$", f)]
ui_specs = [f for f in ui if f.endswith(".spec.ts")]
spec_by_proj = Counter(f.split("/")[3] for f in ui_specs)
parity_tools = [Path(f).name for f in files("app/ui/tools/parity")]
all_files = git("ls-tree", "-r", "--name-only", REF).splitlines()
HAS_DOCKER = any(re.search(r"(^|/)Dockerfile|docker-compose", f, flags=re.I) for f in all_files)
HAS_CI = any(re.search(r"\.gitlab-ci|Jenkinsfile|\.github/workflows|azure-pipelines", f) for f in all_files)

# business-date and job facts straight from the code
job = show(f"{JAVA}/jobs/OverdueActionJob.java")
app_yml = show("app/api/src/main/resources/application.yml")
scan_min = re.search(r"(\d+)\s*minutes", show("app/api/README.md"))
SCAN_EVERY = f"every {scan_min.group(1)} minutes" if scan_min else "on a schedule"

for c in contracts:
    if c["missing"]:
        print(f"  {c['name']}: not served by the service: {', '.join(c['missing'])}")
print(f"master {SHA}: {len(pkg_classes)} modules, {len(java_main)} classes, {len(java_tests)} test classes, "
      f"{len(migs)} migrations to V{MAX_V}, {TABLE_N} tables, {len(contracts)} contracts / {OPS_TOTAL} ops, "
      f"{len(codes)} error codes, {SCREENS_N} screens, {FIELDS_N} field rules, {len(PERSONAS)} personas, "
      f"{len(BUILT_SCREENS)} built studio screens, {len(room_pages)} room pages, {len(wcui_components)} wc-ui components, "
      f"{len(ui_specs)} UI specs, docker={HAS_DOCKER}, ci={HAS_CI}")


# ---------------------------------------------------------------- small HTML helpers
def e(s):
    return html.escape(str(s), quote=True)


def m(s):
    """A module, contract, table or command name."""
    return f'<code class="m">{e(s)}</code>'


def card(title, body, tag="", cls="", chip=""):
    t = f'<span class="tag {cls}">{e(tag)}</span>' if tag else ""
    c = f'<div class="chiprow">{chip}</div>' if chip else ""
    return f'<article class="card {cls}"><h3>{title}{t}</h3><p>{body}</p>{c}</article>'


def section(title, lead, inner, cls=""):
    ld = f'<p class="lead">{lead}</p>' if lead else ""
    return f'<section class="sec {cls}"><h2>{e(title)}</h2>{ld}{inner}</section>'


def grid(cards, cols=3):
    return f'<div class="grid g{cols}">{"".join(cards)}</div>'


# ---------------------------------------------------------------- SVG helpers
ICON = {
    "user": '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    "users": '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><circle cx="17" cy="7" r="3"/><path d="M17 13.5c3 0 5 1.8 5 4.5"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    "brief": '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
    "shield": '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    "id": '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17c.5-2 2-3 3.5-3s3 1 3.5 3M15 10h3M15 13h3"/>',
    "db": '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    "spark": '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    "book": '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-4a2 2 0 0 0-2 2"/><path d="M20 4v14h-6"/>',
    "box": '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    "mail": '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    "gate": '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h6"/>',
    "file": '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    "code": '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13 6l-2 12"/>',
    "check": '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    "lock": '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
}


class Svg:
    count = 0

    def __init__(self, w, h, title, desc, cls="dg"):
        Svg.count += 1
        self.mk = f"ah{Svg.count}"  # one marker id per diagram: a marker inside a hidden tab does not render
        self.w, self.h, self.out = w, h, []
        self.head = (f'<svg viewBox="0 0 {w} {h}" class="{cls}" role="img" xmlns="http://www.w3.org/2000/svg" '
                     f'aria-label="{e(title)}"><title>{e(title)}</title><desc>{e(desc)}</desc>'
                     f'<defs><marker id="{self.mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
                     'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ahd"/></marker></defs>')

    def add(self, s):
        self.out.append(s)

    def box(self, x, y, w, h, cls="bx", dashed=False):
        d = ' stroke-dasharray="6 5"' if dashed else ""
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="10" class="{cls}"{d}/>')

    def text(self, x, y, s, cls="t1", anchor="start"):
        self.add(f'<text x="{x}" y="{y}" class="{cls}" text-anchor="{anchor}">{e(s)}</text>')

    def icon(self, name, x, y, size=22, cls="ic"):
        k = size / 24
        self.add(f'<g class="{cls}" transform="translate({x},{y}) scale({k:.3f})">{ICON[name]}</g>')

    def arrow(self, x1, y1, x2, y2, dashed=False, both=False):
        d = ' stroke-dasharray="6 5"' if dashed else ""
        s = f' marker-start="url(#{self.mk})"' if both else ""
        self.add(f'<path d="M{x1},{y1} L{x2},{y2}" class="ar"{d} marker-end="url(#{self.mk})"{s}/>')

    def path(self, d, dashed=False):
        da = ' stroke-dasharray="6 5"' if dashed else ""
        self.add(f'<path d="{d}" class="ar"{da} marker-end="url(#{self.mk})" fill="none"/>')

    def node(self, x, y, w, h, icon, title, sub="", tech="", dashed=False, cls="bx"):
        self.box(x, y, w, h, cls, dashed)
        self.icon(icon, x + 14, y + 14, 22)
        self.text(x + 46, y + 31, title, "t1")
        if sub:
            self.text(x + 14, y + 56, sub, "t2")
        if tech:
            self.text(x + 14, y + h - 14, tech, "t3")

    def render(self):
        return f'<div class="dgwrap">{self.head}{"".join(self.out)}</svg></div>'


# ---------------------------------------------------------------- 1. Overview diagram (12 boxes)
def overview_svg():
    s = Svg(1200, 612, "Deal Studio overview",
            "Two browsers reach two web apps. The studio app calls the service directly today, or its in-browser "
            "stand-in; the deal room app runs on its stand-in. The edge is not built yet. The service holds the "
            "request checks and its modules, and reaches Oracle and five outside systems. Dashed boxes are not "
            "connected yet.")
    # zones
    s.add('<rect x="236" y="40" width="208" height="560" rx="14" class="zone"/>')
    s.text(250, 62, "Web apps", "zt")
    s.add('<rect x="660" y="40" width="300" height="560" rx="14" class="zone"/>')
    s.text(674, 62, "Our service", "zt")
    s.text(992, 62, "What it reaches", "zt")
    # browsers
    s.node(20, 130, 190, 96, "users", "Our people", "Sellers, bid team, approvers", "Company browser")
    s.node(20, 400, 190, 96, "globe", "Bank buying team", "Invited to one room", "Any browser")
    # apps
    s.node(252, 130, 176, 96, "brief", "Studio app", f"{len(BUILT_SCREENS)} screens built", f"Angular {NG}", cls="core")
    s.node(252, 400, 176, 96, "globe", "Deal room app", f"{len(room_pages)} room pages", f"Angular {NG}", cls="core")
    s.arrow(212, 178, 248, 178)
    s.arrow(212, 448, 248, 448)
    # edge
    s.node(470, 230, 160, 170, "gate", "Edge", "TLS and routing,", "Not built yet", dashed=True)
    s.text(484, 74 + 230, "one address per app", "t2")
    s.arrow(430, 160, 672, 160)
    s.text(448, 150, "direct today, or the stand-in", "t3")
    s.path("M430,200 L520,200 L520,226", dashed=True)
    s.path("M430,448 L520,448 L520,404", dashed=True)
    s.text(440, 470, "stand-in today", "t3")
    # service
    s.box(676, 84, 268, 500, "core")
    s.icon("shield", 690, 98, 24, "ic")
    s.text(722, 116, "Deal Studio service", "t1")
    s.text(690, 142, f"Spring Boot {BOOT} · Java {JAVA_V} · one jar", "t3")
    s.arrow(632, 315, 672, 315, dashed=True)
    checks = ["NoStoreFilter", "AuthInterceptor", "AccessService", "FieldPolicyService"]
    for i, c in enumerate(checks):
        y = 160 + i * 34
        s.add(f'<rect x="692" y="{y}" width="236" height="26" rx="6" class="chk"/>')
        s.text(704, y + 18, f"{i + 1}  {c}", "mono")
    s.text(690, 318, "Modules", "t2b")
    mods = [p for p in pkg_classes if p != "health"]
    for i, p in enumerate(mods):
        x = 692 + (i % 2) * 120
        y = 330 + (i // 2) * 32
        s.add(f'<rect x="{x}" y="{y}" width="112" height="24" rx="6" class="mod"/>')
        s.text(x + 56, y + 17, p, "mono", "middle")
    y0 = 330 + ((len(mods) + 1) // 2) * 32 + 12
    s.text(690, y0 + 4, "Being built", "t2b")
    for i, p in enumerate(["admin", "library", "room"]):
        x = 692 + i * 80
        s.add(f'<rect x="{x}" y="{y0 + 14}" width="72" height="24" rx="6" class="mod" stroke-dasharray="4 4"/>')
        s.text(x + 36, y0 + 31, p, "mono", "middle")
    # right column
    right = [("id", "Identity provider", "Demo sign-in today", True),
             ("db", "Oracle 19c", "Schema MICROSITE · Flyway", False),
             ("spark", "AI gateway", "Rules-based reader today", True),
             ("book", "Product knowledge", "Each line's MSOCK", True),
             ("box", "Sandbox platform", "One workspace per room", True),
             ("mail", "Email and SMS", "Outbox rows today", True)]
    for i, (ic, t, sub, dashed) in enumerate(right):
        y = 84 + i * 86
        s.box(992, y, 190, 72, "ext", dashed)
        s.icon(ic, 1004, y + 12, 22)
        s.text(1036, y + 29, t, "t1")
        s.text(1004, y + 55, sub, "t2")
        s.arrow(946, y + 36, 988, y + 36, dashed=dashed)
    return s.render()


# ---------------------------------------------------------------- 4. Field policy pipeline
def policy_svg():
    s = Svg(1200, 330, "Field policy pipeline",
            "screen_policy.py feeds two generators. One writes the web apps' policy files. The other writes a "
            "repeatable migration that fills two Oracle tables, which FieldPolicyService reads to omit hidden fields "
            "and return an access map that the web apps render.")
    s.node(20, 104, 220, 120, "file", "screen_policy.py", f"{SCREENS_N} screens · {FIELDS_N} field rules",
           f"{len(PERSONAS)} personas from masters.py", cls="core")
    cols = [270, 500, 730, 960]
    w = 210
    # upper lane: web apps
    s.text(270, 24, "To the web apps", "t2b")
    s.node(cols[0], 36, w, 86, "code", "policy:gen", "gen-deal-studio-policy.py", "npm run policy:gen")
    s.node(cols[1], 36, w, 86, "file", "Policy files", f"policy.generated.ts + {len(policy_files)} screens", "Built into each app")
    s.node(cols[3], 36, w, 86, "brief", "Studio and deal room", "Menus, screens, field modes", "Renders what it is told")
    # lower lane: the database
    s.text(270, 196, "To the database and the service", "t2b")
    s.node(cols[0], 208, w, 86, "code", "generate_seed.py", "app/db/tools", "python generate_seed.py")
    s.node(cols[1], 208, w, 86, "file", "R__screen_policy.sql", "Repeatable migration", "Flyway reapplies on change")
    s.node(cols[2], 208, w, 86, "db", "Two policy tables", "DS_CFG_SCREEN_ACCESS", "DS_CFG_FIELD_POLICY")
    s.node(cols[3], 208, w, 86, "shield", "FieldPolicyService", "Omits hidden, refuses writes", "Edit, read or hidden", cls="core")
    for lane_y in (79, 251):
        s.path(f"M242,164 L256,164 L256,{lane_y} L{cols[0] - 4},{lane_y}")
    s.arrow(cols[0] + w + 2, 79, cols[1] - 4, 79)
    s.arrow(cols[1] + w + 2, 79, cols[3] - 4, 79)
    for a, b in ((0, 1), (1, 2), (2, 3)):
        s.arrow(cols[a] + w + 2, 251, cols[b] - 4, 251)
    s.arrow(cols[3] + 105, 206, cols[3] + 105, 126)
    s.text(cols[3] + 114, 170, "access map in", "t3")
    s.text(cols[3] + 114, 186, "every answer", "t3")
    return s.render()


# ---------------------------------------------------------------- 7. Parallel build rules
def parallel_svg():
    s = Svg(1200, 300, "How we build in parallel",
            "Several agents each own one area. They meet only at four shared seams, take turns on heavy commands "
            "through a two-slot lock, and never commit: the coordinator commits by path and applies Oracle "
            "migrations in number order.")
    agents = ["Area A", "Area B", "Area C", "Area D"]
    for i, a in enumerate(agents):
        y = 20 + i * 68
        s.box(20, y, 190, 56)
        s.icon("user", 34, y + 16, 22)
        s.text(66, y + 26, a, "t1")
        s.text(66, y + 45, "own folders only", "t2")
        s.path(f"M212,{y + 28} L250,{y + 28} L250,150 L282,150" if i < 2 else f"M212,{y + 28} L250,{y + 28} L250,150 L282,150")
    seams = [("One line", "in the route map"), ("Own text", "bundle per area"), ("Own numbers", "for migrations"),
             ("Own block", "in FIELDS")]
    s.box(286, 20, 300, 260, "core")
    s.text(302, 46, "Shared seams", "t1")
    for i, (a, b) in enumerate(seams):
        y = 64 + i * 52
        s.add(f'<rect x="302" y="{y}" width="268" height="42" rx="6" class="chk"/>')
        s.text(316, y + 18, a, "t2b")
        s.text(316, y + 34, b, "t2")
    s.arrow(588, 150, 640, 150)
    s.box(644, 70, 240, 160, "bx")
    s.icon("lock", 660, 86, 22)
    s.text(692, 103, "Heavy-step lock", "t1")
    s.text(660, 134, "Two slots, one step each", "t2")
    s.text(660, 156, "Builds, tests, servers,", "t2")
    s.text(660, 176, "Playwright. Stale after 30 min", "t2")
    s.text(660, 214, "-Xmx768m · H2 only", "t3")
    s.arrow(886, 150, 938, 150)
    s.box(942, 70, 240, 160, "ext")
    s.icon("shield", 958, 86, 22)
    s.text(990, 103, "Coordinator", "t1")
    s.text(958, 134, "Commits each area by path", "t2")
    s.text(958, 156, "Applies Oracle migrations", "t2")
    s.text(958, 176, "in number order", "t2")
    s.text(958, 214, "Agents never commit", "t3")
    return s.render()


# ---------------------------------------------------------------- 5. Stand-in and parity (a fork, not a chain)
def standin_svg():
    s = Svg(1200, 236, "Stand-in and parity",
            "A screen calls a wc-api client. The call goes either to the in-browser stand-in or to the live service, "
            "both built to the same contract. The parity script sends one scripted run of calls to both and compares "
            "status and body call by call.")
    s.node(20, 70, 230, 96, "brief", "Screen", "Calls a wc-api client method", "Same code either way", cls="core")
    s.node(390, 10, 300, 92, "code", "Stand-in, in the browser", "Answers from the contract's data", "mockDomains decide")
    s.node(390, 134, 300, 92, "shield", "Deal Studio service", "The same calls, live", "start:studio:live")
    s.node(880, 70, 300, 96, "check", "Parity run", "One scripted run to both sides",
           "npm run parity:live", cls="ext")
    s.path("M252,104 L320,104 L320,56 L386,56")
    s.path("M252,132 L320,132 L320,180 L386,180")
    s.path("M692,56 L780,56 L780,104 L876,104")
    s.path("M692,180 L780,180 L780,132 L876,132")
    s.text(790, 92, "status and body", "t3")
    return s.render()


# ---------------------------------------------------------------- operations per contract (bar chart)
def ops_chart():
    rows = sorted([c for c in contracts if c["ops"]], key=lambda c: -c["ops"])
    mx = max(c["ops"] for c in rows)
    bars = []
    for c in rows:
        pct = c["ops"] / mx * 100
        bars.append(f'<div class="bar" title="{e(c["name"])}.yaml: {c["ops"]} operations">'
                    f'<span class="bl">{e(c["name"])}</span><span class="bt"><i style="width:{pct:.1f}%"></i></span>'
                    f'<span class="bv num">{c["ops"]}</span></div>')
    return (f'<figure class="chart"><figcaption>Operations per contract, from the yaml files '
            f'({OPS_TOTAL} in all)</figcaption>{"".join(bars)}</figure>')


# ---------------------------------------------------------------- tab content
def tab_overview():
    stack = [
        ("Web apps", [f"Angular {NG}, standalone, zoneless, signals", "Transloco text bundles · Lucide icons",
                      f"Highcharts {HC} for charts"]),
        ("Service", [f"Spring Boot {BOOT} · Java {JAVA_V} · Maven", "JdbcClient DAOs, SQL beside the code",
                     "Apache POI and PDFBox for documents" if POI and PDFBOX else "Document readers"]),
        ("Data", ["Oracle 19c, schema MICROSITE", "Flyway: common, oracle, h2, demo",
                  "H2 in Oracle mode for tests and local runs"]),
        ("Build and verify", ["Maven tests · Vitest specs", "Contract check and stand-in parity",
                              "Playwright renders on screen"]),
    ]
    band = "".join(f'<div class="stk"><h3>{e(t)}</h3><ul>{"".join(f"<li>{e(r)}</li>" for r in rows)}</ul></div>'
                   for t, rows in stack)
    principles = [
        ("One service, module seams", "One deployable for the pilot. Each module is a package we can split out later."),
        ("Contract first", "Screens are built on the yaml contracts and an in-browser stand-in, then the service."),
        ("The server decides", "Hidden fields never leave the service. The UI renders the access map it gets."),
        ("Policy is data", "Personas, screens and fields come from one scope file, generated both ways."),
        ("Seams for what we lack", "Identity, the AI reader and messaging sit behind interfaces with safe defaults."),
        ("One transaction per change", "The record, its audit entry and its outbox events commit together."),
    ]
    stats = "".join(f'<div class="stat"><span class="v num">{e(v)}</span><span class="l">{e(l)}</span></div>'
                    for v, l in STATS)
    return (section("The system on one picture",
                    "Solid boxes are in the code today. Dashed boxes are planned or stand-ins.",
                    overview_svg() + legend())
            + section("In numbers", "Counted from the committed code.", f'<div class="stats">{stats}</div>')
            + section("The stack", "", f'<div class="stack">{band}</div>')
            + section("What shapes it", "", grid([card(e(a), e(b)) for a, b in principles], 3)))


def legend():
    return ('<div class="legend"><span><i class="lg core"></i>Ours, in the code</span>'
            '<span><i class="lg ext"></i>Outside system</span><span><i class="lg dash"></i>Planned or stand-in</span></div>')


MOD_TEXT = {
    "iam": ("Who is calling, what they hold.", "AuthProvider, AccessService"),
    "config": ("Field policy, lists, settings.", "FieldPolicyService"),
    "bid": ("Bids, lines, line actions.", "ApprovalRule, four eyes"),
    "bidsetup": ("Set-up, RFP import, scale map.", "RfpImportService"),
    "submission": ("Check, final sign-off, export.", "ResponseWorkbook"),
    "meeting": ("Minutes, decisions, actions.", "MinutesReader"),
    "audit": ("Insert-only audit trail.", "AuditService"),
    "jobs": (f"Outbox, queue, overdue scan.", "OverdueActionJob"),
    "common": ("Problems, errors, headers.", "ProblemHandler, NoStoreFilter"),
    "health": ("Live and ready probes.", "HealthController"),
}


def tab_apps():
    layers = (
        '<div class="layers">'
        f'<div class="ly"><span class="lyl">Apps</span><div class="lyb">'
        f'<div class="lbx core"><b>studio</b><span>{len(BUILT_SCREENS)} screens built of {SCREENS_N}</span></div>'
        f'<div class="lbx core"><b>deal-room</b><span>{len(room_pages)} room pages</span></div></div></div>'
        f'<div class="ly"><span class="lyl">Libraries</span><div class="lyb">'
        f'<div class="lbx"><b>wc-ui</b><span>{len(wcui_components)} components</span></div>'
        f'<div class="lbx"><b>wc-core</b><span>{len(wccore_areas)} areas: auth, http, i18n, policy</span></div>'
        f'<div class="lbx"><b>wc-api</b><span>Clients and the stand-in</span></div></div></div>'
        f'<div class="ly"><span class="lyl">Contracts</span><div class="lyb">'
        f'<div class="lbx wide"><b>{len(contracts)} yaml files</b><span>{OPS_TOTAL} operations, one source for both sides</span></div></div></div>'
        f'<div class="ly"><span class="lyl">Service</span><div class="lyb">'
        f'<div class="lbx wide core"><b>{len(pkg_classes)} modules</b><span>{len(java_main)} classes, package com.intellect.dealstudio</span></div></div></div>'
        '</div>')
    apps = [
        card(m("studio"), f"Our people's app; menus follow the persona policy.<br>"
                          f"{len(BUILT_SCREENS)} screens built, the rest are placeholders.", "Angular", "core"),
        card(m("deal-room"), "The buying team's app, in the bank's brand.<br>"
                             "On the stand-in until the room service lands.", "Stand-in today", "warn"),
        card(m("wc-ui"), f"Shared Symphony components.<br>{len(wcui_components)} components: tables, forms, shell."),
        card(m("wc-core"), "Auth, interceptors, text, policy, session.<br>Problem bodies become typed errors."),
        card(m("wc-api"), "One client method per contract operation.<br>Holds the in-browser stand-in engine."),
    ]
    mods = [card(m(p), f"{e(MOD_TEXT.get(p, ('', ''))[0])}<br><span class=\"cls\">{e(MOD_TEXT.get(p, ('', ''))[1])}</span>",
                 f"{pkg_classes[p]} class{'es' if pkg_classes[p] != 1 else ''}") for p in pkg_classes]
    mods.append(card("Being built", f"{m('admin')} people, grants, lists, product lines; {m('library')}; "
                                    f"the room service with invites.", "In progress", "warn"))
    mods.append(card("Reserved packages", " ".join(m(r) for r in reserved) + "<br>Empty seams for later slices."))
    return (section("How the pieces stack", "Both apps sit on three shared libraries and one set of contracts.",
                    layers)
            + section("Web apps and libraries", "", grid(apps, 3))
            + section("The service's modules", "One jar. Each module is controller, service, dao.", grid(mods, 4)))


def tab_data():
    tiles = []
    for a, note, ts in area_tables:
        chips = "".join(f'<code class="m sm">{e(t)}</code>' for t in ts)
        big = " tall" if len(ts) == max(len(x[2]) for x in area_tables) else ""
        tiles.append(f'<article class="area{big}"><div class="ah"><span class="n num">{len(ts)}</span>'
                     f'<h3>{e(a)}</h3></div><p>{e(note)}</p><div class="chiprow">{chips}</div></article>')
    flow = (
        '<ol class="flow">'
        f'<li><b>Scope data</b><span>screen_policy.py, masters.py</span></li>'
        f'<li><b>generate_seed.py</b><span>Writes seeds and the policy migration</span></li>'
        f'<li><b>{len(migs)} migration files</b><span>{" · ".join(f"{k} {v}" for k, v in sorted(mig_loc.items()))}</span></li>'
        f'<li><b>Flyway</b><span>Same history on H2 and Oracle</span></li>'
        f'<li><b>Oracle MICROSITE</b><span>Pilot schema at V{PILOT_APPLIED}</span></li></ol>')
    rules = [
        card("Versioned, then repeatable", f"V1 to V{MAX_V}, never edited once applied. "
                                           f"{m('R__screen_policy.sql')} is rewritten and reapplied on change."),
        card("Numbering", "Every new migration goes above the highest applied one. "
                          "Flyway refuses a lower number."),
        card("Audit is insert-only", f"An Oracle trigger refuses update and delete on {m('DS_AUD_EVENT')}. "
                                     "H2 has a twin trigger for tests."),
        card("Demo data path", f"The {m('demo')} folder holds the demo bid, people and meetings. "
                               "Drop that location where real bids live."),
        card("Types", "Identity columns, TIMESTAMP for moments, NUMBER(20,4) for money. "
                      f"Names are {m('DS_<MODULE>_*')}."),
        card("One schema, checked", f"Flyway and every pooled connection are pinned to MICROSITE. "
                                    f"{m('OracleCheck.java')} gives read-only evidence."),
    ]
    return (section(f"The schema by area: {TABLE_N} tables", "Counted from the CREATE TABLE statements in the "
                    "committed migrations.", f'<div class="areas">{"".join(tiles)}</div>')
            + section("How migrations and seeds flow", f"{len(migs)} files, numbered up to V{MAX_V}. The numbers jump on "
                      "purpose: the demo bid took V100, so every later migration sits above it.", flow)
            + section("Rules the schema keeps", "", grid(rules, 3)))


def code_chips(*cs):
    return "".join(f'<code class="m sm err">{e(c)} {CODE.get(c, "")}</code>' for c in cs if c in CODE)


def tab_security():
    steps = [
        ("No browser copy", "Every API answer carries no-store and Vary: Authorization.", ()),
        ("Sign-in", "The bearer token is checked through the AuthProvider seam.",
         ("AUTH-REQUIRED", "AUTH-INVALID", "AUTH-NOT-CONFIGURED")),
        ("Three access checks", "A grant with the permission, the record inside its scope, the person on the deal team.",
         ("ACCESS-NO-PERMISSION", "ACCESS-OUT-OF-SCOPE", "ACCESS-NOT-ON-TEAM")),
        ("Screen access", "One of the person's roles on the record must be listed for the screen.",
         ("ACCESS-SCREEN",)),
        ("Field policy", "Each field resolves to edit, read or hidden. Refusals are audited.",
         ("FIELD-READ-ONLY", "FIELD-HIDDEN")),
        ("The rule and the version", "ApprovalRule with four eyes, and If-Match on every change.",
         ("LINE-FOUR-EYES", "LINE-STATE", "VERSION-STALE")),
    ]
    owner = ["NoStoreFilter", "AuthInterceptor", "AccessService", "FieldPolicyService", "FieldPolicyService",
             "ApprovalRule"]
    st = "".join(f'<li><b>{e(a)} {m(o)}</b><span>{e(b)}</span><div class="chiprow">{code_chips(*c)}</div></li>'
                 for (a, b, c), o in zip(steps, owner))
    model = grid([
        card("Persona", f"{len(PERSONAS)} personas: {persona_side.get('Studio', 0)} of ours, "
                        f"{sum(persona_side.get(k, 0) for k in ('Prospect', 'Client', 'Partner'))} for banks and "
                        f"partners, {persona_side.get('System', 0)} for the system."),
        card("Role", f"A set of permissions, kept as data in {m('DS_IAM_ROLE_PERMISSION')}."),
        card("Grant at a scope", "Business unit, product line, region or type. A role means nothing without one."),
    ], 3)
    controls = [
        card("Hidden means absent", "The server leaves hidden fields out of the body and returns an access map. "
                                    "The UI never filters."),
        card("Four eyes", "Nobody signs off a line they own or wrote. It routes to another reviewer, then the "
                          "final approver."),
        card("Not found, not forbidden", "A meeting someone may not see answers 404, so its existence stays hidden."),
        card("Sign-in and secrets", f"Demo tokens are HMAC-signed; {m('OidcAuthProvider')} refuses all until wired. "
                                    "Secrets live only in a local file or the environment."),
    ]
    open_items = [
        card("Least-privilege runtime login", "The service still uses the migration owner. DBAs to issue a login "
                                              "limited to our tables.", "Open", "err"),
        card("Real identity provider", "Company SSO and app registration from corporate IT. Demo sign-in until "
                                       "then.", "Open", "err"),
        card("Shared database password", "The shared password needs changing before anything is deployed.",
             "Open", "err"),
    ]
    all_codes = "".join(f'<code class="m sm">{e(c)} {s}</code>' for c, s in CODE.items())
    return (section("Who can do what", "A person acts through roles, each granted at a scope.", model)
            + section("Field policy: one source, two consumers", "The UI and the database read the same generated "
                      "policy. The service is the one that enforces it.", policy_svg())
            + section("Every request, in order", "Each step refuses with an RFC 9457 problem and a code.",
                      f'<ol class="steps">{st}</ol>'
                      f'<details class="more"><summary>All {len(CODE)} error codes</summary>'
                      f'<div class="chiprow">{all_codes}</div></details>')
            + section("Controls", "", grid(controls, 4))
            + section("Open security items", "None of these is deployed around: nothing ships until they close.",
                      grid(open_items, 3)))


def tab_apis():
    rows = []
    for c in sorted(contracts, key=lambda c: c["name"]):
        if c["name"] == "_common":
            serve = "Shared schemas and headers"
        elif c["live"]:
            serve = '<span class="tag ok">Service</span>'
        elif c["partly"]:
            serve = '<span class="tag warn">Service, in part</span>'
        else:
            serve = '<span class="tag warn">Stand-in only</span>'
        rows.append(f'<tr><td>{m(c["name"] + ".yaml")}</td><td>{e(c["title"])}</td>'
                    f'<td>{serve}</td></tr>')
    table = ('<div class="tw"><table class="t"><thead><tr><th>Contract</th><th>Covers</th>'
             f'<th>Served by</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>')
    idem = ("The service reads it too." if IDEM_IN_SERVICE else
            f"Declared in {m('_common.yaml')} and used by {', '.join(m(x) for x in IDEM_CONTRACTS) or 'no contract'}; "
            "the stand-in honours it, the service does not read it yet.")
    conv = [
        card("REST under /api/ds/v1", "GET to read, PUT to edit, POST .../actions/&lt;verb&gt; to change state."),
        card("RFC 9457 problems", "Real HTTP statuses, a problem body and errors[] with code and field."),
        card("ETag and If-Match", f"ETag is the version. A stale If-Match is {m('412 VERSION-STALE')}."),
        card("Idempotency-Key", idem),
    ]
    return (section("Contracts", "Each yaml file is the agreement both sides build to.", ops_chart() + table)
            + section("Conventions", "", grid(conv, 4))
            + section("Stand-in and parity", "Screens run before the service exists. Once it does, one scripted run "
                      "of calls goes to both and every difference fails the run. Clock fields and ids are left out.",
                      standin_svg() + '<div class="gap"></div>' + grid([
                          card(m("compare-standin-live.mjs"), "Bids, line actions, four eyes, meetings, minutes."),
                          card(m("bid-setup-calls.mjs"), "Bid set-up, RFP import, scale mapping."),
                          card(m("submission-calls.mjs"), "Submission check and final sign-off."),
                          card(m("npm run contracts:check"), "Checks the clients against the yaml files."),
                      ], 4)))


def tab_integrations():
    rows = [
        ("book", "Product knowledge (MSOCK)", "Not wired. The fit matcher starts as a library lookup with Oracle Text.",
         "Each line's MSOCK release files, read only, through a knowledge adapter."),
        ("spark", "AI gateway", f"{m('RulesMinutesReader')} behind {m('MinutesReader')}. Drafting is a library lookup.",
         "The AI reader and drafting through Purple Fabric, behind the same interfaces."),
        ("box", "Sandbox platform", f"Reserved package {m('sandbox')}. Nothing called yet.",
         "One workspace per room on each line's sandbox, with data packs."),
        ("id", "Identity", f"{m('DemoAuthProvider')}: signed demo tokens for demo people only.",
         f"Company SSO through {m('OidcAuthProvider')}, same seam, no service change."),
        ("mail", "Email and SMS", "Events land in DS_JOB_OUTBOX in the same transaction. No relay yet.",
         "A relay delivers outbox rows to the company service. A test mailbox meanwhile."),
    ]
    body = "".join(
        f'<div class="irow"><div class="iname"><svg viewBox="0 0 24 24" class="ico" aria-hidden="true">{ICON[ic]}</svg>'
        f'<b>{e(n)}</b></div><div class="inow"><span class="lab">Today</span>{a}</div>'
        f'<div class="iarr" aria-hidden="true"></div><div class="ilater"><span class="lab">Replaced by</span>{b}</div></div>'
        for ic, n, a, b in rows)
    return section("Each integration: what we do today, what replaces it",
                   "Every outside system sits behind a seam, so the replacement changes configuration, not callers.",
                   f'<div class="ints">{body}</div>')


def tab_build():
    tree = [
        ("app/api", f"The service: {len(java_main)} classes, {len(java_tests)} test classes"),
        ("app/db/migration", f"{len(migs)} Flyway files in common, oracle, h2, demo"),
        ("app/db/tools", "generate_seed.py, OracleCheck.java, sample RFP maker"),
        ("app/ui/projects", "studio, deal-room, wc-ui, wc-core, wc-api"),
        ("app/ui/tools", "Generators, contract check, parity scripts"),
        ("scope/data", "Personas, screens, fields, events: the source of policy"),
        ("docs", "This page and its builder"),
    ]
    tr = "".join(f'<li><code class="m">{e(a)}</code><span>{e(b)}</span></li>' for a, b in tree)
    run = [
        card("Service, local", f"{m('mvn spring-boot:run')}<br>H2 in Oracle mode, migrated and loaded with the demo bid."),
        card("Service, Oracle", f"{m('--spring.profiles.active=oracle')}<br>Connection from environment or the "
                                "local secrets file."),
        card("Studio", f"{m('npm run start:studio')}<br>{m('start:studio:live')} sends calls to a running service."),
        card("Deal room", f"{m('npm run start:room')}<br>On the stand-in."),
        card("Business date", f"{m('--dealstudio.business-date=2027-01-11')}<br>Overdue is judged on it, not the clock."),
        card("Policy and seeds", f"{m('npm run policy:gen')}<br>then {m('python app/db/tools/generate_seed.py')}."),
    ]
    tests = [
        card(m("mvn test"), f"{len(java_tests)} test classes on H2: "
                            f"{', '.join(sorted(test_by_pkg))}.", f"{len(java_tests)}"),
        card(m("npm run test:studio"), f"Vitest specs for the studio app.", f"{spec_by_proj.get('studio', 0)}"),
        card(m("npm run test:room"), "Vitest specs for the deal room app.", f"{spec_by_proj.get('deal-room', 0)}"),
        card("Library specs", f"wc-ui {spec_by_proj.get('wc-ui', 0)}, wc-core {spec_by_proj.get('wc-core', 0)}, "
                              f"wc-api {spec_by_proj.get('wc-api', 0)}.",
             f"{sum(spec_by_proj.get(p, 0) for p in ('wc-ui', 'wc-core', 'wc-api'))}"),
    ]
    missing = [
        card("Container images", "No Dockerfile yet." if not HAS_DOCKER else "Present.", "Missing" if not HAS_DOCKER else "", "warn"),
        card("CI pipeline", "No pipeline file yet. Tests run by hand under the lock." if not HAS_CI else "Present.",
             "Missing" if not HAS_CI else "", "warn"),
        card("Release", "No versioned release or hosting account. Local only for now.", "Missing", "warn"),
    ]
    open_tech = [
        card("Outbox relay", "Events are written, nothing delivers them yet."),
        card("Idempotency-Key", "In the contract and the stand-in, not read by the service." if not IDEM_IN_SERVICE
             else "Read by the service."),
        card("Spring Security", "A plain interceptor today. Revisit when OIDC is wired."),
        card("Minutes amend", "Confirmed minutes cannot be replaced yet. An amend flow is a later piece."),
        card("Bid numbering", "References are given at creation. No numbering scheme yet."),
        card("Document import", "RFP import reads spreadsheets. Word and PDF RFPs come later."),
    ]
    return (section("How we build in parallel", "Several agents build at once. Four rules keep them apart.",
                    parallel_svg())
            + section("Repo layout", "", f'<ul class="tree">{tr}</ul>')
            + section("Run it locally", "", grid(run, 3))
            + section("Tests and how they run", "Counts are test files in the committed code. Every slice also "
                      "ends on screen, at 1440 and 390 px, light and dark.", grid(tests, 4))
            + section("What is still missing", "Packaging first, then the open technical items.",
                      grid(missing + open_tech, 3)))


TABS = [("overview", "Overview", tab_overview), ("apps", "Applications", tab_apps), ("data", "Data", tab_data),
        ("security", "Access and security", tab_security), ("apis", "APIs", tab_apis),
        ("integrations", "Integrations", tab_integrations), ("build", "Build, test and run", tab_build)]

STATS = [(len(pkg_classes), "service modules"), (TABLE_N, "tables"), (f"V{MAX_V}", "latest migration"),
         (OPS_TOTAL, "contract operations"), (len(BUILT_SCREENS), "studio screens built"),
         (len(java_tests) + len(ui_specs), "test files")]

# ---------------------------------------------------------------- CSS
CSS = """
:root{
--forest-950:#0C2214;--forest-900:#12341D;--forest-800:#1A4228;--forest-700:#21552F;--forest-600:#2A6E3F;--forest-500:#4D8C62;--forest-400:#72A880;--forest-200:#C4D9CB;--forest-100:#E2EEE5;--forest-50:#F2F8F4;
--aurum-900:#543912;--aurum-700:#946924;--aurum-600:#AE7F2E;--aurum-500:#C99636;--aurum-400:#DFBA65;--aurum-300:#F3D99D;--aurum-100:#FCF3E3;--aurum-50:#FFFBF4;
--slate-950:#061E29;--slate-800:#384B54;--slate-700:#516269;--slate-600:#6A787F;--slate-400:#A2ABAF;--slate-200:#D3D8D9;--slate-100:#E3E6E8;--slate-50:#EEF0F1;--slate-25:#F7F7F8;
--bg:var(--slate-50);--container:#fff;--raised:var(--slate-25);--heading:var(--slate-950);--subheading:var(--slate-800);
--body:var(--slate-950);--body-soft:var(--slate-700);--divider:var(--slate-100);--border:var(--slate-200);
--link:var(--aurum-700);--focus:var(--aurum-700);--tab-sel:var(--aurum-700);
--header-from:var(--forest-700);--header-to:var(--forest-900);
--brand:var(--forest-700);--brand-soft:var(--forest-50);--brand-line:var(--forest-200);
--ok:#2D7230;--ok-bg:#E9F3EA;--warn:#945D00;--warn-bg:#FFF4E0;--err:#A92626;--err-bg:#FBEAEA;--info:#01527D;--info-bg:#E6F2F9;
--bar:#2A6E3F;--ink:var(--slate-950);
--shadow:0 1px 2px rgba(6,30,41,.06),0 4px 14px rgba(6,30,41,.06);
--font:'Lato','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;
--mono:ui-monospace,'Cascadia Mono','Consolas','SFMono-Regular',Menlo,monospace;
--r:8px;--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;
color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#08130C;--container:#0F1D14;--raised:#14261A;--heading:#EEF0F1;--subheading:#D3D8D9;--body:#E3E6E8;--body-soft:#BAC1C4;--divider:#1E3326;--border:#2A4232;--link:var(--aurum-400);--focus:var(--aurum-400);--tab-sel:var(--aurum-400);--header-from:var(--forest-800);--header-to:var(--forest-900);--brand:var(--forest-400);--brand-soft:rgba(114,168,128,.12);--brand-line:#2F5A3B;--ok:#88BB8A;--ok-bg:rgba(136,187,138,.12);--warn:#FFC666;--warn-bg:rgba(255,198,102,.12);--err:#E58282;--err-bg:rgba(229,130,130,.12);--info:#67B8E3;--info-bg:rgba(103,184,227,.12);--bar:#5FAE78;--ink:#D3D8D9;--shadow:0 1px 2px rgba(0,0,0,.4),0 6px 20px rgba(0,0,0,.35);color-scheme:dark}}
:root[data-theme="dark"]{--bg:#08130C;--container:#0F1D14;--raised:#14261A;--heading:#EEF0F1;--subheading:#D3D8D9;--body:#E3E6E8;--body-soft:#BAC1C4;--divider:#1E3326;--border:#2A4232;--link:var(--aurum-400);--focus:var(--aurum-400);--tab-sel:var(--aurum-400);--header-from:var(--forest-800);--header-to:var(--forest-900);--brand:var(--forest-400);--brand-soft:rgba(114,168,128,.12);--brand-line:#2F5A3B;--ok:#88BB8A;--ok-bg:rgba(136,187,138,.12);--warn:#FFC666;--warn-bg:rgba(255,198,102,.12);--err:#E58282;--err-bg:rgba(229,130,130,.12);--info:#67B8E3;--info-bg:rgba(103,184,227,.12);--bar:#5FAE78;--ink:#D3D8D9;--shadow:0 1px 2px rgba(0,0,0,.4),0 6px 20px rgba(0,0,0,.35);color-scheme:dark}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--body);font:400 14px/22px var(--font);-webkit-font-smoothing:antialiased}
h1,h2,h3{color:var(--heading);margin:0;text-wrap:balance}
:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.num{font-variant-numeric:tabular-nums}
.hdr{background:linear-gradient(180deg,var(--header-from),var(--header-to));color:#fff;height:56px;display:flex;align-items:center;gap:var(--s4);padding:0 var(--s5);position:sticky;top:0;z-index:30}
.brand{font:900 18px/1 var(--font);white-space:nowrap}.brand b{color:var(--aurum-400);font-weight:900;margin-right:6px}
.hdr .sp{flex:1}
.theme{background:none;border:1px solid rgba(255,255,255,.45);color:#fff;border-radius:var(--r);font:700 13px/1 var(--font);padding:9px 12px;cursor:pointer;min-height:36px}
.theme:hover{background:rgba(255,255,255,.1)}
.wrap{max-width:1280px;margin:0 auto;padding:var(--s6) var(--s5) 64px}
.kick{font:700 13px/18px var(--font);color:var(--link);letter-spacing:.06em;text-transform:uppercase}
h1{font:900 30px/38px var(--font);margin-top:var(--s1)}
.sub{color:var(--body-soft);margin:var(--s2) 0 0;font-size:16px;line-height:24px;max-width:78ch}
.stats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:var(--s3)}
.stat{background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s3) var(--s4);box-shadow:var(--shadow)}
.stat .v{display:block;font:900 28px/34px var(--font);color:var(--heading)}
.stat .l{display:block;font-size:13px;line-height:18px;color:var(--body-soft)}
.tabs{display:flex;gap:2px;margin-top:var(--s5);position:sticky;top:56px;background:var(--bg);z-index:20;border-bottom:1px solid var(--border);overflow-x:auto;scrollbar-width:thin}
.tabs button{background:none;border:0;border-bottom:3px solid transparent;color:var(--body-soft);font:700 14px/20px var(--font);padding:14px 16px 11px;cursor:pointer;white-space:nowrap;min-height:44px}
.tabs button:hover{color:var(--heading);background:var(--raised)}
.tabs button[aria-selected=true]{color:var(--heading);border-bottom-color:var(--tab-sel)}
.panel{padding-top:var(--s5)}.panel[hidden]{display:none}
.sec{margin-top:var(--s6)}.sec:first-child{margin-top:0}
.sec>h2{font:700 20px/28px var(--font)}
.lead{color:var(--body-soft);margin:var(--s1) 0 var(--s4);max-width:80ch}
.sec>h2+*:not(.lead){margin-top:var(--s4)}
.grid{display:grid;gap:var(--s3)}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}
.card{background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s4);box-shadow:var(--shadow);min-width:0}
.card h3{font:700 15px/22px var(--font);display:flex;align-items:center;gap:var(--s2);flex-wrap:wrap}
.card p{margin:var(--s1) 0 0;color:var(--body-soft)}
.card.core{border-top:3px solid var(--brand)}
.card.err{border-color:var(--err)}
.card.warn{border-color:var(--warn)}
.tag{display:inline-block;font:700 12px/18px var(--font);padding:1px 8px;border-radius:10px;background:var(--brand-soft);color:var(--brand);margin-left:auto;white-space:nowrap}
.tag.warn{background:var(--warn-bg);color:var(--warn)}.tag.err{background:var(--err-bg);color:var(--err)}.tag.ok{background:var(--ok-bg);color:var(--ok)}
td .tag{margin-left:0}
code.m{font:600 13px/20px var(--mono);color:var(--heading);background:var(--raised);border:1px solid var(--divider);border-radius:5px;padding:0 5px;overflow-wrap:anywhere}
code.m.sm{font-size:12px;line-height:18px}
code.m.err{color:var(--err);background:var(--err-bg);border-color:transparent}
.card h3 code.m{font-size:14px}
.chiprow{display:flex;flex-wrap:wrap;gap:6px;margin-top:var(--s2)}
.dgwrap{background:var(--container);border:1px solid var(--divider);border-radius:12px;padding:var(--s3);box-shadow:var(--shadow);overflow-x:auto}
svg.dg{display:block;width:100%;min-width:860px;height:auto;font-family:var(--font)}
.dg .bx{fill:var(--container);stroke:var(--slate-400);stroke-width:1.4}
.dg .core{fill:var(--brand-soft);stroke:var(--brand);stroke-width:1.8}
.dg .ext{fill:var(--info-bg);stroke:var(--info);stroke-width:1.4}
.dg .zone{fill:none;stroke:var(--brand-line);stroke-width:1.4}
.dg .chk{fill:var(--container);stroke:var(--brand-line);stroke-width:1}
.dg .mod{fill:var(--container);stroke:var(--brand);stroke-width:1.2}
.dg .ar{stroke:var(--ink);stroke-width:1.8;fill:none}
.dg .ahd{fill:var(--ink)}
.dg .ic{fill:none;stroke:var(--brand);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.dg .t1{fill:var(--heading);font:700 15px var(--font)}
.dg .t2{fill:var(--body-soft);font:400 13px var(--font)}
.dg .t2b{fill:var(--subheading);font:700 13px var(--font)}
.dg .t3{fill:var(--info);font:700 12px var(--font)}
.dg .zt{fill:var(--subheading);font:700 12px var(--font);letter-spacing:.06em;text-transform:uppercase}
.dg .mono{fill:var(--heading);font:600 12.5px var(--mono)}
.legend{display:flex;flex-wrap:wrap;gap:var(--s4);color:var(--body-soft);font-size:13px;margin-top:var(--s3)}
.legend span{display:inline-flex;align-items:center;gap:6px}
.lg{width:18px;height:12px;border-radius:3px;display:inline-block}
.lg.core{background:var(--brand-soft);border:1.5px solid var(--brand)}.lg.ext{background:var(--info-bg);border:1.5px solid var(--info)}.lg.dash{border:1.5px dashed var(--slate-600)}
.stack{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0;background:var(--container);border:1px solid var(--divider);border-radius:var(--r);box-shadow:var(--shadow);overflow:hidden}
.stk{padding:var(--s4);border-left:1px solid var(--divider);min-width:0}.stk:first-child{border-left:0}
.stk h3{font:700 13px/18px var(--font);color:var(--brand);text-transform:uppercase;letter-spacing:.06em}
.stk ul{margin:var(--s2) 0 0;padding:0;list-style:none}.stk li{padding:3px 0;color:var(--body)}
.layers{display:grid;gap:var(--s2)}
.ly{display:grid;grid-template-columns:110px minmax(0,1fr);gap:var(--s3);align-items:stretch}
.lyl{font:700 12px/16px var(--font);color:var(--subheading);text-transform:uppercase;letter-spacing:.06em;align-self:center}
.lyb{display:flex;gap:var(--s2);flex-wrap:wrap}
.lbx{flex:1 1 180px;background:var(--container);border:1px solid var(--border);border-radius:var(--r);padding:var(--s2) var(--s3);min-width:0}
.lbx.core{background:var(--brand-soft);border-color:var(--brand)}
.lbx b{display:block;font:700 14px/20px var(--mono);color:var(--heading)}.lbx span{display:block;color:var(--body-soft);font-size:13px;line-height:18px}
.areas{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s3);align-items:start}
.cls{font:600 12px/18px var(--mono);color:var(--brand)}
.gap{height:var(--s4)}
.area.tall{grid-row:span 2}
.area{background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s4);box-shadow:var(--shadow);min-width:0}
.ah{display:flex;align-items:baseline;gap:var(--s2)}
.ah .n{font:900 26px/30px var(--font);color:var(--brand)}
.ah h3{font:700 15px/20px var(--font)}
.area p{margin:var(--s1) 0 0;color:var(--body-soft);font-size:13px;line-height:19px}
.flow{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:var(--s5);counter-reset:f}
.flow li{position:relative;background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s3) var(--s4);box-shadow:var(--shadow);min-width:0}
.flow li b{display:block;color:var(--heading)}.flow li span{display:block;color:var(--body-soft);font-size:13px;line-height:19px}
.flow li:not(:last-child)::after{content:"";position:absolute;right:-19px;top:50%;width:14px;height:2px;background:var(--ink)}
.flow li:not(:last-child)::before{content:"";position:absolute;right:-21px;top:calc(50% - 4px);border:5px solid transparent;border-left:6px solid var(--ink);border-right:0}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s3);counter-reset:s}
.steps li{background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s4) var(--s4) var(--s4) 52px;position:relative;box-shadow:var(--shadow);min-width:0}
.steps li::before{counter-increment:s;content:counter(s);position:absolute;left:var(--s4);top:var(--s4);width:24px;height:24px;border-radius:50%;background:var(--brand);color:var(--container);display:grid;place-items:center;font:700 12px/1 var(--font)}
.steps b{display:block;color:var(--heading)}.steps span{display:block;color:var(--body-soft)}
details.more{margin-top:var(--s3);background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s2) var(--s4)}
details.more summary{cursor:pointer;font-weight:700;color:var(--link);padding:var(--s1) 0;min-height:32px}
details.more .chiprow{padding-bottom:var(--s2)}
.chart{margin:0 0 var(--s4);background:var(--container);border:1px solid var(--divider);border-radius:var(--r);padding:var(--s4);box-shadow:var(--shadow)}
.chart figcaption{font:700 14px/20px var(--font);color:var(--heading);margin-bottom:var(--s3)}
.bar{display:grid;grid-template-columns:130px minmax(0,1fr) 36px;align-items:center;gap:var(--s3);padding:5px 0;border-radius:4px}
.bar:hover{background:var(--raised)}
.bl{font:600 13px/18px var(--mono);color:var(--body);overflow-wrap:anywhere}
.bt{height:14px;display:block}
.bt i{display:block;height:100%;background:var(--bar);border-radius:0 4px 4px 0}
.bv{font:700 13px/18px var(--font);color:var(--heading);text-align:right}
.tw{overflow-x:auto}
table.t{width:100%;border-collapse:collapse;background:var(--container);border:1px solid var(--divider);border-radius:var(--r)}
.t th{font:700 12px/18px var(--font);color:var(--subheading);text-align:left;padding:10px 12px;background:var(--raised);border-bottom:1px solid var(--divider);text-transform:uppercase;letter-spacing:.04em}
.t td{padding:10px 12px;border-bottom:1px solid var(--divider);vertical-align:top}
.t tr:last-child td{border-bottom:0}
.t .r{text-align:right}
.ints{display:grid;gap:var(--s3)}
.irow{display:grid;grid-template-columns:220px minmax(0,1fr) 40px minmax(0,1fr);gap:var(--s3);align-items:stretch}
.iname{display:flex;align-items:center;gap:var(--s2);background:var(--brand-soft);border:1px solid var(--brand);border-radius:var(--r);padding:var(--s3)}
.iname b{color:var(--heading);line-height:20px}
.ico{width:22px;height:22px;flex:none;fill:none;stroke:var(--brand);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.inow,.ilater{background:var(--container);border:1px solid var(--border);border-radius:var(--r);padding:var(--s3);color:var(--body);min-width:0}
.ilater{background:var(--info-bg);border:1.5px dashed var(--info)}
.lab{display:block;font:700 11px/16px var(--font);text-transform:uppercase;letter-spacing:.06em;color:var(--subheading)}
.iarr{position:relative}.iarr::after{content:"";position:absolute;left:4px;right:10px;top:50%;height:2px;background:var(--ink)}
.iarr::before{content:"";position:absolute;right:4px;top:calc(50% - 5px);border:6px solid transparent;border-left:7px solid var(--ink);border-right:0}
.tree{list-style:none;margin:0;padding:var(--s4);background:var(--container);border:1px solid var(--divider);border-radius:var(--r);box-shadow:var(--shadow);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s2) var(--s5)}
.tree li{display:grid;grid-template-columns:170px minmax(0,1fr);gap:var(--s3);align-items:baseline;min-width:0}
.tree span{color:var(--body-soft)}
.foot{margin-top:48px;color:var(--body-soft);font-size:13px;border-top:1px solid var(--divider);padding-top:var(--s4)}
@media (max-width:1100px){.g4,.areas{grid-template-columns:repeat(2,minmax(0,1fr))}.stats{grid-template-columns:repeat(3,minmax(0,1fr))}.steps{grid-template-columns:repeat(2,minmax(0,1fr))}.stack{grid-template-columns:repeat(2,minmax(0,1fr))}.stk:nth-child(3){border-left:0}.stk:nth-child(n+3){border-top:1px solid var(--divider)}}
@media (max-width:760px){.wrap{padding:var(--s5) var(--s4) 48px}h1{font-size:24px;line-height:30px}.g3,.g4,.areas,.steps,.stack,.tree{grid-template-columns:minmax(0,1fr)}.stk{border-left:0;border-top:1px solid var(--divider)}.stk:first-child{border-top:0}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.irow{grid-template-columns:minmax(0,1fr)}.iarr{height:18px}.iarr::after{left:50%;right:auto;top:0;bottom:6px;width:2px;height:auto}.iarr::before{left:calc(50% - 5px);right:auto;top:auto;bottom:0;border:6px solid transparent;border-top:7px solid var(--ink);border-bottom:0}.flow li:not(:last-child)::after,.flow li:not(:last-child)::before{display:none}.flow{gap:var(--s2)}.ly{grid-template-columns:minmax(0,1fr)}.tree li{grid-template-columns:minmax(0,1fr);gap:0}.bar{grid-template-columns:110px minmax(0,1fr) 30px}.brand{font-size:16px}.hdr{padding:0 var(--s4)}.dgwrap::before{content:"Scroll sideways to see the whole picture";display:block;font-size:12px;color:var(--body-soft);margin-bottom:6px}}
@media (prefers-reduced-motion:no-preference){.tabs button{transition:color .15s,border-color .15s}}
"""

JS = """
const root=document.documentElement,tb=document.getElementById('theme');
function label(){const d=root.dataset.theme?root.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;tb.textContent=d?'Light mode':'Dark mode';tb.setAttribute('aria-pressed',d)}
try{const s=localStorage.getItem('ds-theme');if(s)root.dataset.theme=s}catch(e){}
label();
tb.onclick=()=>{const d=root.dataset.theme?root.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;root.dataset.theme=d?'light':'dark';try{localStorage.setItem('ds-theme',root.dataset.theme)}catch(e){}label()};
const tabs=[...document.querySelectorAll('[role=tab]')];
function show(t,f){tabs.forEach(x=>{const on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on});if(f)t.focus();history.replaceState(null,'','#'+t.id.slice(2))}
tabs.forEach((t,k)=>{t.onclick=()=>show(t);t.onkeydown=ev=>{const m={ArrowRight:(k+1)%tabs.length,ArrowLeft:(k-1+tabs.length)%tabs.length,Home:0,End:tabs.length-1};if(ev.key in m){ev.preventDefault();show(tabs[m[ev.key]],true)}}});
const h=location.hash.slice(1);if(h&&document.getElementById('t-'+h))show(document.getElementById('t-'+h));
"""


def build():
    tabbar = "".join(f'<button role="tab" id="t-{k}" aria-controls="p-{k}" aria-selected="{str(i == 0).lower()}" '
                     f'tabindex="{0 if i == 0 else -1}">{e(n)}</button>' for i, (k, n, _) in enumerate(TABS))
    panels = "".join(f'<section role="tabpanel" id="p-{k}" aria-labelledby="t-{k}" class="panel" tabindex="0"'
                     f'{"" if i == 0 else " hidden"}>{f()}</section>' for i, (k, n, f) in enumerate(TABS))
    stats = "".join(f'<div class="stat"><span class="v num">{e(v)}</span><span class="l">{e(l)}</span></div>'
                    for v, l in STATS)
    page = f"""<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Deal Studio: technical reference</title>
<meta name="description" content="How Deal Studio is built, how access is enforced, how to run and test it, and what is open.">
<style>{CSS}</style></head>
<body>
<header class="hdr"><span class="brand"><b>eMACH.ai</b>Deal Studio</span><span class="sp"></span>
<button type="button" class="theme" id="theme" aria-pressed="false">Dark mode</button></header>
<main class="wrap">
<p class="kick">Technical reference</p>
<h1>How Deal Studio is built</h1>
<p class="sub">Our sales playbook and deal room platform: a studio app for our people, a deal room app for a bank's buying team, one service, one Oracle schema. Every number here is counted from the committed code.</p>
<nav class="tabs" role="tablist" aria-label="Sections">{tabbar}</nav>
{panels}
<p class="foot">Built by docs/build_technical.py from commit {e(SHA)} ({e(COMMIT_DATE)}) on {date.today():%d %b %Y}. Work in progress outside that commit is not counted.</p>
</main>
<script>{JS}</script>
</body></html>
"""
    for bad in ("—", "–", "§"):
        i = page.find(bad)
        if i >= 0:
            raise SystemExit(f"banned character U+{ord(bad):04X} in the page near: {page[max(0, i - 80):i + 20]!r}")
    OUT.write_text(page, encoding="utf-8")
    print(f"wrote {OUT} ({len(page):,} bytes)")


if __name__ == "__main__":
    build()
