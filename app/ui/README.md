# Deal Studio UI

The web front end for Deal Studio. It has two Angular apps in one workspace:

| App | Who uses it | Prefix | Port |
|---|---|---|---|
| `studio` | Our people: sellers, presales, bid, commercial, leadership, knowledge, enablement, platform | `ds` | 4240 |
| `deal-room` | The prospect's buying team, in one room per deal | `dr` | 4241 |

**State (8 Dec 2026): scaffold.** Sign-in, personas, the console rail, field policy and a stand-in for the bid API are
wired. No feature screen is built yet: every screen is a placeholder that shows who it is for, what each persona does
there, and (for screens with field policy) what they may edit, read or not see.

How the workspace was derived, and every deviation, is in `docs/dev/SCAFFOLD_NOTES.md`.

## Run

Node 22 is required. In PowerShell:

```powershell
$env:Path = "C:\Users\pavan1.kallur\node22lts\package\bin;" + $env:Path
npm install            # first time only
npm run start:studio   # http://127.0.0.1:4240
npm run start:room     # http://127.0.0.1:4241
```

Both apps run on the in-browser stand-in API by default, so they need nothing else. Sign in by picking a persona card
(password `deal-studio-demo`, or `deal-room-demo` in the deal room), or add `?demoUser=<code>` to any address, for
example `?demoUser=fnl`.

The real Studio service (`../api`, port 8420, base `/api/ds/v1`) serves the bid and meeting endpoints with the same
JSON and the same refusals as the stand-in. Its demo people carry the same names and logins.

### Against the live service

The stand-in stays the default. To run the Studio against the service instead:

```powershell
cd ../api; java -jar target/deal-studio-api-0.1.0.jar     # port 8420; build it first as ../api describes
cd ../ui;  npm run start:studio:live                     # proxies /api/ds/v1 to 8420
npm run parity:live                                      # stand-in vs service, 85 calls; exit 1 on any difference
```

In live mode, sign-in sends the login only. `?demoUser=sel` (or `fnl`, `buh`, `tec`) still works. Only the ten people
the service knows can sign in. Run `parity:live` against a freshly started service, because it writes.

## Scripts

| Script | Does |
|---|---|
| `start:studio`, `start:room` | Serve an app with live reload |
| `build:studio`, `build:room` | Production build into `dist/` |
| `test:studio`, `test:room` | Unit tests |
| `lint` | Lint both apps |
| `i18n:check` | Every text key used has a translation |
| `policy:gen` | Regenerate personas, screens and field policy from the scope pack (`../../scope/data`) |
| `seed:bid` | Regenerate the bid stand-in's demo rows from the workbench prototype's sample bid |
| `contracts:check` | Contract hygiene over `projects/wc-api/contracts` |
| `start:studio:live` | Serve the Studio against the running service on 8420 |
| `parity:live` | Compare the stand-in with the running service, call by call |
| `seed:meetings` | Regenerate the meeting stand-in's demo rows from the service's generator |

## Layout

| Folder | Holds |
|---|---|
| `projects/wc-core` | Session, auth seam, capabilities, entitlement, field policy, HTTP errors, formatting |
| `projects/wc-ui` | The house components, tokens and themes |
| `projects/wc-api` | Contracts (`contracts/*.yaml`), typed clients, the mock engine and the domain stand-ins |
| `projects/studio` | The studio app: shell, Home, one placeholder per screen, generated policy |
| `projects/deal-room` | The deal room app: shell, room Home, one placeholder per room screen |
| `tools` | Generators and checks |

## Rules this workspace keeps

- **Who sees what is data.** Personas, screens and field policy are generated from the scope pack. Components never
  check a persona; they ask the field-policy layer (`@wc/core`, `WcFieldPolicyScope`).
- **The menu lists Work and Review screens only.** Read screens open from the record they belong to.
- **Hidden fields are never rendered and never requested.** The API leaves them out; each record carries an `access`
  map, and that map decides once a record is on screen.
- **Generated files are not edited by hand.** Change the source and run the generator.
