# Bermuda Skies — Windows desktop build

Wraps the game in Electron so friends can double-click one `.exe` (no browser, Node or install).

Build (from this folder, needs Node + internet the first time). Verified on Linux x64 only: the NSIS
step failed inside the Mac's Linux VM, and a real Mac or Windows run is untested, so the simplest way
to rebuild is to ask Claude to run it in the cloud workspace:

    npm install
    npm run dist          # -> dist/Bermuda-Skies.exe  (portable, ~80 MB)

`stage.mjs` copies the game files (index.html, styles.css, js/, data/, tools/bake-lib.mjs and the
bits of three.js the game imports) into `app/game/`. If you add a new top-level file or folder that
the game loads, add it to `stage.mjs`. `main.js` serves the game from a private `app://` scheme
(no port, no firewall prompt). F11 or Alt+Enter = full screen.

The exe is NOT code-signed, so Windows SmartScreen shows "Windows protected your PC" the first time:
click "More info" -> "Run anyway".
