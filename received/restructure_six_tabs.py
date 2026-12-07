"""Restructure the Deal Studio architecture page into six story-order tabs.
Source: the 20:43 page (committed copy kept in Deal_Studio/received). Every diagram is reused once."""
import re, sys, pathlib

SRC = pathlib.Path(sys.argv[1]); OUT = pathlib.Path(sys.argv[2])
s = SRC.read_text(encoding='utf-8')

def cut(text, start_marker, end_marker):
    a = text.index(start_marker); b = text.index(end_marker, a)
    return text[a:b]

# ---------- 1. pull the six diagrams out of the Diagrams panel ----------
panel = cut(s, '<!-- DIAGRAMS -->', '<!-- ROADMAP -->')
blocks = []
pos = 0
while True:
    i = panel.find('<div class="dgm scroll">', pos)
    if i < 0: break
    j = panel.index('</svg></div></div>', i) + len('</svg></div></div>')
    blocks.append(panel[i:j]); pos = j
assert len(blocks) == 6, len(blocks)
D_glance, D_cap, D_life, D_land, D_pub, D_flow = blocks
terms_details = re.search(r'<details style="margin:0 0 26px"><summary>Terms used in the diagrams</summary>.*?</details>', panel, re.S).group(0)
terms_details = terms_details.replace('style="margin:0 0 26px"', 'class="tdet"')

def fit(block, minw):
    # Desktop: let the diagram use the full width. Phone: keep a readable minimum and say so.
    block = re.sub(r'<div style="min-width:\d+px">', f'<div class="dmin" style="--minw:{minw}px">', block, count=1)
    return block + '<p class="dhint">Scroll sideways to see the whole diagram.</p>'

# the label "on Purple Fabric" sat under the step 3 arrow (x=270); move it clear of the line
D_flow = D_flow.replace('<text x="226" y="656"', '<text x="288" y="656"')
assert 'x="288" y="656"' in D_flow

# ---------- 2. lift existing panel bodies we keep ----------
def body(pid):
    sec = re.search(r'<section class="panel" id="%s" role="tabpanel" hidden><div class="wrap">(.*?)</div></section>' % pid, s, re.S)
    return sec.group(1)

ov = body('p-overview'); caps = body('p-capabilities'); arch = body('p-architecture')
cons = body('p-consoles'); life = body('p-lifecycle'); cfg = body('p-configuration')
data = body('p-data'); trust = body('p-trust'); road = body('p-roadmap')

def grab(src, pattern):
    m = re.search(pattern, src, re.S); assert m, pattern; return m.group(0)

facts   = grab(ov, r'<div class="facts">.*?</div></div>')
ctx     = grab(ov, r'<div class="card ctx" id="ctx"></div>\s*<p class="hint">.*?</p>')
flow    = grab(ov, r'<div class="card flow" id="flow"></div>\s*<div class="legend">.*?</div>')
princ   = grab(ov, r'<div class="pr" id="principles"></div>')
termsbx = grab(ov, r'<div class="terms">.*?</div>')
mapblk  = grab(caps, r'<div class="map" id="map"></div>.*?<div class="card detail" id="detail" aria-live="polite"></div>')
techblk = grab(arch, r'<div class="tech">.*?<div class="adp" id="adp"></div>')
consblk = grab(cons, r'<div class="card mx scroll">.*?<div class="card cdet" id="cdet" aria-live="polite"></div>')
lifeblk = grab(life, r'<div class="moments" id="moments"></div>.*?</details>')
cfgblk  = grab(cfg, r'<div class="cfg">.*?<div class="join" id="join"></div>')
datablk = grab(data, r'<figure class="card er".*?<div class="ents" id="ents"></div>')
trustblk= grab(trust, r'<div class="tr" id="tr"></div>.*?<div class="nfr" id="nfr"></div>')
decblk  = grab(road, r'<div class="dec" id="dec"></div>')
waveblk = grab(road, r'<div class="waves" id="waves"></div>')
openblk = grab(road, r'<details><summary>Seven open questions.*?</details>')
addblk  = grab(road, r'<h3 class="sub">Added beyond the brief</h3>.*?<ul class="added" id="added"></ul>')

def seg(group, views):
    btns = ''.join(f'<button role="tab" type="button" id="sg-{group}-{k}" aria-controls="sv-{group}-{k}" aria-selected="{"true" if i==0 else "false"}" tabindex="{0 if i==0 else -1}">{label}</button>' for i,(k,label,_) in enumerate(views))
    panes = ''.join(f'<div class="sv" id="sv-{group}-{k}" role="tabpanel" aria-labelledby="sg-{group}-{k}"{"" if i==0 else " hidden"}>{html}</div>' for i,(k,_,html) in enumerate(views))
    return f'<div class="seg" role="tablist" aria-label="{group} views" data-seg="{group}">{btns}</div>{panes}'

# ---------- 3. new content (assumptions are marked as such) ----------
WHY = f'''
  <div class="hero">
    <h1>Intellect Deal Studio</h1>
    <p class="lede">Every pursuit starts with decks, RFP answers and a demo built by hand. Deal Studio turns a prospect's website and RFP into a branded deal room with a working sandbox, for any Intellect product line.</p>
    {facts}
  </div>

  <h3 class="sub">The problem today</h3>
  <div class="probs">
    <div class="card"><b>Slow to the first real conversation</b><p>Presales assemble decks, RFP answers and demos by hand for every pursuit.</p></div>
    <div class="card"><b>Generic, and drifting</b><p>Content is retyped per deal, so claims drift from what the product does.</p></div>
    <div class="card"><b>The product shows up late</b><p>A branded demo needs engineering time. Most prospects decide before they touch it.</p></div>
    <div class="card"><b>We sell blind</b><p>Once the proposal is emailed, we don't know who read it or what they care about.</p></div>
  </div>
  <p class="hint">Baseline figures to be confirmed with sales operations before we quote them.</p>

  <h3 class="sub">Watch it happen</h3>
  <div class="story" id="story">
    <div class="st-panel">
      <span class="st-k">The seller enters</span>
      <div class="st-f"><span>Prospect</span><b id="f-name"></b></div>
      <div class="st-f"><span>Website</span><b id="f-web"></b></div>
      <div class="st-f"><span>Opportunity</span><b id="f-opp"></b></div>
      <div class="st-f"><span>RFP</span><b id="f-rfp"></b></div>
      <ol class="st-steps" id="st-steps"></ol>
      <div class="st-ctrl"><button type="button" class="pri" id="st-play">Play</button><button type="button" id="st-replay">Replay</button></div>
    </div>
    <div class="st-room" id="st-room" aria-live="polite">
      <div class="st-chrome"><i></i><i></i><i></i><div class="st-url" id="st-url">deals.intellect.example / new room</div></div>
      <div class="st-head"><div class="st-logo">AH</div><div style="min-width:0"><b id="st-rh">Your deal room</b><span id="st-rp">Waiting for the studio</span></div></div>
      <div class="st-body">
        <div class="st-blk" id="b-req"><span class="st-l">Your requirements</span><div class="st-gh"><i style="width:70%"></i><i style="width:45%"></i></div>
          <div class="st-real"><div class="st-big">48 <small>read from your RFP</small></div><div class="st-fit" id="st-fit"><i style="background:#2f9a55"></i><i style="background:#c99a4e"></i><i style="background:#c8574a"></i></div><div class="st-lg">41 product · 5 configuration · 2 to discuss</div></div></div>
        <div class="st-blk" id="b-jrn"><span class="st-l">Journeys for private banking</span><div class="st-gh"><i style="width:60%"></i><i style="width:80%"></i></div>
          <div class="st-real"><div class="st-tags"><span>Client onboarding</span><span>Discretionary mandate</span><span>Lombard lending</span><span>Family office view</span></div></div></div>
        <div class="st-blk" id="b-prop"><span class="st-stamp">Approved</span><span class="st-l">Proposal</span><div class="st-gh"><i style="width:50%"></i><i style="width:75%"></i></div>
          <div class="st-real"><div class="st-status" id="st-prop">Draft for your seller</div><p>Scope, price and plan in one place.</p></div></div>
        <div class="st-blk" id="b-sbx"><span class="st-l">Your sandbox</span><div class="st-gh"><i style="width:65%"></i><i style="width:40%"></i></div>
          <div class="st-real"><div class="st-status wait" id="st-sbx">Setting up your features</div><p>Only the features you chose, in your brand.</p></div></div>
      </div>
    </div>
  </div>
  <p class="hint">Ashcombe &amp; Hale is a fictional bank. The sequence is shortened to a few seconds.</p>

  <h3 class="sub">The eight steps behind it</h3>
  <p class="hint" style="margin:0">AI reads and drafts. A named person approves before anything is published.</p>
  {flow}

  <h3 class="sub">What changes</h3>
  <div class="card scroll"><table class="ba">
    <thead><tr><th></th><th>Today</th><th>With Deal Studio</th></tr></thead>
    <tbody>
      <tr><th>First draft</th><td>Built by hand for each pursuit</td><td>Drafted in minutes, approved by a named person</td></tr>
      <tr><th>Content</th><td>Retyped per deal</td><td>Drawn from each product line's knowledge source, every claim cited</td></tr>
      <tr><th>Demo</th><td>Generic, or late</td><td>A sandbox with only the chosen features, in the prospect's brand</td></tr>
      <tr><th>After the proposal</th><td>Silence</td><td>Every view and question becomes a signal for the seller</td></tr>
      <tr><th>Handover</th><td>Scope re-explained to delivery</td><td>The accepted scope is the Day 0 baseline</td></tr>
    </tbody></table></div>

  <h3 class="sub">How we will know it works</h3>
  <div class="measures">
    <div class="card"><b>Time to first room</b><p>From intake to a published room.</p></div>
    <div class="card"><b>Presales effort</b><p>Hours per pursuit, before and after.</p></div>
    <div class="card"><b>Buyer engagement</b><p>Active people per room, and time in the sandbox.</p></div>
    <div class="card"><b>Win rate and cycle time</b><p>Rooms against comparable deals without one.</p></div>
  </div>
  <p class="hint">Baselines to be set in the pilot.</p>
'''

WHAT = f'''
  <h2>What it does</h2>
  <p class="lede">People on the left, the deal room in the middle, connections and AI on the right. Inside, twelve capabilities in the order a deal moves.</p>
  {fit(D_glance, 1000)}
  <div class="card ctx" id="ctx" style="display:none"></div>
  <h3 class="sub">Twelve capabilities, in four bands</h3>
  <p class="hint" style="margin:0 0 12px">Level 0 is the capability. The lines under it are level 1 features.</p>
  {fit(D_cap, 1000)}
  <details class="more"><summary>Every feature, by capability</summary><div class="more-in">{mapblk}</div></details>
  <h3 class="sub">Six rules it follows</h3>
  {princ}
  {termsbx}
'''

WHO = f'''
  <h2>Who uses it, and when</h2>
  <p class="lede">Ten kinds of people, eleven consoles, and one link that follows the client from first lead to renewal.</p>
  {seg("who", [("consoles","Consoles", consblk), ("lifecycle","From lead to renewal", '<p class="hint" style="margin:14px 0 0">The room changes mode, not address.</p>'+lifeblk)])}
'''

BUILT = f'''
  <h2>How it's built</h2>
  <p class="lede">One platform on the eMACH.ai stack. Start with the landscape, then follow a request, then see how a room is published and served.</p>
  {terms_details}
  {seg("built", [
    ("landscape","Landscape", '<p class="hint" style="margin:14px 0 12px">Who uses it, what it exposes, how it runs and what it connects to.</p>'+fit(D_land,1000)),
    ("flow","Request flow", '<p class="hint" style="margin:14px 0 12px">The numbered path from a seller entering a prospect to a working sandbox.</p>'+fit(D_flow,1050)),
    ("publish","Publish and serve", '<p class="hint" style="margin:14px 0 12px">How a room is built, stored, released and served, and where live data comes in. Technology names are proposals.</p>'+fit(D_pub,1050)),
    ("room","A room's life", '<p class="hint" style="margin:14px 0 12px">From draft to retire: who does the work and where the data lives at each stage. Boxed defaults are proposals to confirm.</p>'+fit(D_life,1000)),
    ("parts","Every component", '<p class="hint" style="margin:14px 0 0">Each layer shows its headline parts. Choose All to list every part.</p>'+techblk),
  ])}
'''

SAFE = f'''
  <h2>Configurable and safe</h2>
  <p class="lede">No list, rule or page lives in code, and nothing reaches a prospect that we can't stand behind.</p>
  {seg("safe", [
    ("config","Configuration", '<div style="margin-top:6px"></div>'+cfgblk),
    ("trust","Trust and targets", '<p class="hint" style="margin:14px 0 0">Figures are design targets, not measured results.</p>'+trustblk),
    ("data","Data model", '<p class="hint" style="margin:14px 0 0">Six relationships carry the story from opportunity to sandbox.</p>'+datablk),
  ])}
'''

BUY = '''
  <div class="bb">
    <div class="card bbm"><b>The market exists</b><p>Analysts track digital sales rooms as a category. Vendors include Aligned, trumpet, Accord, GetAccept and DealHub. They do rooms, shared content, action plans and engagement tracking well.</p></div>
    <div class="card bbm us"><b>What none of them can do for us</b><ul><li>Write the room from our own product knowledge, with every claim cited</li><li>Give the prospect a working sandbox of our product, in their brand</li><li>Carry the accepted scope into delivery as the Day 0 baseline</li></ul></div>
  </div>
  <div class="card scroll" style="margin-top:14px"><table class="ba opt3">
    <thead><tr><th>Option</th><th>What we get</th><th>What we give up</th></tr></thead>
    <tbody>
      <tr><th>Buy a sales room tool</th><td>Fast start, proven room features</td><td>No product knowledge, no sandbox, prospect data on a third party</td></tr>
      <tr class="on"><th>Build the core on eMACH.ai <span class="rec">Recommended</span></th><td>Generation, knowledge and sandbox: the parts that make us different</td><td>We own the room features too, so the first slice must stay small</td></tr>
      <tr><th>Buy the room, link our sandbox</th><td>Room features sooner</td><td>Two products to run, and the content still typed by hand</td></tr>
    </tbody></table></div>
  <p class="hint">Commodity parts such as e-signature, CRM and LMS are integrated, not built. Vendor features to be checked in a short evaluation.</p>
'''

SLICE = f'''
  <h3 class="sub" style="margin-top:22px">The first slice</h3>
  <div class="slice">
    <div class="card"><span class="tag">Pilot</span><b>One product line, one region, one opportunity type</b><p>Proposed: Wealth, United Kingdom, private banking, where both reference prototypes already sit.</p></div>
    <div class="card"><span class="tag">In</span><b>Intake, website reading, one template, approval, publish</b><p>A shared-sandbox workspace by request, and engagement tracking.</p></div>
    <div class="card"><span class="tag">Later</span><b>Pricing engine, BRD generation, partner portal</b><p>They follow in the waves below.</p></div>
    <div class="card"><span class="tag">Proves</span><b>A seller publishes a room the same day, and the prospect uses the sandbox</b><p>Measured against the four measures on the Why tab.</p></div>
  </div>
  <h3 class="sub">Five delivery waves</h3>
  {waveblk}
'''

ASK = f'''
  <h3 class="sub" style="margin-top:22px">What we need from leadership</h3>
  <ol class="ask">
    <li><b>Build the core, don't buy a room tool.</b><span>Generation, knowledge and sandbox stay ours.</span></li>
    <li><b>Name the pilot.</b><span>Product line, region and two friendly prospects.</span></li>
    <li><b>A small team for the first slice.</b><span>Product owner, presales lead and engineers from the platform and sandbox side. Size and cost to be estimated with engineering.</span></li>
    <li><b>Agree the measures and who owns the baseline.</b><span>Sales operations, before the pilot starts.</span></li>
  </ol>
  <h3 class="sub">Six decisions already taken</h3>
  <p class="hint" style="margin:0">The filled option is the one chosen. Struck-through options were considered and rejected.</p>
  {decblk}
  {openblk}
  <details class="more"><summary>Added beyond the brief</summary><div class="more-in">{addblk.replace('<h3 class="sub">Added beyond the brief</h3>','')}</div></details>
'''

PLAN = f'''
  <h2>Plan and the ask</h2>
  <p class="lede">Why we build rather than buy, the smallest slice that proves it, and what we need to start.</p>
  {seg("plan", [("buy","Build or buy", BUY), ("slice","First slice and waves", SLICE), ("ask","The ask and decisions", ASK)])}
'''

TABS = [("why","Why",WHY),("what","What it does",WHAT),("who","Who uses it",WHO),("built","How it's built",BUILT),("safe","Configurable and safe",SAFE),("plan","Plan and the ask",PLAN)]

# ---------- 4. replace <main> ----------
a = s.index('<main>'); b = s.index('</main>')
main = '<main>\n' + ''.join(f'<section class="panel" id="p-{k}" role="tabpanel" aria-labelledby="tab-{k}" hidden><div class="wrap">{html}</div></section>\n' for k,_,html in TABS)
s = s[:a] + main + s[b:]

# ---------- 5. CSS ----------
CSS = r'''
/* ---- restructure: six tabs ---- */
.wrap{max-width:1320px}
.dmin{min-width:0}
.dhint{display:none}
@media (max-width:760px){.dmin{min-width:var(--minw)}.dhint{display:block;color:var(--muted);font-size:13px;margin:-22px 0 26px}}
.seg{flex-wrap:wrap;max-width:100%}
.seg button{white-space:nowrap}
.sv[hidden]{display:none}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .seg button[aria-selected="true"]{background:var(--k1);color:#0C140F}}
:root[data-theme="dark"] .seg button[aria-selected="true"]{background:var(--k1);color:#0C140F}
.sv{margin-top:6px}
.tdet{margin:14px 0 0;font-size:14px}
.tdet summary,.more summary{cursor:pointer;font:600 14px var(--hd);padding:10px 0;color:var(--ink)}
.more{margin:4px 0 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.more-in{padding:6px 0 18px}
.probs,.measures{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:10px}
.probs .card,.measures .card{padding:14px 16px}
.probs b,.measures b{font:600 15px/1.3 var(--hd);display:block}
.probs p,.measures p{color:var(--muted);font-size:14px;margin-top:6px}
.probs .card{border-top:3px solid var(--gold)}
.measures .card{border-top:3px solid var(--k1)}
.ba{width:100%;border-collapse:collapse;font-size:14.5px;min-width:560px}
.ba th,.ba td{text-align:left;padding:11px 16px;border-top:1px solid var(--line);vertical-align:top}
.ba thead th{border-top:0;font:600 12px var(--hd);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.ba tbody th{font:600 14.5px var(--hd);width:22%}
.ba td:last-child{color:var(--ink)}
.ba td:nth-child(2){color:var(--muted)}
.opt3 tr.on{background:color-mix(in srgb,var(--k1) 8%,transparent)}
.opt3 td:nth-child(2){color:var(--ink)}
.rec{display:inline-block;margin-left:6px;font:600 10.5px/1 var(--hd);letter-spacing:.06em;text-transform:uppercase;background:var(--k1);color:#fff;padding:4px 7px;border-radius:5px;vertical-align:2px}
.bb{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;margin-top:16px}
.bbm{padding:16px 18px}
.bbm b{font:600 16px var(--hd)}
.bbm p,.bbm li{color:var(--muted);font-size:14.5px;margin-top:6px}
.bbm ul{margin:4px 0 0;padding-left:18px}
.bbm.us{border-left:4px solid var(--k1)}
.slice{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:10px}
.slice .card{padding:14px 16px}
.slice b{display:block;font:600 15px/1.35 var(--hd);margin-top:8px}
.slice p{color:var(--muted);font-size:14px;margin-top:6px}
.ask{list-style:none;counter-reset:a;margin:10px 0 0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ask li{counter-increment:a;background:var(--surface);border:1px solid var(--line);border-radius:10px;padding:14px 16px 14px 58px;position:relative}
.ask li::before{content:counter(a);position:absolute;left:16px;top:14px;width:28px;height:28px;border-radius:50%;background:var(--head);color:#fff;display:grid;place-items:center;font:700 13px var(--hd)}
.ask b{display:block;font:600 15px var(--hd)}
.ask span{display:block;color:var(--muted);font-size:14px;margin-top:4px}
/* story */
.story{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:18px;margin-top:12px;padding:20px;border-radius:16px;background:radial-gradient(900px 400px at 90% -20%,rgba(129,181,142,.25),transparent 60%),#14361E;color:#EEF4EF}
.st-panel{min-width:0}
.st-k{font:600 12px/1 var(--hd);letter-spacing:.16em;text-transform:uppercase;color:#DBBB8F}
.st-f{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.1);font-size:14px}
.st-f span{color:#B9CDBF}.st-f b{font-weight:600;overflow-wrap:anywhere;min-height:1.4em}
.st-steps{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:4px}
.st-steps li{display:grid;grid-template-columns:24px minmax(0,1fr);gap:10px;align-items:center;padding:6px 8px;border-radius:9px;font:500 14px var(--hd);color:#B9CDBF;transition:background .3s,color .3s}
.st-steps li i{width:24px;height:24px;border-radius:50%;border:1.5px solid rgba(255,255,255,.3);display:grid;place-items:center;font:600 11px var(--hd);font-style:normal}
.st-steps li.on{background:rgba(255,255,255,.08);color:#fff}.st-steps li.on i{border-color:#DBBB8F;color:#DBBB8F}
.st-steps li.done{color:#fff}.st-steps li.done i{background:#81B58E;border-color:#81B58E;color:#0d2214}
.st-steps em{font:600 10px/1 var(--hd);font-style:normal;margin-left:6px;padding:3px 5px;border-radius:5px;background:rgba(197,169,242,.2);color:#C5A9F2}
.st-ctrl{display:flex;gap:8px;margin-top:12px}
.st-ctrl button{border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:7px 16px;font:600 13px var(--hd);color:#fff;background:none}
.st-ctrl .pri{background:#DBBB8F;border-color:#DBBB8F;color:#2a1f0e}
.st-room{background:#fff;color:#1F2A22;border-radius:14px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.3);display:flex;flex-direction:column;min-width:0}
.st-chrome{display:flex;align-items:center;gap:7px;padding:9px 12px;background:#F1F4F1;border-bottom:1px solid #DFE5DF}
.st-chrome i{width:9px;height:9px;border-radius:50%;background:#DFE5DF}
.st-url{flex:1;min-width:0;margin-left:6px;background:#fff;border:1px solid #DFE5DF;border-radius:999px;padding:3px 12px;font-size:12px;color:#55615A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st-head{display:flex;align-items:center;gap:12px;padding:16px 18px;background:#F1F4F1;transition:background .6s,color .6s;min-height:76px}
.st-head b{display:block;font:600 17px var(--hd)}.st-head span{font-size:12.5px;opacity:.8}
.st-logo{width:40px;height:40px;border-radius:9px;background:#DFE5DF;color:transparent;display:grid;place-items:center;font:700 14px var(--hd);flex:none;transition:all .6s}
.st-room.branded .st-head{background:#1d2a44;color:#fff}.st-room.branded .st-logo{background:#a5622f;color:#fff}
.st-body{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px 18px 18px;align-content:center;flex:1}
.st-blk{position:relative;border:1px dashed #DFE5DF;border-radius:11px;padding:12px;min-height:104px}
.st-l{font:600 10.5px/1 var(--hd);letter-spacing:.12em;text-transform:uppercase;color:#55615A}
.st-gh{display:grid;gap:7px;margin-top:12px}.st-gh i{display:block;height:9px;border-radius:5px;background:#E6EBE6}
.st-real{display:none}
.st-blk.in{border-style:solid;animation:strise .5s ease both}.st-blk.in .st-gh{display:none}.st-blk.in .st-real{display:block}
@keyframes strise{from{opacity:.2;transform:translateY(8px)}to{opacity:1;transform:none}}
.st-big{font:600 28px/1 var(--hd);margin-top:10px}.st-big small{font-size:13px;font-weight:500;color:#55615A;margin-left:4px}
.st-fit{display:flex;height:8px;border-radius:4px;overflow:hidden;margin-top:10px;background:#F1F4F1}.st-fit i{display:block;width:0;transition:width .9s ease}
.st-lg{font-size:12px;color:#55615A;margin-top:6px}
.st-tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.st-tags span{font-size:12.5px;padding:3px 9px;border-radius:999px;background:#F4ECE4;border:1px solid #E6DCD0}
.st-status{display:flex;align-items:center;gap:8px;margin-top:10px;font:600 14px var(--hd)}
.st-status::before{content:"";width:9px;height:9px;border-radius:50%;background:var(--c,#BF9659)}
.st-status.live{--c:#2f9a55}.st-status.wait::before{animation:stpulse 1s ease-in-out infinite}
@keyframes stpulse{50%{opacity:.25}}
.st-real p{font-size:12.5px;color:#55615A;margin-top:4px}
.st-stamp{position:absolute;right:10px;top:10px;font:700 10.5px/1 var(--hd);letter-spacing:.12em;text-transform:uppercase;color:#2f7d4a;border:2px solid #2f7d4a;border-radius:6px;padding:4px 6px;transform:rotate(-6deg);opacity:0;transition:opacity .3s}
.st-blk.ok .st-stamp{opacity:1}
@media (max-width:980px){.story{grid-template-columns:minmax(0,1fr)}.probs,.measures,.slice{grid-template-columns:repeat(2,minmax(0,1fr))}.bb,.ask{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.probs,.measures,.slice{grid-template-columns:minmax(0,1fr)}.st-body{grid-template-columns:minmax(0,1fr)}.story{padding:14px}}
@media (prefers-reduced-motion:reduce){.st-blk.in{animation:none}.st-fit i,.st-head,.st-logo{transition:none}.st-status.wait::before{animation:none}}
'''
s = s.replace('</style>', CSS + '</style>', 1)

# ---------- 6. script: drop the old architecture switch, new tabs, segments, story ----------
s = s.replace('layers(FA,"fa","f");layers(TECH,"ta","t");', 'layers(TECH,"ta","t");')
s = re.sub(r'function arch\(which\)\{.*?\n\$\("s-fa"\)\.onclick=\(\)=>arch\("fa"\);\$\("s-ta"\)\.onclick=\(\)=>arch\("ta"\);', '', s, flags=re.S)
assert 's-fa' not in s, 'old switch still referenced'
old_tabs = re.search(r'const TABS=\[\[.*?\]\];', s).group(0)
import json
s = s.replace(old_tabs, 'const TABS=' + json.dumps([[k,l] for k,l,_ in TABS]) + ';')
s = s.replace('if(!TABS.some(t=>t[0]===id))id="diagrams";', 'if(!TABS.some(t=>t[0]===id))id="why";')

JS = r'''
/* ---------- segments inside a tab ---------- */
document.querySelectorAll('[data-seg]').forEach(bar=>{
  const btns=[...bar.querySelectorAll('[role=tab]')];
  const pick=b=>{btns.forEach(x=>{const on=x===b;x.setAttribute('aria-selected',String(on));x.tabIndex=on?0:-1;$(x.getAttribute('aria-controls')).hidden=!on;});};
  bar.addEventListener('click',e=>{const b=e.target.closest('[role=tab]');if(b)pick(b);});
  bar.addEventListener('keydown',e=>{if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.stopPropagation();const i=btns.findIndex(x=>x.getAttribute('aria-selected')==='true');const n=btns[(i+(e.key==='ArrowRight'?1:btns.length-1))%btns.length];pick(n);n.focus();});
});

/* ---------- watch it happen ---------- */
(function(){
  const STEPS=[["Read the website",1],["Read the RFP",1],["Match the fit",1],["Compose the room",1],["Seller approves",0],["Sandbox goes live",0]];
  const FIELDS=[["f-name","Ashcombe & Hale Private Bank"],["f-web","ashcombehale.example"],["f-opp","Private banking, United Kingdom"],["f-rfp","Wealth platform RFP, 64 pages"]];
  $("st-steps").innerHTML=STEPS.map((s,i)=>'<li id="sts'+i+'"><i>'+(i+1)+'</i><span>'+s[0]+(s[1]?'<em>AI</em>':'')+'</span></li>').join("");
  const room=$("st-room");let T=[],run=false;
  const at=(ms,f)=>T.push(setTimeout(f,ms));
  const ACT=[
    ()=>{room.classList.add("branded");$("st-rh").textContent="Welcome, Ashcombe & Hale";$("st-rp").textContent="Prepared for your wealth platform review";$("st-url").textContent="deals.intellect.example / ashcombe-hale";},
    ()=>$("b-req").classList.add("in"),
    ()=>{const w=["85.4%","10.4%","4.2%"];[...$("st-fit").children].forEach((x,k)=>x.style.width=w[k]);},
    ()=>{$("b-jrn").classList.add("in");$("b-prop").classList.add("in");},
    ()=>{$("b-prop").classList.add("ok");$("st-prop").textContent="Approved, ready to share";$("st-prop").classList.add("live");$("b-sbx").classList.add("in");},
    ()=>{$("st-sbx").textContent="Live";$("st-sbx").className="st-status live";}
  ];
  function reset(){T.forEach(clearTimeout);T=[];run=false;FIELDS.forEach(f=>$(f[0]).textContent="");STEPS.forEach((_,i)=>$("sts"+i).className="");room.classList.remove("branded");
    ["b-req","b-jrn","b-prop","b-sbx"].forEach(id=>$(id).classList.remove("in","ok"));[...$("st-fit").children].forEach(x=>x.style.width="0");
    $("st-rh").textContent="Your deal room";$("st-rp").textContent="Waiting for the studio";$("st-url").textContent="deals.intellect.example / new room";
    $("st-prop").textContent="Draft for your seller";$("st-prop").classList.remove("live");$("st-sbx").textContent="Setting up your features";$("st-sbx").className="st-status wait";$("st-play").textContent="Play";}
  function final(){reset();FIELDS.forEach(f=>$(f[0]).textContent=f[1]);STEPS.forEach((_,i)=>$("sts"+i).className="done");ACT.forEach(f=>f());}
  function play(){if(run)return;reset();run=true;$("st-play").textContent="Playing";let t=150;
    FIELDS.forEach(([id,v])=>{for(let i=1;i<=v.length;i++)at(t+i*18,()=>$(id).textContent=v.slice(0,i));t+=v.length*18+100;});
    STEPS.forEach((_,i)=>{at(t,()=>$("sts"+i).className="on");at(t+800,()=>{ACT[i]();$("sts"+i).className="done";});t+=1100;});
    at(t,()=>{run=false;$("st-play").textContent="Play";});}
  $("st-play").onclick=play;$("st-replay").onclick=()=>{run=false;play();};
  window.__storyPlay=play;
  if(matchMedia("(prefers-reduced-motion: reduce)").matches)final();
  else{const io=new IntersectionObserver(es=>{es.forEach(e=>{if(e.isIntersecting){play();io.disconnect();}});},{threshold:.35});io.observe($("story"));}
})();
'''
s = s.replace('/* ---------- tabs ---------- */', JS + '\n/* ---------- tabs ---------- */', 1)

for bad in ['p-diagrams','p-overview','p-capabilities','p-architecture','p-roadmap','id="fa"']:
    assert bad not in s, bad
OUT.write_text(s, encoding='utf-8')
print('written', OUT, len(s))
