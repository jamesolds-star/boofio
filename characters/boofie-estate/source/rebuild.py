"""Rebuild the player GLBs and artwork from the included mesh components.

Run with Python 3, NumPy, SciPy, Pillow, Node.js and Blender on PATH.
"""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from PIL import Image
from model_sheet import make_sheet

SOURCE = Path(__file__).resolve().parent
ACTOR = SOURCE.parent
GAME = ACTOR.parents[1]
MODEL = "Boofie_Estate_Golfer.glb"
CLIPS = ["Idle", "Swing_driver", "Swing_iron", "Swing_wedge", "Swing_putter",
         "Result_birdie", "Result_par", "Result_bogey"]


def run(command, env=None):
    subprocess.run([str(v) for v in command], cwd=SOURCE, env=env, check=True)


def blender(script, *args):
    run(["blender", "--background", "--threads", "4", "--python-exit-code", "1",
         "--python", SOURCE / script, "--", *args])


def install(source, destination):
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp = destination.with_name("." + destination.name + ".staging")
    try:
        shutil.copyfile(source, temp)
        os.replace(temp, destination)
    finally:
        temp.unlink(missing_ok=True)


def build(work):
    from check_actor import check
    from check_donor import check as check_donor

    runtime = work / "runtime" / MODEL
    portable = work / "portable" / MODEL
    for target in (runtime, portable):
        target.parent.mkdir(parents=True, exist_ok=True)
    clean = work / "clean.glb"
    run([sys.executable, SOURCE / "build.py", "--output", clean])
    blender("bake_contact.py", clean, runtime, "--report", work / "local-contact.json")
    run(["node", SOURCE / "bake.mjs", runtime, portable])
    donor_check=check_donor(runtime, SOURCE / 'donor/mario_obj.glb')
    assert donor_check==check_donor(portable, SOURCE / 'donor/mario_obj.glb')
    (work/'donor-surfaces.json').write_text(json.dumps(donor_check,indent=2)+'\n')
    doc, actor_stats = check(runtime)
    _, motion_stats = check(portable)
    if [clip["name"] for clip in motion_stats["clips"]] != CLIPS:
        raise ValueError("Portable export must contain the idle, four swings and three result clips.")
    roles = {m["name"]: m["extras"]["wardrobeRole"] for m in doc["materials"]}
    (work / "asset-check.json").write_text(json.dumps(
        {"runtime": actor_stats, "standalone": motion_stats, "materialRoles": roles}, indent=2) + "\n")

    run([sys.executable, SOURCE / "glove/glove_glb_qa.py", "--source", runtime,
         "--motion", portable, "--out", work / "hand-contact-production.json",
         "--proof-dir", work])
    blender("glove/glove_native_check.py", portable, work / "hand-native-contact.json")

    for view in ("hero", "portrait", "grip"):
        master = [work / "Boofio.blend", work / "studio-joints.json"] if view == "hero" else []
        blender("render.py", portable, work / (view + ".png"), "Idle", "0", view, "880", *master)
    run(["blender", "--background", work / "Boofio.blend", "--threads", "3",
         "--python-exit-code", "1", "--python", SOURCE / "check_native_master.py",
         "--", portable, work / "native-master-check.json"])
    make_sheet(work, work / "model-and-rig.jpg")
    with Image.open(work / "hero.png") as hero:
        hero.convert("RGB").save(work / "studio.jpg", quality=94, subsampling=0)
    with Image.open(work / "portrait.png") as portrait:
        w, h = portrait.size
        side = min(w, h)
        x, y = (w-side)//2, (h-side)//2
        icon = portrait.convert("RGB").crop((x, y, x+side, y+side))
        icon.resize((512,512), Image.Resampling.LANCZOS).save(work / "menu.png", optimize=True)

    install(runtime, ACTOR / MODEL)
    install(portable, ACTOR / "export" / MODEL)
    install(work / "studio.jpg", ACTOR / "export/Boofie_Estate_Golfer_Preview.jpg")
    install(work / "Boofio.blend", ACTOR / "export/Boofio.blend")
    install(work / "model-and-rig.jpg", ACTOR / "export/Boofio_Model_and_Rig.jpg")
    install(work / "native-master-check.json", ACTOR / "export/native-master-check.json")
    install(work / "menu.png", GAME / "richmond/assets/boofio-portrait.png")
    install(work / "donor-surfaces.json", ACTOR / "export/donor-surfaces.json")
    install(work / "asset-check.json", ACTOR / "asset-check.json")
    install(work / "local-contact.json", SOURCE / "local-contact.json")
    for name in ("hand-contact-production.json", "hand-native-contact.json",
                 "glove-proof-front.jpg", "glove-proof-rear.jpg"):
        install(work / name, SOURCE / "glove" / name)
    print(f"Installed {actor_stats['skinJoints']} joints, "
          f"{actor_stats['trianglesIncludingProps']:,} body triangles and {len(CLIPS)} portable clips.",
          flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--work-dir", type=Path, help="Keep staged files and studio renders in this directory.")
    args = parser.parse_args()
    if args.work_dir:
        work = args.work_dir.resolve()
        work.mkdir(parents=True, exist_ok=True)
        build(work)
    else:
        with TemporaryDirectory(prefix="boofio-build-") as folder:
            build(Path(folder))


if __name__ == "__main__":
    main()
