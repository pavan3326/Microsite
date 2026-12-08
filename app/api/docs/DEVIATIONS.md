# Deal Studio API: where we differ from the house rules, and why

The house rules were written for the eMACH Wealth PMS services. Deal Studio is a separate product with its own
schema and its own UI contract, so a few rules do not fit. Each difference below is deliberate.

| House rule | What we do instead | Why |
|---|---|---|
| R1.1 package `com.intellect.wealth.<svc>`, one service per area | One service, package `com.intellect.dealstudio`, one sub-package per module (config, iam, knowledge, pursuit, bid, commercial, sandbox, engagement, audit, jobs, common) | Deal Studio is a separate product. One deployable keeps the pilot simple; the module packages are the seams if we split later. Layering stays controller, service, dao. |
| R1.2 POST for everything, base path `/wealth/api/v1/<area>` | REST verbs under `/api/ds/v1`: GET for reads, PUT for a line edit, POST `.../actions/<verb>` for state changes | Matches the UI's shared contract conventions (`_common.yaml`) and the Deal Studio market base path the UI already uses. |
| R1.3, R1.4 request envelope, always HTTP 200 with `status` | Plain JSON bodies. Errors are RFC 9457 problem bodies with real HTTP statuses and `errors[].code` | Same reason: the UI contract expects problem bodies, ETag and If-Match, 403, 409, 412 and 422. The "superior" parts of R1 are kept: `version` on every versioned record, `errors[]` with `code` and `field`. |
| R2.1, R2.2 error codes from the solution documents' catalogue | Our own short catalogue in `common/ErrorCode` (`ACCESS-*`, `FIELD-*`, `LINE-*`, `VAL-*`, `VERSION-STALE`) | Deal Studio has no solution documents yet. The `VAL-*` codes follow the UI contract's generic codes. The refusal texts for line approval are the workbench prototype's own words. |
| R2.4 one `APIError` and a `@ControllerAdvice` | Kept: `ApiException` plus `ProblemHandler` | |
| R2.5 `PMSLogger` | SLF4J | No PMS logging library in this product. No `System.out`, no `printStackTrace`. |
| R4.1 `_WB`/`_MST`/`_HST` maker-checker tables | Configuration is versioned through `DS_CFG_VERSION` (maker cannot approve their own release, enforced by a check constraint). Run-time records keep a full insert-only audit trail | Bid lines change many times an hour; a working/authorised pair per line would double every write. The approval rule itself is the checker for answers. |
| R4.1 maker never authorises their own record | Kept for sign-off, per product decision D1. Nobody signs off a line they own or wrote. If the bid's named reviewer owns or wrote the line, the sign-off goes to another person holding the same reviewer role on the bid, then to the final approver. A self sign-off is refused with `LINE-FOUR-EYES` and audited. Owners (functional, technical, sizing and legal leads, per D2) still approve their own standard lines; the sign-off rules decide what needs a reviewer | The setting is per business unit (`DS_CFG_SETTING` bid / segregationOfDuties), default on. Changing it needs configuration approval (security) and a reason, and is audited. |
| R7.1, R7.4 `K1_DBOBJECTS` layout, Delta scripts with rollbacks | Flyway migrations in `app/db/migration` (`common`, `oracle`, `h2`, `demo`) | One versioned history per schema, applied the same way on H2 and Oracle. A rollback is a new forward migration. |
| R7.2 native SQL in XML files | SQL in the DAO classes through `JdbcClient` text blocks, named parameters only | Small service, few queries; the SQL sits beside the code that maps it. Column names in the one dynamic update come from code constants, never from a request. |
| R7.3 `IWM_PMS_*` names, `DATE` for dates | `DS_<MODULE>_*` names, identity columns instead of sequences, `TIMESTAMP` for moments | A separate product schema. Identity columns are Oracle 12c and later; the target is 19c. Due times and audit times need time of day. Money is `NUMBER(20,4)` as the rule says. |
| R8.2 numbering-scheme generator | Bid references are given at bid creation (demo bid `BID-2027-001`) | Bid creation is not built yet. |
| Spring Security | A plain `HandlerInterceptor` resolves the caller from a bearer token through the `AuthProvider` seam | Keeps refusals in the same problem handler and keeps the seam small until single sign-on is chosen. Revisit when the OIDC provider is wired. |

## Other choices worth knowing

- **If-Match is required on approve, send for sign-off and return** (the shared UI contract makes it optional). A
  reviewer must act on the version they read, so nobody approves text that changed under them. A line edit takes the
  version as If-Match or as `"version"` in the body.
- **Two reviewers on one line.** The workbench prototype routes a line to the first reviewer its flags need. We
  go further: when a line needs both kinds (a downgraded priced build needs product and commercial), the first
  reviewer's sign-off passes it to the second, and it is approved only when both have signed. A change to the
  answer, fit, price or promise clears earlier signatures.
- **A changed price, partner cost or promise** reopens an approved line, as an answer or fit change does (D4).
- **Who wrote the content** is kept on the line (`CONTENT_BY_ID`: the last person to change the answer, fit, days,
  partner cost or promise), so four eyes (D1) covers the writer as well as the owner. A reviewer who changes the
  money on a line waiting for them sends it back to the owner rather than signing their own number, and the product
  reviewer's own downgrade still needs a second product sign-off. A line already sent stays with the person it waits
  on, if they are still independent of it, even when the team changes.
- **A routed final approver signs but does not return.** The screen policy gives the final approver read access to
  the return note, so when a line falls through to them under D1 they sign it off or leave it; a return comes from a
  reviewer or the bid manager.

- **Field policy is data.** `DS_CFG_SCREEN_ACCESS` and `DS_CFG_FIELD_POLICY` are generated from the scope's
  screen policy by `app/db/tools/generate_seed.py` into a Flyway repeatable migration (`R__screen_policy.sql`), which
  replaces both tables whenever the policy changes. Versioned seed files are written once; the generator keeps an
  existing one and says so rather than change an applied migration. Nobody edits the rows by hand.
- **Meetings (D5 to D7).** Minutes live in their own module (`meeting`), with no deal-room or guest route. A meeting
  someone may not see answers 404, not 403, so its existence is not disclosed; the refusal is audited. Only the
  person who recorded a meeting confirms its minutes (EV-MTG-03 says "the meeting owner confirms"). Confirmed minutes
  are not replaced by a new upload, because confirming already created the decisions and actions; an amend flow is a
  later piece. The decision log (DS-MTG-04) has screen access but no field policy rows in the scope, so it serves
  every decision field to the three roles that reach it. A deal is addressed by its bid until pursuits exist.
- **The minutes reader** is rules-based (D6) behind `MinutesReader`, so the AI reader replaces it without touching
  the service. It matches a first name only when no other team member's first name starts with it ("Dan" with a Dan
  and a Daniel stays blank), and reads dates in UK order; weekdays and "next week" stay blank.
- **Action text.** When the reader takes an owner or a due date out of an action line, it removes that phrase from
  the action's text ("Tom Hale to book the pricing review by 12 Dec 2026" becomes "Book the pricing review"). The
  source line keeps it. A name inside the sentence ("Ask @Li to send") stays, and table rows are kept as written.
  The web app's stand-in carries the same reader; both change together.
- **Attendees** are drafted from an "Attendees:" or "Present:" line, or the list under that heading, and matched like
  owners. A name that matches nobody is flagged in `unmatched` but does not block confirm. On confirm, the matched
  attendees the recorder kept join the meeting's attendee list, so they see the meeting from then on.
- **Sign-out.** Demo tokens are signed, not stored, so signing out keeps the token's hash (never the token) until it
  would have expired, and the token is refused. Each token carries a random nonce so two sign-ins are never the same
  token.
- **Business date.** Overdue (screens and the overdue job) is judged on the business date, `dealstudio.business-date`,
  default today.
- **Scope.** A bid belongs to a product line within a business unit. Line owners and the bid manager hold their roles
  at the product line; commercial, legal and the final approver at the business unit. Audit entries about a deal's
  records are scoped to its product line (the overdue job used the business unit until 8 Dec 2026).
- **Events.** Outbox names come from the scope's event master. `line.updated` (EV-BID-17, product decision D4) is
  raised for an answer, days, promise or partner cost edit that is not a fit change or an assignment.
- **Time zone.** The service runs in UTC whatever the host's zone, so a due time of 17:00 GMT stays 17:00 GMT.
- **Demo sign-in** accepts only people with `SOURCE = 'DEMO'`, and only when `dealstudio.auth.mode=demo`.
