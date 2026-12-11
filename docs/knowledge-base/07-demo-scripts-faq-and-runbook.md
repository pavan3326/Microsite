# 07 · Demo Scripts, FAQ & Operations Runbook

## 1. Three-Minute Executive Demo Script

1. **Simplified Role Entry (`/login` on port 5000):** Point out the 5 core deal roles (Sales Lead, Functional Lead, Commercial, BU Head, Admin) — explaining that in production SSO one person holds multiple roles, while 18 specialist governance roles sit cleanly behind the collapsible toggle for four-eyes testing. Click **Sam Okafor (Sales lead)**.
2. **Unified Spine & Live Context (`DS-SEL-04`):** Select **Ashcombe & Hale Private Bank (`OPP-2027-014`)**. Highlight the **Opportunity Context Bar** showing the canonical Organisation (`ORG-AH-2027`), primary product (`eMACH.ai Wealth`), stakeholders, Knowledge Book facts, Deal Room, and Change Impacts.
3. **Non-Blocking AI Engine & Evidence Review:** Click the **✦** icon in the top header to open the **AI Activity Centre**. Launch **A01 (Prospect Intelligence)** or **A02 (Strategic Priorities)** for `OPP-2027-014`. Close the drawer and click another page to show zero blocking. Re-open → **Review** tab → inspect the linked evidence span and click **Approve to Knowledge Book**.
4. **Fitment & Publication Gate:** Launch **A08 (Product Fitment)** and **A11 (Client Collateral Draft)** → open **Fitment & Drafts** → point out the explicit `UNKNOWN` verdict (zero hallucination while MSOCK is not configured) and the two-step **Approve internal → Publish to Deal Room** gate.
5. **AI Ops & Leadership View:** Open **Ops & Connectors** to show live job/unit metrics, toggleable freshness policies, and honest connector status. Optionally switch to **Elena Duarte (BU Head)** to show cross-pursuit visibility in the **Leadership Command Centre**.
6. **Unified Prospect Deal Room (port 4200):** Open `/login` on port 4200, click **Open Deal Room microsite**, and confirm prospects see one clean, unified microsite with zero internal AI jobs or battlecards.

---

## 2. Fifteen-Minute Deep-Dive Demo Additions

- **Offline Document Upload:** Upload a sample PDF on **Bid / No-Bid (`DS-SEL-05`)** or **Handover (`DS-SEL-08`)** and show SHA-256 verification and live progress.
- **Commercial & Redlines:** Show strategic discount escalation (`12%–18%` → Executive Approver `FAP`) and contract redline resolution.
- **P5 Immutable Handover (`DS-SEL-08`):** Freeze a Solution Baseline, inspect its SHA-256 hash, and demonstrate the open-impact guard and four-eyes delivery acceptance.
- **Stale Propagation (`KN-02`):** Explain how an RFP amendment or fact update automatically flags downstream fitment and drafts `STALE` and blocks publication until refreshed.

---

## 3. Stakeholder Frequently Asked Questions (FAQ)

**Q: Do we really need 23 people to run a deal?**  
A: No. In production with SSO, one person holds multiple roles, so a normal pursuit needs only 3–5 people (Sales, Presales, Leadership, and optionally Commercial/Legal). The extra roles exist in demo mode so every governance and four-eyes approval boundary can be verified independently.

**Q: Can AI accidentally leak internal battlecards or unverified claims to a prospect?**  
A: No. Deal Room is a separate application with zero access to internal AI tables. Every AI draft starts `INTERNAL` + `DRAFT`, requires explicit human approval before publication (`PUB-01`), and competitive battlecards are permanently blocked from Deal Room publication.

**Q: What happens if a user closes their browser while AI is analysing an RFP?**  
A: Nothing is lost. AI jobs execute on the server with persisted step checkpoints (`DS_AI_JOB` / `DS_AI_JOB_STEP`). Re-opening Deal Studio on any device shows the live status or completed results in the AI Activity Centre.

**Q: Why do external connectors show `NOT_CONFIGURED` right now?**  
A: By design. Until Intellect supplies live API credentials for an enterprise LLM, MSOCK/Sherlock, CRM, and public web search, the platform reports `NOT_CONFIGURED` / deterministic fixture mode honestly instead of fabricating external research.

---

## 4. Operations & Troubleshooting Runbook

### Running Locally / on Replit
- **Backend API (port 8420):** `bash app/api/tools/run-workspace.sh` (Java 21, Spring Boot `local` profile, H2 Oracle-mode in-memory DB, Flyway auto-migrates `V1`–`V245`).
- **Deal Studio UI (port 5000):** `cd app/ui && NG_CLI_ANALYTICS=false node tools/merge-root-bundle.mjs --app studio && NG_CLI_ANALYTICS=false npx ng serve studio -c live --host 0.0.0.0 --port 5000`
- **Deal Room UI (port 4200):** `cd app/ui && NG_CLI_ANALYTICS=false node tools/merge-root-bundle.mjs --app deal-room && NG_CLI_ANALYTICS=false npx ng serve deal-room -c live --host 0.0.0.0 --port 4200`

### Running Verification Suites
- **Backend AI + Spine + Handover Acceptance Tests (Java 21):**
  ```bash
  export JAVA_HOME="$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")"
  cd app/api && mvn test -Dtest=AiJobRuntimeAcceptanceTest,AiWave2ProvenanceAcceptanceTest,AiWaves3To5AcceptanceTest,BankDanamonSpineAcceptanceTest,SolutionBaselineHandoverTest
  ```
- **Deal Studio Production Build:**
  ```bash
  cd app/ui && NG_CLI_ANALYTICS=false npx ng build studio --configuration=production
  ```

### Common Checks
- **Blank preview or stale API after backend merge:** Restart the `Backend API` workflow so Spring Boot recompiles and applies any new Flyway migrations.
- **412 Precondition Failed (`VERSION-STALE`):** Expected optimistic-locking protection when two users edit the same fact, stakeholder, product, or review task simultaneously; refresh and re-apply.
