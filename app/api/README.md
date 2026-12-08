# Deal Studio API

The Studio service: people and access, configuration, and the formal bid workbench. Spring Boot 3.3, Java 21,
Maven. Port **8420**.

## Run it

| Profile | Database | Start |
|---|---|---|
| `local` (default) | H2 in memory, Oracle mode. Migrated and loaded with the demo bid at every start | `mvn spring-boot:run` or `java -jar target/deal-studio-api-0.1.0.jar` |
| `oracle` | Oracle 19c, schema `MICROSITE` | `java -jar target/deal-studio-api-0.1.0.jar --spring.profiles.active=oracle` |

Build and test: `mvn test`, then `mvn -DskipTests package`.

### The Oracle connection

Nothing secret is kept in this folder. On the `oracle` profile the service reads, at start-up:

1. environment variables `DEALSTUDIO_DB_URL`, `DEALSTUDIO_DB_USER`, `DEALSTUDIO_DB_PASSWORD`; and for any that are
   missing,
2. the same keys from the secrets file named by `dealstudio.secrets-file` (or `DEALSTUDIO_SECRETS_FILE`), by default
   `D:/WealthForce-Local/runtime/secrets/local.env`. Only those three keys are read from the file.

The values are never logged. Flyway works only in `MICROSITE` (`schemas` and `default-schema` are set), and every
pooled connection sets `CURRENT_SCHEMA = MICROSITE`.

## Sign in (demo)

```
POST /api/ds/v1/session/actions/demo-sign-in   {"login": "asha.rao"}
  -> {"token": "...", "session": {...}}
```

Send the token as `Authorization: Bearer <token>`. Demo people (illustrative names):

| Login | Role on the demo bid |
|---|---|
| asha.rao | Functional lead (answers and approves) |
| li.wei | Technical lead |
| daniel.mensah | Product reviewer (also owns some lines) |
| sofia.costa | Commercial reviewer |
| tom.hale | Bid manager |
| sam.okafor | Seller (no workbench access) |
| jordan.lee | Final approver (reads the workbench) |
| elena.duarte | Business unit head (whole scope, no workbench access) |
| casey.morgan | Platform administrator (no bid permission) |
| noor.haddad | Functional lead on another product line (out of scope) |

`dealstudio.auth.mode=oidc` switches to single sign-on, which is not connected yet and refuses every request.

## Endpoints

| Operation | Method and path |
|---|---|
| Health | `GET /health/live`, `GET /health/ready` |
| Session | `POST /api/ds/v1/session/actions/demo-sign-in`, `GET /api/ds/v1/session` |
| listBids | `GET /api/ds/v1/bids` |
| getBid | `GET /api/ds/v1/bids/{bidRef}` |
| getScale | `GET /api/ds/v1/bids/{bidRef}/scale` |
| listLines | `GET /api/ds/v1/bids/{bidRef}/lines` |
| getLine | `GET /api/ds/v1/bids/{bidRef}/lines/{lineRef}` (ETag = version) |
| updateLine | `PUT /api/ds/v1/bids/{bidRef}/lines/{lineRef}` with `If-Match` or `"version"` in the body |
| approveLine | `POST .../lines/{lineRef}/actions/approve` |
| sendForSignoff | `POST .../lines/{lineRef}/actions/send-for-signoff` |
| returnLine | `POST .../lines/{lineRef}/actions/return` with `{"note": "..."}` |

## How a request is checked

1. **Sign-in**: a bearer token from the `AuthProvider`.
2. **Three access checks** on the bid (`AccessService`): one grant must carry the permission, contain the bid in its
   scope (business unit, product line, region, type), and the person must be on the deal team unless the role reads
   its whole scope.
3. **Screen access**: the roles the person acts in on the bid must be listed for the screen the endpoint serves
   (`DS-BID-04` for lines). Otherwise 403 `ACCESS-SCREEN`.
4. **Field policy** (`FieldPolicyService`): each field resolves to edit, read or hidden for this person on this line.
   Hidden fields are left out of the response. A write to a read-only or hidden field is refused with
   `FIELD-READ-ONLY` or `FIELD-HIDDEN` and the refusal is audited.
5. **The approval rule** (`ApprovalRule`), the workbench's own, decides approve, send for sign-off and return.

Every change writes the line, its flags, one audit entry and its outbox events in one transaction. The audit table
is insert-only (an Oracle trigger, and an H2 twin for local runs).

## Data

Migrations live in `../db/migration` and are copied onto the classpath at build time:

| Folder | Holds |
|---|---|
| `common` | V1 foundation, V2 bids, V3 roles and demo people, V5 screen and field policy, V101 a second reviewer kind per line |
| `oracle`, `h2` | V4 audit insert-only trigger for each database |
| `demo` | V100 the demo bid (a fictional bank, 40 loaded lines). Drop this location where real bids live |

Numbering: the demo bid took V100 and is applied on the pilot schema, so every new migration is numbered above the
highest applied version (the next is V102). Flyway refuses a lower number once a higher one is applied.

V3, V5 and V100 are generated: `python ../db/tools/generate_seed.py` reads the scope's personas, screen policy and
the workbench prototype's bid data. Change the scope files, then regenerate as a new migration version.

`../db/tools/OracleCheck.java` gives read-only evidence for a migration: the connected schema, objects created in
MICROSITE and by any other owner since a start time, and row counts.

Deliberate differences from the house rules are in `docs/DEVIATIONS.md`.
