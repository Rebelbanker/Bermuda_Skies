# Bermuda Skies — desktop builds (Windows x64, Windows ARM64, Apple Silicon)

Wraps the game in Electron so friends can double-click one file (no browser, Node or install).
Built with Electron 33 + electron-builder 25. Outputs (in `dist/`):

| File | For |
|---|---|
| `Bermuda-Skies-Windows-x64.exe` | normal Windows PCs (portable, ~83 MB) |
| `Bermuda-Skies-Windows-arm64.exe` | Windows on ARM (Snapdragon, Parallels on an M-series Mac) (~89 MB) |
| `Bermuda-Skies-Mac-AppleSilicon.zip` | M1/M2/M3/M4 Macs (ad-hoc signed, ~107 MB) |

Build (needs Node + internet the first time; works from Linux, no Wine or Mac required):

    npm install
    npm run win-x64       # stages the game, then builds the x64 exe
    npm run win-arm64
    npm run mac-arm64     # unsigned .app + zip (the trailing "channel" error is only the update-metadata step; the zip is fine)
    ./sign-mac.sh         # ad-hoc signs the .app with rcodesign and re-zips it (see the script)

`stage.mjs` copies the game files (index.html, styles.css, js/, data/, tools/bake-lib.mjs and the
bits of three.js the game imports) into `app/game/`. If you add a new top-level file or folder that
the game loads, add it to `stage.mjs`. `app/main.js` serves the game from a private `app://` scheme
(no port, no firewall prompt). F11 or Alt+Enter = full screen (Windows); on the Mac use the green
button / View menu.

The icon is code-drawn: `iconsrc/icon.svg` -> `iconsrc/render.mjs` -> icon.png / .ico / .icns.

## First launch (nothing is notarised or code-signed with a paid certificate)

* Windows: SmartScreen says "Windows protected your PC" -> More info -> Run anyway. The portable exe
  unpacks itself to a temp folder on every start, so the first window takes a few seconds.
* Mac: unzip, drag "Bermuda Skies" to Applications, double-click it. macOS says it can't verify the app:
  open System Settings -> Privacy & Security, scroll to the message about "Bermuda Skies" and press
  "Open Anyway". Or, in Terminal: `xattr -dr com.apple.quarantine "/Applications/Bermuda Skies.app"`.
  Only needed once.

## Packaging the Mac app when Alex asks (done from Claude's cloud Linux workspace)
1. Copy index.html, styles.css, js/, data/, tools/, package*.json and desktop/ (not node_modules or dist); `npm install` in both folders.
2. Bump `version` in `app/package.json`, then `npm run mac-arm64` (the final "channel" error is harmless).
3. Get rcodesign 0.29 from GitHub, run `sh sign-mac.sh`.
4. Put the zip in `../Builds/` (send in 20 MB pieces, check the MD5), then unzip it there to replace `Bermuda Skies.app`.
Do not rebuild the Windows exe unless Alex asks.
