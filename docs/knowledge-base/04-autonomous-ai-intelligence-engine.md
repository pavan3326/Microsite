# 04 · Autonomous AI Research & Intelligence Engine (Waves 1–5)

## 1. Design Philosophy

AI in Deal Studio is a **horizontal, non-blocking, evidence-led platform capability** — never a blocking modal and never an ungrounded chatbot:

- **Server-side durable execution:** Every AI request returns `202 Accepted` immediately with a job ID. Users can close the drawer, switch opportunities, refresh, or log out without losing work.
- **No fabricated claims or fake percentages:** Unconfigured external connectors honestly report `NOT_CONFIGURED`; unverified product capabilities explicitly report `UNKNOWN`; indeterminate runs omit fake progress percentages (`UX-05`).
- **Human-in-the-loop governance:** AI writes `SUGGESTED` internal candidates only. Promoting facts to `VERIFIED` or publishing artifacts to a client Deal Room always requires explicit authorised human action (`KN-01`, `PUB-01`).

---

## 2. Durable AI Job Runtime (`V240`)

Tables: `DS_AI_JOB`, `DS_AI_JOB_STEP`, `DS_AI_JOB_EVENT` · Endpoint prefix: `/api/deal-studio/v1/ai`

| Guarantee | Code | Behaviour |
| --- | --- | --- |
| **Crash / Restart Recovery** | `RT-01` | Workers acquire a time-bounded lease (`LEASE_OWNER`, `LEASE_EXPIRES_AT`). If a worker dies mid-step, expired leases are automatically re-queued and resume from the last `COMPLETED` step checkpoint without duplicating findings. |
| **Idempotency** | `RT-02` | `POST /jobs` honours `Idempotency-Key` scoped per user. Replaying the same payload returns the existing job; reusing the key with a different payload returns `422 VAL-IDEMPOTENCY`. |
| **Budget Guardrails & Retry** | `RT-03` | Jobs enforce `BUDGET_MAX_UNITS`. Hitting the ceiling stops cleanly in `PARTIAL` state preserving completed checkpoints; `POST /jobs/{id}/retry` spawns a linked child job reusing completed checkpoints. |
| **Cooperative Cancellation** | `UX-03` | `POST /jobs/{id}/cancel` stops cleanly before the next step while preserving already-completed checkpoints. |
| **Server-Side RBAC** | `SEC-01` | Every job submission, listing, review decision, and event query re-validates Deal Studio screen policy and write roles server-side. Deal Room exposes zero AI job endpoints or UI. |

---

## 3. Complete Catalogue of AI Agents (A01–A13)

| Code | Job Type (`jobType`) | Wave | Primary Output & Governance Rule |
| --- | --- | --- | --- |
| **A01** | `PROSPECT_RESEARCH` | Wave 2 | Canonical prospect & product readiness findings → `DS_KNW_FACT` (`SUGGESTED`) + `DS_AI_REVIEW_TASK` |
| **A02** | `STRATEGIC_PRIORITIES` | Wave 2 | Strategic priority & transformation framing → `DS_KNW_FACT` (`STRATEGY`) + evidence citation |
| **A03** | `TECH_LANDSCAPE` | Wave 4 | Versioned `TECH_LANDSCAPE` draft (`DS_AI_DERIVED_ARTIFACT`, `INTERNAL`) |
| **A04** | `STAKEHOLDER_MAP` | Wave 2 | Buying committee coverage & gap analysis — **never auto-confirms authority or grants Deal Room access** |
| **A05** | `REGULATORY_BRIEF` | Wave 4 | Versioned `REGULATORY_BRIEF` internal compliance draft |
| **A06** | `COMPETITIVE_INTEL` | Wave 4 | Versioned `COMPETITIVE_BATTLECARD` — **permanently blocked from Deal Room publication (`PUB-01`)** |
| **A07** | `RFP_EXTRACTION` | Wave 3 | Extracts structured RFP requirements linked to `RFP_REVISION` dependency edges (`DS_AI_RFP_FITMENT`) |
| **A08** | `PRODUCT_FITMENT` | Wave 3 | Multi-product capability fitment across `DS_OPP_PRODUCT`; emits explicit `UNKNOWN` when unsupported/unverified |
| **A09** | `RESPONSE_SYNTHESIS` | Wave 3 | Cited `RESPONSE_DRAFT` linked via `DS_AI_DEPENDENCY_LINK` to cited `DS_KNW_FACT` rows |
| **A10** | `STRATEGY_BRIEF` | Wave 4 | Versioned `WIN_STRATEGY` executive brief (`INTERNAL`) |
| **A11** | `COLLATERAL_DRAFT` | Wave 4 | Versioned `COLLATERAL_DRAFT` — gated by two-step Approve → Publish (`PUB-01`) |
| **A12** | `ENGAGEMENT_SUMMARY` | Wave 5 | Permitted Deal Room engagement digest (`ENGAGEMENT_WEEKLY_7D` cadence) |
| **A13** | `OUTCOME_LEARNING` | Wave 5 | Post-decision / handover outcome lesson candidates (`OUTCOME_LEARNING_30D` cadence) |

---

## 4. Evidence Provenance, Review Queue & Prompt-Injection Protection (`V241`)

Every research finding creates a verifiable provenance chain:
`DS_AI_SOURCE` → `DS_AI_SOURCE_VERSION` (SHA-256 hash + sanitisation status) → `DS_AI_EVIDENCE_SPAN` (locator + quoted excerpt + confidence) → `DS_AI_CLAIM_EVIDENCE` (grade `STRONG`/`MODERATE`/`WEAK`/`UNVERIFIED`) → `DS_KNW_FACT` + `DS_AI_REVIEW_TASK`.

- **Prompt-Injection Sanitiser (`PromptInjectionSanitiser`, `SEC-02`/`SEC-03`):** Scans untrusted source text for override instructions, privilege escalation, system prompt exfiltration, or role impersonation. Adversarial text is redacted to `[REDACTED-UNTRUSTED-DIRECTIVE]`, marked `QUARANTINED`, and downgraded to `UNVERIFIED` evidence grade.
- **Optimistic-Locked Review Queue (`KN-01`):** `POST /api/deal-studio/v1/ai/review-queue/{taskId}/decide` requires `expectedVersion`. `APPROVE` promotes `DS_KNW_FACT` to `VERIFIED`; `REJECT` marks it `DISPUTED`; stale versions return `412 Precondition Failed` (`VERSION-STALE`).

---

## 5. Stale Dependency Tracking (`V242`), Publication Boundary (`V243`) & AI Ops (`V244`)

- **Stale Propagation (`KN-02`):** `POST /api/deal-studio/v1/ai/dependencies/mark-stale` accepts `sourceType` (`FACT`, `RFP_REVISION`, or `PRODUCT_SCOPE`) and `sourceId`, flagging all downstream `DS_AI_RFP_FITMENT` and `DS_AI_DERIVED_ARTIFACT` rows as `IS_STALE = 1` with a reason. Stale drafts cannot be approved or published until refreshed.
- **Strict Publication Boundary (`PUB-01`):**
  1. All AI artifacts start as `APPROVAL_STATUS = 'DRAFT'` and `VISIBILITY = 'INTERNAL'`.
  2. `POST /artifacts/{id}/approve` moves non-stale drafts to `APPROVED_INTERNAL`.
  3. `POST /artifacts/{id}/publish` requires `APPROVED_INTERNAL`, `IS_STALE = 0`, and non-battlecard kind before promoting to `PUBLISHED_TO_ROOM` + `CLIENT_READY`.
- **AI Operations & Freshness Schedules (`V244`):** `GET /api/deal-studio/v1/ai/ops/overview` aggregates job counts, pending reviews, stale items, `DS_AI_USAGE_LEDGER` unit/spend totals, connector readiness, and toggleable freshness policies (`ORG_PROFILE_90D`, `NEWS_STAKEHOLDERS_30D`, `ENGAGEMENT_WEEKLY_7D`, `OUTCOME_LEARNING_30D`).
