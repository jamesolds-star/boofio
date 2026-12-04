# Prince’s 7 shot fixtures

The seventh-hole adapter connects the staged survey to the same flight, impact, rolling and cup solver used by the playable Richmond eighth. It uses the mapped tee and pin, course polygons, sampled elevation, surface normals and corridor in `prince7.mjs`. Coordinates use metres with +Z down the hole and +X to the right. The one-metre terrain grid provides a smoothed game approximation of the putting surface. Cup placement follows the mapped pin.

| Scenario | Actual strokes | Measured result |
|---|---|---|
| Dry and calm | Driver, 7 iron, putter | Drive stops on fairway, iron lands on green, 4.91 m starting putt holes. |
| Wet crosswind | Driver, 5 iron, putter | Drive stops on fairway. A longer iron reaches the same landing area and a firmer 4.93 m starting putt holes. |
| Greenside bunker | Wedge, putter | Wedge carries 16.30 m from the bunker and lands on green. The second stroke holes. |

The dry and wet tee-to-cup routes use individual input sequences. A separate control in `prince7-route-results.json` replays each dry stroke with the **same** starting coordinates, club, meter, spin and heading under the other weather fixture. The dry control uses calm air at 16 °C. The alternate uses 12 °C, a [4, −2] m/s local wind and 0.78 wetness. These are chosen game conditions. Each fixture starts its next stroke from the solver's exact prior endpoint. A cup capture must be registered by the shared solver crossing the rim, followed by the ball settling below the surface.

## Reproduce from the package root

```sh
node --test course-expansion/prince7-flight.test.mjs
node course-expansion/prince7-route-report.mjs > course-expansion/prince7-route-results.json
node course-expansion/prince7-route-map.mjs > course-expansion/prince7-route-map.svg
```

The programmatic entry point is `playPrince7(from,input,weather)`. A completed simulation returns `{kind:'played',shot}`. The shared `positionOnFlight(shot,seconds)` interpolates the sampled path. Inputs beyond measured coverage get `outside-survey`. An in-flight or rolling exit gives `survey-edge` and the corridor intersection. The adapter generates no official boundary ruling or speculative elevation. The staged hole currently supports simulator work only.

Survey sources, mapped pin history and coordinate transforms are documented in `provenance.json`. The solver and game clubs live in `richmond/src/ball-flight.mjs` and `richmond/src/course.mjs`.
