# Bud Club and player progression

This folder contains a working offline clubhouse and the underlying rewards, wardrobe and equipment code. The player can earn BP and Seed Money by holing out, buy a club upgrade or garment, equip it and return to the course. The host supplies the simulator's actual completed shots. A new career starts at zero with Boofio and the neutral Hybrid Lie club family.

## Fit to the Richmond game

The existing project has five clubs. High Driver, 5 Iron, Wedge and Putter have matching 3D models across all five finishes in the Boofio equipment pack. The 7 Iron tracks experience, finish and family independently, and returns a null model path. Keep its rack position, label, loft and stock geometry until there is a matching model. The twenty WebP product images in `art/` are studio renders of the actual packed club geometry. The three wardrobe WebPs render the fitted wearable models that can appear on Boofio.

1. Import `openCareer` from `storage.mjs` and open one connection per app. On a new hole, call `career.start({id,mode})`. Persist that ID in the host's game save together with its normal ball, lie and score. A resumed game should use the original ID. An intentional new round gets a fresh ID. Two tabs resuming the same round must reuse its ID.
2. At the beginning of the real `finish()` callback in the Richmond build, capture the round ID, `playing.stroke` and the terminal `shot`. Call `career.shot(id, playing.stroke, shot)` once for **every** completed swing before the host advances the ordinal or discards the shot. Ordinary strokes advance the expected number by one. A penalty advances it by two. A `Holed` result closes the round and pays the reward in the same transaction. A repeated identical callback returns `credited: null`. Its original receipt remains available on the saved round. Preview simulations, telemetry, attract mode and technique drills should not dispatch career strokes.
3. Mount the pause UI once using `mountClubhouse`. Pass the committed profile to the renderer from `onEquip`, and also apply the saved profile at boot. Keep the scoring and input handlers belonging to the current working build. In the browser render loop consume the currently calibrated gamepad inside the open clubhouse and return before gameplay consumes its A/B edges. Apply the same isolation to global keyboard shortcuts, including Space. If the host uses pointer lock, release it before opening the panel.
4. For a Daily Grind session, use the issued round's `daily.conditions.wind` and `daily.conditions.wetness` in the Richmond simulator and display it as a daily preset. A live-weather standard round keeps its course weather selection. Close the pause menu and start the issued daily attempt from the tee. The local race tested here supports one mapped hole, Richmond Park Prince’s 8, par 4.

~~~js
import {openCareer} from './progression/storage.mjs';
import {clubCard} from './progression/catalogue.mjs';
import {mountClubhouse} from './progression/clubhouse.mjs';

const career = await openCareer();
const menu = mountClubhouse(document.querySelector('#bud-club'), {
  career,
  onEquip(profile, change) {
    // The renderer owns these three project-specific functions.
    const id = change.clubId ?? getCurrentClubId();
    const slot = clubCard(profile, id);
    updateClubPresentation(id, slot.modelFile, profile.bag[id]);
    updateBoofioWardrobe(profile.worn);
  },
  onClose() { focusExistingPauseMenu(); },
  async onDaily() {
    const round = await career.start({mode: 'daily'});
    // Retain this ID through restart/resume and trust the issued preset at midnight.
    await startDailyFromTee(round.id, round.daily.conditions);
  }
});
~~~

Include `clubhouse.css` once and keep the `art/` folder beside the ES modules. If your bundler inlines modules, pass the absolute URL of the exported `art/` directory as `artBase`. `menu.open()` loads current balances and replays controller focus. `menu.close()` hides the panel. `menu.gamepad(pad)` handles standard-mapped Nintendo physical positions (east A, south B, d-pad or stick). Keyboard arrows, Tab, Enter and Escape work. For a nonstandard device, pass a mapped snapshot from the game's calibrated input layer.

For a hole already in progress when the feature is first added, use the genuine saved scorecard if it contains each terminal shot, or start earning from the next fresh tee. A mid-hole score alone does not establish the earlier lies, penalties and completion of a daily objective. A career write failure should be visible in the scorecard. Keep the stable ID and terminal event for retry. Show earned balances only after commit.

## Economy and state

| Finishing score | BP | Seed Money |
| --- | ---: | ---: |
| Eagle or better | 110 | 65 |
| Birdie | 85 | 47 |
| Par | 65 | 38 |
| Bogey or higher | 45 | 30 |
| First successful daily objective | +30 | +20 |

The levels and prices are initial tuning. Level 2 begins at 100 BP, level 3 at 300 BP, and level 4 at 600 BP. The starter hat and the first club upgrade each cost 30 Seed Money, so either is attainable after one hole. Each club progresses through Seed → Sprout (30) → Flower (65) → Acapulco Gold (110) → Diamond Dust (175). These prices buy individual transitions. A seed-to-diamond upgrade on one club costs 380 total. Pass the tier displayed when the player pressed Upgrade as `fromTier`. This protects against double taps as well as another tab upgrading the same club.

Players can set Sativa Flight, Indica Touch or Hybrid Lie independently for each club. The four ratings are Power, Accuracy, Spin and Touch. In this module ratings are display and balancing data. The host's stock ball model and controller timing can continue using their calibrated parameters. A later gameplay balance pass can choose meaningful, bounded changes and test them against that baseline.

The wardrobe tracks two slots, `hat` and `outerwear`. Founding Buds occupies the hat slot. Purple Haze and Acapulco Gold are alternative jackets. Purchasing and equipping are separate operations. A slot set to `null` restores its stock body part. The item IDs match the wearable pack. Retry-safe commands are `{kind:'buy', item}`, `{kind:'wear', slot, item}`, `{kind:'upgrade',clubId,fromTier}` and `{kind:'family',clubId,family}`.

Daily Grind selects one of four objectives, a course-relative wind vector in m/s, and surface wetness. The course calendar uses London time, including summer time. The issued challenge remains fixed if a player crosses midnight during the round. Replays pay normal hole rewards and can improve the player's local best. A successful daily objective gets one bonus per course day. This is a local personal-best table. It has no server, multiplayer ranking or anti-cheat service.

## Save behaviour

The browser uses the separate IndexedDB database `putt-putt-give-career`. Its player, round and daily records commit atomically across same-origin tabs. Balances, wardrobe purchases, equipment, finished-hole receipts, daily-best strokes and attempts persist across reloads. The career module stores compact stroke summaries. Restoring a game mid-shot still needs the host's existing save of position, aim, settings and shot state. Other game storage keys are untouched. Imported saves from a different host or port have a different browser origin.

The default opener uses the current profile schema. The explicit legacy adapter accepts `{schema:1,player:'Marlow',xp,coins,holes,clubTiers}` and preserves declared balances, completed-hole count and tiers. Use `career.importLegacy(mappedRecord)` before starting the first career round and only after inspecting the real source format. The starter host's observed local-storage keys hold preferences and weather cache. They do not contain a known career ledger. Leave the source save in place and map actual values explicitly. Unknown profile versions fail closed without replacing the data. If the origin has disabled persistent storage, present the storage failure and allow ordinary practice.

## Reproduce the checks

- From this directory run `node --test tests/career.test.mjs`. Eleven tests cover rewards, retries, competing daily attempts, London midnight, penalties, model paths, independent upgrades, clothing, migration, handleable invalid state and level boundaries.
- Serve the whole kit on localhost and open `progression/tests/browser.html`. The self-test uses a unique database and exercises real IndexedDB, menu focus and buy/equip. Use the console expression `cleanupTest()` to close and discard that test profile and display the results. For the full two-tab check, run `python tests/browser_check.py --chromium /path/to/chrome --output evidence` in an environment with Python Playwright.
- Against a working copy of Richmond, run `node tests/richmond.mjs /absolute/path/to/src/course.mjs`. The included solver produced a fairway drive, a 7 Iron onto the green and a holed putt on the recorded Daily Grind setup. It earned 85 base BP and 47 Seed Money, plus the daily reward. The recorded replay and browser results are in `evidence/`. The screenshot uses a QA balance. The standalone Richmond slice was also played from a zero-balance profile using the normal controls. On a three-stroke birdie it credited 85 BP and 47 Seed Money, bought a Founding Buds cap for 30, then revealed that equipped model on the following tee and after a page reload. See the full-hole evidence in the kit’s top-level evidence directory. Hardware controller response and the user's Mac build still need their own play-through.

The full equipment progression was also tested through the playable course. Nine completed birdies earned 423 Seed Money and 765 BP. The normal shop charged 30, 65, 110 and 175 for four successive driver upgrades. With the finish selector on Equipped, the course drew each purchased model. A page reload retained the Diamond Dust driver and the remaining 43 Seed Money. The reproducible browser test is `tests/equipment-career.py` and its recorded outcome is `evidence/full-hole-equipment.json` at the kit root. It uses real scorecard outcomes and skips between presentation frames to finish efficiently.
