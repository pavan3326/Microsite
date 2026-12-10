# Independent challenge (CHAL)

We did not write any of the findings. We read every findings.json, strengths.json and owned CSV from the nine workstreams (DISC, BIZ, PER, ROOM, INT, DSY, A11Y, TECH, AI). That is 119 findings and 79 strengths. Static analysis only: we opened the cited files ourselves, read code and ran small read-only scripts. Nothing was built or run.

Outputs in this folder:
- verdicts.json: 55 verdicts. All 2 blockers, all 30 highs, and 23 others.
- merges.json: 21 merge proposals that fold 31 findings into the one they repeat.

## 1. Verdicts on blockers and highs

Result for the 32 blockers and highs: 27 upheld, 4 downgraded, 1 needs runtime, 0 refuted. Some upheld verdicts carry a correction. The evidence is strong. Most of the high findings rest on code that is conclusive when we read it.

### Upheld, with corrections

- **F-DISC-001 / F-PER-006 (UX-BLOCKER).** Confirmed. createRoom writes only DS_PUR_ROOM. approveRoom sets status published and a demo.deal-studio.example link. No Java code inserts DS_ROOM_ROOM, so only the demo migration V151 makes a guest room. One correction: DISC says the studio "shows a made-up live link". In fact DS-STU-02 shows a demo notice ("Approval creates a reserved demo link, not a live external room") and labels the link "Published demo private link" (pursuit.json:57,82). The UI is honest. The journey still does not close, so the blocker stands for the quick-room track. PER-006 should be High confidence, not Medium.
- **F-ROOM-001.** Confirmed: prices come from constants on every read, version 2 is rewritten with the live total, and acceptance freezes nothing. The class is wrong. It is a business requirement gap, not a security or privacy concern.
- **F-BIZ-002.** Confirmed: three guards start as pass in code, and the sales lead clears the fourth in one click. Kept at UX-HIGH because the screen presents checks that never ran as passed, and SC-C05 is Wave 1.
- **F-INT-003.** Confirmed that room screens open the first record and links drop the id. The "approve the wrong room" scenario is plausible, but the page shows a named room selector. Treat it as a risk, not a proven defect.
- **F-PER-001.** Confirmed, and slightly worse than written. areaCapabilitiesFor() grants an area only for Work or Review screens, so BUH may not even hold area.leadership. A typed address may land on no-access. RUN should check this.
- **F-PER-002.** The mechanism is confirmed. The count (60 of 74) comes from a hand-resolved link grep, so treat it as approximate until RUN walks it.

### Downgraded

| Finding | From | To | Why |
|---|---|---|---|
| F-ROOM-002 | HIGH | MEDIUM (latent) | A guest can only open rooms in DS_ROOM_ROOM, and the only one maps to the demo document itself. No prospect sees another client's name today. Staff can see it in assisted mode. It becomes HIGH the moment F-DISC-001 is fixed, so it must ship inside that fix. |
| F-BIZ-010 | HIGH | HIGH, narrowed | The claim that the IT evaluator must not see prices is refuted. design/01_strategy.md:40 says "Commercials (unless granted)", and the policy grants PIT Read on DR-ROOM-11 "once shared". The rest merges into F-ROOM-001. |
| F-INT-008 | HIGH | MEDIUM | The expert route works by hand, with no data loss or trust risk. It is friction, not a broken journey. |
| F-INT-011 | HIGH | MEDIUM | Confirmed, but the screens still complete their task. The impact is data quality. The preselected "Deal Lost" is the sharpest part and should be its own acceptance check. |
| F-ROOM-010 (sample, not counted above) | MEDIUM | MEDIUM, narrowed | One-click accept is confirmed. The claim that the NDA does not capture the guest is partly refuted: the audit event records guestId and guestName (RoomWorkspaceService.java:562-571). |

### Needs runtime

- **F-TECH-001.** The code path is real: there is no try/catch in the app initializer, and Sign in again reloads the page. Whether a 401 really leaves the boot skeleton stuck needs a reproduction on the H2 live build. In production the ARX stub restores nothing today, so for now this hits the demo and live builds.
- **F-INT-007** (sample). Whether Undo can show while it is already too late is a timing question for runtime.

### Sample of others

Of the 23 others we checked, 21 were upheld, 1 was narrowed (F-ROOM-010) and 1 needs runtime (F-INT-007). Spot checks that held up exactly: toast duration 6000 ms; divider border #E3E6E8 at about 1.26:1; brand tokens set and never read; unhandledConflict$ with no subscriber; mock domain list missing five areas; empty handover checklist can be baselined; Advance at P4 skips closure; validity never checked on accept; holders query missing VALID_FROM; "(assisted)" shown to guests.

## 2. Duplicates and merges

Several workstreams found the same defect on their own. That is good corroboration, but the final register should count each root cause once. merges.json has 21 proposals. The big ones:

1. **Room never created** (DISC-001 + PER-006, AI-001, BIZ-001).
2. **Room proposal is a live calculation, not a shared desk version** (ROOM-001 + AI-002, BIZ-010, DISC-004).
3. **Sandbox always ready** (DISC-003 + AI-003, BIZ-011). ROOM-003 stays separate, narrowed to the simulated launch and the stub downloads.
4. **Demo room hard-coded on pricing and sandbox** (BIZ-012 + AI-005, PER-007).
5. **Self-attested guards** (BIZ-002 + DISC-012, AI-008).
6. **Readiness on duplicate tables, gating nothing** (DISC-002 + AI-004, PER-009).
7. **Engagement fixtures** (AI-010 + DISC-005, BIZ-013).
8. **No shared record context** (PER-004 + INT-003, DISC-013).
9. **Error toasts vanish** (TECH-003 + A11Y-004).

A broader pattern sits above several merges. Objects are stored twice and never linked: rooms, opportunities, proposals, answers, product lines and guests. DISC named this in state_machines.md. Reconciliation should present it as one theme, "two stores per object", with clusters 1, 2, 6, 9 and BIZ-005 under it. That tells the product owner that one data decision unblocks five findings.

The second theme is the legacy page kits (DSY-001). A11Y-001, A11Y-002, A11Y-003, DSY-002, DSY-004 and INT-012 are separate user impacts with one remediation programme. Keep them as findings, but plan them as one piece of work.

## 3. ID consistency

Mostly clean. Every persona, journey, event and scope id used in findings exists in the seed. The issues:

- **DS-GLB-01 and DR-GLB-01** are used by TECH (F-TECH-001, F-TECH-002) and A11Y (F-A11Y-012). They are not in the seed or the policy. The seed has GLB-00, 12 and 13. The shell or boot frame should be DS-GLB-00 / DR-GLB-00, or get an AS-SCR id.
- **The invite page has two ids.** DISC gave it AS-SCR-001. ROOM uses "DR-GLB-00 (/invite)" and "DR-GLB-00 (/login)". Reconciliation should adopt AS-SCR-001 for /invite.
- **PER journey keys PJ-01..07** in journey_complexity.csv are not a METHOD id type. They map to seed UJ ids in a column, so nothing is lost, but they should be renamed AS-JRN-nnn.
- **BIZ AS-REQ-nnn** and **INT SIM-INT-nn** are row keys in owned registers. They are harmless, but METHOD does not define them. Note this in the method, or leave them as local keys.
- **The seed itself is wrong** on room routes. DISC and ROOM both show that DR-ROOM-02..13 are routed through BUILT_SCREENS, and only 14 and 15 are not built. The coordinator should correct seed_summary.json before RUN plans coverage.
- **Schema gap.** PER's findings.json leaves out code_refs and root_cause on 7 of 13 findings. Every other workstream meets the output contract.

No workstream invented a whole inventory that clashes with the seed. DISC's 93-row screen inventory extends the seed and does not replace it.

## 4. Completeness: what nobody covered

- **Runtime.** Everything is static. The RUN workstream has not reported. So we have no rendered layout, no 390 px check (only one low-confidence finding, F-ROOM-016), no dark-mode render, no keyboard or screen reader pass, and no performance figures. Every score is unscored on those weights.
- **Brief journeys BJ-01..36.** They are named in METHOD but absent from the seed, so nobody mapped them. That is a real gap in traceability to the 7-Dec brief.
- **Seed journeys with no finding or strength:** UJ-A15 (shared corporate content), UJ-B11 (map the line to its sandbox), UJ-D03 (RFP import), UJ-D04 (map the bank's scale), UJ-D10 (pre-bid questions), UJ-D13 (clarifications after submission), UJ-H03 (what content works), UJ-H06 (measure the pilot). PER's journey scoring touches D03 and D04, and strengths cover import, so the formal-bid gaps are mostly "looked at and found sound". UJ-A15, B11, H03 and H06 had no real look.
- **Screens with no finding:** DS-ADM-02 (owner groups), DS-GLB-12 and DS-GLB-13 (studio no-access and signed-out). The room side of the same pages is covered by F-ROOM-005. Nobody checked the studio versions.
- **Persona SYS** (system and AI agents) has no finding as a persona. AI covers the behaviour, but nobody set out what SYS may do without a human, which design/01 governs ("never publishes alone").
- **State machines with thin coverage:** meetings and actions (INT says read through only), enablement and partner (DS-ENB, DS-PTR: accessibility only), and bid submission and kit (PER-010 only). Nobody traced the security-pack sub-sheets or the LEG and SIZ four-eyes flows beyond DISC's placeholder note.
- **Existing client (EXC) and DR-ROOM-14/15** are unbuilt by design. They are correctly logged as future, with no further work needed now.
- **Accessibility of the room** got less depth than the studio. A11Y focused on the 34 legacy studio screens. Room pages had contrast and two small findings, and no keyboard walk-through even on paper.

## 5. Over-reach: recommendations that are really feature expansion

The workstreams were mostly disciplined. These remediations go past fixing the UX and should be dispositioned as Valuable enhancement or Future evolution, not Genuine current-release gap:

| Finding | Over-reach | Suggested disposition |
|---|---|---|
| F-AI-013 | Running the intake RFP through import and matcher into a light bid | Valuable enhancement. The current-release fix is a real file upload and honest wording. |
| F-BIZ-007 | New Work rights for MKT, PAR and a product-head role at P0 and P1 | Valuable enhancement; needs a product-owner decision. |
| F-BIZ-013 (merged) | Weights from SC-A22 settings | SC-A22 is Wave 3, so Future evolution. Labelling fixtures as samples is the current-release fix. |
| F-ROOM-014 | Stage tracker and a "why now" line on room home | Valuable enhancement. Nothing is broken today. |
| F-INT-008 | Suggested expert from the library owner, and answer write-back | Valuable enhancement. Prefilling the line ref is the proportionate fix. |
| F-PER-010 | Kit readiness as a seventh submission check | Needs product-owner confirmation that it is required. Otherwise Valuable enhancement. |
| F-AI-006 | One estimate service across three cost models | Partly expansion. The current-release fix is to label room figures as indicative. |
| F-TECH-009 | Automated Oracle suite before release | Sound engineering, but not a UX finding. Move it to the engineering backlog. |
| F-BIZ-006 | Stage-based page unlocking in the room | The configurable ladder is grounded (SC-A20 is Wave 1). Page unlocking is an extension. Split it out. |

We found no case of a placeholder dressed up as a defect. The known placeholders (SSO, sandbox keys, demo clock, the 10-Dec sweep items) are logged in DISC/placeholders.csv with the METHOD questions answered, and BIZ judged them sensibly.

## 6. Strengths

We sampled strengths against the code and found no inflated claim. Corroborated examples: the RoomPublisher allowlist; separate guest and staff routes; If-Match end to end; the invite page stripping the token from the address bar; honest demo notices on intake and review. Those notices are the reason we softened F-DISC-001's wording but kept its severity.

## 7. What the coordinator should do next

1. Apply the 21 merges, then renumber. That takes the register from 119 to 88 findings.
2. Fix the seed (room routes, the GLB-01 ids, the invite id) before RUN plans coverage.
3. Ask RUN to confirm, in this order: F-DISC-001 on H2 (create, approve, try to invite), F-TECH-001, the PER-001 direct-URL case, F-INT-007 timing, and the PER-002 reachability count.
4. Ask PER to fill code_refs and root_cause on its 7 incomplete findings.
5. Ship F-ROOM-002 inside the F-DISC-001 fix. Fixing the room pipeline first would expose another client's content to prospects.
