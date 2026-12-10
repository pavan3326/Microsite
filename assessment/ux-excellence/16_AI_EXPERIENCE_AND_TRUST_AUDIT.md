# 16 AI experience and trust audit

Deal Studio (internal studio) and Deal Room (prospect room). Baseline master at 6c2a495, assessed 10-Dec-2026.

## Summary

- **There is no AI in the product today.** No code calls a language model; the AI workstream read the service and both apps to establish this. The only outbound call the service makes is a brand preview fetch of a prospect's public website (UXF-057). AI drafting, the AI minutes reader, MSOCK product knowledge and Spatial Graph are documented seams or plans, not running features.
- **What runs is deterministic automation.** RFP import, the library matcher, the approval rules, the room publisher, the readiness check and the submission check are rules, and in the formal bid track they are well governed: four eyes, approval lost on change, bulk accept only under a stated policy, and an insert-only audit of every change and refusal (UXS-071 to UXS-078).
- **The trust problem is not AI. It is figures that look computed but are fixtures.** Engagement scores, signals and triggers shown to sales leads and leaders are constants in code (UXF-017, UX-HIGH). The room's sandbox page always says ready at 100 percent (UXF-002, UX-HIGH). The proposal a sponsor accepts is priced live from hard-coded rates and changes after acceptance (UXF-009, UX-HIGH). Pre-publish room checks report pass for checks that never ran (UXF-003, UX-HIGH).
- **"Written by AI" appears where no AI exists.** The label sits on demo seed lines, and the workbench's generic Check explanation starts with it (UXF-056). That wording should go before any real AI arrives, so the label keeps its meaning.
- **Some screens are honest, and that is the model to copy.** The leadership page says "Signals use room activity and are a prompt for a conversation, not a forecast." The minutes reader says "Drafted automatically". The quick room screens say they are a demo (UXS-074, UXS-079, UXS-085).
- **The formal bid chain is the right base for any future AI drafter.** It already shows basis, cites the source passage and release, leaves gaps blank and keeps a person in charge. Plug AI in behind those seams, not beside them.

Everything here is static analysis from the AI workstream unless a line says it was observed on the isolated in-memory H2 copy with synthetic data. No AI call was made, because none exists.

## 1. Inventory: AI and automation

Automation level is the AI workstream's score per value-chain link (`work/AI/value_chain.csv`): 0 not present; 1 manual capture; 2 rules assist, a person decides; 3 automated with a named human gate; 4 fully automated. Where a feature is not a link of its own, we write "not scored" rather than invent a level.

| Feature | Kind | User task | Trigger and input | Output | Human control | Level | Runtime |
|---|---|---|---|---|---|---|---|
| AI answer drafting | Documented seam, not built | Draft RFP answers | none | none. A library lookup stands in | n/a | not scored | n/a |
| Minutes reader | Rules stand-in behind an interface | Turn meeting notes into actions | Uploaded minutes | Proposed actions tied to source lines, labelled "Drafted automatically" | Person reviews | not scored | Not driven |
| Library matcher (fitment) | Deterministic | Propose a fit band per RFP line | RFP line text against approved library answers for the line, region and release | Strong match, Check or No source, with the cited passage | Person approves; four eyes; bulk accept only under policy | 3 | Import to first approval driven on H2 (journey J-RC-01) |
| RFP import | Deterministic | Read an RFP sheet into lines | Uploaded sheet | Lines, sections, counts reconciled per section | Bid manager confirms any count difference | 2 | Driven on H2: upload to 3 lines in 0.95 s |
| Readiness check (DS-KNW-11) | Deterministic | Is a product line ready to publish | Six live counts | Pass or gap per check, each with a fix link | PLA runs, PLP publishes; separate roles | not scored separately (part of link 2, scored 0 for the missing MSOCK feed) | Driven on H2: check answered in 0.16 s |
| Submission check | Deterministic | Is a bid ready to lock | Bid state | Checks and blockers grouped by holder | Final approver signs | not scored | Driven on H2 |
| Room publisher | Deterministic | Share signed lines with the prospect | Approved lines | Room fit page in the bank's codes, internals stripped | Named approval | not scored | Room pages loaded on H2 |
| Brand preview | Rules plus a network fetch | Brand the quick room | Prospect website | Palette from a hash of the domain, theme colour and title from the live site | Sales lead ticks guard items | 1 | Driven on H2 (quick room) |
| Pre-publish guards | Fixture | Check a room before approval | none | Four guard results, three set to pass at creation | One click by the sales lead | 1 | Not separately driven |
| Engagement scoring and signals | Fixture | Who is engaged, who to call | Room visit count | Score 0 to 100, signals, triggers | Read only | 1 | Pages loaded read-only on H2 |
| Sizing and room estimate | Deterministic on constants | Price hosting and size the bid | Hosting and feature choices | Live estimate; residency sentence | Read only for the prospect | 2 | Estimate change observed on H2 |
| Room proposal | Deterministic on constants | Show the prospect a priced offer | Live selection and hosting | Year 1 total, weeks, version history | Sponsor accepts in one click | 2 | Accept and later change driven on H2 |
| MSOCK knowledge source | Placeholder | Feed product knowledge | none | A selectable value with nothing behind it | n/a | 0 | n/a |
| Spatial Graph | Documented, not built | Capability views | none | none | n/a | 0 | n/a |

## 2. Assessment against the brief's trust questions

| Question | What we found | Findings |
|---|---|---|
| Grounding and source visibility | Fitment shows the band, a one-line basis, the cited passage, its release and the library reference. That is the design rationale's advice ("show the basis rather than imply a level"). The basis for Check is generic: the matcher knows which test failed but stores neither the reason nor the score. | UXS-071, UXF-056 |
| Content freshness | The matcher refuses Strong when the answer is from another release or past its review date. The readiness gap that represents fresh knowledge clears by typing a file name and row counts; no file is read (observed on H2). | UXF-062, UXF-018 |
| Draft versus approved | Formal bid lines: draft, reviewed, approved, locked, with approval lost on change (UXS-004, UXS-073). Room proposal: no draft or approved state; it is a live calculation shown as an offer. Knowledge journeys curated on DS-KNW-04 are stored as published at once with no PLP step. | UXF-009 |
| Missing and conflicting evidence | The matcher leaves a gap blank rather than inventing text (UXS-071). "No source" claims we searched the release notes; the matcher reads only library answers. | UXF-056 |
| Uncertainty communication | Bands are words, not a fake percentage. Engagement shows "82/100" on the prospect brief with no basis. | UXF-017 |
| Accept, edit, reject, regenerate | Fitment: accept, edit, return, with a reason for guarded fits. No regenerate, because no generator exists. | |
| Explainability of figures | Room estimate: RTO and RPO shown, no basis for the cost lines. Discount refusals name the rule. Readiness states what passed and what is missing. | UXF-055 |
| Reversibility | Bulk accept has an Undo, but it can outlive its window, and closing the tab drops the accept (observed on H2). Proposal accept cannot be undone or confirmed. | UXF-037, UXF-033 |
| Human approval | Strong in the formal bid track. Weak at the prospect edge: a guest's hosting or feature change moves the price on the accepted proposal with no deal desk step. | UXF-009 |
| Context and permission awareness | The server decides what each role sees; the publisher works from an allowlist and holds back other clients' names (UXS-025, UXS-072). But every new pursuit room inherits the demo room's proposal, NDA, documents and sandbox logins (UXF-010, confirmed on H2). | UXF-010 |
| Privacy | Guests are tracked by name and email on every visit, click and download, with no notice in the room. The brand preview fetches the prospect's site while the page says "we do not crawl". | UXF-032, UXF-057 |
| Prompt injection resilience | No model, so no prompt surface today. The boundaries an AI feature would need already exist in part: the brand fetch refuses private addresses and redirects (UXS-009); the publisher shares signed text only; a room test fails if page text carries internal words or other client names. Any AI drafter must sit behind the same allowlist and approval. | |
| AI service unavailability | Not applicable today. The brand fetch is best effort and the preview still renders from the hash palette. | |
| Manual alternatives | Every automated step has a manual path: lines can be typed, fits set by hand, readiness gaps fixed on their screens. | |
| Feedback mechanisms | No way to mark a fit as wrong beyond editing it. The import's band counts go to the audit row only; the bid manager is not shown "N strong, M check, K no source" after commit. | UXF-056 |

## 3. Outputs presented as facts or commitments

The brief asks us to find outputs shown as verified facts when they are not. None of these are AI outputs; all are fixtures or unguarded calculations. The prospect sees four of them.

| Output | Who sees it | What it claims | What it is | Runtime | Finding |
|---|---|---|---|---|---|
| Sandbox "Ready to use, 100%" with a fixed address and data pack | Prospect (DR-ROOM-12, 13) | Your sandbox is built | A constant, whatever the studio did. The plan on the same room says the sandbox comes by 20 Jan | Observed on H2 | UXF-002 |
| Proposal Year 1 total, weeks and "Accepted" | Prospect sponsor, IT, procurement | An agreed offer | Recomputed on every read from rates in code. After acceptance one extra feature moved the total from 578,600 to 610,600 with no new version | Observed on H2 | UXF-009 |
| Residency sentence on hosting | Prospect IT | "Satisfies your FCA and UK GDPR residency requirement" | Hard-coded for every room, whatever the region | Static | UXF-055, UXF-030 |
| Sandbox launch and document downloads | Prospect | It opened, it downloaded | Launch records a timestamp; files are short text stubs | Static | UXF-011 |
| Engagement score, signals, triggers | Sales lead, BU head | How engaged this prospect is | 82 or 34 for the two demo rooms; 22 plus 8 per visiting guest otherwise; signals chosen by whether the account name matches a hard-coded string | Static; pages loaded | UXF-017 |
| Pre-publish guard "Brand colours and AA contrast: pass" | Sales lead, final approver | The room was checked | Set to pass at creation; contrast never computed; colours named as "extracted" are a hash | Static | UXF-003 |
| Readiness "Ready to publish" | PLA, PLP | The line is ready | Shown at 5, 4 and 3 of 6 checks; the PLP view correctly hides Publish | Observed on H2 | UXF-061 |
| Handover checklist "Accepted feature selection locked" pre-ticked | Delivery lead | Scope is frozen | Ticked without checking; the checklist can be emptied | Static | UXF-058 |
| "Written by AI" | Bid team | An AI wrote this | Demo seed lines; no AI exists | Static | UXF-056 |
| MSOCK as a knowledge source; "connected MSOCK feeds" on DS-ADM-07 | Admin, content team | Product knowledge is connected | Nothing behind it | Static | UXF-110 |

## 4. Can automation publish, commit or promise without approval?

| Risk in the brief | Answer today | Evidence |
|---|---|---|
| Publish unapproved content | The formal bid publisher shares only signed lines (UXS-072). But half the room (capability map, hosting, documents, proposal, sandbox) is served from a mutable document outside publish and approval. | UXF-031 |
| Change commercial commitments | Yes. A guest's change moves the figures on an accepted proposal, and the room proposal never reads the deal desk version with its approved discount. | UXF-009 |
| Create unauthorised product promises | Yes in wording: the residency claim, the always-ready sandbox, and MSOCK offered as connected. | UXF-055, UXF-002, UXF-110 |
| Bind the client without a clear act | One click accepts the proposal with no "subject to contract"; the NDA stores any typed name as signer. Decision stamps use the real clock, so the accept looked older than the version it accepted. | UXF-033, UXF-060 |

## 5. Deterministic calculation versus narrative

- **Deterministic and should be labelled as such:** matcher bands, readiness, submission check, discount rules, win probability (which follows the company's own P3 rule exactly, UXS-011). These need their basis shown, not an AI label.
- **Fixture that looks deterministic:** engagement scores, sandbox status, pre-publish guards. These need either real inputs or a plain "sample" label now (UXR-008, UXR-003, UXR-004).
- **Narrative:** minutes reader output, labelled "Drafted automatically". The workbench Check sentence is narrative pretending to be AI.

## 6. Does automation reduce work or add review burden?

- RFP import and matching remove real work. On H2, a 3-line synthetic RFP went from upload to lines in 0.95 s and to the first approved answer in 5 clicks and 1 field, across 2 screens. Matcher precision on real RFP text is unmeasured; the confidential packs were out of bounds and the design rationale already admits the gap.
- Bulk accept saves effort and states its policy and what it held back (UXS-035, UXS-083). The Undo defect (UXF-037) is the one risk.
- The fixtures add hidden burden. A sales lead who trusts a score of 82, or a sponsor who trusts "Ready to use", will have to unwind that later.
- Readiness took 2 clicks and 1 field across two people, check in 0.16 s, publish about 13 ms after the click. The readiness check (DS-KNW-11) was built on 10-Dec by the coordinator's own session; its three observed defects are reported like any other (UXF-061, UXF-062, and UXF-018 partly confirmed).

## 7. Failure recovery for automated steps

| Step | Failure | What the person sees | Finding |
|---|---|---|---|
| RFP import | Count mismatch | Differences named per section; bid manager must confirm | UXS-077 |
| Matcher | No good answer | Line left blank as No source | UXS-071 |
| Readiness | Gap | Gap named with a fix link; the knowledge fix link works on H2; the registration fix link goes to a list with different names | UXF-018, UXF-041 |
| Brand fetch | Site unreachable | Preview renders from the hash palette; nothing says the fetch failed | UXF-057 |
| Sandbox provisioning | Fails in the studio | Studio lifecycle has fail and retry; the prospect still sees "Ready" | UXF-002 |
| Bulk accept | Tab closed in the window | Nothing sent, no warning | UXF-037 |

## 8. Recommendations (from the backlog)

| Backlog | What | Findings |
|---|---|---|
| UXR-008 | Label engagement scores as samples until they come from recorded room events, and tell guests what is recorded | UXF-017, UXF-032 |
| UXR-003 | Sandbox status, launch and downloads come from the real request | UXF-002, UXF-011 |
| UXR-002 | Room proposal is the deal desk version, frozen on acceptance, with a confirmed decision | UXF-009, UXF-033 |
| UXR-004 | Pre-publish checks run for real and show pending until run | UXF-003 |
| UXR-011 | Readiness reads the canonical tables, derives its status from the checks, and reads a real file | UXF-018, UXF-061, UXF-062 |
| UXR-031 | Fitment says why a line is Check, in words the matcher can back; drop "Written by AI" where no AI wrote it | UXF-056 |
| UXR-022 | Residency, currency and estimate wording follow the room's region and line | UXF-055, UXF-030 |
| UXR-023 | Brand preview says what it fetches, or stops fetching | UXF-057 |
| UXR-024 | Handover baselines the accepted scope | UXF-058 |
| UXR-049 | MSOCK and Spatial Graph say "not connected yet" until the adapter ships | UXF-110 |

For any future AI feature we recommend the same rules the formal bid chain already follows: show the basis and the source, mark draft versus approved, keep a named approver before anything reaches a prospect, record what the model produced and what the person changed, and keep the manual path. These are recommendations, not current requirements.

## 9. What we did not test

- No AI behaviour, because there is none.
- Matcher quality on real RFP text.
- The minutes reader at runtime.
- The empty-checklist case in UXF-058 (medium confidence).
- Prompt injection, model latency, model outage: not applicable today.

## 10. Open decisions

- Q-AI-001: is a prospect's accept binding, or agreement in principle until a priced version is approved? Decides UXR-002.
- Q-AI-002: which cost model is the source of truth for hosting and sizing? Three exist (UXF-055).
- Q-AI-003: should engagement be a number at all, or bands with a stated basis by topic and role, and what consent rule applies? See deliverable 18.
- Q-AI-004: must readiness block room creation, as the spec says?
- Q-AI-005: may the brand preview contact the prospect's public website during a pursuit?
