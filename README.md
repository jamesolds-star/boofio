# Putt Putt Give · Richmond Estate

Run `python3 serve.py` to launch the full game locally. The playable entry is `richmond/index.html`. The local server keeps the swing studio and controller diagnostics available. To create the standalone downloadable edition, run `python3 tools/build-quickplay.py Putt_Putt_Give_Richmond_Estate.html`.

The Prince’s 8th uses its mapped terrain, original shot solver and Sativa Cup career. The Glasshouse is an art landmark beyond the green. The Odyssey golfer and his animations are in the character assets. Click the club illustration to open the bag. Use the curve chip to choose the Richmond draw or fade preset before starting the meter. During the second sweep, use the normal shaping controls.

## Sativa Cup edition · Richmond Park

Tee off as Boofio on the eighth hole of the Prince’s Course at Richmond Park, London. This download includes the game, the rigged golfers and equipment, an animation studio, a controller setup screen, and the source for Claude.

### Watch the field

1. Start at Boofio’s tee. Press **P → Play Sativa Cup**. Once the three CPU scorecards are ready, pause again and open **Watch rival shots**. The same picker appears on the post-hole results.
2. Pick **Clementine**, **Kush** or **Haze**, then a recorded stroke. Choose **Play through hole** to continue through the rest of that golfer’s scorecard. Select **Watch shot**. Follow the club at impact and the white ball into its landing or cup. Previous/Next changes stroke, and **Esc** returns you to the same player state.
3. Open **Pause → Course scout · Prince’s 7th** to inspect the newly mapped neighboring hole. Click the map, press the landmark buttons, or focus the canvas and move with the arrow keys. The readout reports the lie, distances and elevation change. Hole 8 is the playable competition. Hole 7 is available as an interactive survey.

The new 720p film is in `evidence/Sativa-Cup-Replay.mp4`. It follows Clementine's drive, Haze's holed putt and the return to Boofio. The previous full player birdie film remains in the same folder.

### Play without a server

The separate **Putt_Putt_Give_Estate_Art_Edition.html** download plays this hole as a single file. Download it to your Mac and open it in Chrome, then press Space. The career menu, course assets and Sativa Cup opponents are embedded. The separate swing studio and printed-button calibration screen are in the full folder below. A file opened directly and a game served on localhost can keep separate career saves. Use the same browser and launch method for a continuing career. In the direct-file browser test Boofio tied Haze for first, bought his cap and retained it after reloading. The ordinary local server edition passed the same full-hole and purchase check. Rebuild the HTML from this source with `python3 tools/build-quickplay.py Putt_Putt_Give_Estate_Art_Edition.html`.

### Play from the full project

1. Unzip the whole folder. Keep it separate from your current Richmond Tour project.
2. Double-click **Play.command**. It uses Python 3 on your Mac to open the course in your default browser. If macOS blocks the launcher, open Terminal at the unzipped folder and run `python3 serve.py`. In a browser with WebGL 2, visit **http://127.0.0.1:8798/richmond/** if the tab doesn't open automatically. Leave Terminal open while playing. Control-C stops the server.
3. Press **Space** to start the power gauge and **Space** again to set the power. Steer with the arrows during the second sweep. **P** pauses. On a Switch-layout controller the equivalent swing button is the printed **A**.
4. Try **Pause → Play Sativa Cup** to score one hole against Clementine, Kush and Haze. After holing out, enter **Bud Club** from the result, buy a cap with your Seed Money, equip it, then play again. Your career and clothing persist in the same browser on the same port.

**Powerwave setup.** Pair the Retro Grey controller in macOS Bluetooth settings, press a button with the game tab focused, then open **Pause → Controller setup**. Press each physical control as requested. The game reads that saved mapping when you return to the course. The calibration page also exports a JSON profile and a hardware check for Claude.

**Quick shot controls.** During the power lock, A/Space once is a standard shot and twice adds topspin. B once is backspin and B twice is super backspin. During shaping, left/right bends flight and up/down changes height. X opens the overhead view. R opens the rangefinder and cycles the scan. Y changes wedge or putter range. Hold B during ball flight to speed it up. The full yardage book and options live under Pause.

**Weather and saves.** Practice starts dry for a repeatable shot. Select the existing London live-weather mode under Settings & weather for actual course conditions, or choose Rain or Crosswind for offline practice. Changing the weather starts a fresh hole. Daily Grind gives everyone using this build on the same London date the same local challenge. Its personal bests and currency live in this browser. Live weather needs internet. Practice, competition, shopping and the swing studio run locally.

### Things worth looking at

| Open | What to try |
| --- | --- |
| `evidence/Richmond-Birdie.mp4` | A 42-second browser capture of a full Sativa Cup round, recorded before small golfer portraits were added to the standings. Watch the drive, 7 Iron, 3.8 m putt, real birdie reaction, tied first place and hole payout. |
| Pause → Swing studio | Select a club, pick the impact view and drag the swing through contact. Compare the gold and diamond finishes, clothing and follow-through from several angles. |
| Pause → Bud Club | Inspect five separate club progression records and the Power, Accuracy, Spin and Touch meters. Upgrade through Seed, Sprout, Flower, Acapulco Gold and Diamond Dust. Preview finishes freely in the separate practice menu. |
| `rivals/rival-lineup.png` and `rivals/rival-address.png` | Three original cubs in their authored kits and their stances with fitted five irons. Use **Watch rival shots** in the Cup menu to see their recorded strokes on that same hole. |
| `wardrobe/wardrobe-lineup.jpg` | The Founding Buds cap and the Purple Haze and Acapulco Gold jackets fitted to the actual Boofio model. |
| `animation/Boofio_Golf_Motion.glb` | Seven portable clips for inspection in a 3D editor. The live game drives the same four swings and three score reactions from the supplied rig and fitted club assets. |
| `evidence/full-hole-career.json` | A separate clean-profile test earned 85 BP and 47 Seed Money, bought the cap for 30, and verified the cap and 17 Seed Money remained after reloading. |

**Verified equipment ladder.** A fresh profile played nine birdies for 765 BP and 423 Seed Money. Four purchases cost 30, 65, 110 and 175, leaving 43. The equipped driver changed at every tier, including Acapulco Gold and Diamond Dust. Its Diamond Dust mesh and balance survived a full reload. The transaction log and actual final tee view are in `evidence/full-hole-equipment.json` and `evidence/career-earned-diamond-driver.jpg`.

The seventh's separate flight fixtures use the measured surface and shared solver. A dry sequence reaches and holes the pin with driver, 7 Iron and putter; a wet crosswind sequence uses a 5 Iron instead. The developer kit includes the inputs, numerical results and course survey in `course-expansion/`.

### What remains to verify

The ball follows the Richmond simulation. The film uses the real game and a controlled frame clock, with the game's synthesized effects aligned to the recorded hit and cup events. Its 24 fps delivery rate is independent of live hardware performance. The actor and the club respond to overcast, wet and night lighting. See `evidence/weather-lighting.jpg` for the same tee under each preset. The per-frame GPU upload result is in `evidence/gpu-uploads.json`. The Mac’s live frame time and the physical Powerwave still need a hardware run. The CPU cubs score their rounds in a worker. Watch any of those strokes back from the pause menu or the scorecard. The replay uses the recorded inputs, original weather, normal trajectory solver and real rival golfer. Simultaneous local multiplayer and network matches remain future milestones. Both irons use the fitted iron mesh, with separate original simulator parameters and independent career records. Club-family rating changes are displayed in the clubhouse. The current shot solver retains its calibrated behavior.

### Run the developer checks

The original standalone milestone passed 100 automated tests. This edition adds checks for rival reconstruction, motion and the mapped seventh. See `evidence/cup-release.json` for the release counts. From the game folder, use:

```sh
node --test richmond/test/*.test.mjs richmond/tests/*.test.mjs animation/address.test.mjs rivals/tests/*.test.mjs course-expansion/*.test.mjs progression/tests/career.test.mjs controller/powerwave.test.cjs controller/richmond-bridge.test.mjs
node animation/check-swing.mjs --assert
node animation/check-reactions.mjs
node richmond/tools/simulator-check.mjs
```

The last command runs the saved neutral-launch comparison. To compare an archived checkout with this release, run `node richmond/tools/compare-simulator.mjs /path/to/unpacked/Richmond-Tour-HUD`. For the browser upload measurement, use `python3 tools/measure-uploads.py /path/to/previous/Richmond_Tour_Golf.html --chromium /path/to/Chrome --output comparison.json` with Python Playwright installed. This measures uploaded bytes. Use the browser performance recorder separately to measure frame times on the target GPU. The archive includes a SHA-256 manifest for every payload file.
