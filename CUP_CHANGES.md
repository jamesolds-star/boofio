# What moved between Boofio Quickplay and the Sativa Cup edition

This is a separate implementation made from the first Putt Putt Give playtest. The newer Richmond working directory on your Mac is the destination for a selective merge. The portable build uses the earlier archived Richmond source as its underlying course. Claude Code runs on your Mac once you open the project there.

## Try the change

Open the Cup Quickplay download. Press **P**, select **Play Sativa Cup**, then press **P** again. Open **Watch rival shots**, pick a golfer and a recorded stroke and choose **Watch shot**. Enable **Play through hole** for the rest of that card. At the end of your own hole you can use the same controls on the results. The browser film in `evidence/Sativa-Cup-Replay.mp4` shows Clementine driving and Haze putting.

## Selective integration order

| Area | Start with these paths | Verify on the destination |
| --- | --- | --- |
| Replay data | `rivals/match.mjs`, `rivals/replay.mjs` | Each rival card stores the inputs, weather, lie, outcome and elapsed time. Older cards can still be checked against the recorded endpoint and cup event. Reconstruct the samples using the destination's real solver. If those disagree, surface the mismatch. |
| Rivals on course | `rivals/rival-poses.mjs`, `rivals/rival-pose-data.mjs`, `richmond/src/rival-actor.mjs`, `viewer/skinned-glb.mjs` | The 34-joint bear meshes in `rivals/lod/` use their own authored grip. They use the four original seed equipment models. Boofio uses the separate shaft lengths in `animation/clubs/`. Check wrists, feet, face contact and shadows for each golfer at several aims. |
| Player and spectator state | `richmond/src/cup-playback.mjs`, `cup.mjs`, `replay-controls.mjs`, relevant sections of `play.mjs`, `scene.mjs`, `richmond/index.html`, and `src/clubhouse.css` | The player and spectator have independent clocks and sound. The replay does not call the player’s finish function. Pause in the middle of a power charge, watch a rival, then resume. Verify the original charge and score. Also test watching from results, quickly switching models and continuous playback across a penalty. |
| Boofio at address | `animation/boofio-address.mjs`, `animation/address.test.mjs`, address-related sections of `richmond/src/boofio.mjs` | On the tee he breathes, settles his grip and turns his eyes down the line. Charging returns him to his established shot pose. The accessible reduced-motion setting keeps him still. |
| Seventh-hole survey | `course-expansion/`, `richmond/src/scout.mjs` | The neighboring Prince’s 7th has its own terrain frame, lie map and scored tee data. Inspect the map from Pause. Its simulator fixture can hole out independently. The competitive round and career still use Prince’s 8th. |
| Standalone export | `tools/build-quickplay.py` and `tools/quickplay-loader.js` | Rebuild and actually open the HTML through a file URL. Check CPU worker, three rival models, course scout and wallet. Keep the Mac project’s own single-file export workflow if it already handles these cases. |

## Checks to reproduce

```sh
node --test richmond/test/*.test.mjs richmond/tests/*.test.mjs animation/address.test.mjs rivals/tests/*.test.mjs course-expansion/*.test.mjs progression/tests/career.test.mjs controller/powerwave.test.cjs controller/richmond-bridge.test.mjs
python3 tools/build-quickplay.py Putt_Putt_Give_Cup_Quickplay.html
```

`tools/verify-replay-isolation.py` uses Python Playwright and a Chromium executable. Its `--autoplay-only` option exercises the final two CPU strokes. The two saved receipts are in `evidence/replay-isolation.json` and `evidence/replay-play-through.json`. The separate model evidence covers the visible golf swing and WebGL rendering. Hardware performance on the Mac and input from the actual Powerwave remain to be measured. Instructions to complete the Mac merge are in `MERGE_IN_CLAUDE.md`.

## Measured results

- A real Boofio round paused at 40% driver power and 0.4° aim on stroke one, watched Clementine play, resumed with the same meter and ball, and finished for birdie. Haze’s holed replay from the results screen preserved Boofio’s single award of 85 BP and 47 Seed Money.
- The normal watch controls can also advance from Kush’s penultimate shot to the end of his card. The final position holds for review with Next disabled.
- During the GPU actor check, ordinary practice loaded zero rival meshes. Selecting rivals loaded the visited models and their clubs. Abandoning a selection during loading could not replace the current golfer.
- The seventh-hole survey spans about 391 m from its mapped tee to the mapped pin with a 6.5 m net drop. Survey boundaries delimit the available measurements. They are distinct from the club’s local rules. It is possible to model a complete shot sequence on these sampled elevations without presenting this survey as a second completed course.
