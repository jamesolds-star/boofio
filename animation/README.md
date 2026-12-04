# Boofio golf motion

Open `Boofio_Golf_Motion.glb` in an animation-capable glTF viewer and choose a clip. The file contains the textured, fitted Boofio from this build and four visible equipment examples. The seven clips are `Swing_driver`, `Swing_iron`, `Swing_wedge`, `Swing_putter`, `Result_birdie`, `Result_par` and `Result_bogey`. Each swing has a key exactly at ball contact. The swing/score clips can also run directly from the ES modules.

## Wire it to gameplay

```js
import { createSwingSampler } from './animation/boofio-swing.mjs';
import { createReactionSampler } from './animation/boofio-reaction.mjs';

// Read these from the same folder as the modules.
const skeleton = await fetch('./animation/skeleton.json').then(r => r.json());
const equipment = await fetch('./animation/clubs/catalogue.json').then(r => r.json());
const swing = createSwingSampler(skeleton, equipment);
const reward = createReactionSampler(skeleton, equipment);
const frame = swing('iron', 0.68, 0.74); // 74% swing at impact
const birdie = reward('birdie', 0.48, 'putter', 0.16); // after a 16% putt
```

Each sample returns all 66 **local** joint transforms in glTF order with quaternion components `[x,y,z,w]`. `frame.club` contains the equipped club's world translation, rotation and scale. `frame.ball` is the stationary ball centre for that shot. Units are metres, +Y is up, Boofio faces +Z, and the shot travels towards +X. Align the local ball and target direction with the current course ball and aim. Apply the same rigid transform to Boofio and the club. The host owns the simulated ball, cameras, input, audio and actual score.

The neutral grip is 5.4 cm behind the strike position so the ball remains visible. The clubface meets the back of a 42.67 mm ball exactly at normalised phase 0.68. Drive the pre-strike and post-strike intervals from the host's existing shot clock. Sample the highest pose near 0.52, contact at 0.68 and the settled finish at 1. Use the fitted clubs in `clubs/`. Their upper grips and heads have the original proportions, and the shortened shaft spans suit Boofio's reach. The grip and strike sockets are embedded in each club. Four types and five cosmetic finishes share the relevant fit.

Pass locked shot power from 0 to 1 when drawing the stroke. It scales the rehearsal length and body effort. The driver shifts pressure before the hips open and the shoulders finish coiling. A changing swing plane, tucked trail elbow, wrist hinge, forearm roll and delayed head turn create the release. The wedge uses a smaller turn and the putter uses a quiet shoulder pendulum. `swing.face(type, phase, power)` returns the same fitted face position as the full bone sampler and skips inverse kinematics. It can drive a short clubhead sweep over the final frames before contact. Use the simulator's existing launch impulse.

After a holed shot, choose the reaction from the real score. Pass the scoring club and its locked power so its first frame matches that stroke’s completed follow-through. The right hand releases while the putter remains attached to the left palm. Birdie rises into an 8 cm jump. Par gives a brief nod. Bogey lowers the head and loosens the empty hand. All three end in their own held finish. Blend out after the result screen. Other scores may use a considered variant chosen by the host.

The standalone motion GLB contains a driver in Acapulco Gold, an iron in Sprout, a wedge in Flower and a putter in Diamond Dust. Four prop nodes sit under `Club_Motion_Mount`. The standard glTF scale channels select the visible prop. When equipping external inventory gear, keep the club-mount animation and hide the built-in prop subtree.

## Checks and regeneration

Run `node --test swing-fluidity.test.mjs address.test.mjs`, `node check-swing.mjs --assert` and `node check-reactions.mjs`. The included JSON reports cover 501 phases for each swing and 241 for each result. Each palm attachment sits approximately 8 mm from the shaft centreline to account for grip radius. The reported distances are between mathematical attachment points and model sockets. They do not measure skin-to-skin glove intersections.

`node bake-motion.mjs` regenerates the seven-clip GLB from the current character rig, fitted equipment and ES modules. It samples at 60 Hz and inserts the additional exact strike key. `python3 fit_clubs.py /path/to/previous/equipment ./clubs` rebuilds the 20 fitted GLBs from the first asset pack using NumPy. The independent `clip-import-check.json` records Blender's import of all seven clips and the measured movement of the actual glove vertices.

These poses assume a flat stance. Let the existing golfer placement or terrain IK account for uneven uphill and downhill lies. The procedural driver supports normalised shot phase for integration with the host's existing timing. The arm/club poses do not determine ball speed, bounce or spin. Keep the original rig file and attribution with any copies.
