# tools/real: the real-data pipeline (Python)

Turns real Bermuda survey data into the baked layers the sim reads from `data/`:

| output (`data/`)      | what                                                                              | script |
|-----------------------|-----------------------------------------------------------------------------------|--------|
| `sbDepth.bin.gz`      | seabed depth, 50 m grid, uint16 in 0.1 m. Interpolated from the 5 m depth contours | `s1_contours.py`, `s2_benthic_depth.py` |
| `sbBenthic.bin.gz`    | RGBA8, 50 m: reef cover, seagrass, rim-reef polygon, distance in from the outer edge | `s2_benthic_depth.py`, `s4_write_data.py` |
| `wcolor.bin.gz`       | RGB8, 25 m: calibrated Sentinel-2 true-colour of the water                        | `fetch.py`, `composite2.py`, `calib_colour.py`, `fit_lut.py`, `s3_colour_map.py` |
| `navaids.json`        | 241 nav aids (colours, topmarks, light characteristics), 38 wrecks, ~6,000 moorings, ferry routes | `s5_navaids.py` |
| `bermuda.json` `real` | grid description (written by `s4_write_data.py`)                                   | |

Run order: `dl_gis.py` -> `s1_contours.py` -> `s2_benthic_depth.py` -> (`fetch.py` -> `composite2.py` -> `calib_colour.py` -> `fit_lut.py`) -> `s3_colour_map.py` -> `s4_write_data.py` -> `s5_navaids.py`.
The scripts were run in a scratch workspace; the input/output folders are constants at the top of each file (`/home/claude/gis`, `/home/claude/s2`, `/home/claude/real`).
Needs: numpy, scipy, pyamg, pyproj, rasterio, Pillow. The raw downloads (about 400 MB of GeoJSON) are not in the repo.

## Sources
* **Bermuda survey layers**: Bermuda Government / Blue Prosperity "Bermuda Vector Data" and "Bermuda MSP" ArcGIS feature services
  (`services1.arcgis.com/4TXrdeWh0RyCqPgB/.../Bermuda_Vector_Data_AGOL` and `.../Bermuda_MSP`): reef-zone polygons, 5 m depth contours,
  1997 seagrass beds, navigation aids (from the Admiralty charts), wrecks, moorings (Fugro-BKS survey), ferry routes.
  Licence terms were not stated in the service metadata; check them before redistributing the baked files.
* **Sentinel-2 L2A** (Copernicus / ESA, free and open), 10 scenes 2022-2026 from the Element 84 Earth Search STAC COGs, cloud-masked median composite.
* **Colour reference**: EOX s2cloudless-2020 (CC BY-NC-SA 4.0), used only to fit a reflectance-to-display-colour transfer function
  (`fit_lut.py`); none of its pixels are shipped. If that is a concern, re-fit the table against your own photographic reference.

## Method notes
* **Depth**: contour vertices (densified to 12 m) are binned into 50 m cells; the rest is solved as a Laplace (harmonic) interpolation
  with the contour cells, land (0 m), boiler reefs (1 m) and the rim-reef polygon (a 1.2-4.6 m crest profile) held fixed.
* **Satellite colour**: L2A is over-corrected over water (negative reflectance, spectrally flat error that varies per scene), so each scene is
  shifted so open-ocean water matches a clear-water reference before the median; then a 2-D table maps (B02, B03) to display colour.
* **Reef-zone polygons nest** (the "Fore Reef" polygon is the whole platform envelope): rim, terrace, boiler and lagoonal patch-reef polygons
  are combined into a reef-cover weight; the seagrass layer is the 1997 survey.
