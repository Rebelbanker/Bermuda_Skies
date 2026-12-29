# Blender aircraft models

All six aircraft are built here: `paraglider.py`, `alphajet.py`, `ultralight.py`, `goose.py` (Grumman G-21), `clipper.py`
(Boeing 314) and `lightning.py` (BAC Lightning, traced from a three-view drawing). Each writes the game data
(`js/models/<name>.js`, loaded by `js/meshkit.js`) and a `.blend` you can open to look around.

    pip install bpy                      # or use an installed Blender: blender -b -P tools/blender/clipper.py
    python tools/blender/clipper.py

Change the **script**, not the .blend: the next run overwrites it. Coordinates in the scripts are the game's
(+X right, +Y up, -Z forward, metres). Shared code: `kit.py` (meshes, export), `hull.py` (flying-boat hull,
windows, panel lines, paint), `parts.py` (radial engines, propellers), `shapes.py` (pipes, rounded boxes, smooth bodies,
painted sheets, `Skin` for a fuselage with stripes and panel joints), `people.py` (the pilot's head). Paint uses `PAINT`, so it
is toon-shaded like the skin under it.

Names the game relies on: `shell` (hidden from the cockpit), `body`, `gear`, `prop0..`, `flapL/R`,
`aileronL/R`, `elevatorL/R`, `rudder` (Goose) / `rudderL/R` (Clipper), `gearL/R`, `tailwheel`.

The Lightning also uses `body`, `gear`, `gearN/L/R`, `stabL/R`, `aileronL/R`, `flapL/R`, `rudder`. Hinged nodes carry
their hinge line as `axis`. 

## Cockpits

`cockpits.py` (with its helpers in `cabin.py`) builds the inside of the Lightning, Alpha Jet, Goose, Clipper and ultralight and writes
`js/models/cockpit_<name>.js`. Build all of them, or name the ones you want after `--`:

    blender -b --factory-startup -P tools/blender/cockpits.py -- lightning jet

Soft shading is baked into the vertex colours. `dial(...)` and `screen(...)` leave a named, empty face; the game paints it (`js/cabin.js`
packs the faces into one canvas, `js/dialset.js` and the `painters` tables in `js/jet.js` and `js/cockpits.js` hold a painter for each name).
Nodes the game moves: `stick`, `throttle`, `props`, `gearLever`, `yokeL/R` with `wheelL/R`, `string`. `frame` is what the F2 view of the jets
keeps. The Lightning's `glass` outline is where `js/hud.js` draws the gunsight picture.


Alpha Jet: `body`, `gear`, `gearN/L/R`, `aileronL/R`, `flapL/R`, `elevatorL/R`, `rudder`. Ultralight: `shell`, `body`, `gear`,
`prop`, `aileronL/R`, `elevator`, `rudder`. Paraglider: `js/paraglider.js` rebuilds the wing cloth from the exported mesh so it can bend, so
its `chordAt`, `leAt`, `thickAt` and bone lengths must match `chord`, `lead`, `thick` and the limbs in `paraglider.py`.

## Landmarks

`landmarks.py` builds the lighthouses, the two Princess hotels, City Hall, Sessions House, the Cathedral and Fort
St Catherine into one file, `js/models/landmarks.js` (placed by `js/landmarks.js`). `arch.py` has the building helpers:
walls, windows, arcades, balconies, balustrades, hip and gable roofs. Each building is a site with its own origin at the
centre of its map footprint, ground floor at y 0, in three layers: `solid`, `glass` (no outline) and `fine` (small parts,
hidden at a distance).

    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/landmarks.py

`airport.py` (terminals, hangar), `dockyard.py` (wharves, cruise ships, Keep, Clocktower, Casemates) and `bridges.py` (Causeway, Swing Bridge,
Somerset Bridge, Unfinished Church) and `town.py` (St Peter's Church, King's Square, Ordnance Island, Fort Hamilton, the Aquarium) work the same way. `bridges.py` reads its lines from `js/bridges-plan.js`: run it again after changing that file.

## South shore

`shore.py` builds the rocks and beach pieces into `js/models/shore.js`: crags, cliffs, a sea stack, spurs, a small island, boulders, boiler reefs
(flat rings awash at sea level, never tall: `boilerA` round, `boilerB` crescent, `boilerC` three grown together),
scrub, stairs, deck, umbrella. Placement is not in Blender: edit `SITES` in `js/shore-plan.js` to move a rock on a named
beach. Each piece has three levels of detail; anything below y 0 at its placed height is hidden by the sea.

    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/shore.py

## Houses

`houses.py` builds the 20 everyday houses and shops and the 5 garden pieces into `js/models/houses.js`. Faces carry a part number
(wall, roof, shutter...), and the game paints each house its own colours. Every model is built at four levels of detail; keep the
overall height the same at each, or houses will pop. To add one, write another `@model(name, width, depth, storeys, tags)` function
and put its name in `POOL` in `js/houses-plan.js`.

    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/houses.py

## Vehicles

`vehicles.py` builds the bus, cars, taxi, electric two-seater, van, truck and scooters into `js/models/vehicles.js`, each at three levels of
detail. +Z is forward and +X is the left (kerb) side. Faces carry a part number and `js/traffic.js` looks up the colours, so keep its
`PALETTE` in the same order. How many vehicles drive where is `WANT` in `js/traffic-plan.js`.

    /Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/vehicles.py
