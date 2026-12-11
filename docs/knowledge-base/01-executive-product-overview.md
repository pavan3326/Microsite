# 01 · Executive & Product Overview

## 1. Product Purpose

The **Intellect Deal Acceleration Platform** unites internal pursuit orchestration with a private, interactive client buying experience. Rather than rebuilding research, RFP answers, commercial approvals, and handover packs from scratch for every deal, every interaction enriches one governed institutional memory.

> **Make selling easier. Make buying easier.** Every interaction builds knowledge; every pursuit becomes more intelligent.

---

## 2. One Platform, Two Isolated Experiences

| Dimension | **eMACH.ai Deal Studio** (Internal) | **eMACH.ai Deal Room** (External) |
| --- | --- | --- |
| **Audience** | Intellect Sales, Presales, Product, Commercial/Legal, Leadership, and Admin teams | Invited prospects and existing customer evaluation teams |
| **Runtime** | Angular 22 Studio app (port 5000) backed by Spring Boot API (port 8420) | Isolated Angular 22 Deal Room app (port 4200) |
| **Purpose** | Discover, qualify (P0–P5), research with AI, run RFP fitment, manage pricing/redlines, approve publication, and freeze P5 Delivery Handover | Explore executive narrative, solution journeys, approved fitment/evidence, sandbox access, security pack, and shared Q&A |
| **Visibility Rule** | Full internal context, battlecards, margins, AI Activity Centre, and governance controls | **Approved, client-ready content only.** Zero internal AI jobs, zero battlecards, zero internal strategy leakage |

---

## 3. End-to-End Operating Model (P0–P5 Lifecycle)

1. **Discover (P0 — Lead / Opportunity Signal):** Capture lead or direct RFP, link to canonical Organisation, launch background AI research (A01, A02, A04).
2. **Qualify (P1–P2 — Initial Interest, Demo & Bid/No-Bid):** Map primary/secondary Intellect products, confirm buying committee decision authority, run Bid/No-Bid qualification, upload offline discovery artifacts.
3. **Respond (P3 — RFP, Fitment & Solutioning):** Import RFP, extract requirements (A07), run multi-product capability fitment (A08 — explicit `UNKNOWN` when unverified), reuse approved Knowledge Library proof, draft cited responses (A09).
4. **Engage (P3–P4 — Private Deal Room):** Publish approved snapshot to an isolated Deal Room microsite, invite buying-team guests, track visits/downloads, answer buyer Q&A, manage sandbox readiness.
5. **Decide (P4 — Commercial, Discounts & Redlines):** Run commercial pricing, escalate strategic discounts (12%–18% executive approver), resolve legal/commercial contract redlines, lock final submission.
6. **Grow (P5 — Immutable Baseline & Delivery Handover):** Freeze SHA-256 Solution Baseline (blocked if open Change Impacts exist), record four-eyes Delivery acceptance, and retain validated knowledge in the Prospect → Customer Knowledge Book for future cross-sell and renewals.

---

## 4. Roles & Personas

In production with Enterprise SSO (ARX), **one person can hold multiple roles**, so a real deal typically involves only **3 to 5 people**. For testing fine-grained governance and four-eyes approvals, the platform models 23 role codes, with **5 core roles highlighted on the Deal Studio sign-in screen**:

| Core Role | Demo Persona | Login (`?demoUser=`) | Primary Responsibilities |
| --- | --- | --- | --- |
| **Sales Lead** | Sam Okafor | `sel` (`sam.okafor`) | Owns pursuits (P0–P5), Prospect Intelligence, Bid/No-Bid, Deal Room creation/invites, AI Activity Centre |
| **Functional Lead (Presales)** | Asha Rao | `fnl` (`asha.rao`) | RFP import, Bid Workbench answers, capability fitment, Knowledge Library reuse, solution verification |
| **Commercial & Deal Desk** | Sofia Costa | `com` (`sofia.costa`) | Pricing, discount guardrails, partner costs, contract redlines |
| **BU or Regional Head (Leadership)** | Elena Duarte | `buh` (`elena.duarte`) | Cross-pursuit Leadership Command Centre, Bid/No-Bid & exception approvals |
| **Platform Administrator** | Casey Morgan | `adm` (`casey.morgan`) | User access, metadata lists, governance policy, storage maintenance, AI Ops & connector readiness |

*Additional specialist governance roles (available under the collapsible "Show all governance & specialist roles" section on `/login`): Technical Lead (`tec`), Bid Manager (`bid`), Legal (`leg`), Executive Discount Approver (`fap`), Sales Operations (`sop`), Product Line Architecture (`pla`), Content Editor (`ced`), Security Officer (`sec`), Partner (`par`), and more.*

On **Deal Room**, all invited prospects and customers enter **one unified Deal Room microsite view** via their invite link (or the single "Open Deal Room microsite" button in demo mode), with zero role-selection friction.
