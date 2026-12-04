# Standard golf button controls

The Richmond single-hole round uses this Switch Pro layout. Browser controllers must expose a standard Gamepad mapping. The face-button positions also work on standard Xbox and PlayStation controllers. On Xbox, Switch A/B/X/Y correspond to printed B/A/Y/X. On PlayStation, they correspond to circle/cross/triangle/square. Keyboard and pointer controls operate the same shot state machine.

| Action | Switch Pro | Keyboard | Touch or mouse |
|---|---|---|---|
| Start the power meter | A (east) | Space | Start swing |
| Set ordinary power | A once during the rising power pass | Space once | Swing button once |
| Topspin | A twice quickly at the desired power | Space twice | Swing button twice |
| Backspin | B once at the desired power | B once | Backspin button once |
| Super backspin | B twice quickly at the desired power | B twice | Backspin button twice |
| Shape a shot | Deflect stick during the second pass | Arrow keys or WASD | Hold the onscreen direction buttons |
| Aim and choose club | Left stick horizontally and vertically; D-pad up/down also changes clubs | Left/right to aim, up/down to change club | Aim slider or map and club selector |
| Full or half wedge; cycle putt lengths | Y (west) | Y | Full/Half wedge or Putt range button |
| Overhead map and zoom | X (north), then left stick vertically or ZR/ZL | X, then up/down | Overhead, then Zoom in/out |
| Rangefinder and terrain scan | R shoulder cycles the two views and address; left stick steers | R, then arrows | Rangefinder, aim slider, Nearer/Farther or tap the yardage book |
| Putt | A to start and A to set distance | Space twice, with time between presses | Start swing, then Set power |
| Tap in | One A at a short green lie | Space once | Tap in |
| Fast-forward flight | Hold B while the ball is moving | Hold B or Space | Hold to fast-forward |
| Pause and resume | + (Start) | P or Esc | Pause or Resume round |

The first A always starts the meter. Each spin sequence in the table begins at the **power-lock** press, so topspin uses three presses over the whole stroke. Mixed taps, unpressed button holds and B at address cannot create a double tap or start a shot. For a normal putt, the single blue power pass is followed by the putting stroke. Y cycles the displayed 30, 100 and 200 ft ranges. An automatic range selection remains available in the browser.

Marlow has three full-power shaping sections. Left/right bends the shot, up/down changes height, and diagonal input combines them. Direction builds while held in the active section. The gauge displays one to three arrows. Opposite input reduces an existing bend. Partial power exposes only the portion of the gauge the player filled. The right or left stick can shape, with a deflected right stick taking precedence. Keyboard and on-screen directional buttons take precedence over the gamepad when held. The curve preset, clickable chart and optional automatic putt range are browser aids.

## Evidence and local tuning

Nintendo's shot-planning guide gives the order of the A and B presses and the two R views. Its second article describes the automatic second pass and independently set curve segments. Nintendo's how-to page illustrates the left analog stick for curve, while its US Part II mentions the right stick. Both work in the build. [Official shot and spin guide](https://www.nintendo.com/us/whatsnew/planning-your-shot-in-mario-golf-super-rush/) · [Official curve guide](https://www.nintendo.com/us/whatsnew/adding-curve-and-unlocking-star-clubs-in-mario-golf-super-rush/) · [Official how-to page](https://mariogolf.nintendo.com/ca/how-to-play/)

The complete retail button list supplies the wedge and putter Y actions. A retail broadcast at 545 seconds shows the red bottom face button beside Fast-Forward. A public gameplay guide describes one to three shaping arrows and cancelling with an opposite deflection. The standard Gamepad specification identifies the four browser button indices by physical location. [Retail controls](https://outsidergaming.com/mario-golf-super-rush-complete-controls-guide-for-nintendo-switch-motion-button-controls/) · [Broadcast with fast-forward glyph](https://www.youtube.com/watch?v=5nfCXXuhvg8&t=545s) · [Shaping notes](https://www.speedrun.com/mgsr/guides/rz0nc) · [Standard Gamepad mapping](https://www.w3.org/TR/gamepad/#remapping)

The power, second-sweep and strike intervals were measured from the reference clips described in [the shot reference](super-rush-reference.md). The 245 ms double-tap window, arrow accumulation rate, 0.8 m green tap-in radius and half-wedge speed factor are our tuning. A tap-in actually rolls into the mapped cup through the same solver, including slope and wet turf. Unit tests exercise 60 close putts around this cup across wet and dry conditions and measure the half wedge against half the full club's carry.

This build covers ordinary button-play golf on a single hole. Single sideways Joy-Con mapping, gyroscope swings, multiplayer modes and character-specific Special Shots are outside this implementation. Controller QA used the browser Gamepad API with simulated standard-layout inputs. Physical Bluetooth controller hardware was unavailable for this build.
