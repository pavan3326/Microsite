"""Draws the Deal Studio overview diagram (gateway-pattern layout) and writes it into the
architecture page between the DIAGRAM markers. Edit this script, not the SVG in the page.

    python architecture/build_diagram.py
"""
import re
from pathlib import Path
from xml.sax.saxutils import escape as x

PAGE = Path(__file__).resolve().parent / "Deal_Studio_Tech_Architecture.html"
W, H = 1200, 1392

# ---------------------------------------------------------------- icons (24px line icons)
ICON = {
    "user": '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    "users": '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><circle cx="17" cy="7" r="3"/><path d="M17 13.5c3 0 5 1.8 5 4.5"/>',
    "brief": '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
    "list": '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    "chart": '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    "gear": '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    "globe": '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
    "check": '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
    "shield": '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    "key": '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M15 8l2 2"/>',
    "id": '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17c.5-2 2-3 3.5-3s3 1 3.5 3M15 10h3M15 13h3"/>',
    "log": '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    "lock": '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    "scope": '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    "seal": '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M10 10v10"/>',
    "quote": '<path d="M5 5h14v10H9l-4 4z"/><path d="m9 10 2 2 4-4"/>',
    "hand": '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V14c0 4-3 7-7 7s-6-2-7.5-5L3 12.5a1.5 1.5 0 0 1 2.5-1.5L7 13"/>',
    "layers": '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    "book": '<path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z"/><path d="M20 4h-4a2 2 0 0 0-2 2"/><path d="M20 4v14h-6"/>',
    "box": '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/>',
    "spark": '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    "link": '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    "db": '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    "folder": '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    "pulse": '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    "queue": '<rect x="3" y="4" width="18" height="4" rx="1"/><rect x="3" y="10" width="18" height="4" rx="1"/><rect x="3" y="16" width="18" height="4" rx="1"/>',
    "cog2": '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h5M8 17h3"/>',
}

out = []
def add(s): out.append(s)

def icon(name, cx, cy, size=28, cls="ic"):
    s = size / 24
    add(f'<g class="{cls}" transform="translate({cx - size/2:.1f},{cy - size/2:.1f}) scale({s:.3f})">{ICON[name]}</g>')

def text(tx, ty, s, cls="t", anchor="middle"):
    add(f'<text x="{tx}" y="{ty}" class="{cls}" text-anchor="{anchor}">{x(s)}</text>')

def lines(tx, ty, rows, cls, gap=16, anchor="middle"):
    for i, r in enumerate(rows):
        text(tx, ty + i * gap, r, cls, anchor)

def card(x0, y0, w, h, cls="card"):
    add(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="12" class="{cls}"/>')

def pill(cx, cy, rows):
    w = max(len(r) for r in rows) * 8.0 + 20
    h = 10 + 16 * len(rows)
    add(f'<rect x="{cx - w/2:.1f}" y="{cy - h/2:.1f}" width="{w:.1f}" height="{h}" rx="7" class="tag"/>')
    lines(cx, cy - h/2 + 18, rows, "pt", 16)

def arrow(x1, y1, x2, y2, cls="ar", both=False):
    m = ' marker-start="url(#ah0)"' if both else ""
    add(f'<path d="M{x1},{y1} L{x2},{y2}" class="{cls}" marker-end="url(#ah)"{m}/>')

def dot(cx, cy):
    add(f'<circle cx="{cx}" cy="{cy}" r="4.5" class="dot"/>')

def zone(x0, y0, w, h, label):
    add(f'<rect x="{x0}" y="{y0}" width="{w}" height="{h}" rx="14" class="zone"/>')
    lw = len(label) * 7.6 + 18
    add(f'<rect x="{x0 + 4}" y="{y0 - 12}" width="{lw:.0f}" height="24" rx="6" class="ztag"/>')
    text(x0 + 4 + lw / 2, y0 + 5, label, "zt")

# ---------------------------------------------------------------- defs
add(f'<svg viewBox="0 0 {W} {H}" role="img" aria-labelledby="dgT dgD" class="gw" xmlns="http://www.w3.org/2000/svg">')
add('<title id="dgT">Deal Studio architecture</title>')
add('<desc id="dgD">People on the left reach Deal Studio, where every request passes six checks. '
    'Deal Studio reaches outside systems only through its adapters on the right. Identity, audit and secrets serve everything from the top.</desc>')
add('<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
    '<path d="M0,0 L10,5 L0,10 z" class="ahd"/></marker>'
    '<marker id="ah0" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">'
    '<path d="M0,0 L10,5 L0,10 z" class="ahd"/></marker></defs>')

# ---------------------------------------------------------------- top: shared services
TOP = [(470, "id", ["Intellect identity", "provider"], ["Verify sign-in"]),
       (600, "log", ["Audit store"], ["Every event"]),
       (780, "key", ["Secrets vault"], ["Scoped credentials"])]
TECH_TOP = {470: "OIDC or SAML", 600: "Oracle, insert only", 780: "Cloud secrets manager"}
for cx, ic, label, tag in TOP:
    icon(ic, cx, 34, 34, "ic big")
    lines(cx, 76, label, "tb", 17)
    text(cx, 76 + 17 * len(label) + 2, TECH_TOP[cx], "tc")
for cx, _, _, tag in TOP[:2]:
    add(f'<path d="M{cx},{124} L{cx},{228}" class="dash"/>')
    dot(cx, 228)
    pill(cx, 150, tag)
add(f'<path d="M780,124 L780,236" class="dash" marker-end="url(#ah)"/>')
pill(780, 150, TOP[2][3])

# ---------------------------------------------------------------- left: who uses it
LEFT = [
    ("brief", "Sellers", "Rooms and deals", ["Rooms,", "deals"], "Studio app · Angular"),
    ("list", "Presales and bid team", "Bid lines and fit", ["Bid", "lines"], "Studio app · Angular"),
    ("chart", "Deal desk and leaders", "Prices and dashboards", ["Prices,", "views"], "Studio app · Angular"),
    ("gear", "Product line owners", "Content and settings", ["Content,", "settings"], "Studio app · Angular"),
    ("globe", "Prospects and partners", "Their own room only", ["Guest", "pass"], "Deal room app · Angular"),
    ("check", "Approvers", "Sign off or return", ["Approve", "/ return"], "Studio app and email"),
]
LY = [232, 372, 512, 652, 792, 998]
for (ic, name, sub, tag, tech), y in zip(LEFT, LY):
    card(20, y, 210, 122, "card lift")
    icon(ic, 125, y + 28, 30, "ic big")
    text(125, y + 64, name, "tn")
    text(125, y + 84, sub, "ts")
    text(125, y + 106, tech, "tc")
    ay = y + 60
    arrow(234, ay, 314, ay, both=True)
    pill(274, ay - 30, tag)

# ---------------------------------------------------------------- centre: Deal Studio core
add('<rect x="318" y="196" width="318" height="928" rx="16" class="cloud"/>')
icon("shield", 342, 216, 18, "ic sm")
text(358, 221, "Our cloud", "zt2", "start")
card(348, 240, 258, 712, "card core")
icon("shield", 384, 280, 34, "ic brand")
text(414, 274, "Deal Studio", "th", "start")
lines(414, 294, ["Studio API · Room API · Worker"], "ts", anchor="start")
text(414, 313, "Spring Boot 3 · Java 21", "tc", "start")
text(477, 336, "Every request passes these checks", "tk")
TILES = [
    ("id", "Sign-in check", ["Company SSO,", "guest pass"], "OIDC · JWT"),
    ("scope", "Roles at scope", ["Role, scope,", "deal team"], "Spring Security"),
    ("seal", "Room seal", ["One pass,", "one room"], "Oracle VPD"),
    ("quote", "Claim check", ["Cited claims,", "no client names"], "Rules and AI"),
    ("hand", "Approval gate", ["Publishing and", "sign-offs held"], "Workflow engine"),
    ("layers", "Settings as data", ["Seven scopes,", "versioned"], "JSON · Flyway"),
]
for i, (ic, name, sub, tech) in enumerate(TILES):
    cx0 = 360 + (i % 2) * 124
    cy0 = 348 + (i // 2) * 200
    card(cx0, cy0, 116, 188, "tile")
    icon(ic, cx0 + 58, cy0 + 54, 34, "ic big")
    text(cx0 + 58, cy0 + 108, name, "tn2")
    lines(cx0 + 58, cy0 + 132, sub, "ts2", 16)
    text(cx0 + 58, cy0 + 172, tech, "tc")

# bottom of the core: queue and catalogue
card(348, 1006, 124, 100, "tile")
icon("queue", 410, 1036, 30, "ic big")
text(410, 1074, "Approval queue", "tn3")
card(482, 1006, 124, 100, "tile")
icon("cog2", 544, 1036, 30, "ic big")
text(544, 1074, "Settings and", "tn3")
text(544, 1092, "catalogue", "tn3")
arrow(410, 956, 410, 1002, both=True)
pill(410 + 36, 979, ["Hold"])
add('<path d="M544,1002 L544,958" class="ar" marker-end="url(#ah)"/>')
pill(544 + 38, 979, ["Rules"])

# ---------------------------------------------------------------- adapters
ADP = [("book", "Knowledge adapter", ["Release", "export"], "Release files · REST"),
       ("box", "Sandbox adapter", ["Flags,", "data"], "eMACH APIs"),
       ("spark", "AI gateway", ["Cited", "drafts"], "Purple Fabric API"),
       ("link", "Integration hub", ["Sync,", "sign"], "iTurmeric"),
       ("db", "Data access", ["SQL"], "JDBC · Flyway")]
AY = [256, 412, 568, 724, 880]
for (ic, name, tag, tech), y in zip(ADP, AY):
    card(680, y, 170, 100, "card adp")
    icon(ic, 765, y + 28, 30, "ic big")
    text(765, y + 66, name, "tn")
    text(765, y + 87, tech, "tc")
    arrow(608, y + 50, 676, y + 50)
    arrow(852, y + 50, 946, y + 50)
    pill(899, y + 18, tag)
# observability
card(680, 1012, 170, 100, "card adp")
icon("pulse", 765, 1040, 30, "ic big")
text(765, 1078, "Logs and traces", "tn")
text(765, 1099, "OpenTelemetry", "tc")
add('<path d="M608,1062 L676,1062" class="dash" marker-end="url(#ah)"/>')
arrow(852, 1062, 946, 1062)
pill(899, 1030, ["Traces"])

# ---------------------------------------------------------------- systems we connect
zone(944, 236, 240, 296, "Intellect products")
zone(944, 552, 240, 296, "Services")
zone(944, 868, 240, 120, "Data")
zone(944, 1004, 240, 126, "Operations")
SYS = [("book", "Product knowledge", "Each line's MSOCK", "Read only"),
       ("box", "Product sandboxes", "One workspace per room", "eMACH sandbox"),
       ("spark", "Purple Fabric", "Models and retrieval", "Model gateway"),
       ("link", "Company systems", "CRM, e-sign, email, LMS", "REST and webhooks"),
       ("db", "Oracle schema", "Records, audit, jobs", "Oracle 19c")]
for (ic, name, sub, tech), y in zip(SYS, AY):
    card(962, y - 2, 204, 104, "card lift")
    icon(ic, 1064, y + 24, 28, "ic big")
    text(1064, y + 58, name, "tn")
    text(1064, y + 77, sub, "ts")
    text(1064, y + 96, tech, "tc")
card(962, 1014, 204, 102, "card lift")
icon("chart", 1064, 1038, 28, "ic big")
text(1064, 1072, "Monitoring", "tn")
text(1064, 1090, "Dashboards and alerts", "ts")

text(1064, 1108, "OTLP collector", "tc")

# ---------------------------------------------------------------- built with
text(20, 1166, "Built with", "tb", "start")
BUILT = [("globe", "Front end", ["Angular 22 · TypeScript", "Shared components · Symphony", "Insights charts (Highcharts)"]),
         ("shield", "Services", ["Spring Boot 3 · Java 21", "REST, contract first", "Worker on an Oracle job queue"]),
         ("db", "Data", ["Oracle 19c · Flyway", "Row-level policies · Oracle Text", "Object storage for documents"]),
         ("pulse", "Run", ["Docker · AWS, beside the database", "Kubernetes when company-wide", "OpenTelemetry · CI/CD pipeline"])]
for i, (ic, lab, rows) in enumerate(BUILT):
    bx = 20 + i * 292
    card(bx, 1180, 276, 124, "card stack")
    icon(ic, bx + 30, 1206, 24, "ic big")
    text(bx + 52, 1212, lab, "tn", "start")
    lines(bx + 20, 1242, rows, "ts", 20, "start")

# ---------------------------------------------------------------- bottom legend strip
BL = [("users", "Who uses it"), ("shield", "Deal Studio"), ("link", "Our adapters"), ("db", "What we connect")]
for i, (ic, lab) in enumerate(BL):
    bx = 20 + i * 292
    card(bx, 1322, 276, 56, "card leg")
    icon(ic, bx + 34, 1350, 26, "ic big")
    text(bx + 60, 1356, lab, "tl", "start")

add("</svg>")
svg = "\n".join(o for o in out if o)

html = PAGE.read_text(encoding="utf-8")
new, n = re.subn(r"<!--DIAGRAM-->.*?<!--/DIAGRAM-->", "<!--DIAGRAM-->\n" + svg.replace("\\", "\\\\") + "\n<!--/DIAGRAM-->", html, flags=re.S)
if n != 1:
    raise SystemExit("DIAGRAM markers not found exactly once in the page")
PAGE.write_text(new, encoding="utf-8")
print("diagram written,", len(svg), "chars")
