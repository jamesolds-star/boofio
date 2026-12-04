from pathlib import Path


def game_root(here):
    for parent in (here,*here.parents):
        for p in (parent,parent/'game'):
            if (p/'animation/boofio-swing.mjs').is_file() and (p/'characters/boofio/skeleton.json').is_file():
                return p
    raise FileNotFoundError('Place the glove authoring tools inside the Putt Putt Give developer source tree.')
