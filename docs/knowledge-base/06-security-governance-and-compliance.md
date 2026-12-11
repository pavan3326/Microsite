# 06 · Security, Governance & Compliance Manual

## 1. Two-App Isolation Boundary (Deal Studio vs Deal Room)

- **Separate Angular Applications & Routes:** Deal Room runs as its own standalone application (`app/ui/projects/deal-room/`) with zero imports of Deal Studio AI, internal battlecard, or commercial margin components.
- **Tokenised Guest Access:** Guests authenticate via room-scoped invite tokens (`DS_IAM_GUEST`). Revoking or expiring a guest link immediately invalidates access.
- **Explicit Publication Gate (`PUB-01`):**
  - AI-generated drafts (`DS_AI_DERIVED_ARTIFACT`) default to `VISIBILITY = 'INTERNAL'` and `APPROVAL_STATUS = 'DRAFT'`.
  - Direct publication of a `DRAFT` or `STALE` artifact is rejected with `409 LIFECYCLE-STATE`.
  - `COMPETITIVE_BATTLECARD` artifacts are **permanently blocked** from Deal Room publication (`403 ACCESS-NO-PERMISSION`), even after internal approval.

---

## 2. Authorisation, Segregation of Duties & Four-Eyes Controls

- **Server-Side RBAC & Field Policy (`FieldPolicyService`):** Every API endpoint validates the authenticated `Caller` and screen/role permissions on the server — UI hiding is never treated as security (`SEC-01`).
- **Four-Eyes Approval Enforcement:**
  - **Bid Line Sign-Off:** A line author or owner cannot sign off their own response (`403 LINE-FOUR-EYES`).
  - **Admin Access Grants:** Grant requesters cannot approve their own role grants (`403 ADMIN-FOUR-EYES`).
  - **P5 Delivery Handover:** The person who freezes a Solution Baseline cannot accept delivery handover.
  - **Strategic Discounts:** Discounts between 12% and 18% require Executive Approver (`FAP`) sign-off; BUH cannot bypass the ceiling.
- **Optimistic Concurrency Control:** Knowledge Book facts, Stakeholders, Opportunity Products, Review Tasks, Contract Redlines, and Sandbox records enforce `VERSION_NO` checks, returning `412 Precondition Failed` (`VERSION-STALE`) rather than silently overwriting a teammate's edit.

---

## 3. Audit Trail & Event Outbox

- **Insert-Only Audit Log (`V4__audit_insert_only.sql`):** Sensitive state transitions are recorded immutably.
- **Transactional Outbox (`DS_JOB_OUTBOX` / `OutboxService`):** Every material business event (`AiJobQueued`, `AiReviewTaskDecided`, `AiDependentsMarkedStale`, `AiArtifactApproved`, `AiArtifactPublishedToRoom`, baseline freeze, redline resolution) is persisted inside the same database transaction as the state change.

---

## 4. File Upload Integrity & Storage Hygiene

- **Strict Validation:** Offline uploads (`OfflineArtifactService`) and Room documents enforce a 25 MB maximum size limit, allowlisted extensions/MIME types, and SHA-256 content digests.
- **Orphan Prevention & Cleanup:** Failed uploads roll back cleanly, and `/api/deal-studio/v1/admin/storage` provides an audited sweep to remove unreferenced blobs without touching active documents.

---

## 5. AI Safety & Prompt-Injection Guardrails

- **Untrusted Input Sanitisation (`PromptInjectionSanitiser`, `SEC-02`/`SEC-03`):** All external source text is scanned before persistence; adversarial instructions (override prompts, grant admin/Deal Room access, auto-approve claims, exfiltrate secrets) are redacted to `[REDACTED-UNTRUSTED-DIRECTIVE]`, marked `QUARANTINED`, and downgraded to `UNVERIFIED`.
- **Zero Auto-Authority:** AI agents never auto-confirm stakeholder `AUTHORITY_STATUS`, never issue Deal Room invites, and never auto-approve Knowledge Book facts.
- **Honest Readiness Disclosure:** Unconfigured connectors (`WEB_RESEARCH`, `MSOCK_SHERLOCK`, `CRM_SYNC`) and local deterministic model adapters declare their exact status openly so users never mistake fixture output for live external research.
