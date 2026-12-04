# Powerwave controller check

Pair the Powerwave Core Wireless Controller for Nintendo Switch, Retro Grey in macOS Bluetooth settings. Open `index.html` in its own browser tab. Press a controller button while the tab has focus.

1. Choose the controller from the **Connected device** list. Watch which labels light up as you press the printed buttons.
2. Choose **Calibrate controls**. Start with the controller resting still. Press and hold each printed control when requested, then release it. Push each stick fully in the named direction. Use Escape to cancel or S to skip an optional D-pad side or right-stick direction.
3. Choose **Rehearse a shot**. The 12 steps cover starting the meter, topspin, analog shaping, held fast-forward, super backspin, overhead, scan, putt range, a putt and pause. A double tap is two distinct presses at the power lock within the game’s 245 ms window. The initial A starts the meter.
4. Select **Save profile file** and **Save test report**. Give those two JSON files to Claude with the build. A completed report records which buttons fired and the observed timings.

The page runs entirely locally. If no device appears, press a button in the focused tab, check the Mac’s Bluetooth connection, and retry with the page served on the same localhost origin as the game. The browser receives controller input through the OS. Bluetooth pairing happens in macOS.

## Open through the game server

Place this `controller` directory inside the project folder already being served. Open the corresponding `controller/index.html` URL from that server, using the same host and port as the golf game. For example, if the directory is at the root of the project on port 8766, open `http://127.0.0.1:8766/controller/index.html`. If you kept the pack as a subfolder, include that subfolder in the URL.

For an independent test, open Terminal inside this directory and run the following, then open `http://127.0.0.1:8767/`.

```sh
python3 -m http.server 8767 --bind 127.0.0.1
```

Browser storage is scoped to the origin. The direct-file page and another port can require an exported/imported profile. Storage-denied browsers can use a calibrated profile for the current visit and export it manually.

## Integrating the adapter

Load `powerwave.js` once as a classic script before the game code, or bundle it as a side-effect import. In CommonJS tests use `require('./powerwave.js')`. The browser exposes `globalThis.PowerwaveInput`.

```js
const P = globalThis.PowerwaveInput;
const reader = new P.Input();
let activeDevice = '';
let profile = null;

function loadProfile(pad) {
  const key = 'ppg.powerwave.profile.v1/' + P.signature(pad);
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(key));
  } catch {
    // Storage can be unavailable in an embedded preview or during direct-file launch.
  }
  return stored && !P.validate(stored, pad) ? stored : P.standard(pad);
}

function readController(pad) {
  const device = pad ? P.signature(pad) : '';
  if (device !== activeDevice) {
    activeDevice = device;
    profile = pad ? loadProfile(pad) : null;
  }
  return reader.sample(pad, profile, {
    active: !document.hidden && document.hasFocus()
  });
}

window.addEventListener('blur', () => reader.reset());
window.addEventListener('gamepaddisconnected', () => reader.reset());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) reader.reset();
});
```

Select the active player's controller slot. Poll on the game’s existing animation tick. Catch errors from `navigator.getGamepads()`. When settings reload the mapping, refresh the cached profile, and call `reader.reset()`. Keep the same profile object across ordinary frames. Each new object starts a fresh input frame sequence. On a menu/gameplay context transition, reset the reader to require release of inputs carried across the transition.

| Adapter output | Existing shot-controls integration |
| --- | --- |
| `frame.ready` | With an unavailable controller, clear fast-forward, stick steps and analog shaping. Keyboard and touch stay active. |
| `frame.pressed` | Set of rising edges. Feed A or B once per press into the current meter/spin state machine. Route X/Y/R/+ according to the current screen. |
| `frame.held` and `frame.released` | Hold B for fast-forward during flight and stop at release, disconnect, pause or focus loss. |
| `frame.axes.LX/LY/RX/RY` | Positive right/down. A calibrated radial dead zone is already applied. Negate Y once when handing it to a shaping API that uses positive lift. Preserve the existing aim rate and right-stick shaping precedence. |
| `frame.value.ZL/ZR` | Continuous zoom input in the range 0–1, usable with digital or analog triggers. |
| `new P.MenuNavigator().tick(frame, monotonicMilliseconds)` | Returns Up, Down, Left or Right when menu focus should move. Keep one navigator instance and call reset when leaving a menu. Confirm with the A rising edge and back out with the B rising edge. |

For standard-layout controllers, printed Switch A/B/X/Y map to positions 1/0/3/2. Custom profiles can map button positions, shared-axis POV D-pad cardinals, analog triggers and inverted sticks. Discrete hat diagonals depend on device encoding. Check diagonals on the physical controller before using them for menu shortcuts. On nonstandard layouts, an uncalibrated controller defers to the setup screen.

## Verification

Run the following in this directory with Node.

```sh
node --test powerwave.test.cjs
```

Eleven regression tests cover printed buttons, analog triggers and hysteresis, swapped layouts, hat D-pads, inverted sticks, duplicate or foreign profiles, dead zone, focus/reconnect, menu repeat and shot rehearsal. `verification.json` records six additional checks in Chromium with synthetic input, including JSON import/export and a 12-step rehearsal. If Playwright is already installed, rerun those optional checks with `python3 browser_check.py --chromium /path/to/chromium`. Python and Playwright are only used for this optional QA.

The pairing and wireless checks on the physical Powerwave and Mac are still pending. The report records what the browser exposes. The owner can confirm the controller model, transport, operating system and feel during the first live round.

## Included Richmond playtest

The adjacent Richmond playtest already reads this mapping. Serve the whole pack from one origin, calibrate in `controller/index.html`, and return to `richmond/`. Use + to pause, D-pad Down to focus Bud Club, and A to enter. B backs out. A held B is quarantined when focus returns to the pause screen. Resume, press A to start the meter and press B at the desired power for a backspin shot.

Three additional bridge regressions run with `node --test richmond-bridge.test.mjs`. The real course also passed a Chromium UI check with a synthetic nonstandard pad whose printed A was raw button 3. The test entered the clubhouse from pause, returned to play, locked backspin, and observed the ball in flight. The specific receipt is in `richmond-controller-verification.json`. To reproduce with Playwright and an installed Chromium, run `python3 richmond_browser_check.py --chromium /path/to/chromium`.
