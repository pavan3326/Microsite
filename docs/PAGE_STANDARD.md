# The standard for the two Deal Studio pages

Pavan has corrected these repeatedly. Every rule is binding.

1. Audience first. The functional page is for our sales leadership, BU heads and the bid team. The technical page is for our engineers, architects, DBAs and security. Write for that reader.
2. No internals on the functional page: no file paths, .md names, repo or branch names, ports, commands, ticket, scope or screen ids (SC-, DS-, UJ-, EV-), internal codenames (SOCK, AIDLC, tenant, mock, stand-in, SIT). The technical page is for our own engineers, so module names, contracts and commands are fine there, but still no passwords, hosts or connection strings, ever.
3. No real client or prospect names on either page. Use the demo banks (Ashcombe & Hale Private Bank, Northgate Mutual Bank, Harrowgate Pryce, Kestrel) or "a bank".
4. Not text-heavy. Lead each tab with a picture, diagram or cards. At most 2 short lines per card. One message per section.
5. Tabs, not a long scroll. Each tab fits about two screens at 1440 px.
6. Diagrams: an overview of 10 to 15 boxes, one picture per flow, no overlapping labels, no crossing spaghetti. Inline SVG or HTML/CSS, no external libraries, no network calls: the page must open from a file with no internet.
7. Voice: plain, short sentences in Pavan's voice ("we"). No AI tells, no triads for effect, no long dashes (use commas, colons or full stops), no section symbol.
8. Design system first. Symphony: Lato (system fallback stack, since no network), Forest Green header gradient, Aurum for interaction, Slate neutrals, 8 px radius, 14 px body minimum. Tokens on :root, a dark mode via prefers-color-scheme and a toggle, AA contrast, holds at 390 px.
9. Verify before reporting: render at 1440 and 390 px, light and dark, click every tab, 0 console errors, no horizontal scroll, look at the screenshots, and scan the rendered text for the banned terms in rule 2 and for long dashes.
10. Deliver locally as one self-contained HTML file in D:\Microsite\Deal_Studio\docs\. Images are embedded (base64) so the single file travels.
11. Never lose a page Pavan has seen: carry forward the diagrams of the pages being replaced unless told to drop them. Do not delete or move any existing page; the coordinator archives them after approval.
12. Generated, not hand-written: a Python builder in docs/ reads the project's own data and writes the page. Numbers on the page come from the data, never typed in. Rebuild and verify from the rebuilt file.
13. Status: these are internal pages, so a plain "where we are" view is allowed, but only what is verified in the code (the coordinator gives the facts). No defect lists, no test counts on the functional page.
