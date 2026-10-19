
## Session 17c (2026-10-18, late evening) — grass draw distance (Claude)
Alex: "The grass draw distance is too low, it pops into view instead of appearing when it gets bigger than a pixel." Cause: the only grass objects were 0.4 m tufts in a 34 m ring (each fading out between 20 and 34 m, when still 10+ px tall); beyond that only flat ground texture. Real-size tufts are bigger than a pixel out to roughly 400-800 m, which is not affordable as instances, so grass is now three overlapping levels of detail, each thinning into the next, plus a size-on-screen rule:
- **Tufts** (2 m cells, ring 88 m across, 4 per cell, 5 blades): full size, each instance has its own cut-off between 22 and 44 m.
- **Clumps** (6 m cells, 312 m across, 2 per cell): tufts 2.2x bigger, in between 14-30 m, out between 70 and 156 m.
- **Patches** (18 m cells, 792 m across, 2 per cell): tufts 5x bigger, in between 60-120 m, out between 200 and 396 m.
- **Size-on-screen rule (vertex shader):** each instance computes its apparent height in pixels (uses the real screen pixel angle from the camera fov and window height) and is dropped once it would be under 1 to 3 px (a random threshold per instance, so it thins instead of switching). Cover still never scales, so nothing grows.
- Each level of detail stops above its own height: tufts 70 m AGL, small items 45 m, clumps and patches 170 m (before: everything stopped at 110 m).
- Ground grain (grass/sand texture) now fades out between 100 and 650 m (was 60-380 m) so the texture carries the grass beyond the objects.
- Cost (headless, ground level): about 304 k triangles in 10 draw calls (before about 307 k); 228 k at 50 m; 111 k at 100 m; none at 200 m. `?nocover` still switches it all off.
- New test: patches stay off sea, beaches and roads (`test/detail.test.mjs` now 16). `npm test` = 8 suites pass in the cloud.
- Limits (honest): true 1-pixel grass would need real-size tufts out to about 400-800 m, which is far more instances than the budget allows; the largest patches are 5x real size and the last of them still disappears at about 10 px at the 400 m ring edge, mostly thinned out before that. Seen only in headless renders (eye level, 12 m, 60 m).
- **NOT synced to the Mac:** the device link dropped at the end of the session. Files to copy into the Mac folder: js/groundcover.js, js/detail.js, js/scenery.js, test/detail.test.mjs (sent in chat). This entry also still needs appending to the Mac PROGRESS.md.
