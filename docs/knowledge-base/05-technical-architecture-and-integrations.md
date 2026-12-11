# 05 · Technical Architecture & Integration Guide

## 1. Technology Stack

| Layer | Technology | Location |
| --- | --- | --- |
| **Deal Studio UI** | Angular 22 (standalone components, Signals, OnPush), TypeScript, SCSS | `app/ui/projects/studio/` (port 5000) |
| **Deal Room Microsite UI** | Angular 22 isolated app sharing design tokens | `app/ui/projects/deal-room/` (port 4200) |
| **Shared UI & API Libraries** | `@wc/core`, `@wc/ui`, `@wc/api` | `app/ui/projects/wc-*` |
| **Backend API** | Spring Boot 3.3.5, Java 21, Spring JDBC (`JdbcClient`), Maven | `app/api/` (port 8420) |
| **Database & Migrations** | Flyway (56+ migrations, `V1`–`V245`); H2 Oracle-compatibility mode locally, Oracle 19c in production | `app/db/migration/common/` |
| **Binary Object Storage** | `DocumentObjectStorage` SPI (local filesystem `/tmp/dealstudio-objects` or S3/OCI cloud bucket) | `com.intellect.dealstudio.storage` |

---

## 2. Live REST API Directory

All Deal Studio endpoints run behind `WebConfig.API` (`/api/deal-studio/v1`), except Commercial and Sandbox which use `/api/ds/v1`:

| Domain | Base Path | Key Capabilities |
| --- | --- | --- |
| **Session & Health** | `/api/deal-studio/v1/session`, `/health` | Demo/ARX auth session, caller roles, health checks |
| **Unified Spine** | `/api/deal-studio/v1/spine` | Organisations, Contacts, Opportunity Products, Stakeholders, Knowledge Book Facts, Change Impacts |
| **Pursuit & Sales** | `/api/deal-studio/v1/pursuit` | Leads, P0–P5 opportunities, Bid/No-Bid, stage transitions |
| **Engagement** | `/api/deal-studio/v1/engagement` | Prospect Intelligence, Buying Committee, Leadership Pipeline (`DS-LDR-01`) |
| **Bid & RFP Workbench** | `/api/deal-studio/v1/bids`, `/bids/{bidRef}`, `/bids/{bidRef}/submission` | Bid setup, RFP import, line answers, four-eyes sign-off, submission lock |
| **Knowledge Library** | `/api/deal-studio/v1/knowledge` | Approved proof items, reusable answers, Ask an Expert |
| **Deal Room Workspace** | `/api/deal-studio/v1/rooms` | Room creation (optional bid), sections, documents, guest invites/revocation, Q&A, telemetry |
| **Meetings** | `/api/deal-studio/v1` (meetings) | Meeting scheduling, minutes draft/confirm with action owner/date rules |
| **Commercial** | `/api/ds/v1/commercial` | Quotes, discount thresholds (incl. 12%–18% `FAP` executive approval), contract redlines |
| **Sandbox** | `/api/ds/v1/sandbox` | Sandbox requests, Day-0 readiness checks, optimistic-locked concurrent updates (`V245`) |
| **Delivery Handover** | `/api/deal-studio/v1/handover` | SHA-256 immutable Solution Baselines, open-impact guard, four-eyes acceptance (`V230`) |
| **Offline Artifacts** | `/api/deal-studio/v1/artifacts` | Unified 25 MB SHA-256 document uploads across Handover, Bid/No-Bid, Meetings, Submission (`V231`) |
| **Autonomous AI Engine** | `/api/deal-studio/v1/ai` | `POST/GET /jobs`, `/cancel`, `/retry`, `/events`, `/connectors`, `/review-queue`, `/decide`, `/facts/{id}/evidence`, `/fitment`, `/dependencies/mark-stale`, `/artifacts`, `/approve`, `/publish`, `/ops/overview`, `/ops/policies/{code}/toggle` |
| **Admin & Storage** | `/api/deal-studio/v1/admin`, `/admin/storage`, `/lists`, `/settings/...` | People/grants, segregation of duties, reference lists, storage orphan cleanup |

---

## 3. Flyway Schema Evolution Highlights (`V210`–`V245`)

- `V213`–`V214`: Bid-optional Deal Rooms, customizable sections, and room documents
- `V220`: Unified Spine (`DS_ORG_ORGANISATION`, `DS_ORG_CONTACT`, `DS_OPP_PRODUCT`, `DS_OPP_STAKEHOLDER`, `DS_KNW_FACT`, `DS_CHG_IMPACT`)
- `V221`: Object storage keys and SHA-256 metadata for room documents
- `V222`: Relational Commercial pricing, discounts, and contract redlines
- `V230`: Immutable Solution Baselines & P5 Delivery Handover (`DS_HND_BASELINE`, `DS_HND_COMMITMENT`)
- `V231`: Unified Offline Artifact Uploads (`DS_OFFLINE_ARTIFACT`)
- `V232`: Demo Spine seed (`Ashcombe & Hale Private Bank`, `OPP-2027-014`)
- `V240`: Durable AI Job Runtime (`DS_AI_JOB`, `DS_AI_JOB_STEP`, `DS_AI_JOB_EVENT`)
- `V241`: Evidence Provenance, Connector Config & Review Queue (`DS_AI_SOURCE`, `DS_AI_SOURCE_VERSION`, `DS_AI_EVIDENCE_SPAN`, `DS_AI_CLAIM_EVIDENCE`, `DS_AI_REVIEW_TASK`, `DS_AI_CONNECTOR_CONFIG`)
- `V242`: Multi-Product Fitment & Stale Dependencies (`DS_AI_RFP_FITMENT`, `DS_AI_DEPENDENCY_LINK`)
- `V243`: Versioned Derived Artifacts & Publication Boundary (`DS_AI_DERIVED_ARTIFACT`)
- `V244`: Freshness Refresh Policies & AI Usage Ledger (`DS_AI_REFRESH_POLICY`, `DS_AI_USAGE_LEDGER`)
- `V245`: Relational Sandbox Requests & Day-0 Readiness (`DS_SANDBOX_*`)

---

## 4. Enterprise Integration Wiring Guide (Next-Phase Credentials)

The platform ships with clean Service Provider Interfaces (SPIs) so enterprise systems can be plugged in without rewriting business workflows:

1. **Live Enterprise LLM (`AiModelProvider`):** Implement `com.intellect.dealstudio.ai.AiModelProvider` for your approved provider (OpenAI / Azure OpenAI / Anthropic / Vertex AI), return `isLiveModelConfigured() = true`, wire token/cost calculation into `ModelSynthesisResult`, and store API keys in Replit Secrets / Vault (never in code).
2. **External Research, MSOCK/Sherlock & CRM (`SourceConnector`):** Implement `com.intellect.dealstudio.ai.SourceConnector` for `WEB_RESEARCH`, `MSOCK_SHERLOCK`, and `CRM_SYNC`, update their status in `DS_AI_CONNECTOR_CONFIG` from `NOT_CONFIGURED` to `AVAILABLE`, and route all untrusted external text through `PromptInjectionSanitiser`.
3. **Cloud Object Storage (`DocumentObjectStorage`):** Configure S3/OCI bucket credentials via environment secrets; `StorageConfig` automatically switches from local filesystem to cloud storage while preserving SHA-256 verification and orphan cleanup.
4. **Enterprise SSO (ARX):** Replace `DemoAuthProvider` with the production `WcAuthProvider` OIDC/ARX adapter; both Deal Studio and Deal Room login pages automatically hand off directly to SSO when `DemoAuthProvider` is omitted.
