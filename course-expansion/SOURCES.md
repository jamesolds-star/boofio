# Richmond Park · Prince’s 7

The yardage book depicts the seventh hole of the Prince’s Course in Richmond Park, London. The route runs northwest from the back teeing area, descends into a low section of fairway, then climbs gently into the green. It sits beside the eighth hole used in the main round. Open `prince7-yardage-book.png` for the overhead plan, two mapped bunkers, green detail and terrain profile.

## Scorecard and course geometry

| Official tee | Yardage | Par | Stroke index |
|---|---:|---:|---:|
| White | 430 yd | 4 | 1 |
| Yellow | 409 yd | 4 | 1 |
| Red | 403 yd | 5 | 7 |

The scorecard figures are from the club’s published Prince’s Course table. Its different pars and stroke indices for the seventh are retained. The map’s own `par=4` and `handicap=1` tags omit the red-tee variation. [Richmond Park Golf Club course information](https://www.richmondparkgolfclub.org.uk/the-courses-updated/)

The OSM route has three nodes. Its first point is inside one of the three mapped teeing areas. The last point is explicitly tagged `golf=pin` and lies inside the green. Straight distance between those markers is 391.27 m. Distance through the intervening route node is 392.17 m. The archived tee polygons have no colour assignment. We use the first route node as a representative tee and the final node as a representative pin. Daily tee blocks and cup placements can move. [Mapped hole](https://www.openstreetmap.org/way/793278537) · [Pin node](https://www.openstreetmap.org/node/7417674221)

| Feature | OpenStreetMap way IDs |
|---|---|
| Three teeing areas | 793278529, 793278530, 793278531 |
| Fairway | 793278532 |
| Green | 793278533 |
| Two sand bunkers | 793278534, 793278535 |
| Hole line | 793278537 |

`prince7-osm.geojson` contains all these polygons and the line in original longitude/latitude coordinates, with OSM IDs, tags, versions and edit timestamps. The compiled OSM geometry is © OpenStreetMap contributors, available under ODbL 1.0. Preserve attribution in the map and retain this redistribution record and the vector source. [Copyright and terms](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)

## Terrain and precision

The Environment Agency’s 2022 1 m composite digital terrain model supplies bare-earth elevation. Each native grid cell remains in British National Grid on the 1 m posting. Heights use metres above Ordnance Datum Newlyn. The marker elevations are 25.31 m and 18.77 m, for a net descent of 6.54 m. The darker raised-feature shading in the plan comes from the first-return surface minus the bare-earth surface. It can include vegetation and structures. [Digital terrain model](https://www.data.gov.uk/dataset/01b3ee39-da3f-47b6-83da-dc98e73a461f/lidar-composite-digital-terrain-model-dtm-1m) · [First-return digital surface model](https://www.data.gov.uk/dataset/92534f24-0b92-4b28-9986-347cf6678b39/lidar-composite-first-return-digital-surface-model-fz-dsm-1m)

The marker-centred survey corridor is 124 m wide and 450 m long. Its rotated footprint occupies a 420 × 401 cell native rectangular crop, including a margin for bilinear interpolation and edge normals. Every one of those 168,420 cells has measured raster data. The WGS84 vector conversion is pinned to inverse EPSG operation 1314, followed by British National Grid conversion 19916, matching the existing course archive. That datum transformation has a stated 2 m accuracy. Separate uncertainty comes from the hand-mapped OSM geometry and the native LiDAR survey. The record has no site-visit measurement or survey flight date specific to this green.

The portable grid stores centimetre-quantised signed 16-bit elevations. Comparing 10,395 locations against bilinear sampling of the original floating-point DTM gives 1.93 mm RMS encoding difference, maximum 5.00 mm. Those numbers measure encoding only. Real green microbreaks, mowing height, turf speed, surface moisture and golf rulings at the survey edge remain unspecified. The incomplete turf mapping assigns remaining ground a `Rough` fallback. [British National Grid projection](https://epsg.org/crs_27700/OSGB36-British-National-Grid.html)

Contains Environment Agency information © Environment Agency copyright and/or database right 2022. All rights reserved. Licensed under the Open Government Licence v3.0. [Open Government Licence](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/)

## Runtime and regeneration

`prince7.mjs` loads `prince7-data.mjs` without external packages. Local coordinates are metres with the tee at `(0, 0)`, +Z from tee toward pin and +X to the right. The pin is `(0, 391.2671)`. `elevation(x,z)` returns metres ODN, `height(x,z)` returns metres above the tee, `normal(x,z)` is a unit vector `[x,y,z]` and `zone(x,z)` returns the lie label. These four functions return `null` outside the mapped corridor. `geometry` contains the original mapped polygon rings and route in local metres. `frame`, `bounds`, `card`, `tee`, `pin`, `inside` and `toBritishGrid` are also exported. `prince7-flight.mjs` uses the existing Richmond game solver with explicit handling for a shot that crosses survey coverage.

From the source bundle root, run the Node tests with `node --test course-expansion/*.test.mjs`. The geometry fixtures include 23 reference samples taken from the original floating-point source and cover all corners, the tee, the pin and both bunkers. The route checks exercise the staged survey through the game solver.

To regenerate, place the archive’s `site.xml`, `terrain.tif` and `first-return.tif` in a single directory. `provenance.json` records the full original public download request URLs and source hashes. An updated OSM snapshot or survey service response may have a different digest. The generator verifies the archived inputs before writing generated data. Python requires GDAL and NumPy for the data and Matplotlib and SciPy for the graphic.

```sh
python3 course-expansion/derive.py /path/to/richmond/source
python3 course-expansion/render-yardage.py /path/to/richmond/source
```
