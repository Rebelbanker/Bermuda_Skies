# Blender aircraft models

`clipper.py` (Boeing 314), `goose.py` (Grumman G-21) and `lightning.py` (BAC Lightning, traced from a
three-view drawing) build their aircraft. Each writes the game data
(`js/models/<name>.js`, loaded by `js/meshkit.js`) and a `.blend` you can open to look around.

    pip install bpy                      # or use an installed Blender: blender -b -P tools/blender/clipper.py
    python tools/blender/clipper.py

Change the **script**, not the .blend: the next run overwrites it. Coordinates in the scripts are the game's
(+X right, +Y up, -Z forward, metres). Shared code: `kit.py` (meshes, export), `hull.py` (flying-boat hull,
windows, paint), `parts.py` (radial engines, propellers).

Names the game relies on: `shell` (hidden from the cockpit), `body`, `gear`, `prop0..`, `flapL/R`,
`aileronL/R`, `elevatorL/R`, `rudder` (Goose) / `rudderL/R` (Clipper), `gearL/R`, `tailwheel`.

The Lightning also uses `body`, `gear`, `gearN/L/R`, `stabL/R`, `aileronL/R`, `flapL/R`, `rudder`. Hinged nodes carry
their hinge line as `axis`. Its cockpit interior is still built in `js/lightning.js`.
