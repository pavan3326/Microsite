# 02 · Role-by-Role User Guides & Playbooks

## 1. Sales Lead Playbook (`sam.okafor` / `?demoUser=sel`)

### A. Managing Pursuits (Leads & P0–P5 Opportunities — `DS-SEL-04`)
1. Open **Leads & P0–P5 Opportunities** from the left navigation rail.
2. Filter by stage (`All`, `P0`–`P5`) or click **Capture lead / RFP** to register a new opportunity.
3. Click any opportunity (for example **Ashcombe & Hale Private Bank**, `OPP-2027-014`) to open its detail workspace.
4. Inspect the **Opportunity Context Bar** at the top of the detail card:
   - Canonical Organisation badge (`ORG-AH-2027`)
   - Mapped Intellect product badges (`eMACH.ai Wealth · PRIMARY`) with inline promote/remove controls
   - Stakeholder count & inline decision-authority confirmation controls
   - Knowledge Book fact count & Deal Room link
   - Click **Connected context & impacts** to inspect or resolve open Change Impacts.

### B. Running Bid / No-Bid (`DS-SEL-05`) & Offline Uploads
- Open **Bid / No-Bid** from the opportunity card to record qualification scores and go/no-go rationale.
- Use the embedded **Offline Document Upload** panel (also available on Meetings `DS-MTG-01`, Submission `DS-BID-11`, and Handover `DS-SEL-08`) to attach external PDFs, DOCX, PPTX, XLSX, or ZIP bundles up to 25 MB with automatic SHA-256 integrity hashing and live upload progress.

### C. Prospect Intelligence (`DS-SEL-09`) & Deal Room Access (`DS-SEL-01`)
- Open **Prospect Intelligence** to view account firmographics, strategic triggers, incumbent stack, and the **Buying Committee** — newly invited Deal Room guests appear automatically, and returning guest visits keep last-seen timestamps current.
- Open **Room Access** to create/publish a Deal Room (with or without a formal RFP bid), toggle visible sections, upload client-facing documents, invite guests with expiring tokenized links, revoke/reissue links, and respond to buyer Q&A.

### D. Using the Global AI Activity Centre (`✦` Header Button)
- Click the sparkle icon (`✦`) in the top-right header from **any** Deal Studio screen.
- Select an agent (`A01`–`A13`), confirm the opportunity reference (e.g. `OPP-2027-014`), and click **Run**.
- Close the drawer or switch pages freely — jobs run durably on the server.
- Open the **Review** tab to inspect evidence citations and click **Approve to Knowledge Book** or **Reject**.
- Open **Fitment & Drafts** to review multi-product fitment and approve/publish client-ready drafts.

---

## 2. Presales / Functional Lead Playbook (`asha.rao` / `?demoUser=fnl`)

1. **Bid Set-up & RFP Import (`DS-BID-01`–`03`):** Create a bid workspace, upload the client RFP file, map requirement rows and scale values, and assign section owners.
2. **Bid Workbench (`DS-BID-04`):** Answer functional and technical lines, pull verified proof and reusable answers from the **Knowledge Library**, and route genuine product gaps to owners.
3. **AI-Assisted Fitment & Drafting:** Trigger **A07 (RFP Extraction)**, **A08 (Multi-Product Fitment)**, and **A09 (Cited Response Synthesis)** from the AI Activity Centre. Any unverified capability is explicitly flagged `UNKNOWN` so presales experts focus only on real gaps.
4. **Meetings & Minutes (`DS-MTG-01`):** Record discovery/solution review meetings, draft action items with owners and due dates, and confirm minutes (enforcing owner/date completeness).
5. **Submission Check & Lock (`DS-BID-11`):** Run readiness checks, complete four-eyes sign-off (authors cannot sign off their own lines), export, and lock the bid.

---

## 3. Commercial & Legal Playbook (`sofia.costa` / `?demoUser=com`, `fap`, `leg`)

1. **Commercial Pricing & Discount Guardrails:** Build commercial quotes stored relationally (`V222`), with tiered approval limits:
   - Standard discounts within BU threshold: Commercial / BUH approval.
   - Strategic discounts (12%–18%): Escalated automatically to the Executive Discount Approver (`FAP`) with mandatory rationale.
2. **Contract Redlines:** Track open legal/commercial redlines with optimistic locking and role guards; resolve redlines with version snapshots before client sharing.

---

## 4. Leadership / BU Head Playbook (`elena.duarte` / `?demoUser=buh`)

1. Open the **Leadership Command Centre (`DS-LDR-01`)** for cross-pursuit visibility across all opportunities: pipeline by P0–P5 stage, buyer engagement signals, stalled pursuits, and exception approvals.
2. Open the **AI Activity Centre → Ops & Connectors** tab to review portfolio-wide AI job counts, pending human reviews, stale artifacts needing refresh, and connector readiness.

---

## 5. Platform Administrator Playbook (`casey.morgan` / `?demoUser=adm`)

- **People & Access (`DS-ADM-01`–`03`):** Manage users, role grants, four-eyes access approvals, and segregation-of-duties rules per business unit.
- **Lists & Metadata:** Configure controlled drop-down lists and product line catalogues.
- **Storage Maintenance:** Run orphan cleanup sweeps (`/api/deal-studio/v1/admin/storage`) to remove unreferenced blobs from local or cloud object storage while preserving active documents.
- **AI Operations:** Monitor usage ledger, connector readiness (`SPINE_INTERNAL`, `WEB_RESEARCH`, `MSOCK_SHERLOCK`, `CRM_SYNC`), and enable/pause freshness cadence policies (`ORG_PROFILE_90D`, `NEWS_STAKEHOLDERS_30D`, `ENGAGEMENT_WEEKLY_7D`, `OUTCOME_LEARNING_30D`).

---

## 6. Prospect / Customer Deal Room Guide (Port 4200)

1. Guests arrive via their private invite link (or click **Open Deal Room microsite** in demo mode).
2. Every guest sees the same clean, unified microsite containing only approved, client-shareable material:
   - Executive overview and proposed solution
   - Shared RFP responses and approved proof documents
   - Sandbox request & Day-0 readiness status
   - Collaborative Q&A thread with the Intellect pursuit team
3. Revoked or expired guest links lose access immediately.
