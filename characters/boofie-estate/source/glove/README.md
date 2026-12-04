# Boofie’s estate golf gloves

Two fitted ivory gloves share the golfer’s 66-joint skin. Each hand has four padded fingers, an opposed thumb, broad knuckle pads, a turned cuff, inset piping and a fine stitched edge. A procedural, embedded high-frequency grain breaks up the cabretta surface.

## Build

Install Python 3 with NumPy, SciPy and Pillow, and Node.js. From this glove source directory run `python3 make_gloves.py`. It samples the existing production swing rig, models the gloves around the live driver grip at address, and inverse-skins the sculpture to the original T pose. Copy the generated `hands.glb` into the actor builder’s `components/` directory and run the actor assembly and motion bake.

## Verify an assembled animated GLB

Run from this source directory. Substitute the path to the finished animated model for `MASTER.glb`.

```sh
python3 glove_glb_qa.py --source MASTER.glb --motion MASTER.glb --out hand-contact-production.json
blender -b -t 2 --python-exit-code 1 --python glove_native_check.py -- MASTER.glb hand-native-contact.json
```

The Python test reads the skin, weights, inverse bind matrices, club meshes and four swing clips from the serialized file. It checks 52 poses, reports the nearest grip surface distance for each hand and counts individual digit patches within 6 mm. The independent Blender test imports the finished file, applies its real actions, evaluates the native armature modifier and measures against triangles from the visible grip at 32 poses. Both checks require each glove to come within 4 mm of the real grip at each sampled pose.

The distance metric checks contact at sample times. The reports do not certify the absence of small intersections or five-finger contact throughout every swing.
