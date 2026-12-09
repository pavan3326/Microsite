# Rules when several agents build Deal Studio at once

1. Own your area. Work only in the folders your brief names. Shared files you may touch: the BUILT_SCREENS map in app/ui/projects/studio/src/app/app.routes.ts (or the deal-room equivalent), adding one line per screen. Re-read the file right before each edit and change only your line. Never reformat a shared file.
2. Text lives in your own bundle: app/ui/projects/<app>/public/i18n/_root/<your-area>.json. Do not add keys to another area's bundle.
3. Database: use only the migration numbers your brief gives you. Never change an applied migration. Test on H2 only: the coordinator applies Oracle migrations in number order once areas land, so nobody's numbers arrive out of order.
   Field and screen policy stay generated from scope/data/screen_policy.py. You may add FIELDS rows for your own screen codes only, inside one block that starts with the comment "# ---- <your area> fields" (re-read the file right before each edit, never touch another block, never change SCREENS). Every persona you give a field must already be on that screen in SCREENS; if a screen entry itself needs changing, list it in your report instead. After an edit run `npm run policy:gen` and `python app/db/tools/generate_seed.py`. Never edit any other scope/ file.
4. Heavy commands take turns. Before any build, test run, dev server, service start or Playwright run, take the lock and release it after:
   Two slots (memory allows two heavy steps at once). Take whichever is free:
   L=""; until [ -n "$L" ]; do for s in .heavy.lock .heavy.lock2; do mkdir D:/Microsite/Deal_Studio/app/$s 2>/dev/null && L=$s && break; done; [ -z "$L" ] && sleep 20; done
   ... heavy command ...
   rmdir D:/Microsite/Deal_Studio/app/$L
   Hold it for one heavy step at a time, never while you think or write code. If the lock is older than 30 minutes, it is stale: remove it.
5. Memory is short. Java runs with -Xmx768m. Stop every process you start before you release the lock. Ports 4240 and 4241 are the user's demo servers: never use or stop them. Use your own port from your brief.
6. Never git add or commit. The coordinator commits each area by path.
7. Never print or write the database password. On Oracle, touch only the MICROSITE schema, with a before and after owner check.
8. The Replit build also pushes to master. Before an area starts, check origin/master and agree that only one side (Replit or this machine) works in that area. Replit's migrations take free numbers below an area range (V125 holds its workflow documents); never reuse a number another area owns. Deal room guests sign in once, through the room's guest session; a new room page gets its guest from RoomService.guestFor, never a second sign-in.
