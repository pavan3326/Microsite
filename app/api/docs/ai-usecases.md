# AI use cases: how the framework works and how to add one

Engage360 runs every AI use case (A01 to A15) the same way. A use case is a JSON definition plus three small
beans. The runner handles context, masking, provider choice, validation, retries, review tasks and the usage
ledger. Branch: `feat/ai-usecases-core`. Reference use case: **A07 RFP requirement extraction**.

The requirement source for what each use case does is the Digital Experts spec v0.2. Cite its section in the
definition (`specRef`) and in your code comments. Neighbouring code gives you the shape only.

## 1. The flow

```
DS_AI_JOB (POST /api/ai/jobs)
  -> AiJobWorker step "record_candidates"
       has a definition for this jobType?  no  -> legacy path (AiResearchAgentEngine / AiWorkflowArtifactsService)
                                           yes -> UseCaseRunner.run(definition, scope, actor)
UseCaseRunner
  1. DS_AI_USECASE_RUN row (RUNNING)
  2. ContextAssembler: recipe -> ContextSource beans -> ContextPack (items with TABLE:ID provenance)
       required source empty            -> FAILED SOURCE_UNAVAILABLE, nothing sent, nothing written
       over budget.maxInputTokens       -> items left out, counted, run ends PARTIAL (never silent)
  3. Masker.Session (MASK / NOT_ALLOWED): pseudonymise the context; the map lives in memory only
  4. ProviderRouter: pick the provider (config, availability, masking policy)
  5. DS_AI_CONTEXT_PACK row: item refs, recipe hash, MASKED prompt, token estimate, provider, mode
  6. provider.generate -> parse JSON -> OutputSchemaValidator + source_ref check
       invalid -> one retry with the errors -> still invalid -> FAILED SCHEMA_INVALID + FAILED_OUTPUT review
  7. unmask -> OutputHandler.apply (writes PROPOSALS with provenance, in one transaction)
  8. RESULT_REVIEW task in DS_AI_USECASE_REVIEW when reviewPolicy.humanReviewRequired
  9. DS_AI_USAGE_LEDGER row; run finished SUCCEEDED / PARTIAL / FAILED
```

A failed run fails the job with the run's error code. The run, its pack and its review task stay as the record.

## 2. The contract (package `com.intellect.dealstudio.ai.usecase`)

| Type | Role |
|---|---|
| `UseCaseDefinition` | Record loaded from `resources/ai/usecases/<CODE>.json`. Nested `ContextSourceSpec`, `Budget`, `ReviewPolicy`, enum `MaskingPolicy {NONE, MASK, NOT_ALLOWED}` |
| `UseCaseRegistry` | Loads and validates all definitions at startup. Any problem stops the app. `find(code)`, `forJobType(jobType)`, `all()`, `parse(json, fileName)` |
| `UseCaseRunner` | `run(code, scope, actor)` or `run(definition, scope, actor)` returns `UseCaseRunResult`. It never throws for business failures |
| `UseCaseScope` | Server-resolved scope: `jobId, jobRef, scopeType, scopeRef, orgId, oppRef, bidId, inputRevision, parameters`. `longParam(name)` reads job input safely |
| `UseCaseScopeResolver` | `fromJob(jobMap)` resolves org, opportunity and bid from the job and the spine. Ids are never trusted from the browser |
| `UseCaseRunResult` | `status` SUCCEEDED / PARTIAL / FAILED, `errorCode`, `created`, `mode`, `providerCode`, `routeReason`, `attempts`, `summary`, `warnings` |
| `ExecutionMode` | `LIVE_MODEL`, `DETERMINISTIC_FIXTURE`, `NOT_SENT`. Recorded on the pack, the run and every output row |
| `OutputHandler` | **You write one per use case.** `useCaseCode()`, `Result apply(RunContext, JsonNode unmaskedOutput)` |
| `OutputSchemaValidator` | Small JSON Schema subset (see section 6). There is no schema library on the classpath |
| `Masker` / `Masker.Session` | Per-request pseudonymisation. See section 5 |
| `context.ContextSource` | **Add one when your use case needs data no source gives yet.** `code()`, `fetch(scope, spec)` returns `List<ContextItem>` |
| `context.ContextItem` | `key` (e.g. `RFP_ROWS#3`), `source`, `table`, `id`, `locator`, `data`. `ref()` = `TABLE:ID` |
| `context.ContextPack` | `items`, `itemsFrom(source)`, `byKey(key)`, `omittedCount`, `warnings`, `recipeHash` |
| `context.ContextAssembler` | Builds the pack. `estimateTokens(text)` is the one token estimate used everywhere |
| `context.UseCaseContextDao` | Read-only queries the sources need (bid, import, aliases, contacts for masking) |
| `provider.UseCaseModelProvider` | `code()`, `external()`, `availability()`, `mode()`, `generate(ProviderRequest)` returns `ProviderResponse`. Throws `ProviderException(errorCode, msg)` |
| `provider.ProviderRouter` | `route(definition)` returns `Route(provider, configured, reason)` |
| `provider.FixtureStrategy` | **You write one per use case.** `useCaseCode()`, `JsonNode generate(definition, maskedContext)` |
| `provider.FixtureUseCaseProvider` | `FIXTURE`, internal, runs the use case's `FixtureStrategy` |
| `provider.OpenAiCompatibleUseCaseProvider` | `OPENAI`, live and external. Same key, base URL and model settings as `HttpLlmModelProvider`. Uses `response_format: json_object` |
| `provider.PurpleFabricUseCaseProvider` | `PURPLE_FABRIC` stub. Always NOT_CONFIGURED, so the router falls back to the fixture |
| `UseCaseRunDao` | Writes runs, packs and reviews |
| `UseCaseController` / `UseCaseQueryService` | Read-only: `GET /api/ai/usecases` and `/{code}` (ADM only), `GET /api/ai/usecase-runs?jobId=`, `GET /api/ai/rfp-candidates?bidRef=|oppRef=` |

### Context sources available now

| Code | Table | Items | Notes |
|---|---|---|---|
| `ORG_PROFILE` | DS_ORG_ORGANISATION | 1 | names, country, domain, BU |
| `OPPORTUNITY` | DS_PUR_OPPORTUNITY | 1 | account, topic, pillar, stage. No owner name |
| `OPPORTUNITY_PRODUCTS` | DS_OPP_PRODUCT | 1 per product | filter `{"scopeStatus":"CONFIRMED"}`. Product ids a model may cite come only from here |
| `STAKEHOLDERS` | DS_OPP_STAKEHOLDER | 1 per person | business fields only. No email, phone or internal notes |
| `KNOWLEDGE_FACTS` | DS_KNW_FACT | 1 per fact | **VERIFIED only**, and the filter cannot widen that. `{"visibility":"ELIGIBLE_EXTERNAL"}` narrows it |
| `RFP_ROWS` | DS_BID_IMPORT_ROW | 1 per row | the bid's current import, or job input `importId`. Locator is `file / sheet / row(s)` |

| `PURSUIT_PROFILE` | DS_PUR_OPPORTUNITY | 0 or 1 | added for the research wave (A01, A02, A03, A05, A10). BU, line of business, lead category, deal type, stage, pain points, competitors, win themes, competitive edge, close date. No revenue, commercial notes or owner. Empty when none of these is recorded |
| `COMPETITORS` | DS_PUR_OPPORTUNITY + job input | 1 per competitor | added for A06 and A10. Names from COMPETITOR / CLOSE_COMPETITOR plus job input `competitors` (up to 5), de-duplicated. Comparison dimensions from job input `dimensions` (up to 8) or a default five |

Still to add, by the use case that first needs them: `LIBRARY_ANSWERS`, `PROOF_POINTS`, `PRODUCT_FEATURES`,
`ENGAGEMENTS` (with a visibility filter), `ROOM_PUBLISHED_SNAPSHOT` and `HANDOVER`.

## 3. Adding a use case (checklist)

Use `A0x` below for your code. Follow the A07 files as the worked example.

1. **Definition** `app/api/src/main/resources/ai/usecases/A0x.json`. The file name must equal the code.
   ```json
   {
     "code": "A0x", "version": "1.0.0", "jobType": "<DS_AI_JOB.JOB_TYPE>",
     "title": "...", "specRef": "Digital Experts spec v0.2 <DE-nn AI-nn>", "purpose": "...",
     "instructions": "<system prompt for THIS use case>",
     "contextRecipe": [ { "source": "OPPORTUNITY", "limit": 1, "required": true, "filters": {} } ],
     "outputSchema": { "type": "object", "required": [...], "additionalProperties": false, "properties": {...} },
     "examples": [ { ... one valid output ... } ],
     "modelTier": "PARSER | EXTRACTION | SYNTHESIS",
     "maskingPolicy": "NONE | MASK | NOT_ALLOWED",
     "budget": { "maxInputTokens": 30000, "maxOutputTokens": 8000, "maxCallsPerJob": 2 },
     "reviewPolicy": { "humanReviewRequired": true, "landsIn": "<workspace / table where outputs land>" }
   }
   ```
   - Bump `version` whenever the prompt, schema or recipe changes. The recipe hash on each pack ties a result to it.
   - `jobType` must be one of `AiJobService.VALID_TYPES`, and only one definition may serve a job type.
     Once a definition exists for a job type, `AiJobWorker` sends that type through the runner. Remove the type's
     legacy branch in `AiWorkflowArtifactsService` or `AiResearchAgentEngine` in the same change, as A07 did.
   - Every output item that comes from a context item cites it: `source_ref` (string) or `source_refs` /
     `evidence_refs` (arrays of item keys). The runner rejects keys that are not in the pack (BR-03).
   - Default to `MASK`. Use `NOT_ALLOWED` for restricted inputs, and `NONE` only for public data.
   - Use `maxCallsPerJob: 2` (first call plus one retry). The runner caps it at 2.
2. **Context sources.** Reuse the ones above. A new source is a `@Component` implementing `ContextSource`:
   - read only inside the resolved `UseCaseScope`, and apply its own visibility rules;
   - keys are `CODE#1`, `CODE#2` and so on; give `table` and `id` for provenance and a human `locator`;
   - put only the fields a prompt needs in `data`, never secrets or internal notes;
   - return an empty list when there is nothing in scope (do not throw). The recipe's `required` decides the outcome.
   - Add read queries to `UseCaseContextDao` or reuse an existing DAO. Never write from a source.
3. **Fixture strategy.** A `@Component` implementing `FixtureStrategy`, in your use case's subpackage
   (A07 uses `ai.usecase.rfp`).
   - Compute the output **from the masked context** by deterministic rules. Never return a constant.
     Two different inputs must give two different outputs.
   - The output must pass your `outputSchema` and cite real item keys. Pass pseudonym tokens (`[[ORG_1]]`) through unchanged.
   - State the rules in the class comment, with the spec section each one comes from.
4. **Output handler.** A `@Component` implementing `OutputHandler`, annotated `@Transactional` on `apply`.
   - It receives the **unmasked**, validated output.
   - Write **proposals** (candidate, draft or review rows), never approved canonical records (section 01, BR-04).
   - Resolve each `source_ref` through `ctx.pack().byKey(...)` and store the source table and id with the row.
   - Keep source text from the pack, not the model's copy. Drop ids not in the context, with a warning.
   - Be idempotent per input: supersede earlier open proposals rather than duplicating them.
   - Store `ctx.mode()` on every row so the UI can label simulated AI.
   - Return `Result(created, summary, warnings)`.
5. **Tables.** If your outputs need a new table, add a migration in `app/db/migration/common`, numbered
   V261 to V269 (this range is reserved for the AI use-case work, so agree the number with the other agents).
   It must run on H2 **and** Oracle 19c:
   - one-row INSERTs only;
   - no index that duplicates a UNIQUE constraint;
   - no 23ai-only syntax (no BOOLEAN, no IF NOT EXISTS);
   - use `NUMBER(1)` for flags and `GENERATED BY DEFAULT AS IDENTITY` keys.
   A source row id may stay a plain column, not a foreign key, when the source table rewrites rows (see A07 and DS_BID_IMPORT_ROW).
6. **Tests** (see `ai/usecase/*Test.java`). At minimum:
   - the registry loads your definition;
   - two different inputs give two different fixture outputs;
   - outputs carry provenance to the source rows and are labelled `DETERMINISTIC_FIXTURE`;
   - a missing required source fails with SOURCE_UNAVAILABLE and writes nothing.

   `AiUseCaseProviderGuardrailsTest` shows how to route a use case to a recording stub provider with
   `dealstudio.ai.usecases.<CODE>.provider=TEST_STUB` and assert masking. Run your test classes only:
   `mvn -o test -Dtest='AiUseCase*Test,<YourTest>'`.

The registry refuses to start if a definition has no `OutputHandler` or no `FixtureStrategy` bean. It also
refuses a definition that names an unknown context source or uses a schema keyword the validator does not support.

## 4. Provider routing and configuration

| Property | Values | Effect |
|---|---|---|
| `dealstudio.ai.usecases.<CODE>.provider` | `AUTO` (default), `OPENAI`, `PURPLE_FABRIC`, `FIXTURE`, any registered provider code | per use case |
| `dealstudio.ai.api-key` / `DEALSTUDIO_AI_API_KEY` | key | switches on `OPENAI` (shared with the legacy `HttpLlmModelProvider`) |
| `dealstudio.ai.base-url`, `dealstudio.ai.model`, `dealstudio.ai.max-tokens-field` | | OpenAI-compatible endpoint settings |

How the router decides (spec 6.4 "Fallback"):
- `AUTO` uses OPENAI if a key is set, otherwise FIXTURE.
- A configured provider that is NOT_CONFIGURED falls back to the **internal** fixture only, never to another external provider.
- `NOT_ALLOWED` never reaches an external provider. The route reason starts with `POLICY_BLOCK`.

The reason is stored on the pack. A live provider failure (HTTP error, timeout, rate limit) is **not** silently
replaced by the fixture. The run fails with `PROVIDER_ERROR`, `TIMEOUT` or `RATE_LIMIT`.

## 5. Masking (BR-08)

`Masker.sessionFor(scope)` builds a dictionary from the spine:
- organisation legal and display names, aliases, domain and website host;
- the opportunity's account and contact names, and the bid's account name;
- every contact's full name, surname (4 or more letters), email and phone;
- every RFP file name uploaded on the bid, as one `[[FILE_n]]` term. File names such as
  `Client_Name_RFP.csv` join the client's name with `_`, which no name term matches.

Short names ("Meridian" for "Meridian Wealth Zurich") are masked only when they are recorded as organisation aliases.

On top of the dictionary, regexes catch any email, phone or run of 9 or more digits. Values become tokens such as
`[[ORG_1]]`, `[[PERSON_2]]`, `[[EMAIL_1]]`, `[[PHONE_1]]`, `[[NUM_1]]` and `[[DOMAIN_1]]`. The tokens are restored
before the output handler runs.

- The map exists only in the `Session` object of one run. **It is never persisted or logged.**
  DS_AI_CONTEXT_PACK stores the masked prompt and a pseudonym count.
- Under `MASK` the fixture also sees the masked context, so fixture and live runs see the same input.
- Instructions, schema and examples are static and not masked. Keep client names out of them.

## 6. Output schema subset

Supported keywords:
- `type` (one type, or an array of types);
- `required`, `properties`, `additionalProperties` (boolean);
- `items`, `enum`, `minItems`, `maxItems`, `minLength`, `maxLength`;
- `description`, `title`, `$schema`.

Any other keyword fails startup. Use `"enum": [..., null]` for nullable enums, as A07's `suggested_owner_role` does.

## 7. Tables (V260)

| Table | One row per | Key columns |
|---|---|---|
| DS_AI_CONTEXT_PACK | runner request | JOB_ID, USECASE_CODE/VERSION, RECIPE_HASH, ITEM_REFS_JSON, MASKED_PROMPT, TOKEN_ESTIMATE, PROVIDER_CODE, EXECUTION_MODE, ROUTE_REASON |
| DS_AI_USECASE_RUN | run | STATUS, ATTEMPTS, INPUT/OUTPUT_TOKENS, ERROR_CODE/MESSAGE, WARNINGS_JSON, RESULT_JSON (unmasked, validated) |
| DS_AI_USECASE_REVIEW | review task | REVIEW_KIND RESULT_REVIEW / FAILED_OUTPUT, STATUS PENDING..., LANDS_IN, SUMMARY |
| DS_AI_RFP_CANDIDATE | A07 candidate per imported RFP row | IMPORT_ROW_ID, SOURCE_LOCATOR, CATEGORY_CODES, SUGGESTED_OWNER, EXTRACTION_STATUS, REVIEW_STATUS, EXECUTION_MODE |

## 8. Error codes (spec 6.2)

| Code | Meaning |
|---|---|
| `SOURCE_UNAVAILABLE` | A required context source was empty or failed. Nothing was sent |
| `SCHEMA_INVALID` | Output was invalid after the retry. It is quarantined as a FAILED_OUTPUT review |
| `PROVIDER_ERROR`, `TIMEOUT`, `RATE_LIMIT`, `NOT_CONFIGURED` | Provider failure |
| `OUTPUT_HANDLER_FAILED` | Valid output could not be saved. It is rolled back, and the result is kept on the run |

## 9. A07 in one paragraph

Spec v0.2 AI-18 (document extraction) and AI-19 (classification). The input is the bid's current RFP import rows
(DS_BID_IMPORT_ROW). The output is one DS_AI_RFP_CANDIDATE per row, with its locator, categories and owner:
- categories are multi-label over FUNCTIONAL, NON_FUNCTIONAL, TECHNICAL, SECURITY, REGULATORY, COMMERCIAL and
  LEGAL, or UNCLASSIFIED;
- the owner is FNL, TEC, SIZ or LEG;
- each row carries a compound flag, a rationale and a review status of PROPOSED or TRIAGE;
- empty rows, headings and rows the model skipped all land in TRIAGE, so nothing is dropped.

A re-run supersedes the open candidates of the same import. A RESULT_REVIEW task sends the import preview to
presales. Committing requirement lines stays a user action in bid set-up. The old path, which inserted the same
fake "REQ-SEC-01" fitment on every run, is removed.

## 10. Research use cases (A01 to A06 and A10)

Spec v0.2 DE-01, DE-02 and DE-03. These work from internal spine data only: no web search and no research
connector. Every output says what is not known. Nothing is written to a canonical record.

| Code | Job type | Spec | Lands in |
|---|---|---|---|
| A01 | PROSPECT_RESEARCH | AI-01 + AI-06 | SUGGESTED facts (PROFILE, BUSINESS_LINE, OPPORTUNITY_HYPOTHESIS) + PENDING review tasks |
| A02 | STRATEGIC_PRIORITIES | AI-01 priorities + AI-03 | SUGGESTED STRATEGY facts, PRIORITY_INSIGHT tasks. Undated and INFERRED |
| A03 | TECH_LANDSCAPE | AI-05 | TECH_LANDSCAPE draft artifact. Confirmed, inferred, hypothesis and unknown kept apart |
| A04 | STAKEHOLDER_MAP | AI-10 (+AI-08) | SUGGESTED STAKEHOLDER facts, STAKEHOLDER_CANDIDATE tasks. **Never confirms authority**: the handler overrules an output that claims it, and DS_OPP_STAKEHOLDER is not touched |
| A05 | REGULATORY_BRIEF | AI-04 | REGULATORY_BRIEF draft artifact. Applicability is always UNRESOLVED and legal review is always required |
| A06 | COMPETITIVE_INTEL | AI-15 + section 01 isolation | COMPETITIVE_BATTLECARD draft artifact, INTERNAL ONLY. A claim without an approved fact is shown as UNKNOWN |
| A10 | STRATEGY_BRIEF | AI-16 + BR-04 | WIN_STRATEGY draft artifact. A theme with no priority behind it is a HYPOTHESIS. No win probability is ever stated |

Shared writers in package `research`:
- `ResearchFactWriter` writes each proposal as a SUGGESTED, INTERNAL fact with SOURCE_REF
  `AI-UC:<code>:<runRef>:<mode>`, one DS_AI_SOURCE / version / span / claim link per cited context item, and a
  PENDING review task. A re-run supersedes the open proposals of the same use case first, and also the old
  `AI-JOB:<jobType>:<opp>` templated candidate.
- `DerivedArtifactWriter` writes an INTERNAL DRAFT artifact with the next version number. The header names the
  execution mode, a Sources section lists every cited item, and CITATIONS_JSON carries the run, the mode and the
  item refs. Earlier drafts of the same kind become SUPERSEDED. Approved versions are kept.

The templated research engine (`AiResearchAgentEngine.executeCandidates`) and the four templated artifact
builders in `AiWorkflowArtifactsService` now throw if reached. These job types run only through their definitions.

## 11. Delivery use cases A08, A09, A11, A12, A13 and the Deal Room Concierge (V264)

Added 12-Dec-2026. Each has a definition in `resources/ai/usecases/`, a fixture strategy and an output handler.
The old templated branches in AiWorkflowArtifactsService now throw, like A07's.

| Code | Job type | Spec | Context sources | Writes |
|---|---|---|---|---|
| A08 | PRODUCT_FITMENT | AI-23 (+AI-27, AI-13) | REQUIREMENT_LINES, OPPORTUNITY_PRODUCTS, LIBRARY_ANSWERS | DS_AI_RFP_FITMENT per line and product: FIT/PARTIAL/GAP/UNKNOWN, FIT_CLASS, evidence, REVIEW_STATUS PROPOSED |
| A09 | RESPONSE_SYNTHESIS | AI-24 | FITMENT_FINDINGS (required), REQUIREMENT_LINES, LIBRARY_ANSWERS | DS_AI_DERIVED_ARTIFACT RESPONSE_DRAFT |
| A11 | COLLATERAL_DRAFT | AI-32, AI-35 | OPPORTUNITY, ORG_PROFILE, OPPORTUNITY_PRODUCTS (confirmed), KNOWLEDGE_FACTS (eligible external), PROOF_POINTS, LIBRARY_ANSWERS | COLLATERAL_DRAFT |
| A12 | ENGAGEMENT_SUMMARY | AI-43, AI-44, AI-46 | ENGAGEMENTS, ROOM_ACTIVITY, ROOM_QUESTIONS, OPPORTUNITY | ENGAGEMENT_SUMMARY only; never touches DS_ENG_* |
| A13 | OUTCOME_LEARNING | AI-55, AI-52 | PURSUIT_OUTCOME, HANDOVER, ENGAGEMENTS, LESSONS | OUTCOME_LESSON only; never writes DS_ENG_LESSON or DS_HND_* |
| CONCIERGE | DEAL_ROOM_CONCIERGE (never a job) | AI-47..AI-50, PC-08 | CONCIERGE_QUESTION, ROOM_PUBLISHED_SNAPSHOT (this room's live published version only) | nothing |

Rules worth knowing:
- A08 evidence is approved answers (DS_LIB_ANSWER) of the same product. FIT, PARTIAL or GAP without evidence is
  stored as UNKNOWN. An answer from a later release than the candidate is UNKNOWN with a dependency. A re-run
  supersedes the open findings; `listFitment` hides superseded rows.
- A09 fails with SOURCE_UNAVAILABLE until A08 has run. A compliance label stronger than the fit becomes QUALIFIED.
- A11 claims without evidence, or with figures the evidence does not contain, are demoted to hypotheses.
- A12 recomputes every metric from the pack; a different reported value is replaced and noted.
- Narrative drafts go through `DerivedArtifactWriter`: INTERNAL DRAFT, evidence in EVIDENCE_REFS_JSON, dependency
  links on product scope and cited facts, earlier DRAFT of the same kind superseded.
- The Concierge runs synchronously through `ConciergeUseCaseAdapter.answer(roomRef, question, injectionFlagged)`.
  It is not yet wired into DealRoomConciergeService, and its calls are not persisted (a pack needs a JOB_ID).

V264 adds RUN_ID, SOURCE_TABLE/ID/LOCATOR, FIT_CLASS, EVIDENCE_REFS, DETAIL_JSON, REVIEW_STATUS and EXECUTION_MODE
to DS_AI_RFP_FITMENT, and RUN_ID, EXECUTION_MODE and EVIDENCE_REFS_JSON to DS_AI_DERIVED_ARTIFACT.
