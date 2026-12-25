---
name: verify
description: Check that the flight sim still works after a change. Use before saying any game change is done.
---

1. `npm test`: every file must report 0 failed.
2. Start `npm start` in the background, then run `SHOTS=/tmp/shots node test/smoke.mjs`
   (create the folder first). It must end with `SMOKE OK`. Set `CHROME` to a local
   browser path if Playwright has none.
3. Open the screenshots that relate to the change and look at them.
4. Stop the server you started.
5. A headless browser can't judge frame rate, sound or how it flies. Finish by giving
   a play-test list of up to five things for a person to try.
