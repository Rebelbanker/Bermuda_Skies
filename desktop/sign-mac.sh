#!/bin/sh
# Ad-hoc sign the Mac app built by `npm run mac-arm64` (no Apple account needed) and re-zip it.
# Apple Silicon refuses to run a modified Electron bundle unless it carries at least an ad-hoc signature.
# Needs `rcodesign` (apple-codesign 0.29, https://github.com/indygreg/apple-platform-rs/releases) on the PATH,
# or run it on a Mac and swap `rcodesign sign X` for `codesign --force --deep --sign - X`.
set -e
cd "$(dirname "$0")/dist"
rm -rf signed && mkdir signed
cp -a mac-arm64/"Bermuda Skies.app" signed/
rcodesign sign "signed/Bermuda Skies.app"
( cd signed && zip -qry -X ../Bermuda-Skies-Mac-AppleSilicon.zip "Bermuda Skies.app" )   # -y keeps the framework symlinks
echo "-> dist/Bermuda-Skies-Mac-AppleSilicon.zip"
