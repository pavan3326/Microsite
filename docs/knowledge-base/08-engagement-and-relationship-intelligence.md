# Chapter 08: Engagement & Relationship Intelligence (Companion 04 · V246)

**Audience:** Sales, Presales, Product, Technology, Commercial, Leadership, Architects  
**Schema:** Flyway `V246__engagement_relationship_intelligence.sql`  
**API Prefix:** `/api/deal-studio/v1/engagements`

---

## 1. Purpose & Core Principle

Enterprise banking pursuits span months or years and involve overlapping meetings, demonstrations, workshops, RFP clarifications, evaluations, and commercial discussions. Engagement & Relationship Intelligence transforms every interaction into reusable institutional memory on one principle:

> **Capture information once. Derive multiple experiences from the same canonical record.**

- Never requires an active opportunity or formal RFP to begin capturing relationship history (supports pre-opportunity prospect engagement on `ORG_ID` alone).
- Preserves institutional memory across multiple simultaneous pursuits, prospect-to-customer transitions, and account ownership handovers.
- Embedded directly inside existing Deal Studio workspaces (`/sales/ds-sel-09` Prospect Brief) with zero extra top-level navigation.

---

## 2. Canonical Data Model (`V246`)

| Table | Purpose |
| --- | --- |
| `DS_ENG_TYPE_CONFIG` | Configurable engagement taxonomy seeded with 14 categories (Relationship, Executive, Discovery, Demonstration, Workshop, RFP, Evaluation, Commercial, Due diligence, Customer interaction, Internal, Milestone, Customer development, Other). Repeatable and never hard-coded. |
| `DS_ENG_RECORD` | Canonical engagement entity anchored to `ORG_ID` with separate engagement `STATUS` (`DRAFT`/`PLANNED`/`SCHEDULED`/`COMPLETED`/`RESCHEDULED`/`CANCELLED`) and `AI_ANALYSIS_STATUS` (`NOT_RUN`/`QUEUED`/`RUNNING`/`COMPLETED`/`FAILED`), confidentiality (`INTERNAL`/`RESTRICTED`/`CLIENT_SHAREABLE`), demo modules, customer feedback, notes/transcript, and optimistic lock `VERSION_NO`. |
| `DS_ENG_OPPORTUNITY` | Many-to-many link allowing one canonical engagement to serve multiple opportunities without duplicating records. |
| `DS_ENG_PRODUCT` | Many-to-many product and module coverage per engagement. |
| `DS_ENG_STAKEHOLDER` | Many-to-many link to `DS_ORG_CONTACT` stakeholders with attendance tracking. |
| `DS_ENG_SCHEDULE_HIST` | Immutable rescheduling & cancellation history preserving `ORIGINAL_PLANNED_AT` whenever dates change. |
| `DS_ENG_OUTCOME` | Structured Decisions, Commitments, Actions, Risks, and Open Questions with explicit `INTERNAL` vs `CLIENT_SHAREABLE` visibility. |

---

## 3. Derived Experiences & REST API

| Endpoint | Capability |
| --- | --- |
| `GET /api/deal-studio/v1/engagements/types` | Configurable engagement taxonomy for Quick & Detailed Capture. |
| `POST /api/deal-studio/v1/engagements` | 1-minute Quick Capture & progressive Detailed Capture; auto-links organisation & products; optional non-blocking AI analysis trigger. |
| `GET /api/deal-studio/v1/engagements/timeline` | Dynamically derives **Chronological Feed**, **Team Swimlanes** (`SALES`, `PRESALES`, `PRODUCT`, `TECHNOLOGY`, `COMMERCIAL`, `CUSTOMER`, `AI`), **Planned vs Actual** schedule variance, **Stakeholder Timeline** (`contactId`), **Organisation Relationship Timeline** (`orgId`), and real operational analytics (distinguishing meaningful engagements from passive Deal Room page views). |
| `POST /api/deal-studio/v1/engagements/{engId}/reschedule` | Optimistic-locked rescheduling that writes `DS_ENG_SCHEDULE_HIST` without overwriting `originalPlannedAt`. |
| `POST /api/deal-studio/v1/engagements/{engId}/outcomes` | Record Decisions, Commitments, Actions, Risks, or Open Questions with visibility controls. |
| `POST /api/deal-studio/v1/engagements/{engId}/analyze` | Queues non-blocking `ENGAGEMENT_ANALYSIS` job in `AiJobWorker` (`PromptInjectionSanitiser` + duplicate protection + Knowledge Book Review Queue provenance). |
| `GET /api/deal-studio/v1/engagements/prep` | Contextual **Meeting & Demo Preparation Brief** (already demonstrated modules, open customer questions, pending actions, recent feedback, and evidence-backed next-best-action suggestions). |
| `GET /api/deal-studio/v1/engagements/client-milestones` | Strict Deal Room publication boundary returning **only** `CLIENT_SHAREABLE` engagements and outcomes (zero `INTERNAL` or `RESTRICTED` leakage). |

---

## 4. Reference Acceptance Verification

Verified end-to-end by `EngagementRelationshipIntelligenceTest` (Bank Danamon 9-month multi-opportunity scenario):
- Pre-opportunity engagement capture (`orgId` only), repeated demonstrations, multi-product & multi-stakeholder links.
- Single canonical executive briefing shared across Wealth and Corporate Cross-Sell opportunities without duplication.
- Rescheduling history preserving original planned timestamps.
- Asynchronous `ENGAGEMENT_ANALYSIS` AI job completion without altering engagement status or blocking the user.
- Strict Deal Room isolation verified at API/service level.
