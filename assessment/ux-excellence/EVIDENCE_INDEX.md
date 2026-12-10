# Evidence index

## Summary

We list every file under `evidence/`: 497 files in 16 folders that hold files. Of these, 460 are screenshots, 34 are JSON runtime results and 3 are run logs. 

All of it comes from the isolated in-memory H2 copy with synthetic data, on development servers. Timings are dev-server measures, not production figures. Nothing here was taken on Oracle. Screenshots were taken at 1440 and 390 px only; tablet widths were not rendered.

The same rows are in `evidence/evidence-index.csv`, and in the `evidence` collection of `assessment-index.json`. Both are rebuilt by `tools/build_index.py`.

How to read the columns:

| Column | Meaning |
|---|---|
| Produced by | The workstream whose scripts wrote the file. RUN-VISUAL: studio sweep. RUN-ROOM: room sweep. RUN-CONFIRM: targeted confirmations and timed journeys. |
| Screens | Screen ids read from the file name or from the runtime table that cites the file. |
| Findings citing | UXF ids whose evidence names this file, or the RUN-CONFIRM item the file belongs to. |
| Findings on screen | (CSV only) every UXF id that lists one of the related screens, for files about one to three screens. Broader than Findings citing, for navigation. |

## Files per folder

| Folder | Files | Produced by | What it holds |
|---|---|---|---|
| `evidence/accessibility` | 6 | RUN-ROOM, RUN-VISUAL | Automated accessibility results (axe-core) and keyboard checks. |
| `evidence/component-analysis` | 0 | none | Empty. Component analysis is in 13_DESIGN_SYSTEM_AUDIT.md and work/DSY/consistency_register.csv. |
| `evidence/journey-tests` | 0 | none | Empty. Timed journey results are in evidence/runtime (j1 to j3) and 06_JOURNEY_INVENTORY.csv. |
| `evidence/performance` | 2 | RUN-ROOM, RUN-VISUAL | Dev-server load timings. Not production figures. |
| `evidence/runtime` | 29 | Coordinator (isolated H2 stack), RUN-CONFIRM, RUN-ROOM, RUN-VISUAL | Raw results of runtime confirmations, timed journeys, room sweeps and the isolated stack logs. |
| `evidence/screenshots` | 0 | none | Screenshots, one folder per console or run. |
| `evidence/screenshots/admin` | 30 | RUN-VISUAL | Screenshots: Admin and configuration (C11). |
| `evidence/screenshots/deal-desk` | 12 | RUN-VISUAL | Screenshots: Deal desk console (C05). |
| `evidence/screenshots/deal-studio` | 12 | RUN-VISUAL | Screenshots: Deal studio (C03). |
| `evidence/screenshots/enablement` | 5 | RUN-VISUAL | Screenshots: Enablement hub (C09). |
| `evidence/screenshots/global` | 13 | RUN-VISUAL | Screenshots: Global pages. |
| `evidence/screenshots/knowledge` | 38 | RUN-VISUAL | Screenshots: Knowledge and content studio (C08). |
| `evidence/screenshots/leadership` | 11 | RUN-VISUAL | Screenshots: Leadership command centre (C06). |
| `evidence/screenshots/partner` | 3 | RUN-VISUAL | Screenshots: Partner portal (C10). |
| `evidence/screenshots/presales` | 35 | RUN-VISUAL | Screenshots: Presales workbench (C04). |
| `evidence/screenshots/room` | 184 | RUN-ROOM | Screenshots: Prospect deal room (C01) and room global pages. |
| `evidence/screenshots/run-confirm` | 72 | RUN-CONFIRM | Screenshots: Runtime confirmation runs (cross-console). |
| `evidence/screenshots/sales` | 33 | RUN-VISUAL | Screenshots: Sales lead workspace (C02). |
| `evidence/screenshots/sandbox` | 12 | RUN-VISUAL | Screenshots: Sandbox console (C07). |
| `evidence/source-traceability` | 0 | none | Empty. Source traceability is in 02_SOURCE_REQUIREMENTS_TRACEABILITY.csv. |

## evidence/accessibility (6 files)

| File | Type | What it shows | Produced by | Screens | Findings citing |
|---|---|---|---|---|---|
| `axe_room.json` | runtime result (JSON) | axe-core violations for every built room page and prospect persona at 1440 and 390 px, light and dark (120 loads). | RUN-ROOM | DR-ROOM-01, DR-ROOM-02, DR-ROOM-03, DR-ROOM-04, DR-ROOM-05, DR-ROOM-06, DR-ROOM-07, DR-ROOM-08, DR-ROOM-09, DR-ROOM-10, DR-ROOM-11, DR-ROOM-12, DR-ROOM-13 | UXF-099, UXF-105 |
| `axe_studio.json` | runtime result (JSON) | axe-core violations for the studio routes at 1440 light, the dark-theme runs, and extra field checks (placeholder-only names, small text, field border contrast). | RUN-VISUAL | DS-ADM-01, DS-ADM-02, DS-ADM-03, DS-ADM-04, DS-ADM-05, DS-ADM-06, DS-ADM-07, DS-ADM-08, DS-ADM-09, DS-ADM-10, DS-ADM-11, DS-BID-01, DS-BID-02, DS-BID-03, DS-BID-04, DS-BID-05, DS-BID-06, DS-BID-07, DS-BID-08, DS-BID-09, DS-BID-10, DS-BID-11, DS-BID-12, DS-BID-13, DS-DSK-01, DS-DSK-02, DS-DSK-03, DS-DSK-04, DS-ENB-01, DS-ENB-02, DS-GLB-00, DS-GLB-12, DS-GLB-13, DS-HOM-01, DS-KNW-01, DS-KNW-02, DS-KNW-03, DS-KNW-04, DS-KNW-05, DS-KNW-06, DS-KNW-07, DS-KNW-08, DS-KNW-09, DS-KNW-10, DS-KNW-11, DS-KNW-12, DS-KNW-13, DS-KNW-14, DS-LDR-01, DS-LDR-02, DS-LDR-03, DS-MTG-01, DS-MTG-02, DS-MTG-03, DS-MTG-04, DS-PTR-01, DS-SBX-01, DS-SBX-02, DS-SBX-03, DS-SBX-04, DS-SEL-01, DS-SEL-02, DS-SEL-03, DS-SEL-04, DS-SEL-05, DS-SEL-06, DS-SEL-07, DS-SEL-08, DS-SEL-09, DS-STU-01, DS-STU-02, DS-STU-03, DS-STU-04 | UXF-063, UXF-065, UXF-096, UXF-098, UXF-099, UXF-100 |
| `focus_question_box.json` | runtime result (JSON) | Focus sequence and focus visibility on the room question box, light and dark. | RUN-ROOM | none | UXF-108 |
| `keyboard_room.json` | runtime result (JSON) | Keyboard walk of room pages: first Tab stop, skip link target, Tab stops and stops without a visible ring. | RUN-ROOM | DR-ROOM-01, DR-ROOM-05, DR-ROOM-07, DR-ROOM-09, DR-ROOM-11 | UXF-106 |
| `names_room.json` | runtime result (JSON) | Accessible names of brand and sandbox inputs in the room. | RUN-ROOM | none | none |
| `skiplink_room.json` | runtime result (JSON) | Skip link behaviour on room pages and help panel focus after Escape. | RUN-ROOM | none | UXF-106 |

## evidence/performance (2 files)

| File | Type | What it shows | Produced by | Screens | Findings citing |
|---|---|---|---|---|---|
| `load_room.json` | runtime result (JSON) | Dev-server load timings (DOMContentLoaded, network idle) for 120 room loads. Not production figures. | RUN-ROOM | DR-ROOM-01, DR-ROOM-02, DR-ROOM-03, DR-ROOM-04, DR-ROOM-05, DR-ROOM-06, DR-ROOM-07, DR-ROOM-08, DR-ROOM-09, DR-ROOM-10, DR-ROOM-11, DR-ROOM-12, DR-ROOM-13 | UXF-102 |
| `load_studio.json` | runtime result (JSON) | Dev-server load timings for the studio routes. Not production figures. | RUN-VISUAL | DS-ADM-01, DS-ADM-02, DS-ADM-03, DS-ADM-04, DS-ADM-05, DS-ADM-06, DS-ADM-07, DS-ADM-08, DS-ADM-09, DS-ADM-10, DS-ADM-11, DS-BID-01, DS-BID-02, DS-BID-03, DS-BID-04, DS-BID-05, DS-BID-06, DS-BID-07, DS-BID-08, DS-BID-09, DS-BID-10, DS-BID-11, DS-BID-12, DS-BID-13, DS-DSK-01, DS-DSK-02, DS-DSK-03, DS-DSK-04, DS-ENB-01, DS-ENB-02, DS-GLB-00, DS-GLB-12, DS-GLB-13, DS-HOM-01, DS-KNW-01, DS-KNW-02, DS-KNW-03, DS-KNW-04, DS-KNW-05, DS-KNW-06, DS-KNW-07, DS-KNW-08, DS-KNW-09, DS-KNW-10, DS-KNW-11, DS-KNW-12, DS-KNW-13, DS-KNW-14, DS-LDR-01, DS-LDR-02, DS-LDR-03, DS-MTG-01, DS-MTG-02, DS-MTG-03, DS-MTG-04, DS-PTR-01, DS-SBX-01, DS-SBX-02, DS-SBX-03, DS-SBX-04, DS-SEL-01, DS-SEL-02, DS-SEL-03, DS-SEL-04, DS-SEL-05, DS-SEL-06, DS-SEL-07, DS-SEL-08, DS-SEL-09, DS-STU-01, DS-STU-02, DS-STU-03, DS-STU-04 | UXF-102 |

## evidence/runtime (29 files)

| File | Type | What it shows | Produced by | Screens | Findings citing |
|---|---|---|---|---|---|
| `i1_sel_storage.json` | runtime result (JSON) | Item 1 quick room to guest: browser storage after the sales lead's run, used to read the generated room and link. | RUN-CONFIRM | DS-SEL-01, DS-STU-01, DS-STU-02 | UXF-001, UXF-010 |
| `i2_expired_session.json` | runtime result (JSON) | Item 2 expired saved sign-in: studio and room behaviour with a corrupted or expired stored session. | RUN-CONFIRM | none | UXF-016 |
| `i2b_studio_signin_again.json` | runtime result (JSON) | Item 2: the studio sign-in-again banner and what happens after pressing it. | RUN-CONFIRM | none | UXF-016 |
| `i3_buh_leadership.json` | runtime result (JSON) | Item 3: BU head rail, Home text and the result of typing each Leadership URL. | RUN-CONFIRM | DS-LDR-01 | UXF-006 |
| `i4_undo_timing.json` | runtime result (JSON) | Item 4 bulk accept undo window: event timeline of the toast, the bulk-approve request and the Undo press. | RUN-CONFIRM | DS-BID-04 | UXF-037 |
| `i4b_tabclose_undo_window.json` | runtime result (JSON) | Item 4: requests observed when the tab closes inside the undo window. | RUN-CONFIRM | DS-BID-04 | UXF-037 |
| `i4c_inapp_leave_undo_window.json` | runtime result (JSON) | Item 4: requests observed when leaving the page in-app inside the undo window. | RUN-CONFIRM | DS-BID-04 | UXF-037 |
| `i5_reachability.json` | runtime result (JSON) | Item 5: click-reachability crawl for 10 Read grants and the verdict for each. | RUN-CONFIRM | DS-ADM-01, DS-BID-01, DS-BID-02, DS-BID-11, DS-DSK-03, DS-KNW-07, DS-LDR-01, DS-SBX-03, DS-SEL-06, DS-SEL-07 | UXF-007 |
| `i6a_readiness.json` | runtime result (JSON) | Item 6 readiness check: result per product line and the Knowledge upload controls. | RUN-CONFIRM | DS-ADM-11, DS-KNW-11, DS-STU-01 | UXF-018, UXF-061 |
| `i6b_readiness_fix.json` | runtime result (JSON) | Item 6: following the fix link, recording a corrected batch and re-running the check. | RUN-CONFIRM | DS-ADM-11, DS-KNW-11, DS-STU-01 | UXF-018, UXF-062 |
| `i6d_register_line.json` | runtime result (JSON) | Item 6: registering a line and how the readiness picker reflects it. | RUN-CONFIRM | DS-ADM-11, DS-KNW-11, DS-STU-01 | none |
| `i6f_core_plp.json` | runtime result (JSON) | Item 6: readiness for the core line as the product line publisher. | RUN-CONFIRM | DS-ADM-11, DS-KNW-11, DS-STU-01 | UXF-018 |
| `i7a_accept.json` | runtime result (JSON) | Item 7 proposal accept as sponsor: dialog state, page after accept, and room choices afterwards. | RUN-CONFIRM | DR-ROOM-05, DR-ROOM-11 | UXF-033 |
| `i7b_accepted_figure_after_change.json` | runtime result (JSON) | Item 7: the accepted proposal figure after a room choice changed later. | RUN-CONFIRM | DR-ROOM-05, DR-ROOM-11 | UXF-009, UXF-033 |
| `i8a_conflict_room_features.json` | runtime result (JSON) | Item 8a stale-version conflict on room features between two browser contexts. | RUN-CONFIRM | DR-ROOM-05, DR-ROOM-06 | UXF-049 |
| `i8b_conflict_timeline.json` | runtime result (JSON) | Item 8a: toast and field timeline after the conflict. | RUN-CONFIRM | DR-ROOM-05, DR-ROOM-06 | UXF-049 |
| `i8c_validation.json` | runtime result (JSON) | Item 8b validation error: inline and toast feedback for invalid input, including an invalid invite. | RUN-CONFIRM | DR-ROOM-05, DR-ROOM-06 | UXF-049 |
| `i8d_validation_brand.json` | runtime result (JSON) | Item 8b: brand page validation for an empty name and a bad colour, and the restore. | RUN-CONFIRM | DR-ROOM-05, DR-ROOM-06 | UXF-049 |
| `j1_timed.json` | runtime result (JSON) | Timed journey J-RC-01, RFP import to first approved answer. Machine time on a dev server. | RUN-CONFIRM | DS-BID-02, DS-BID-04 | none |
| `j2_timed.json` | runtime result (JSON) | Timed journey J-RC-02, bid readiness to submission. Machine time on a dev server. | RUN-CONFIRM | DS-BID-11 | none |
| `j3_timed.json` | runtime result (JSON) | Timed journey J-RC-03, knowledge readiness to publish. Machine time on a dev server. | RUN-CONFIRM | DS-KNW-11 | none |
| `keyboard_stress_studio.json` | runtime result (JSON) | Studio keyboard walk (first 25 Tab stops, skip link, overlays) and stress check (long names, big numbers). | RUN-VISUAL | DS-ADM-01, DS-ADM-11, DS-BID-04, DS-DSK-02, DS-HOM-01, DS-KNW-06, DS-LDR-01, DS-SEL-01, DS-STU-02 | UXF-097 |
| `rc_dark_390.json` | runtime result (JSON) | Dark theme at 390 px on three screens (DS-STU-02, DR-ROOM-11, DS-BID-04). | RUN-CONFIRM | none | none |
| `room4321.log` | run log | Development server build and run log of the isolated Deal Room. No credentials. | Coordinator (isolated H2 stack) | none | UXF-102 |
| `room_edges.json` | runtime result (JSON) | Room edge states: invite token cases, login, signed out, no access, unknown route, not-granted pages, unbuilt page. | RUN-ROOM | AS-SCR-001, DR-GLB-00, DR-GLB-12, DR-GLB-13, DR-ROOM-01, DR-ROOM-03, DR-ROOM-06, DR-ROOM-07, DR-ROOM-11, DR-ROOM-13, DR-ROOM-14 | UXF-099, UXF-103, UXF-107 |
| `room_shell.json` | runtime result (JSON) | Room shell: header buttons, help, user menu and where signed-out sign-in leads. | RUN-ROOM | DR-ROOM-04 | UXF-066, UXF-104 |
| `room_sweep_all.json` | runtime result (JSON) | Room sweep: 120 loads with load status, console errors and final URL. | RUN-ROOM | DR-ROOM-01, DR-ROOM-02, DR-ROOM-03, DR-ROOM-04, DR-ROOM-05, DR-ROOM-06, DR-ROOM-07, DR-ROOM-08, DR-ROOM-09, DR-ROOM-10, DR-ROOM-11, DR-ROOM-12, DR-ROOM-13 | UXF-002, UXF-108 |
| `service8431.log` | run log | Start-up and run log of the isolated API service on the in-memory H2 copy. No credentials. | Coordinator (isolated H2 stack) | none | none |
| `studio4320.log` | run log | Development server build and run log of the isolated studio. No credentials. | Coordinator (isolated H2 stack) | none | none |

## evidence/screenshots/admin (30 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-ADM-01_adm_1440_dark.png` | DS-ADM-01 | persona ADM, 1440 px, dark theme | none |
| `DS-ADM-01_adm_1440_light.png` | DS-ADM-01 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-01_adm_390_light.png` | DS-ADM-01 | persona ADM, 390 px, light theme | none |
| `DS-ADM-01_firsttab_adm_1440_light.png` | DS-ADM-01 | persona ADM, 1440 px, light theme; state: firsttab | none |
| `DS-ADM-01_focus25_adm_1440_light.png` | DS-ADM-01 | persona ADM, 1440 px, light theme; state: focus25 | none |
| `DS-ADM-01_overlay_person-panel_adm_1440_light.png` | DS-ADM-01 | persona ADM, 1440 px, light theme; state: overlay person-panel | none |
| `DS-ADM-01_stress_adm_1440_light.png` | DS-ADM-01 | persona ADM, 1440 px, light theme; state: stress | none |
| `DS-ADM-01_stress_adm_390_light.png` | DS-ADM-01 | persona ADM, 390 px, light theme; state: stress | none |
| `DS-ADM-02_pla_1440_light.png` | DS-ADM-02 | persona PLA, 1440 px, light theme | none |
| `DS-ADM-02_pla_390_light.png` | DS-ADM-02 | persona PLA, 390 px, light theme | none |
| `DS-ADM-03_adm_1440_light.png` | DS-ADM-03 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-03_adm_390_light.png` | DS-ADM-03 | persona ADM, 390 px, light theme | none |
| `DS-ADM-04_adm_1440_dark.png` | DS-ADM-04 | persona ADM, 1440 px, dark theme | none |
| `DS-ADM-04_adm_1440_light.png` | DS-ADM-04 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-04_adm_390_light.png` | DS-ADM-04 | persona ADM, 390 px, light theme | none |
| `DS-ADM-05_adm_1440_light.png` | DS-ADM-05 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-05_adm_390_light.png` | DS-ADM-05 | persona ADM, 390 px, light theme | none |
| `DS-ADM-06_mkt_1440_light.png` | DS-ADM-06 | persona MKT, 1440 px, light theme | none |
| `DS-ADM-06_mkt_390_light.png` | DS-ADM-06 | persona MKT, 390 px, light theme | none |
| `DS-ADM-07_adm_1440_light.png` | DS-ADM-07 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-07_adm_390_light.png` | DS-ADM-07 | persona ADM, 390 px, light theme | none |
| `DS-ADM-08_adm_1440_light.png` | DS-ADM-08 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-08_adm_390_light.png` | DS-ADM-08 | persona ADM, 390 px, light theme | none |
| `DS-ADM-09_sop_1440_light.png` | DS-ADM-09 | persona SOP, 1440 px, light theme | none |
| `DS-ADM-09_sop_390_light.png` | DS-ADM-09 | persona SOP, 390 px, light theme | none |
| `DS-ADM-10_sec_1440_light.png` | DS-ADM-10 | persona SEC, 1440 px, light theme | none |
| `DS-ADM-10_sec_390_light.png` | DS-ADM-10 | persona SEC, 390 px, light theme | none |
| `DS-ADM-11_adm_1440_light.png` | DS-ADM-11 | persona ADM, 1440 px, light theme | none |
| `DS-ADM-11_adm_390_light.png` | DS-ADM-11 | persona ADM, 390 px, light theme | none |
| `DS-ADM-11_overlay_line-panel_adm_1440_light.png` | DS-ADM-11 | persona ADM, 1440 px, light theme; state: overlay line-panel | none |

## evidence/screenshots/deal-desk (12 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-DSK-01_cmo_1440_dark.png` | DS-DSK-01 | persona CMO, 1440 px, dark theme | none |
| `DS-DSK-01_cmo_1440_light.png` | DS-DSK-01 | persona CMO, 1440 px, light theme | none |
| `DS-DSK-01_cmo_390_light.png` | DS-DSK-01 | persona CMO, 390 px, light theme | none |
| `DS-DSK-02_com_1440_dark.png` | DS-DSK-02 | persona COM, 1440 px, dark theme | none |
| `DS-DSK-02_com_1440_light.png` | DS-DSK-02 | persona COM, 1440 px, light theme | none |
| `DS-DSK-02_com_390_light.png` | DS-DSK-02 | persona COM, 390 px, light theme | none |
| `DS-DSK-02_firsttab_com_1440_light.png` | DS-DSK-02 | persona COM, 1440 px, light theme; state: firsttab | none |
| `DS-DSK-02_focus25_com_1440_light.png` | DS-DSK-02 | persona COM, 1440 px, light theme; state: focus25 | none |
| `DS-DSK-03_com_1440_light.png` | DS-DSK-03 | persona COM, 1440 px, light theme | none |
| `DS-DSK-03_com_390_light.png` | DS-DSK-03 | persona COM, 390 px, light theme | none |
| `DS-DSK-04_leg_1440_light.png` | DS-DSK-04 | persona LEG, 1440 px, light theme | none |
| `DS-DSK-04_leg_390_light.png` | DS-DSK-04 | persona LEG, 390 px, light theme | none |

## evidence/screenshots/deal-studio (12 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-STU-01_sel_1440_dark.png` | DS-STU-01 | persona SEL, 1440 px, dark theme | none |
| `DS-STU-01_sel_1440_light.png` | DS-STU-01 | persona SEL, 1440 px, light theme | UXF-100 |
| `DS-STU-01_sel_390_light.png` | DS-STU-01 | persona SEL, 390 px, light theme | none |
| `DS-STU-02_firsttab_sel_1440_light.png` | DS-STU-02 | persona SEL, 1440 px, light theme; state: firsttab | none |
| `DS-STU-02_focus25_sel_1440_light.png` | DS-STU-02 | persona SEL, 1440 px, light theme; state: focus25 | none |
| `DS-STU-02_sel_1440_dark.png` | DS-STU-02 | persona SEL, 1440 px, dark theme | none |
| `DS-STU-02_sel_1440_light.png` | DS-STU-02 | persona SEL, 1440 px, light theme | none |
| `DS-STU-02_sel_390_light.png` | DS-STU-02 | persona SEL, 390 px, light theme | none |
| `DS-STU-03_sel_1440_light.png` | DS-STU-03 | persona SEL, 1440 px, light theme | none |
| `DS-STU-03_sel_390_light.png` | DS-STU-03 | persona SEL, 390 px, light theme | none |
| `DS-STU-04_mkt_1440_light.png` | DS-STU-04 | persona MKT, 1440 px, light theme | none |
| `DS-STU-04_mkt_390_light.png` | DS-STU-04 | persona MKT, 390 px, light theme | none |

## evidence/screenshots/enablement (5 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-ENB-01_enb_1440_dark.png` | DS-ENB-01 | persona ENB, 1440 px, dark theme | none |
| `DS-ENB-01_enb_1440_light.png` | DS-ENB-01 | persona ENB, 1440 px, light theme | none |
| `DS-ENB-01_enb_390_light.png` | DS-ENB-01 | persona ENB, 390 px, light theme | none |
| `DS-ENB-02_enb_1440_light.png` | DS-ENB-02 | persona ENB, 1440 px, light theme | none |
| `DS-ENB-02_enb_390_light.png` | DS-ENB-02 | persona ENB, 390 px, light theme | none |

## evidence/screenshots/global (13 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-GLB-00_anon_1440_light.png` | DS-GLB-00 | no signed-in persona, 1440 px, light theme | none |
| `DS-GLB-00_anon_390_light.png` | DS-GLB-00 | no signed-in persona, 390 px, light theme | none |
| `DS-GLB-12_sel_1440_light.png` | DS-GLB-12 | persona SEL, 1440 px, light theme | none |
| `DS-GLB-12_sel_390_light.png` | DS-GLB-12 | persona SEL, 390 px, light theme | none |
| `DS-GLB-13_anon_1440_light.png` | DS-GLB-13 | no signed-in persona, 1440 px, light theme | none |
| `DS-GLB-13_anon_390_light.png` | DS-GLB-13 | no signed-in persona, 390 px, light theme | none |
| `DS-HOM-01_firsttab_sel_1440_light.png` | DS-HOM-01 | persona SEL, 1440 px, light theme; state: firsttab | none |
| `DS-HOM-01_focus25_sel_1440_light.png` | DS-HOM-01 | persona SEL, 1440 px, light theme; state: focus25 | none |
| `DS-HOM-01_overlay_user-menu_sel_1440_light.png` | DS-HOM-01 | persona SEL, 1440 px, light theme; state: overlay user-menu | none |
| `DS-HOM-01_sel_1440_dark.png` | DS-HOM-01 | persona SEL, 1440 px, dark theme | none |
| `DS-HOM-01_sel_1440_light.png` | DS-HOM-01 | persona SEL, 1440 px, light theme | none |
| `DS-HOM-01_sel_390_light.png` | DS-HOM-01 | persona SEL, 390 px, light theme | none |
| `DS-HOM-01_usermenu_adm_1440_light.png` | DS-HOM-01 | persona ADM, 1440 px, light theme; state: usermenu | none |

## evidence/screenshots/knowledge (38 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-KNW-01_ced_1440_light.png` | DS-KNW-01 | persona CED, 1440 px, light theme | none |
| `DS-KNW-01_ced_390_light.png` | DS-KNW-01 | persona CED, 390 px, light theme | none |
| `DS-KNW-02_pla_1440_light.png` | DS-KNW-02 | persona PLA, 1440 px, light theme | UXF-065 |
| `DS-KNW-02_pla_390_light.png` | DS-KNW-02 | persona PLA, 390 px, light theme | none |
| `DS-KNW-03_ced_1440_light.png` | DS-KNW-03 | persona CED, 1440 px, light theme | none |
| `DS-KNW-03_ced_390_light.png` | DS-KNW-03 | persona CED, 390 px, light theme | none |
| `DS-KNW-04_ced_1440_light.png` | DS-KNW-04 | persona CED, 1440 px, light theme | none |
| `DS-KNW-04_ced_390_light.png` | DS-KNW-04 | persona CED, 390 px, light theme | none |
| `DS-KNW-05_ced_1440_light.png` | DS-KNW-05 | persona CED, 1440 px, light theme | none |
| `DS-KNW-05_ced_390_light.png` | DS-KNW-05 | persona CED, 390 px, light theme | none |
| `DS-KNW-06_ced_1440_dark.png` | DS-KNW-06 | persona CED, 1440 px, dark theme | none |
| `DS-KNW-06_ced_1440_light.png` | DS-KNW-06 | persona CED, 1440 px, light theme | none |
| `DS-KNW-06_ced_1440_systemdark.png` | DS-KNW-06 | persona CED, 1440 px; state: systemdark | none |
| `DS-KNW-06_ced_390_light.png` | DS-KNW-06 | persona CED, 390 px, light theme | none |
| `DS-KNW-06_firsttab_ced_1440_light.png` | DS-KNW-06 | persona CED, 1440 px, light theme; state: firsttab | none |
| `DS-KNW-06_focus25_ced_1440_light.png` | DS-KNW-06 | persona CED, 1440 px, light theme; state: focus25 | none |
| `DS-KNW-06_stress_ced_1440_light.png` | DS-KNW-06 | persona CED, 1440 px, light theme; state: stress | none |
| `DS-KNW-06_stress_ced_390_light.png` | DS-KNW-06 | persona CED, 390 px, light theme; state: stress | none |
| `DS-KNW-07_ced_1440_dark.png` | DS-KNW-07 | persona CED, 1440 px, dark theme | none |
| `DS-KNW-07_ced_1440_light.png` | DS-KNW-07 | persona CED, 1440 px, light theme | none |
| `DS-KNW-07_ced_1440_systemdark.png` | DS-KNW-07 | persona CED, 1440 px; state: systemdark | none |
| `DS-KNW-07_ced_390_light.png` | DS-KNW-07 | persona CED, 390 px, light theme | none |
| `DS-KNW-08_ced_1440_light.png` | DS-KNW-08 | persona CED, 1440 px, light theme | none |
| `DS-KNW-08_ced_390_light.png` | DS-KNW-08 | persona CED, 390 px, light theme | none |
| `DS-KNW-09_ced_1440_light.png` | DS-KNW-09 | persona CED, 1440 px, light theme | none |
| `DS-KNW-09_ced_390_light.png` | DS-KNW-09 | persona CED, 390 px, light theme | none |
| `DS-KNW-10_rgo_1440_light.png` | DS-KNW-10 | persona RGO, 1440 px, light theme | none |
| `DS-KNW-10_rgo_390_light.png` | DS-KNW-10 | persona RGO, 390 px, light theme | none |
| `DS-KNW-11_pla_1440_light.png` | DS-KNW-11 | persona PLA, 1440 px, light theme | none |
| `DS-KNW-11_pla_390_light.png` | DS-KNW-11 | persona PLA, 390 px, light theme | none |
| `DS-KNW-12_ced_1440_light.png` | DS-KNW-12 | persona CED, 1440 px, light theme | none |
| `DS-KNW-12_ced_390_light.png` | DS-KNW-12 | persona CED, 390 px, light theme | none |
| `DS-KNW-13_ced_1440_dark.png` | DS-KNW-13 | persona CED, 1440 px, dark theme | none |
| `DS-KNW-13_ced_1440_light.png` | DS-KNW-13 | persona CED, 1440 px, light theme | none |
| `DS-KNW-13_ced_1440_systemdark.png` | DS-KNW-13 | persona CED, 1440 px; state: systemdark | none |
| `DS-KNW-13_ced_390_light.png` | DS-KNW-13 | persona CED, 390 px, light theme | none |
| `DS-KNW-14_ced_1440_light.png` | DS-KNW-14 | persona CED, 1440 px, light theme | none |
| `DS-KNW-14_ced_390_light.png` | DS-KNW-14 | persona CED, 390 px, light theme | none |

## evidence/screenshots/leadership (11 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-LDR-01_buh_1440_dark.png` | DS-LDR-01 | persona BUH, 1440 px, dark theme | UXF-006, UXF-096 |
| `DS-LDR-01_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme | UXF-006 |
| `DS-LDR-01_buh_390_light.png` | DS-LDR-01 | persona BUH, 390 px, light theme | none |
| `DS-LDR-01_firsttab_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme; state: firsttab | none |
| `DS-LDR-01_focus25_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme; state: focus25 | none |
| `DS-LDR-01_stress_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme; state: stress | UXF-097 |
| `DS-LDR-01_stress_buh_390_light.png` | DS-LDR-01 | persona BUH, 390 px, light theme; state: stress | none |
| `DS-LDR-02_sop_1440_light.png` | DS-LDR-02 | persona SOP, 1440 px, light theme | none |
| `DS-LDR-02_sop_390_light.png` | DS-LDR-02 | persona SOP, 390 px, light theme | none |
| `DS-LDR-03_sop_1440_light.png` | DS-LDR-03 | persona SOP, 1440 px, light theme | none |
| `DS-LDR-03_sop_390_light.png` | DS-LDR-03 | persona SOP, 390 px, light theme | none |

## evidence/screenshots/partner (3 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-PTR-01_par_1440_dark.png` | DS-PTR-01 | persona PAR, 1440 px, dark theme | none |
| `DS-PTR-01_par_1440_light.png` | DS-PTR-01 | persona PAR, 1440 px, light theme | none |
| `DS-PTR-01_par_390_light.png` | DS-PTR-01 | persona PAR, 390 px, light theme | none |

## evidence/screenshots/presales (35 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-BID-01_bid_1440_dark.png` | DS-BID-01 | persona BID, 1440 px, dark theme | none |
| `DS-BID-01_bid_1440_light.png` | DS-BID-01 | persona BID, 1440 px, light theme | none |
| `DS-BID-01_bid_390_light.png` | DS-BID-01 | persona BID, 390 px, light theme | none |
| `DS-BID-02_bid_1440_light.png` | DS-BID-02 | persona BID, 1440 px, light theme | none |
| `DS-BID-02_bid_390_light.png` | DS-BID-02 | persona BID, 390 px, light theme | none |
| `DS-BID-03_fnl_1440_light.png` | DS-BID-03 | persona FNL, 1440 px, light theme | none |
| `DS-BID-03_fnl_390_light.png` | DS-BID-03 | persona FNL, 390 px, light theme | none |
| `DS-BID-04_firsttab_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: firsttab | none |
| `DS-BID-04_fnl_1440_dark.png` | DS-BID-04 | persona FNL, 1440 px, dark theme | none |
| `DS-BID-04_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme | none |
| `DS-BID-04_fnl_1440_systemdark.png` | DS-BID-04 | persona FNL, 1440 px; state: systemdark | none |
| `DS-BID-04_fnl_390_light.png` | DS-BID-04 | persona FNL, 390 px, light theme | none |
| `DS-BID-04_focus25_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: focus25 | none |
| `DS-BID-04_stress_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: stress | none |
| `DS-BID-04_stress_fnl_390_light.png` | DS-BID-04 | persona FNL, 390 px, light theme; state: stress | none |
| `DS-BID-05_fnl_1440_light.png` | DS-BID-05 | persona FNL, 1440 px, light theme | none |
| `DS-BID-05_fnl_390_light.png` | DS-BID-05 | persona FNL, 390 px, light theme | none |
| `DS-BID-06_fnl_1440_light.png` | DS-BID-06 | persona FNL, 1440 px, light theme | none |
| `DS-BID-06_fnl_390_light.png` | DS-BID-06 | persona FNL, 390 px, light theme | none |
| `DS-BID-07_com_1440_light.png` | DS-BID-07 | persona COM, 1440 px, light theme | none |
| `DS-BID-07_com_390_light.png` | DS-BID-07 | persona COM, 390 px, light theme | none |
| `DS-BID-08_bid_1440_light.png` | DS-BID-08 | persona BID, 1440 px, light theme | none |
| `DS-BID-08_bid_390_light.png` | DS-BID-08 | persona BID, 390 px, light theme | none |
| `DS-BID-09_tec_1440_light.png` | DS-BID-09 | persona TEC, 1440 px, light theme | none |
| `DS-BID-09_tec_390_light.png` | DS-BID-09 | persona TEC, 390 px, light theme | none |
| `DS-BID-10_bid_1440_light.png` | DS-BID-10 | persona BID, 1440 px, light theme | none |
| `DS-BID-10_bid_390_light.png` | DS-BID-10 | persona BID, 390 px, light theme | none |
| `DS-BID-11_bid_1440_dark.png` | DS-BID-11 | persona BID, 1440 px, dark theme | none |
| `DS-BID-11_bid_1440_light.png` | DS-BID-11 | persona BID, 1440 px, light theme | none |
| `DS-BID-11_bid_1440_systemdark.png` | DS-BID-11 | persona BID, 1440 px; state: systemdark | none |
| `DS-BID-11_bid_390_light.png` | DS-BID-11 | persona BID, 390 px, light theme | none |
| `DS-BID-12_bid_1440_light.png` | DS-BID-12 | persona BID, 1440 px, light theme | none |
| `DS-BID-12_bid_390_light.png` | DS-BID-12 | persona BID, 390 px, light theme | none |
| `DS-BID-13_bid_1440_light.png` | DS-BID-13 | persona BID, 1440 px, light theme | none |
| `DS-BID-13_bid_390_light.png` | DS-BID-13 | persona BID, 390 px, light theme | none |

## evidence/screenshots/room (184 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `AREA_area-fit-pit_PIT_1440_light.png` | none | persona PIT, 1440 px, light theme; state: AREA area-fit-pit | none |
| `AREA_area-fit-pit_PIT_390_light.png` | none | persona PIT, 390 px, light theme; state: AREA area-fit-pit | none |
| `AREA_area-technical-ppr_PPR_1440_light.png` | none | persona PPR, 1440 px, light theme; state: AREA area-technical-ppr | none |
| `AREA_area-technical-ppr_PPR_390_light.png` | none | persona PPR, 390 px, light theme; state: AREA area-technical-ppr | none |
| `AS-SCR-001_invite-expired_NONE_1440_light.png` | AS-SCR-001 | no signed-in persona, 1440 px, light theme; state: invite-expired | UXF-103 |
| `AS-SCR-001_invite-expired_NONE_390_light.png` | AS-SCR-001 | no signed-in persona, 390 px, light theme; state: invite-expired | none |
| `AS-SCR-001_invite-expiredjwt_NONE_1440_light.png` | AS-SCR-001 | no signed-in persona, 1440 px, light theme; state: invite-expiredjwt | none |
| `AS-SCR-001_invite-expiredjwt_NONE_390_light.png` | AS-SCR-001 | no signed-in persona, 390 px, light theme; state: invite-expiredjwt | none |
| `AS-SCR-001_invite-invalid_NONE_1440_light.png` | AS-SCR-001 | no signed-in persona, 1440 px, light theme; state: invite-invalid | UXF-103 |
| `AS-SCR-001_invite-invalid_NONE_390_light.png` | AS-SCR-001 | no signed-in persona, 390 px, light theme; state: invite-invalid | none |
| `AS-SCR-001_invite-missing_NONE_1440_light.png` | AS-SCR-001 | no signed-in persona, 1440 px, light theme; state: invite-missing | UXF-103 |
| `AS-SCR-001_invite-missing_NONE_390_light.png` | AS-SCR-001 | no signed-in persona, 390 px, light theme; state: invite-missing | none |
| `AS-SCR-001_invite-revoked_NONE_1440_light.png` | AS-SCR-001 | no signed-in persona, 1440 px, light theme; state: invite-revoked | UXF-103 |
| `AS-SCR-001_invite-revoked_NONE_390_light.png` | AS-SCR-001 | no signed-in persona, 390 px, light theme; state: invite-revoked | none |
| `DR-GLB-00_login_NONE_1440_light.png` | DR-GLB-00 | no signed-in persona, 1440 px, light theme; state: login | none |
| `DR-GLB-00_login_NONE_390_light.png` | DR-GLB-00 | no signed-in persona, 390 px, light theme; state: login | none |
| `DR-GLB-00_unsigned-home_NONE_1440_light.png` | DR-GLB-00 | no signed-in persona, 1440 px, light theme; state: unsigned-home | none |
| `DR-GLB-00_unsigned-home_NONE_390_light.png` | DR-GLB-00 | no signed-in persona, 390 px, light theme; state: unsigned-home | none |
| `DR-GLB-00_usermenu_PBE_1440_light.png` | DR-GLB-00 | persona PBE, 1440 px, light theme; state: usermenu | UXF-066, UXF-107 |
| `DR-GLB-06_help_PBE_1440_light.png` | none | persona PBE, 1440 px, light theme; state: help | UXF-104, UXF-107 |
| `DR-GLB-12_no-access_PPR_1440_light.png` | DR-GLB-12 | persona PPR, 1440 px, light theme; state: no-access | UXF-107 |
| `DR-GLB-12_no-access_PPR_390_light.png` | DR-GLB-12 | persona PPR, 390 px, light theme; state: no-access | none |
| `DR-GLB-12_shortcut-GP_PBE_1440_light.png` | DR-GLB-12 | persona PBE, 1440 px, light theme; state: shortcut-GP | UXF-104 |
| `DR-GLB-12_unknown-route_PBE_1440_light.png` | DR-GLB-12 | persona PBE, 1440 px, light theme; state: unknown-route | none |
| `DR-GLB-12_unknown-route_PBE_390_light.png` | DR-GLB-12 | persona PBE, 390 px, light theme; state: unknown-route | none |
| `DR-GLB-13_signed-out_NONE_1440_light.png` | DR-GLB-13 | no signed-in persona, 1440 px, light theme; state: signed-out | none |
| `DR-GLB-13_signed-out_NONE_390_light.png` | DR-GLB-13 | no signed-in persona, 390 px, light theme; state: signed-out | none |
| `DR-GLB-13_signin-target_NONE_1440_light.png` | DR-GLB-13 | no signed-in persona, 1440 px, light theme; state: signin-target | none |
| `DR-ROOM-01_PBE_1440_dark.png` | DR-ROOM-01 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-01_PBE_1440_light.png` | DR-ROOM-01 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-01_PBE_1440_light_kbd-first-tab.png` | DR-ROOM-01 | persona PBE, 1440 px, light theme; state: kbd-first-tab | none |
| `DR-ROOM-01_PBE_1440_light_kbd-help.png` | DR-ROOM-01 | persona PBE, 1440 px, light theme; state: kbd-help | none |
| `DR-ROOM-01_PBE_1440_light_kbd-tab7.png` | DR-ROOM-01 | persona PBE, 1440 px, light theme; state: kbd-tab7 | none |
| `DR-ROOM-01_PBE_1440_osdark-nosaved.png` | DR-ROOM-01 | persona PBE, 1440 px, osdark-nosaved theme; state: osdark-nosaved | none |
| `DR-ROOM-01_PBE_390_dark.png` | DR-ROOM-01 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-01_PBE_390_light.png` | DR-ROOM-01 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-01_PIT_1440_dark.png` | DR-ROOM-01 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-01_PIT_1440_light.png` | DR-ROOM-01 | persona PIT, 1440 px, light theme | UXF-002 |
| `DR-ROOM-01_PIT_390_dark.png` | DR-ROOM-01 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-01_PIT_390_light.png` | DR-ROOM-01 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-01_PPR_1440_dark.png` | DR-ROOM-01 | persona PPR, 1440 px, dark theme | none |
| `DR-ROOM-01_PPR_1440_light.png` | DR-ROOM-01 | persona PPR, 1440 px, light theme | none |
| `DR-ROOM-01_PPR_390_dark.png` | DR-ROOM-01 | persona PPR, 390 px, dark theme | none |
| `DR-ROOM-01_PPR_390_light.png` | DR-ROOM-01 | persona PPR, 390 px, light theme | none |
| `DR-ROOM-01_PSP_1440_dark.png` | DR-ROOM-01 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-01_PSP_1440_light.png` | DR-ROOM-01 | persona PSP, 1440 px, light theme | none |
| `DR-ROOM-01_PSP_390_dark.png` | DR-ROOM-01 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-01_PSP_390_light.png` | DR-ROOM-01 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-02_PBE_1440_dark.png` | DR-ROOM-02 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-02_PBE_1440_light.png` | DR-ROOM-02 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-02_PBE_390_dark.png` | DR-ROOM-02 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-02_PBE_390_light.png` | DR-ROOM-02 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-02_PSP_1440_dark.png` | DR-ROOM-02 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-02_PSP_1440_light.png` | DR-ROOM-02 | persona PSP, 1440 px, light theme | none |
| `DR-ROOM-02_PSP_390_dark.png` | DR-ROOM-02 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-02_PSP_390_light.png` | DR-ROOM-02 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-03_notgranted-ppr_PPR_1440_light.png` | DR-ROOM-03 | persona PPR, 1440 px, light theme; state: notgranted-ppr | none |
| `DR-ROOM-03_notgranted-ppr_PPR_390_light.png` | DR-ROOM-03 | persona PPR, 390 px, light theme; state: notgranted-ppr | none |
| `DR-ROOM-03_PBE_1440_dark.png` | DR-ROOM-03 | persona PBE, 1440 px, dark theme | UXF-105 |
| `DR-ROOM-03_PBE_1440_light.png` | DR-ROOM-03 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-03_PBE_390_dark.png` | DR-ROOM-03 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-03_PBE_390_light.png` | DR-ROOM-03 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-04_PBE_1440_dark.png` | DR-ROOM-04 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-04_PBE_1440_light.png` | DR-ROOM-04 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-04_PBE_390_dark.png` | DR-ROOM-04 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-04_PBE_390_light.png` | DR-ROOM-04 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-04_PIT_1440_dark.png` | DR-ROOM-04 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-04_PIT_1440_light.png` | DR-ROOM-04 | persona PIT, 1440 px, light theme | none |
| `DR-ROOM-04_PIT_390_dark.png` | DR-ROOM-04 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-04_PIT_390_light.png` | DR-ROOM-04 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-04_PSP_1440_dark.png` | DR-ROOM-04 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-04_PSP_1440_light.png` | DR-ROOM-04 | persona PSP, 1440 px, light theme | none |
| `DR-ROOM-04_PSP_390_dark.png` | DR-ROOM-04 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-04_PSP_390_light.png` | DR-ROOM-04 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-05_PBE_1440_dark.png` | DR-ROOM-05 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-05_PBE_1440_light.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-05_PBE_1440_light_kbd-first-tab.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: kbd-first-tab | none |
| `DR-ROOM-05_PBE_1440_light_kbd-help.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: kbd-help | UXF-106 |
| `DR-ROOM-05_PBE_1440_light_kbd-tab7.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: kbd-tab7 | none |
| `DR-ROOM-05_PBE_390_dark.png` | DR-ROOM-05 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-05_PBE_390_light.png` | DR-ROOM-05 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-05_PSP_1440_dark.png` | DR-ROOM-05 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-05_PSP_1440_light.png` | DR-ROOM-05 | persona PSP, 1440 px, light theme | none |
| `DR-ROOM-05_PSP_390_dark.png` | DR-ROOM-05 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-05_PSP_390_light.png` | DR-ROOM-05 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-06_notgranted-pit_PIT_1440_light.png` | DR-ROOM-06 | persona PIT, 1440 px, light theme; state: notgranted-pit | none |
| `DR-ROOM-06_notgranted-pit_PIT_390_light.png` | DR-ROOM-06 | persona PIT, 390 px, light theme; state: notgranted-pit | none |
| `DR-ROOM-06_notgranted-psp_PSP_1440_light.png` | DR-ROOM-06 | persona PSP, 1440 px, light theme; state: notgranted-psp | none |
| `DR-ROOM-06_notgranted-psp_PSP_390_light.png` | DR-ROOM-06 | persona PSP, 390 px, light theme; state: notgranted-psp | none |
| `DR-ROOM-06_PBE_1440_dark.png` | DR-ROOM-06 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-06_PBE_1440_light.png` | DR-ROOM-06 | persona PBE, 1440 px, light theme | UXF-105 |
| `DR-ROOM-06_PBE_390_dark.png` | DR-ROOM-06 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-06_PBE_390_light.png` | DR-ROOM-06 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-07_notgranted-pbe_PBE_1440_light.png` | DR-ROOM-07 | persona PBE, 1440 px, light theme; state: notgranted-pbe | none |
| `DR-ROOM-07_notgranted-pbe_PBE_390_light.png` | DR-ROOM-07 | persona PBE, 390 px, light theme; state: notgranted-pbe | none |
| `DR-ROOM-07_PIT_1440_dark.png` | DR-ROOM-07 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-07_PIT_1440_light.png` | DR-ROOM-07 | persona PIT, 1440 px, light theme | none |
| `DR-ROOM-07_PIT_1440_light_kbd-first-tab.png` | DR-ROOM-07 | persona PIT, 1440 px, light theme; state: kbd-first-tab | none |
| `DR-ROOM-07_PIT_1440_light_kbd-help.png` | DR-ROOM-07 | persona PIT, 1440 px, light theme; state: kbd-help | none |
| `DR-ROOM-07_PIT_1440_light_kbd-tab7.png` | DR-ROOM-07 | persona PIT, 1440 px, light theme; state: kbd-tab7 | none |
| `DR-ROOM-07_PIT_390_dark.png` | DR-ROOM-07 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-07_PIT_390_light.png` | DR-ROOM-07 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-07_PSP_1440_dark.png` | DR-ROOM-07 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-07_PSP_1440_light.png` | DR-ROOM-07 | persona PSP, 1440 px, light theme | none |
| `DR-ROOM-07_PSP_390_dark.png` | DR-ROOM-07 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-07_PSP_390_light.png` | DR-ROOM-07 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-08_PIT_1440_dark.png` | DR-ROOM-08 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-08_PIT_1440_light.png` | DR-ROOM-08 | persona PIT, 1440 px, light theme | none |
| `DR-ROOM-08_PIT_390_dark.png` | DR-ROOM-08 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-08_PIT_390_light.png` | DR-ROOM-08 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-08_PPR_1440_dark.png` | DR-ROOM-08 | persona PPR, 1440 px, dark theme | none |
| `DR-ROOM-08_PPR_1440_light.png` | DR-ROOM-08 | persona PPR, 1440 px, light theme | none |
| `DR-ROOM-08_PPR_390_dark.png` | DR-ROOM-08 | persona PPR, 390 px, dark theme | none |
| `DR-ROOM-08_PPR_390_light.png` | DR-ROOM-08 | persona PPR, 390 px, light theme | none |
| `DR-ROOM-09_PBE_1440_dark.png` | DR-ROOM-09 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-09_PBE_1440_light.png` | DR-ROOM-09 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-09_PBE_390_dark.png` | DR-ROOM-09 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-09_PBE_390_light.png` | DR-ROOM-09 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-09_PIT_1440_dark.png` | DR-ROOM-09 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-09_PIT_1440_light.png` | DR-ROOM-09 | persona PIT, 1440 px, light theme | none |
| `DR-ROOM-09_PIT_390_dark.png` | DR-ROOM-09 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-09_PIT_390_light.png` | DR-ROOM-09 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-09_PPR_1440_dark.png` | DR-ROOM-09 | persona PPR, 1440 px, dark theme | none |
| `DR-ROOM-09_PPR_1440_light.png` | DR-ROOM-09 | persona PPR, 1440 px, light theme | none |
| `DR-ROOM-09_PPR_390_dark.png` | DR-ROOM-09 | persona PPR, 390 px, dark theme | none |
| `DR-ROOM-09_PPR_390_light.png` | DR-ROOM-09 | persona PPR, 390 px, light theme | none |
| `DR-ROOM-09_PSP_1440_dark.png` | DR-ROOM-09 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-09_PSP_1440_dark_textarea-focus.png` | DR-ROOM-09 | persona PSP, 1440 px, dark theme; state: textarea-focus | none |
| `DR-ROOM-09_PSP_1440_light.png` | DR-ROOM-09 | persona PSP, 1440 px, light theme | none |
| `DR-ROOM-09_PSP_1440_light_kbd-first-tab.png` | DR-ROOM-09 | persona PSP, 1440 px, light theme; state: kbd-first-tab | none |
| `DR-ROOM-09_PSP_1440_light_kbd-help.png` | DR-ROOM-09 | persona PSP, 1440 px, light theme; state: kbd-help | none |
| `DR-ROOM-09_PSP_1440_light_kbd-tab7.png` | DR-ROOM-09 | persona PSP, 1440 px, light theme; state: kbd-tab7 | none |
| `DR-ROOM-09_PSP_1440_light_textarea-focus.png` | DR-ROOM-09 | persona PSP, 1440 px, light theme; state: textarea-focus | none |
| `DR-ROOM-09_PSP_390_dark.png` | DR-ROOM-09 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-09_PSP_390_light.png` | DR-ROOM-09 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-10_PBE_1440_dark.png` | DR-ROOM-10 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-10_PBE_1440_light.png` | DR-ROOM-10 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-10_PBE_390_dark.png` | DR-ROOM-10 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-10_PBE_390_light.png` | DR-ROOM-10 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-10_PSP_1440_dark.png` | DR-ROOM-10 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-10_PSP_1440_light.png` | DR-ROOM-10 | persona PSP, 1440 px, light theme | UXF-002 |
| `DR-ROOM-10_PSP_390_dark.png` | DR-ROOM-10 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-10_PSP_390_light.png` | DR-ROOM-10 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-11_notgranted-pbe_PBE_1440_light.png` | DR-ROOM-11 | persona PBE, 1440 px, light theme; state: notgranted-pbe | none |
| `DR-ROOM-11_notgranted-pbe_PBE_390_light.png` | DR-ROOM-11 | persona PBE, 390 px, light theme; state: notgranted-pbe | none |
| `DR-ROOM-11_PIT_1440_dark.png` | DR-ROOM-11 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-11_PIT_1440_light.png` | DR-ROOM-11 | persona PIT, 1440 px, light theme | none |
| `DR-ROOM-11_PIT_390_dark.png` | DR-ROOM-11 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-11_PIT_390_light.png` | DR-ROOM-11 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-11_PPR_1440_dark.png` | DR-ROOM-11 | persona PPR, 1440 px, dark theme | none |
| `DR-ROOM-11_PPR_1440_light.png` | DR-ROOM-11 | persona PPR, 1440 px, light theme | none |
| `DR-ROOM-11_PPR_390_dark.png` | DR-ROOM-11 | persona PPR, 390 px, dark theme | none |
| `DR-ROOM-11_PPR_390_light.png` | DR-ROOM-11 | persona PPR, 390 px, light theme | none |
| `DR-ROOM-11_PSP_1440_dark.png` | DR-ROOM-11 | persona PSP, 1440 px, dark theme | none |
| `DR-ROOM-11_PSP_1440_light.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme | UXF-002 |
| `DR-ROOM-11_PSP_1440_light_kbd-first-tab.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme; state: kbd-first-tab | none |
| `DR-ROOM-11_PSP_1440_light_kbd-help.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme; state: kbd-help | none |
| `DR-ROOM-11_PSP_1440_light_kbd-tab7.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme; state: kbd-tab7 | none |
| `DR-ROOM-11_PSP_390_dark.png` | DR-ROOM-11 | persona PSP, 390 px, dark theme | none |
| `DR-ROOM-11_PSP_390_light.png` | DR-ROOM-11 | persona PSP, 390 px, light theme | none |
| `DR-ROOM-12_PBE_1440_dark.png` | DR-ROOM-12 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-12_PBE_1440_light.png` | DR-ROOM-12 | persona PBE, 1440 px, light theme | UXF-105 |
| `DR-ROOM-12_PBE_390_dark.png` | DR-ROOM-12 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-12_PBE_390_light.png` | DR-ROOM-12 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-12_PIT_1440_dark.png` | DR-ROOM-12 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-12_PIT_1440_light.png` | DR-ROOM-12 | persona PIT, 1440 px, light theme | UXF-002 |
| `DR-ROOM-12_PIT_390_dark.png` | DR-ROOM-12 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-12_PIT_390_light.png` | DR-ROOM-12 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-13_notgranted-ppr_PPR_1440_light.png` | DR-ROOM-13 | persona PPR, 1440 px, light theme; state: notgranted-ppr | none |
| `DR-ROOM-13_notgranted-ppr_PPR_390_light.png` | DR-ROOM-13 | persona PPR, 390 px, light theme; state: notgranted-ppr | none |
| `DR-ROOM-13_PBE_1440_dark.png` | DR-ROOM-13 | persona PBE, 1440 px, dark theme | none |
| `DR-ROOM-13_PBE_1440_light.png` | DR-ROOM-13 | persona PBE, 1440 px, light theme | none |
| `DR-ROOM-13_PBE_390_dark.png` | DR-ROOM-13 | persona PBE, 390 px, dark theme | none |
| `DR-ROOM-13_PBE_390_light.png` | DR-ROOM-13 | persona PBE, 390 px, light theme | none |
| `DR-ROOM-13_PIT_1440_dark.png` | DR-ROOM-13 | persona PIT, 1440 px, dark theme | none |
| `DR-ROOM-13_PIT_1440_light.png` | DR-ROOM-13 | persona PIT, 1440 px, light theme | none |
| `DR-ROOM-13_PIT_390_dark.png` | DR-ROOM-13 | persona PIT, 390 px, dark theme | none |
| `DR-ROOM-13_PIT_390_light.png` | DR-ROOM-13 | persona PIT, 390 px, light theme | none |
| `DR-ROOM-14_unbuilt_PBE_1440_light.png` | DR-ROOM-14 | persona PBE, 1440 px, light theme; state: unbuilt | none |
| `DR-ROOM-14_unbuilt_PBE_390_light.png` | DR-ROOM-14 | persona PBE, 390 px, light theme; state: unbuilt | none |
| `skiplink_PBE_dr-room-05_1440_light.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: skiplink dr-room-05 | UXF-106 |
| `skiplink_PBE_home_1440_light.png` | none | persona PBE, 1440 px, light theme; state: skiplink home | none |
| `skiplink_PIT_dr-room-07_1440_light.png` | DR-ROOM-07 | persona PIT, 1440 px, light theme; state: skiplink dr-room-07 | none |
| `skiplink_PSP_dr-room-09_1440_light.png` | DR-ROOM-09 | persona PSP, 1440 px, light theme; state: skiplink dr-room-09 | none |

## evidence/screenshots/run-confirm (72 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `i1_room_invite_open_testguest_1440_light.png` | DS-SEL-01, DS-STU-01, DS-STU-02 | persona not stated in the file name, 1440 px, light theme; state: i1 room invite open testguest (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_room_slug_northwind_1440_light.png` | DS-SEL-01, DS-STU-01, DS-STU-02 | persona not stated in the file name, 1440 px, light theme; state: i1 room slug northwind (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_sel01_after_publish_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: i1 sel01 after publish (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_sel01_invite_dialog_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: i1 sel01 invite dialog (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_sel01_invite_preview_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: i1 sel01 invite preview (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_sel01_invite_sent_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: i1 sel01 invite sent (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_sel01_roomparam_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: i1 sel01 roomparam (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_stu01_generated_sel_1440_light.png` | DS-STU-01 | persona SEL, 1440 px, light theme; state: i1 stu01 generated (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_stu01_step1_sel_1440_light.png` | DS-STU-01 | persona SEL, 1440 px, light theme; state: i1 stu01 step1 (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_stu01_step2_sel_1440_light.png` | DS-STU-01 | persona SEL, 1440 px, light theme; state: i1 stu01 step2 (runtime confirmation item 1) | UXF-001, UXF-010, UXF-041 |
| `i1_stu01_step3_sel_1440_light.png` | DS-STU-01 | persona SEL, 1440 px, light theme; state: i1 stu01 step3 (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_stu02_approved_fap_1440_light.png` | DS-STU-02 | persona FAP, 1440 px, light theme; state: i1 stu02 approved (runtime confirmation item 1) | UXF-001, UXF-010, UXF-033 |
| `i1_stu02_published_sel_1440_light.png` | DS-STU-02 | persona SEL, 1440 px, light theme; state: i1 stu02 published (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_stu02_review_fap_1440_light.png` | DS-STU-02 | persona FAP, 1440 px, light theme; state: i1 stu02 review (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i1_stu02_submitted_sel_1440_light.png` | DS-STU-02 | persona SEL, 1440 px, light theme; state: i1 stu02 submitted (runtime confirmation item 1) | UXF-001, UXF-010 |
| `i2_room_after_signin_again_pbe_1440_light.png` | none | persona PBE, 1440 px, light theme; state: i2 room after signin again (runtime confirmation item 2) | UXF-016 |
| `i2_room_corrupt_reload_pbe_1440_light.png` | none | persona PBE, 1440 px, light theme; state: i2 room corrupt reload (runtime confirmation item 2) | UXF-016 |
| `i2_room_expired_banner_pbe_1440_light.png` | none | persona PBE, 1440 px, light theme; state: i2 room expired banner (runtime confirmation item 2) | UXF-016 |
| `i2_studio_after_signin_again_sel_1440_light.png` | none | persona SEL, 1440 px, light theme; state: i2 studio after signin again (runtime confirmation item 2) | UXF-016 |
| `i2_studio_corrupt_reload_sel_1440_light.png` | none | persona SEL, 1440 px, light theme; state: i2 studio corrupt reload (runtime confirmation item 2) | UXF-016 |
| `i2_studio_expired_banner_sel_1440_light.png` | none | persona SEL, 1440 px, light theme; state: i2 studio expired banner (runtime confirmation item 2) | UXF-016, UXF-094 |
| `i3_home_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme; state: i3 home (runtime confirmation item 3) | UXF-006 |
| `i3_leadership_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme; state: i3 leadership (runtime confirmation item 3) | UXF-006 |
| `i3_leadership_ds-ldr-01_buh_1440_light.png` | DS-LDR-01 | persona BUH, 1440 px, light theme; state: i3 leadership ds-ldr-01 (runtime confirmation item 3) | UXF-006 |
| `i3_leadership_ds-ldr-02_buh_1440_light.png` | DS-LDR-02 | persona BUH, 1440 px, light theme; state: i3 leadership ds-ldr-02 (runtime confirmation item 3) | UXF-006 |
| `i3_leadership_ds-ldr-03_buh_1440_light.png` | DS-LDR-03 | persona BUH, 1440 px, light theme; state: i3 leadership ds-ldr-03 (runtime confirmation item 3) | UXF-006, UXF-095 |
| `i4_after_undo_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: i4 after undo (runtime confirmation item 4) | UXF-037 |
| `i4_bid04_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: i4 bid04 (runtime confirmation item 4) | UXF-037 |
| `i4_bulk_dialog_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: i4 bulk dialog (runtime confirmation item 4) | UXF-037 |
| `i4_undo_toast_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: i4 undo toast (runtime confirmation item 4) | UXF-037 |
| `i4b_after_tab_close_tec_1440_light.png` | DS-BID-04 | persona TEC, 1440 px, light theme; state: i4b after tab close (runtime confirmation item 4b) | UXF-037 |
| `i6_adm11_pla_1440_light.png` | DS-ADM-11 | persona PLA, 1440 px, light theme; state: i6 adm11 (runtime confirmation item 6) | UXF-018, UXF-041 |
| `i6_adm11_register_dialog_adm_1440_light.png` | DS-ADM-11 | persona ADM, 1440 px, light theme; state: i6 adm11 register dialog (runtime confirmation item 6) | UXF-018 |
| `i6_adm11_registered_adm_1440_light.png` | DS-ADM-11 | persona ADM, 1440 px, light theme; state: i6 adm11 registered (runtime confirmation item 6) | UXF-018 |
| `i6_knw02_corrected_pla_1440_light.png` | DS-KNW-02 | persona PLA, 1440 px, light theme; state: i6 knw02 corrected (runtime confirmation item 6) | UXF-018, UXF-062 |
| `i6_knw02_pla_1440_light.png` | DS-KNW-02 | persona PLA, 1440 px, light theme; state: i6 knw02 (runtime confirmation item 6) | UXF-018, UXF-062 |
| `i6_knw11_after_fix_pla_1440_light.png` | DS-KNW-11 | persona PLA, 1440 px, light theme; state: i6 knw11 after fix (runtime confirmation item 6) | UXF-018, UXF-062 |
| `i6_knw11_core_plp_1440_light.png` | DS-KNW-11 | persona PLP, 1440 px, light theme; state: i6 knw11 core (runtime confirmation item 6) | UXF-018, UXF-061 |
| `i6_knw11_eMACH_ai_Core_pla_1440_light.png` | DS-KNW-11 | persona PLA, 1440 px, light theme; state: i6 knw11 eMACH ai Core (runtime confirmation item 6) | UXF-018, UXF-061 |
| `i6_knw11_iGTB_Corporate_Liquidity_pla_1440_light.png` | DS-KNW-11 | persona PLA, 1440 px, light theme; state: i6 knw11 iGTB Corporate Liquidity (runtime confirmation item 6) | UXF-018 |
| `i6_knw11_pla_1440_light.png` | DS-KNW-11 | persona PLA, 1440 px, light theme; state: i6 knw11 (runtime confirmation item 6) | UXF-018, UXF-041 |
| `i7_room05_after_change_pbe_1440_light.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: i7 room05 after change (runtime confirmation item 7) | UXF-009, UXF-033 |
| `i7_room05_before_pbe_1440_light.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: i7 room05 before (runtime confirmation item 7) | UXF-033 |
| `i7_room11_accepted_psp_1440_light.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme; state: i7 room11 accepted (runtime confirmation item 7) | UXF-009, UXF-033, UXF-060 |
| `i7_room11_after_change_psp_1440_light.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme; state: i7 room11 after change (runtime confirmation item 7) | UXF-009, UXF-033 |
| `i7_room11_psp_1440_light.png` | DR-ROOM-11 | persona PSP, 1440 px, light theme; state: i7 room11 (runtime confirmation item 7) | UXF-033 |
| `i8_conflict_room05_b_after12s_pbe_1440_light.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: i8 conflict room05 b after12s (runtime confirmation item 8) | UXF-049 |
| `i8_conflict_room05_b_pbe_1440_light.png` | DR-ROOM-05 | persona PBE, 1440 px, light theme; state: i8 conflict room05 b (runtime confirmation item 8) | UXF-049 |
| `i8_room06_brand_pbe_1440_light.png` | DR-ROOM-06 | persona PBE, 1440 px, light theme; state: i8 room06 brand (runtime confirmation item 8) | UXF-049 |
| `i8_validation_room06_after7s_pbe_1440_light.png` | DR-ROOM-06 | persona PBE, 1440 px, light theme; state: i8 validation room06 after7s (runtime confirmation item 8) | UXF-049 |
| `i8_validation_room06_bad_colour_pbe_1440_light.png` | DR-ROOM-06 | persona PBE, 1440 px, light theme; state: i8 validation room06 bad colour (runtime confirmation item 8) | UXF-049 |
| `i8_validation_room06_empty_name_pbe_1440_light.png` | DR-ROOM-06 | persona PBE, 1440 px, light theme; state: i8 validation room06 empty name (runtime confirmation item 8) | UXF-049 |
| `i8_validation_room06_pbe_1440_light.png` | DR-ROOM-06 | persona PBE, 1440 px, light theme; state: i8 validation room06 (runtime confirmation item 8) | UXF-049 |
| `i8_validation_sel01_invite_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: i8 validation sel01 invite (runtime confirmation item 8) | UXF-049 |
| `i_j2_bid11_fap_1440_light.png` | DS-BID-11 | persona FAP, 1440 px, light theme; state: i j2 bid11 | UXF-033 |
| `j1_after_create_bid_1440_light.png` | DS-BID-02, DS-BID-04 | persona BID, 1440 px, light theme; state: j1 after create (runtime confirmation journey j1) | none |
| `j1_bid01_step2_bid_1440_light.png` | DS-BID-01 | persona BID, 1440 px, light theme; state: j1 bid01 step2 (runtime confirmation journey j1) | none |
| `j1_bid01_step3_bid_1440_light.png` | DS-BID-01 | persona BID, 1440 px, light theme; state: j1 bid01 step3 (runtime confirmation journey j1) | none |
| `j1_bid01_step4_bid_1440_light.png` | DS-BID-01 | persona BID, 1440 px, light theme; state: j1 bid01 step4 (runtime confirmation journey j1) | none |
| `j1_bid02_check_bid_1440_light.png` | DS-BID-02 | persona BID, 1440 px, light theme; state: j1 bid02 check (runtime confirmation journey j1) | none |
| `j1_bid02_mapcols_bid_1440_light.png` | DS-BID-02 | persona BID, 1440 px, light theme; state: j1 bid02 mapcols (runtime confirmation journey j1) | none |
| `j1_bid04_new_lines_fnl_1440_light.png` | DS-BID-04 | persona FNL, 1440 px, light theme; state: j1 bid04 new lines (runtime confirmation journey j1) | UXF-060 |
| `j1_timed_first_approved_fnl_1440_light.png` | DS-BID-02, DS-BID-04 | persona FNL, 1440 px, light theme; state: j1 timed first approved (runtime confirmation journey j1) | none |
| `j1_timed_lines_created_bid_1440_light.png` | DS-BID-02, DS-BID-04 | persona BID, 1440 px, light theme; state: j1 timed lines created (runtime confirmation journey j1) | none |
| `j2_bid11_after_fap_1440_light.png` | DS-BID-11 | persona FAP, 1440 px, light theme; state: j2 bid11 after (runtime confirmation journey j2) | UXF-060 |
| `j2_bid11_ready_bid_1440_light.png` | DS-BID-11 | persona BID, 1440 px, light theme; state: j2 bid11 ready (runtime confirmation journey j2) | none |
| `j2_bid11_submitted_fap_1440_light.png` | DS-BID-11 | persona FAP, 1440 px, light theme; state: j2 bid11 submitted (runtime confirmation journey j2) | none |
| `j3_knw11_published_plp_1440_light.png` | DS-KNW-11 | persona PLP, 1440 px, light theme; state: j3 knw11 published (runtime confirmation journey j3) | UXF-033 |
| `rc_bid04_fnl_390_dark.png` | DS-BID-04 | persona FNL, 390 px, dark theme; state: rc bid04 | none |
| `rc_room11_psp_390_dark.png` | DR-ROOM-11 | persona PSP, 390 px, dark theme; state: rc room11 | UXF-033 |
| `rc_stu02_sel_390_dark.png` | DS-STU-02 | persona SEL, 390 px, dark theme; state: rc stu02 | none |
| `stu01_sel_1440_light.png` | DS-STU-01 | persona SEL, 1440 px, light theme; state: stu01 | none |

## evidence/screenshots/sales (33 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-MTG-01_sel_1440_dark.png` | DS-MTG-01 | persona SEL, 1440 px, dark theme | none |
| `DS-MTG-01_sel_1440_light.png` | DS-MTG-01 | persona SEL, 1440 px, light theme | none |
| `DS-MTG-01_sel_390_light.png` | DS-MTG-01 | persona SEL, 390 px, light theme | none |
| `DS-MTG-02_sel_1440_light.png` | DS-MTG-02 | persona SEL, 1440 px, light theme | none |
| `DS-MTG-02_sel_390_light.png` | DS-MTG-02 | persona SEL, 390 px, light theme | none |
| `DS-MTG-03_sel_1440_light.png` | DS-MTG-03 | persona SEL, 1440 px, light theme | none |
| `DS-MTG-03_sel_390_light.png` | DS-MTG-03 | persona SEL, 390 px, light theme | UXF-064 |
| `DS-MTG-04_buh_1440_light.png` | DS-MTG-04 | persona BUH, 1440 px, light theme | none |
| `DS-MTG-04_buh_390_light.png` | DS-MTG-04 | persona BUH, 390 px, light theme | none |
| `DS-SEL-01_firsttab_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: firsttab | none |
| `DS-SEL-01_focus25_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: focus25 | none |
| `DS-SEL-01_overlay_more_sel_390_light.png` | DS-SEL-01 | persona SEL, 390 px, light theme; state: overlay more | none |
| `DS-SEL-01_sel_1440_dark.png` | DS-SEL-01 | persona SEL, 1440 px, dark theme | none |
| `DS-SEL-01_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-01_sel_390_light.png` | DS-SEL-01 | persona SEL, 390 px, light theme | none |
| `DS-SEL-01_stress_sel_1440_light.png` | DS-SEL-01 | persona SEL, 1440 px, light theme; state: stress | none |
| `DS-SEL-01_stress_sel_390_light.png` | DS-SEL-01 | persona SEL, 390 px, light theme; state: stress | UXF-097 |
| `DS-SEL-02_sel_1440_light.png` | DS-SEL-02 | persona SEL, 1440 px, light theme | UXF-063 |
| `DS-SEL-02_sel_390_light.png` | DS-SEL-02 | persona SEL, 390 px, light theme | UXF-063, UXF-064 |
| `DS-SEL-03_sel_1440_light.png` | DS-SEL-03 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-03_sel_390_light.png` | DS-SEL-03 | persona SEL, 390 px, light theme | none |
| `DS-SEL-04_sel_1440_light.png` | DS-SEL-04 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-04_sel_390_light.png` | DS-SEL-04 | persona SEL, 390 px, light theme | none |
| `DS-SEL-05_sel_1440_light.png` | DS-SEL-05 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-05_sel_390_light.png` | DS-SEL-05 | persona SEL, 390 px, light theme | none |
| `DS-SEL-06_sel_1440_light.png` | DS-SEL-06 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-06_sel_390_light.png` | DS-SEL-06 | persona SEL, 390 px, light theme | none |
| `DS-SEL-07_sel_1440_light.png` | DS-SEL-07 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-07_sel_390_light.png` | DS-SEL-07 | persona SEL, 390 px, light theme | none |
| `DS-SEL-08_sel_1440_light.png` | DS-SEL-08 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-08_sel_390_light.png` | DS-SEL-08 | persona SEL, 390 px, light theme | none |
| `DS-SEL-09_sel_1440_light.png` | DS-SEL-09 | persona SEL, 1440 px, light theme | none |
| `DS-SEL-09_sel_390_light.png` | DS-SEL-09 | persona SEL, 390 px, light theme | UXF-064 |

## evidence/screenshots/sandbox (12 files)

| File | Screens | Persona, width, theme, state | Findings citing |
|---|---|---|---|
| `DS-SBX-01_sbo_1440_dark.png` | DS-SBX-01 | persona SBO, 1440 px, dark theme | none |
| `DS-SBX-01_sbo_1440_light.png` | DS-SBX-01 | persona SBO, 1440 px, light theme | none |
| `DS-SBX-01_sbo_390_light.png` | DS-SBX-01 | persona SBO, 390 px, light theme | none |
| `DS-SBX-02_ops_1440_dark.png` | DS-SBX-02 | persona OPS, 1440 px, dark theme | none |
| `DS-SBX-02_ops_1440_light.png` | DS-SBX-02 | persona OPS, 1440 px, light theme | none |
| `DS-SBX-02_ops_390_light.png` | DS-SBX-02 | persona OPS, 390 px, light theme | none |
| `DS-SBX-03_ops_1440_light.png` | DS-SBX-03 | persona OPS, 1440 px, light theme | none |
| `DS-SBX-03_ops_390_light.png` | DS-SBX-03 | persona OPS, 390 px, light theme | none |
| `DS-SBX-04_ops_1440_light.png` | DS-SBX-04 | persona OPS, 1440 px, light theme | UXF-101 |
| `DS-SBX-04_ops_390_light.png` | DS-SBX-04 | persona OPS, 390 px, light theme | none |
| `DS-SBX-04_pit_1440_light.png` | DS-SBX-04 | persona PIT, 1440 px, light theme | UXF-101 |
| `DS-SBX-04_pit_390_light.png` | DS-SBX-04 | persona PIT, 390 px, light theme | none |

## What is not here

- No Oracle evidence. The H2 against Oracle comparison is static only, in `30_ENVIRONMENT_EQUIVALENCE_REGISTER.csv`.
- No production build timings and no load test.
- No screen reader recordings. Keyboard and axe-core results are automated checks.
- No evidence of real invitations, emails or AI calls. None were made.
- Runtime scripts and their raw line-by-line outputs stay with each run workstream's scripts folder; they are not copied here.
