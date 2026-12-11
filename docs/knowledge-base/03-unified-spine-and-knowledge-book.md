# 03 · Unified Spine, Knowledge Book & P5 Handover

## 1. Canonical Unified Spine (`V220__unified_spine.sql`)

To eliminate duplicate account records and disconnected spreadsheets across modules, every workflow in Deal Studio anchors to one canonical relational spine served via `/api/deal-studio/v1/spine`:

| Table | Purpose | Key Invariants |
| --- | --- | --- |
| `DS_ORG_ORGANISATION` | Canonical prospect / customer master (`ORG_REF`, legal name, domain, country, CRM ID, BU) | Duplicate detection on legal name / domain; reused across all opportunities for the same bank |
| `DS_ORG_CONTACT` | Canonical person directory under an Organisation (`FULL_NAME`, title, department, email, locale) | Shared across pursuits; linked into Buying Committees without duplicating person records |
| `DS_OPP_PRODUCT` | Multi-product opportunity scope (`PRIMARY` / `SECONDARY` / `OPTIONAL`, candidate version, scope status) | Supports multi-product pursuits (e.g., eMACH.ai Wealth + Core); optimistic locking via `VERSION_NO` |
| `DS_OPP_STAKEHOLDER` | Decoupled pursuit-level Buying Committee (`PURSUIT_ROLE`, `AUTHORITY_STATUS`, influence, sentiment) | Links `DS_ORG_CONTACT` to `OPP_REF`; **AI never auto-confirms `AUTHORITY_STATUS`** |
| `DS_KNW_FACT` | Persistent Prospect / Customer Knowledge Book | Scoped to `ORG_ID` + optional `OPP_REF`; survives beyond a single pursuit into customer growth |
| `DS_CHG_IMPACT` | Cross-module Change Impact register (`OPEN` / `RESOLVED` / `DISMISSED`) | Tracks downstream ripple effects when product scope, RFP revisions, or facts change |

### Cross-Module Opportunity Context Bar
Rendered across Sales, Bid Workbench, Meetings, Commercial, and Handover screens (`OpportunityContextBar`), displaying live Organisation, Products, Stakeholders, Knowledge Book facts, Deal Room count, and Change Impacts — with inline product scope promotion/removal, stakeholder authority confirmation, and optimistic-lock stale-version conflict protection.

---

## 2. Prospect → Customer Knowledge Book (`DS_KNW_FACT`)

The Knowledge Book turns transient discovery notes and AI findings into durable institutional memory:

- **Lifecycle States:** `SUGGESTED` → `VERIFIED` | `DISPUTED` | `STALE` | `SUPERSEDED`
- **Fact Kinds:** `FACT`, `INFERENCE`, `ASSUMPTION`, `DECISION`
- **Visibility:** `INTERNAL` (default for all AI-generated candidates) or `CLIENT_SHAREABLE` (explicitly promoted by authorised humans)
- **Optimistic Concurrency:** Every status update checks `VERSION_NO` and returns `412 Precondition Failed` (`VERSION-STALE`) if another teammate modified the fact concurrently.
- **Evidence Link:** Every AI-suggested fact links directly to `DS_AI_CLAIM_EVIDENCE` → `DS_AI_EVIDENCE_SPAN` → `DS_AI_SOURCE_VERSION` → `DS_AI_SOURCE` (see Chapter 04).

---

## 3. Immutable Solution Baselines & P5 Delivery Handover (`V230`)

At P5 (Won / Delivery Handover — `DS-SEL-08`, `/api/deal-studio/v1/handover`), Deal Studio guarantees that what Sales and Presales promised is exactly what Delivery receives:

| Table | Purpose |
| --- | --- |
| `DS_HND_BASELINE` | Immutable SHA-256 snapshot of the frozen solution scope, mapped products, verified facts, and commitments |
| `DS_HND_COMMITMENT` | Structured delivery commitments with owner, due milestone, and status |

### Handover Governance Rules
1. **Open-Impact Guard:** Freezing a Solution Baseline is **blocked** while any `DS_CHG_IMPACT` record for the opportunity remains `OPEN`.
2. **Cryptographic Integrity:** Freezing computes a SHA-256 digest over the canonical baseline payload; superseding creates a new linked version while keeping prior baselines immutable.
3. **Four-Eyes Delivery Acceptance:** The person who froze the baseline cannot be the same person who accepts delivery handover.
4. **Offline Evidence Bundles:** External architecture diagrams, signed SOWs, or security sign-off packs can be attached directly on `DS-SEL-08` via `DS_OFFLINE_ARTIFACT` (`V231`).
