#!/usr/bin/env python3
"""Resume-safe multi-view HD WebP spritesheet builder for @bundsh/pet.

For each pet:
  1. Generates key-aware anchor templates (#00FF00 green or #FF00FF magenta) in Pillow.
  2. Writes species-tailored prompts for 4 front-view sheets + 4 side-view sheets.
  3. Runs route_media.py image in parallel (--jobs N), skipping already-generated sheets.
  4. Runs sheet_qc.py spill + generate2dsprite.py process, skipping already-processed sheets.
  5. Packs all 9 rows (row 2 = horizontal mirror of row 1) with matched front/side heights
     into 1536x1872 HD q85 WebP + importable ZIP + split-checker preview PNG.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path.cwd()


def _resolve_skills_dir() -> Path:
    candidates: list[Path] = []
    if env_dir := os.environ.get("FORGE_SKILLS_DIR"):
        candidates.append(Path(env_dir).expanduser())
    home = Path.home()
    candidates.extend([
        home / ".agents/skills",
        home / ".claude/skills",
        home / ".codex/skills",
    ])
    for cand in candidates:
        if (cand / "generate2dsprite/scripts/generate2dsprite.py").is_file():
            return cand
    return candidates[0]


SKILLS_DIR = _resolve_skills_dir()
ROUTE_MEDIA = str(SKILLS_DIR / "generate2dmedia/scripts/route_media.py")
SHEET_QC = str(SKILLS_DIR / "generate2dsprite/scripts/sheet_qc.py")
GEN_SPRITE = str(SKILLS_DIR / "generate2dsprite/scripts/generate2dsprite.py")

CELL_W, CELL_H = 192, 208
COLS, ROWS = 8, 9
SHEET_W, SHEET_H = CELL_W * COLS, CELL_H * ROWS

PET_META: dict[str, dict[str, Any]] = {
    "biscuit": {
        "display": "Biscuit",
        "key_hex": "#00FF00",
        "key_name": "green",
        "key_rgb": (0, 255, 0),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby cream-and-brown bunny mascot facing STRAIGHT FORWARD looking directly at the viewer, with warm chocolate-brown head cap, back and two upright long bunny ears with soft rosy-pink inner ear lining, warm cream-beige face and round belly, clean dark brown outline, smooth cel shading, sparkling dark eyes, tiny rosy-pink nose, sweet smile, stubby cream paws and little feet",
        "desc_side": "a cute chubby cream-and-brown bunny mascot facing RIGHT, with warm chocolate-brown head cap, back and two upright long bunny ears with soft rosy-pink inner ear lining, warm cream-beige face and round belly, clean dark brown outline, smooth cel shading, sparkling dark eye, tiny rosy-pink nose, sweet smile, stubby cream paws and a fluffy little cotton tail on the left",
        "limb": "paw",
        "loco": "bouncy bunny hop cycle in place facing RIGHT — crouching down, springing cheerfully forward with tucked paws and perked ears, brief bouncy peak, cushioned landing squash, tail bobbing softly, alternating ear sway",
        "extra_part": "long ears and cotton tail",
        "target_h": 148,
    },
    "chomp": {
        "display": "Chomp",
        "key_hex": "#FF00FF",
        "key_name": "magenta",
        "key_rgb": (255, 0, 255),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby slate steel-blue baby shark mascot facing STRAIGHT FORWARD looking cheekily at the viewer, with clean dark slate outline, smooth cel shading, pointed triangular dorsal fin on top of its head, confident dark eyes with cheeky brows, crisp white lower jaw and chest band, cheerful grin showing tiny pointed white shark teeth, stubby blue side pectoral fins, little stubby feet and shark tail fin peeking behind its left side",
        "desc_side": "a cute chubby slate steel-blue baby shark mascot facing RIGHT, with clean dark slate outline, smooth cel shading, pointed triangular dorsal fin on top of its head, confident dark eye with cheeky brow, crisp white lower jaw and chest band, cheeky smile with tiny pointed white shark teeth, stubby blue pectoral fins, little stubby feet and shark tail fin behind it on the left",
        "limb": "pectoral fin",
        "loco": "brisk chibi baby-shark jog cycle in place facing RIGHT — alternating little legs (NEAR forward / FAR back, then swapped), body leaning slightly forward, fins pumping opposite the legs, shark tail swishing rhythmically behind",
        "extra_part": "dorsal fin and shark tail",
        "target_h": 144,
    },
    "ember": {
        "display": "Ember",
        "key_hex": "#00FF00",
        "key_name": "green",
        "key_rgb": (0, 255, 0),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby crimson-maroon pocket dragon mascot facing STRAIGHT FORWARD looking cheerfully at the viewer, with clean dark maroon outline, smooth cel shading, darker maroon spiked head crest behind, two curved golden-yellow horns, expressive dark eyes, warm golden-yellow rounded snout and belly patch, golden shoulder bands, tiny crimson bat-like wings symmetrically behind its shoulders, stubby red arms, chunky feet and stubby tail tip peeking behind its left side",
        "desc_side": "a cute chubby crimson-maroon pocket dragon mascot facing RIGHT, with clean dark maroon outline, smooth cel shading, darker maroon spiked head crest behind, two curved golden-yellow horns, expressive dark eye, warm golden-yellow rounded snout and belly patch, golden shoulder bands, tiny crimson bat-like wing, stubby red arms, chunky feet and curved red dragon tail on the left",
        "limb": "arm",
        "loco": "lively chibi dragon trot cycle in place facing RIGHT — alternating chunky legs (NEAR forward / FAR back, then swapped), tiny wings fluttering playfully up and down, tail bobbing behind",
        "extra_part": "horns, wings and dragon tail",
        "target_h": 144,
    },
    "otto": {
        "display": "Otto",
        "key_hex": "#FF00FF",
        "key_name": "magenta",
        "key_rgb": (255, 0, 255),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby milk-chocolate brown owl mascot facing STRAIGHT FORWARD looking directly at the viewer, with clean dark brown outline, smooth cel shading, two pointed dark-brown ear tufts, two enormous round white eye discs framing big attentive dark eyes, bright golden-yellow triangular beak centered between the eyes, pale tan-cream chest patch, tucked brown wings and two tiny brown feet",
        "desc_side": "a cute chubby milk-chocolate brown owl mascot facing RIGHT, with clean dark brown outline, smooth cel shading, two pointed dark-brown ear tufts, enormous round white eye disc framing big attentive dark eye, bright golden-yellow triangular beak pointing right, pale tan-cream chest patch, tucked brown wing and tiny brown feet",
        "limb": "wing",
        "loco": "buoyant owl flutter-hop cycle in place facing RIGHT — rhythmic wing flaps lifting slightly off the ground between brisk little waddle-hops, eager forward lean, attentive eyes",
        "extra_part": "ear tufts and wings",
        "target_h": 146,
    },
    "pinch": {
        "display": "Pinch",
        "key_hex": "#00FF00",
        "key_name": "green",
        "key_rgb": (0, 255, 0),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby glossy crimson-red crab mascot facing STRAIGHT FORWARD looking playfully at the viewer, with clean dark red-brown outline, smooth cel shading, two cute smooth slightly tapered dark red-brown crab eye stalks topped with round glossy white eyeballs with large dark pupils looking straight ahead, wide cheerful cream-white grin with dark open center, two chunky red pincer claws held symmetrically at left and right, and two stubby red crab legs underneath",
        "desc_side": "a cute chubby glossy crimson-red crab mascot facing RIGHT, with clean dark red-brown outline, smooth cel shading, two cute smooth slightly tapered dark red-brown crab eye stalks topped with round glossy white eyeballs with large dark pupils looking right, wide cheerful cream-white grin with dark open center, two chunky red pincer claws held ready, and stubby red crab legs underneath",
        "limb": "pincer claw",
        "loco": "quick playful crab scuttle cycle in place facing RIGHT — alternating stubby red legs stepping briskly, both glossy pincer claws snapping and bobbing rhythmically, eye stalks bobbing slightly",
        "extra_part": "eye stalks and pincer claws",
        "target_h": 138,
    },
    "rex": {
        "display": "Rex",
        "key_hex": "#FF00FF",
        "key_name": "magenta",
        "key_rgb": (255, 0, 255),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby emerald-green baby dinosaur mascot facing STRAIGHT FORWARD looking happily at the viewer, with clean dark forest-green outline, smooth cel shading, rounded blocky-cute head with two pointed bright-green head spikes, sparkling dark eyes, pale mint-green wide snout with tiny light cheek marks and sweet smile with two tiny cute white fangs, pale mint-green round belly, stubby green arms, chunky green feet and short green tail peeking behind its left side",
        "desc_side": "a cute chubby emerald-green baby dinosaur mascot facing RIGHT, with clean dark forest-green outline, smooth cel shading, rounded blocky-cute head with two pointed bright-green head spikes, sparkling dark eye, pale mint-green wide snout with light cheek mark and sweet smile with tiny white fangs, pale mint-green belly, stubby green arms, chunky green feet and short green dino tail behind it on the left",
        "limb": "arm",
        "loco": "bouncy baby dinosaur stomp-jog cycle in place facing RIGHT — alternating chunky legs (NEAR forward / FAR back, then swapped), cute slight forward lean, stubby arms pumping, short tail wagging behind",
        "extra_part": "head spikes and dino tail",
        "target_h": 144,
    },
    "squish": {
        "display": "Squish",
        "key_hex": "#00FF00",
        "key_name": "green",
        "key_rgb": (0, 255, 0),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby violet-purple octopus mascot facing STRAIGHT FORWARD looking cheerfully at the viewer, with plump glossy violet-purple rounded dome head, clean deep dark-purple outline and back ridge, calm horizontal dark eyes, small rosy-pink smile with two tiny white corner tooth accents, and a symmetrical skirt of short rounded purple tentacles curled neatly underneath with dark-purple tips",
        "desc_side": "a cute chubby violet-purple octopus mascot facing RIGHT, with plump glossy violet-purple rounded dome head, clean deep dark-purple outline and back ridge, calm horizontal dark eye, small rosy-pink smile with tiny white tooth accents, and short rounded purple tentacles curled neatly underneath with dark-purple tips",
        "limb": "front tentacle",
        "loco": "playful octopus tentacle bounce-crawl cycle in place facing RIGHT — rippling alternating purple tentacles walking briskly while the plump dome head squashes and bounces happily forward",
        "extra_part": "curled tentacles",
        "target_h": 134,
    },
    "waddle": {
        "display": "Waddle",
        "key_hex": "#FF00FF",
        "key_name": "magenta",
        "key_rgb": (255, 0, 255),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby black-and-white penguin mascot facing STRAIGHT FORWARD looking warmly at the viewer, with sleek rounded charcoal-black head, clean dark outline, smooth cel shading, big expressive dark eyes with crisp white shine dots, small bright tangerine-orange triangular beak centered between the eyes, bright snowy-white round belly, two charcoal-black flippers at left and right sides, and two flat tangerine-orange webbed feet",
        "desc_side": "a cute chubby black-and-white penguin mascot facing RIGHT, with sleek rounded charcoal-black head, clean dark outline, smooth cel shading, big expressive dark eye with crisp white shine dot, small bright tangerine-orange triangular beak pointing right, bright snowy-white round belly, small charcoal-black flippers, tiny tail tuft on the left, and two flat tangerine-orange webbed feet",
        "limb": "flipper",
        "loco": "brisk cheerful penguin waddle cycle in place facing RIGHT — alternating webbed orange feet stepping energetically (NEAR forward / FAR back, then swapped), body rocking gently with flippers flapping slightly for balance",
        "extra_part": "flippers and webbed feet",
        "target_h": 144,
    },
    "zoom": {
        "display": "Zoom",
        "key_hex": "#FF00FF",
        "key_name": "magenta",
        "key_rgb": (255, 0, 255),
        "author": "devkancheti4-design (re-illustrated)",
        "license": "Apache-2.0",
        "desc_front": "a cute chubby burnt-orange russet quadruped baby fox mascot facing STRAIGHT FORWARD standing on all four paws looking eagerly at the viewer, with clean dark brown outline, smooth cel shading, two perky pointed orange ears with dark brown tips, expressive dark eyes with orange cheek markings, crisp white cheeks and muzzle with tiny dark nose and happy pink-tongued grin, fluffy orange chest ruff, four little russet legs with dark-brown ankles and white paws, and a big fluffy white-tipped fox tail curving behind its left side",
        "desc_side": "a cute chubby burnt-orange russet quadruped baby fox mascot facing RIGHT standing on all four paws, with clean dark brown outline, smooth cel shading, two perky pointed orange ears with dark brown tips, expressive dark eye with orange cheek mark, crisp white cheeks and muzzle with tiny dark nose and happy pink-tongued grin, fluffy orange chest ruff, four little russet legs with dark-brown ankles and white paws, and a big fluffy white-tipped fox tail behind it on the left",
        "limb": "front paw",
        "loco": "energetic four-legged fox trot/canter cycle in place facing RIGHT — clearly alternating NEAR and FAR legs (front and hind pairs swapping cleanly between halves 1-4 and 5-8), bouncy eager body motion, bushy white-tipped tail streaming rhythmically behind",
        "extra_part": "ears and bushy white-tipped tail",
        "target_h": 138,
    },
    "fire-goat": {
        "display": "Fire Goat",
        "key_hex": "#00FF00",
        "key_name": "green",
        "key_rgb": (0, 255, 0),
        "author": "whit3rabbit",
        "license": "MIT",
        "allow_body_flames": True,
        "description": "A fiery Year of the Fire Goat (2027) companion with a blazing mane, golden bell, and flaming hooves.",
        "desc_front": "a cute chubby cream-white woolly flaming baby goat mascot facing STRAIGHT FORWARD standing on all four hooves looking warmly at the viewer, with smooth plump cream-white wool coat, clean dark maroon-brown outline, smooth cel shading, two curved golden-amber striated horns, floppy coral-lined goat ears, big glossy dark warm-tinted eyes, rosy cheeks, cute pale snout with tiny dark nose and happy smile, tiny chin goatee, solid fully opaque cel-shaded crimson/orange/gold flame crest and sweeping flame mane, festive crimson-red ribbon collar with gold trim and round golden bell centered on its chest, perky flaming tail peeking behind one side, and four dark-brown hooves with solid outlined flame cuffs",
        "desc_side": "a cute chubby cream-white woolly flaming baby goat mascot facing RIGHT standing on all four hooves, with smooth plump cream-white wool coat, clean dark maroon-brown outline, smooth cel shading, two curved golden-amber striated horns, floppy coral-lined goat ears, big glossy dark warm-tinted eyes, rosy cheeks, cute pale snout with tiny dark nose and happy smile, tiny chin goatee, solid fully opaque cel-shaded crimson/orange/gold flame crest and sweeping flame mane, festive crimson-red ribbon collar with gold trim and round golden bell on its chest, perky flaming tail behind it on the left, and four dark-brown hooves with solid outlined flame cuffs",
        "limb": "front hoof",
        "loco": "energetic four-legged flaming goat trot/prance cycle in place facing RIGHT — clearly alternating NEAR and FAR hooves (front and hind pairs swapping cleanly between halves 1-4 and 5-8), proud bouncy head motion, golden bell swaying, solid outlined cel-shaded flame mane and flame tail flickering rhythmically behind",
        "extra_part": "curved golden horns, floppy ears, solid outlined flame mane and flaming tail",
        "target_h": 144,
    },
    "neko-princess": {
        "display": "Neko Princess",
        "key_hex": "#00FF00",
        "key_name": "green",
        "key_rgb": (0, 255, 0),
        "author": "whit3rabbit",
        "license": "MIT",
        "description": "A kawaii chibi anime princess with fluffy cat ears, a golden tiara, and a layered pastel-pink dress.",
        "desc_front": "a cute chibi kawaii anime princess with cat ears facing STRAIGHT FORWARD looking warmly at the viewer, about two heads tall, with soft pastel sakura-pink anime hair, tidy front bangs and bouncy shoulder-length curls, clean dark plum-brown outline, smooth cel shading, two fluffy pastel-pink cat ears with cream tufts and coral-pink inner lining, tiny golden princess tiara with a sky-blue heart gem centered between the ears, huge glossy sparkling rosy-violet anime eyes, soft rosy blush cheeks, sweet cheerful smile, puffy layered pastel-pink and pearl-cream royal princess dress with tiny puffed sleeves, bold gold-trimmed bodice, crimson-rose ribbon bow centered at the collar, small cute hands, tiny pastel-pink Mary-Jane slippers facing forward, and a fluffy pastel-pink cat tail curving behind her left side",
        "desc_side": "a cute chibi kawaii anime princess with cat ears facing RIGHT, about two heads tall, with soft pastel sakura-pink anime hair, tidy front bangs and bouncy shoulder-length curls, clean dark plum-brown outline, smooth cel shading, two fluffy pastel-pink cat ears with cream tufts and coral-pink inner lining, tiny golden princess tiara with a sky-blue heart gem nestled between the ears, huge glossy sparkling rosy-violet anime eyes, soft rosy blush cheeks, sweet cheerful smile, puffy layered pastel-pink and pearl-cream royal princess dress with tiny puffed sleeves, bold gold-trimmed bodice, crimson-rose ribbon bow at the collar, small cute hands, tiny pastel-pink Mary-Jane slippers, and a fluffy pastel-pink cat tail curving behind her on the left",
        "limb": "hand",
        "loco": "lively cheerful chibi princess skip-jog cycle in place facing RIGHT — alternating little Mary-Jane slippered feet (NEAR forward / FAR back, then swapped), puffy layered pink-and-cream princess skirt bouncing rhythmically, sakura-pink curls and cat tail swaying playfully behind, arms swinging lightly",
        "extra_part": "fluffy pink cat ears, golden tiara, bouncy curls and pink cat tail",
        "target_h": 148,
    },
}

ACTIONS = [
    ("front-idle", "front", 2, 3, "1536x1024", True),
    ("front-waving", "front", 2, 2, "1024x1024", True),
    ("front-waiting", "front", 2, 3, "1536x1024", True),
    ("front-review", "front", 2, 3, "1536x1024", True),
    ("running-right", "side", 2, 4, "1792x896", True),
    ("jumping", "side", 2, 3, "1536x1024", False),  # no anchor template for free vertical jump arc
    ("failed", "side", 2, 4, "1792x896", True),
    ("running", "side", 2, 3, "1536x1024", True),
]

ROW_SPEC = [
    ("front-idle", "front", 6, False),
    ("running-right", "side", 8, False),
    ("running-right", "side", 8, True),
    ("front-waving", "front", 4, False),
    ("jumping", "side", 5, False),
    ("failed", "side", 8, False),
    ("front-waiting", "front", 6, False),
    ("running", "side", 6, False),
    ("front-review", "front", 6, False),
]


def make_anchor(src_rgba: Path, out_path: Path, rows: int, cols: int, cw: int, ch: int, key_rgb: tuple[int, int, int], wr: float, hr: float, feet_r: float) -> None:
    if out_path.is_file():
        return
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(src_rgba).convert("RGBA")
    arr = np.array(img)
    ys, xs = np.where(arr[..., 3] > 16)
    crop = img.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    scale = min((cw * wr) / crop.width, (ch * hr) / crop.height)
    resized = crop.resize((max(1, round(crop.width * scale)), max(1, round(crop.height * scale))), Image.LANCZOS)
    canvas = Image.new("RGBA", (cols * cw, rows * ch), (*key_rgb, 255))
    for r in range(rows):
        for c in range(cols):
            ox = c * cw + (cw - resized.width) // 2
            oy = r * ch + round(ch * feet_r) - resized.height
            canvas.alpha_composite(resized, (ox, oy))
    canvas.convert("RGB").save(out_path)


def build_prompt(pet: str, action: str, rows: int, cols: int, use_anchor: bool) -> str:
    m = PET_META[pet]
    aspect = {(2, 3): "landscape 3:2", (2, 2): "square 1:1", (2, 4): "wide 2:1"}[(rows, cols)]
    count = rows * cols
    key_str = f"{m['key_name']} {m['key_hex']}"
    is_front = action.startswith("front-")
    desc = m["desc_front"] if is_front else m["desc_side"]
    limb = m["limb"]
    extra = m["extra_part"]

    header = (
        f"Create a clean 2D game sprite animation sheet in {aspect} aspect ratio containing exactly "
        f"{count} poses arranged in {rows} rows x {cols} columns, read left to right, top row first.\n\n"
        f"Image 1 is the exact character identity and art reference: {desc}. Keep the exact same character "
        f"design, proportions, colours, outline weight, and smooth HD 2D illustrated game-art style in every "
        f"single frame (no pixel art, no 3D render look).\n\n"
    )
    if use_anchor:
        header += (
            f"Image 2 is a scale-and-root template made from the same accepted character. Keep Image 2's "
            f"{rows} rows x {cols} columns cell locations, camera distance, anatomical scale, root position, "
            f"and generous empty {m['key_name']} margins around every character. Change only the pose inside each "
            f"cell. Never zoom or resize any pose to fill its cell.\n\n"
        )
    else:
        header += (
            f"Keep all {count} characters the EXACT same size and scale across the {rows} rows x {cols} columns "
            f"of equal invisible cells, with generous vertical headroom inside every cell and large empty "
            f"{m['key_name']} margins on all four sides.\n\n"
        )

    if action == "front-idle":
        body = (
            f"Action — 6-frame looping FRONT-FACING IDLE animation, looking directly AT THE VIEWER in every frame:\n"
            f"- Cell 1 (top-left): Neutral standing rest pose matching Image 1, smiling warmly at the viewer.\n"
            f"- Cell 2 (top-middle): Gentle inhale — chest rises slightly, {extra} swaying subtly upward.\n"
            f"- Cell 3 (top-right): Happy soft blink — cute closed-arc blinking eyes, relaxed warm smile, peak of gentle breath.\n"
            f"- Cell 4 (bottom-left): Eyes opening smoothly back up toward the viewer as the body settles softly downward.\n"
            f"- Cell 5 (bottom-middle): Gentle relaxed lower settle — slight cute squash, {extra} relaxed.\n"
            f"- Cell 6 (bottom-right): Smooth return rising slightly back toward the neutral rest pose of Cell 1.\n"
        )
    elif action == "front-waving":
        body = (
            f"Action — 4-frame cheerful FRONT-FACING WAVING greeting animation, looking directly AT THE VIEWER in every frame:\n"
            f"- Cell 1 (top-left): Neutral rest pose matching Image 1.\n"
            f"- Cell 2 (top-right): Friendly wave up — raises its right-side {limb} (viewer's right) high and cheerful to wave at the user, happy open smile, tiny excited upward tilt.\n"
            f"- Cell 3 (bottom-left): Joyful peak wave — {limb} waved outward at full height, cute closed-arc happy smiling eyes, playful buoyant bounce.\n"
            f"- Cell 4 (bottom-right): Smoothly lowering {limb} and opening eyes back to the warm smile toward the neutral rest pose.\n"
        )
    elif action == "front-waiting":
        body = (
            f"Action — 6-frame looping FRONT-FACING WAITING / NEEDS ATTENTION animation, looking directly AT THE VIEWER in every frame:\n"
            f"- Cell 1 (top-left): Alert expectant rest — bright wide curious eyes looking straight at the user.\n"
            f"- Cell 2 (top-middle): Polite bounce up — rises slightly raising its right-side {limb} (viewer's right) politely as if asking for the user's attention, eager open smile, {extra} perked.\n"
            f"- Cell 3 (top-right): Expectant hold — perched slightly higher with {limb} held up clearly toward the user, gentle curious head tilt.\n"
            f"- Cell 4 (bottom-left): Soft dip down — gently lowering back down with {limb} still slightly raised and attentive expression.\n"
            f"- Cell 5 (bottom-middle): Quick second eager perk — lifting slightly again with {limb} raised politely and {extra} lifted.\n"
            f"- Cell 6 (bottom-right): Smooth return settling back toward Cell 1.\n"
        )
    elif action == "front-review":
        body = (
            f"Action — 6-frame looping FRONT-FACING REVIEW / DONE & PROUD animation, looking directly AT THE VIEWER in every frame:\n"
            f"- Cell 1 (top-left): Poised upright rest — warm satisfied smile, bright attentive eyes looking right at the user.\n"
            f"- Cell 2 (top-middle): Gentle proud nod — chin tips slightly down in a pleased affirmative nod toward the user.\n"
            f"- Cell 3 (top-right): Satisfied upward poise — body rises gently with a content happy closed-arc smiling blink, {extra} poised nicely.\n"
            f"- Cell 4 (bottom-left): Calm watchful rest — eyes open warmly at the user, {extra} swaying softly.\n"
            f"- Cell 5 (bottom-middle): Second gentle appreciative nod — soft pleased lean forward with warm smile.\n"
            f"- Cell 6 (bottom-right): Smooth calm return toward Cell 1.\n"
        )
    elif action == "running-right":
        body = (
            f"Action — 8-frame looping movement cycle in place, clearly FACING RIGHT in every frame: {m['loco']}.\n"
            f"Read phases left-to-right, top row (Cells 1-4) then bottom row (Cells 5-8), ensuring a smooth continuous loop back to Cell 1. Keep constant body size and feet/body on a shared baseline.\n"
        )
    elif action == "jumping":
        body = (
            f"Action — 6-frame joyful CELEBRATION JUMP animation, clearly FACING RIGHT in every frame:\n"
            f"- Cell 1 (top-left): Low anticipatory squash sitting near the lower part of the cell — ready to spring up.\n"
            f"- Cell 2 (top-middle): Springing upward — rising higher into the cell, gently stretched upward diagonally, joyful smile.\n"
            f"- Cell 3 (top-right): High joyful apex near the upper part of the cell — cute closed-arc happy eyes, wide laugh smile, {extra} lifted playfully.\n"
            f"- Cell 4 (bottom-left): Graceful descent — curving smoothly downward toward the lower half of the cell, eyes opening happily.\n"
            f"- Cell 5 (bottom-middle): Cushioned landing squash sitting near the lower part of the cell — soft squash absorbing the bounce, cheerful smile.\n"
            f"- Cell 6 (bottom-right): Settled neutral rest pose matching Image 1.\n"
        )
    elif action == "failed":
        body = (
            f"Action — 8-frame cute FAILED / BONKED reaction animation, clearly FACING RIGHT in every frame:\n"
            f"- Cell 1 (top-left): Startled recoil — body jolts slightly back to the left, wide surprised eyes, small open O-mouth.\n"
            f"- Cell 2 (top-second): Scrunched wince — eyes squeezed shut tightly (> <), slightly flattened worried frown.\n"
            f"- Cell 3 (top-third): Dizzy oops — cute X-shaped eyes, small wavy sad mouth, {extra} drooping downward, body slumped low.\n"
            f"- Cell 4 (top-right): Lowest sad slump — X-shaped eyes, small downturned frown, {extra} drooped.\n"
            f"- Cell 5 (bottom-left): Embarrassed gentle wobble — tilted slightly forward with cute dizzy X-eyes and soft frown.\n"
            f"- Cell 6 (bottom-second): Tired sigh — eyes half-closed sleepy blink, body starting to lift gently back upright.\n"
            f"- Cell 7 (bottom-third): Recovering — eyes blinking open softly, small sheepish smile returning, {extra} perking up.\n"
            f"- Cell 8 (bottom-right): Settled back toward the neutral rest pose of Image 1 with a calm gentle smile.\n"
        )
    elif action == "running":
        body = (
            f"Action — 6-frame looping WORKING / BUSY IN PLACE animation, clearly FACING RIGHT in every frame:\n"
            f"- Cell 1 (top-left): Focused forward lean — determined happy eyes, ready to tap busily in place.\n"
            f"- Cell 2 (top-middle): Active beat A — nearer {limb} taps briskly down-forward, far {limb} lifts slightly, energetic little downward bob.\n"
            f"- Cell 3 (top-right): Active beat B — nearer {limb} lifts while far {limb} taps forward-down, body bobs slightly up, {extra} perked.\n"
            f"- Cell 4 (bottom-left): Focused mid-rhythm — gentle forward nod of concentration, nearer {limb} tapping down again.\n"
            f"- Cell 5 (bottom-middle): Quick double-beat — lively small upward bob, bright focused smile, {extra} lively.\n"
            f"- Cell 6 (bottom-right): Smooth rhythmic return toward Cell 1.\n"
        )
    else:
        raise ValueError(action)

    fire_ban = (
        "NO extra floating fireballs, NO smoke wisps, NO translucent glow, NO soft aura, NO detached sparks, "
        if m.get("allow_body_flames")
        else "NO fire, NO flames, "
    )
    bans = (
        f"\nStrict constraints:\n"
        f"- Solid flat pure {key_str} background everywhere outside the {count} characters.\n"
        f"- Nothing touching or crossing any cell edge; generous empty {m['key_name']} space between every character.\n"
        f"- NO grid lines, NO borders, NO dividing lines, NO frames, NO shadows, NO ground lines, NO laptop, NO computer, NO keyboard, NO desk, NO props, NO signs, NO paper, NO exclamation marks, NO question marks, NO red X icons, NO stars, NO sparkles, NO bubbles, {fire_ban}NO speed lines, NO motion trails, NO sweat drops, NO tears, NO speech bubbles, NO particles, NO text, NO numbers, NO labels, NO watermark.\n"
        f"- Fully opaque solid pixels for the entire character in every frame.\n"
    )
    return header + body + bans


def run_generation_job(job: dict[str, Any]) -> tuple[str, str, int, str]:
    pet, action, out_dir = job["pet"], job["action"], Path(job["out_dir"])
    if (out_dir / "generated.png").is_file():
        return (pet, action, 0, "skipped (exists)")
    cmd = [
        "python3", ROUTE_MEDIA, "image",
        "--prompt-file", str(job["prompt_file"]),
        "--reference", str(job["master"]),
    ]
    if job["anchor"]:
        cmd += ["--reference", str(job["anchor"])]
    cmd += ["--size", job["size"], "--out-dir", str(out_dir)]
    res = subprocess.run(cmd, capture_output=True, text=True)
    msg = (res.stdout.strip().splitlines() or [res.stderr.strip()])[-1]
    return (pet, action, res.returncode, msg)


def alpha_bbox(img: Image.Image, thresh: int = 16) -> tuple[int, int, int, int]:
    arr = np.array(img)
    ys, xs = np.where(arr[..., 3] > thresh)
    if len(xs) == 0:
        raise ValueError("empty frame")
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def place_uniform(img: Image.Image, scale: float, ax: float, by: float, cx: float = 96.0, ty: float = 186.0, y_shift: float = 0.0) -> Image.Image:
    w, h = img.size
    arr = np.array(img, dtype=np.float32)
    alpha = arr[..., 3:4] / 255.0
    arr[..., :3] *= alpha
    pm = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    resized = pm.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    rarr = np.array(resized, dtype=np.float32)
    ra = rarr[..., 3:4] / 255.0
    mask = ra[..., 0] > (4.0 / 255.0)
    rgb = np.zeros_like(rarr[..., :3])
    rgb[mask] = np.clip(rarr[..., :3][mask] / ra[mask], 0, 255)
    rarr[..., :3] = rgb
    rarr[~mask, 3] = 0
    clean = Image.fromarray(rarr.astype(np.uint8), "RGBA")
    canvas = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    canvas.alpha_composite(clean, (round(cx - ax * scale), round(ty - by * scale + y_shift)))
    return canvas


def empty_above(sheet: Image.Image) -> float:
    comp = Image.new("RGBA", (48, 52), (0, 0, 0, 0))
    for row in (6, 8):
        cell = sheet.crop((0, row * CELL_H, CELL_W, (row + 1) * CELL_H)).resize((48, 52), Image.LANCZOS)
        comp.alpha_composite(cell)
    arr = np.array(comp)
    ys, _ = np.where(arr[..., 3] > 100)
    return 0.0 if len(ys) == 0 else float(ys.min()) / 52.0


def process_and_pack(pet: str) -> dict[str, Any]:
    m = PET_META[pet]
    base = ROOT / "art/anim" / pet
    proc_qa: dict[str, str] = {}
    spill_warns: dict[str, list[str]] = {}

    for action, _, rows, cols, _, _ in ACTIONS:
        raw_png = base / "raw" / action / "generated.png"
        spill_dir = base / "proc" / f"{action}-spill"
        proc_dir = base / "proc" / action
        if not spill_dir.exists():
            r_sp = subprocess.run(
                ["python3", SHEET_QC, "spill", "--input", str(raw_png), "--rows", str(rows), "--cols", str(cols), "--output-dir", str(spill_dir)],
                capture_output=True, text=True,
            )
            if (spill_dir / "sheet-qc.json").is_file():
                sq = json.loads((spill_dir / "sheet-qc.json").read_text())
                if sq.get("warnings"):
                    spill_warns[action] = list(sq["warnings"])
        elif (spill_dir / "sheet-qc.json").is_file():
            sq = json.loads((spill_dir / "sheet-qc.json").read_text())
            if sq.get("warnings"):
                spill_warns[action] = list(sq["warnings"])

        if not (proc_dir / "pipeline-meta.json").is_file():
            r_pr = subprocess.run(
                [
                    "python3", GEN_SPRITE, "process",
                    "--input", str(raw_png), "--target", "asset", "--mode", "sheet",
                    "--rows", str(rows), "--cols", str(cols),
                    "--grid-rounding", "nearest", "--key-quality", "soft", "--key", m["key_name"],
                    "--despill-radius", "1", "--scale-strategy", "registered", "--cell-size", "256",
                    "--output-dir", str(proc_dir),
                ],
                capture_output=True, text=True,
            )
            if r_pr.returncode != 0:
                raise RuntimeError(f"process failed for {pet}/{action}: {r_pr.stdout} {r_pr.stderr}")
        pm = json.loads((proc_dir / "pipeline-meta.json").read_text())
        proc_qa[action] = str(pm.get("qa_status", pm.get("qc", {}).get("status", "ok")))

    # Uniformly match side & front heights so state switches never pop
    s_img = Image.open(base / "proc/running-right/sheet-1.png").convert("RGBA")
    sx0, sy0, sx1, sy1 = alpha_bbox(s_img)
    f_img = Image.open(base / "proc/front-idle/sheet-1.png").convert("RGBA")
    fx0, fy0, fx1, fy1 = alpha_bbox(f_img)

    # Fit comfortably inside 192x208 leaving headroom for jumps and speech bubbles
    max_w = 152.0
    side_scale = min(m["target_h"] / (sy1 - sy0), max_w / (sx1 - sx0))
    target_h = (sy1 - sy0) * side_scale
    front_scale = min(target_h / (fy1 - fy0), max_w / (fx1 - fx0))
    # Ensure both views share exact same height if front hit width cap
    if (fy1 - fy0) * front_scale < target_h:
        target_h = (fy1 - fy0) * front_scale
        side_scale = target_h / (sy1 - sy0)

    sheet = Image.new("RGBA", (SHEET_W, SHEET_H), (0, 0, 0, 0))
    for row_idx, (action, view, count, mirror) in enumerate(ROW_SPEC):
        frames = [Image.open(base / "proc" / action / f"sheet-{i}.png").convert("RGBA") for i in range(1, count + 1)]
        bx0, by0, bx1, by1 = alpha_bbox(frames[0])
        if action == "jumping":
            # Match jump's own rest frame height to target_h (un-anchored jump sheets draw larger)
            # and clamp vertical lift so no ear/horn/fin ever clips the top edge.
            j_scale = min(target_h / (by1 - by0), max_w / (bx1 - bx0))
            lifts = [0, -14, -26, -10, 0]
            for col, frm in enumerate(frames):
                fx0, fy0, fx1, fy1 = alpha_bbox(frm)
                placed_h = (fy1 - fy0) * j_scale
                base_y = 186.0 + lifts[col]
                top_y = base_y - (by1 - fy0) * j_scale
                # Use frame's own top relative to cell so stretched apex frames stay inside [4, 204]
                if top_y < 4.0:
                    base_y += 4.0 - top_y
                if base_y > CELL_H - 4.0:
                    base_y = CELL_H - 4.0
                placed = place_uniform(frm, j_scale, (fx0 + fx1) / 2.0, float(fy1), 96.0, min(CELL_H - 4.0, base_y - (by1 - fy1) * j_scale), 0.0)
                if mirror:
                    placed = placed.transpose(Image.FLIP_LEFT_RIGHT)
                sheet.alpha_composite(placed, (col * CELL_W, row_idx * CELL_H))
        else:
            scale = front_scale if view == "front" else side_scale
            for col, frm in enumerate(frames):
                placed = place_uniform(frm, scale, (bx0 + bx1) / 2.0, float(by1), 96.0, 186.0, 0.0)
                if mirror:
                    placed = placed.transpose(Image.FLIP_LEFT_RIGHT)
                sheet.alpha_composite(placed, (col * CELL_W, row_idx * CELL_H))

    sheets_dir = base / "sheets"
    sheets_dir.mkdir(parents=True, exist_ok=True)
    webp_path = sheets_dir / f"{pet}-hd-multiview-q85.webp"
    sheet.save(webp_path, "WEBP", quality=85, alpha_quality=100, method=6)

    pet_json = {
        "id": pet if m.get("license") == "MIT" else f"{pet}-hd",
        "displayName": m["display"] if m.get("license") == "MIT" else f"{m['display']} HD",
        "description": m.get("description", f"High-resolution multi-view {m['display']} desktop pet."),
        "spriteVersionNumber": 1,
        "spritesheetPath": "spritesheet.webp",
        "author": m["author"],
        "license": m["license"],
    }
    zip_path = sheets_dir / f"{pet}-hd-multiview.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("pet.json", json.dumps(pet_json, indent=2) + "\n")
        zf.write(webp_path, "spritesheet.webp")

    # Validate like tests/pet.test.ts
    arr = np.array(sheet)
    min_filled = 10**9
    for row_idx, (_, _, count, _) in enumerate(ROW_SPEC):
        for col in range(count):
            cell_a = arr[row_idx * CELL_H : (row_idx + 1) * CELL_H, col * CELL_W : (col + 1) * CELL_W, 3]
            min_filled = min(min_filled, int(np.sum(cell_a[::4, ::4] > 128)))

    ea = round(empty_above(sheet), 4)
    report = {
        "pet": pet,
        "webp": str(webp_path.relative_to(ROOT)),
        "zip": str(zip_path.relative_to(ROOT)),
        "bytes": webp_path.stat().st_size,
        "kb": round(webp_path.stat().st_size / 1024, 1),
        "zip_kb": round(zip_path.stat().st_size / 1024, 1),
        "size": list(sheet.size),
        "min_sampled_filled": min_filled,
        "empty_above": ea,
        "side_scale": round(side_scale, 4),
        "front_scale": round(front_scale, 4),
        "matched_height_px": round(target_h, 1),
        "proc_qa": proc_qa,
        "spill_warnings": spill_warns,
    }
    (sheets_dir / "multiview-pack-report.json").write_text(json.dumps(report, indent=2) + "\n")

    # Preview on split light/dark checkerboard
    row_labels = [
        "0 idle (F)", "1 run-R (S)", "2 run-L (S)", "3 wave (F)", "4 jump (S)",
        "5 fail (S)", "6 wait (F)", "7 work (S)", "8 revw (F)",
    ]
    tw, th, label_w, sq = 96, 104, 96, 12
    preview = Image.new("RGBA", (label_w + COLS * tw, ROWS * th), (28, 30, 34, 255))
    draw = ImageDraw.Draw(preview)
    for row_idx in range(ROWS):
        y0 = row_idx * th
        draw.text((8, y0 + th // 2 - 6), row_labels[row_idx], fill=(235, 238, 244, 255))
        for col in range(COLS):
            x0 = label_w + col * tw
            bg = Image.new("RGBA", (tw, th))
            px = bg.load()
            for y in range(th):
                for x in range(tw):
                    c = ((x // sq) + (y // sq)) % 2
                    px[x, y] = ((242, 244, 248, 255) if c == 0 else (216, 220, 228, 255)) if y < th // 2 else ((46, 50, 58, 255) if c == 0 else (30, 33, 40, 255))
            cell = sheet.crop((col * CELL_W, row_idx * CELL_H, (col + 1) * CELL_W, (row_idx + 1) * CELL_H)).resize((tw, th), Image.LANCZOS)
            bg.alpha_composite(cell)
            preview.alpha_composite(bg, (x0, y0))
    preview.convert("RGB").save(sheets_dir / f"{pet}-hd-multiview-preview.png")
    return report


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--pets", required=True)
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--pack-only", action="store_true")
    args = ap.parse_args()
    pets = [p.strip() for p in args.pets.split(",") if p.strip()]
    for p in pets:
        if p not in PET_META:
            raise SystemExit(f"unknown pet: {p}")

    if not args.pack_only:
        gen_jobs: list[dict[str, Any]] = []
        for pet in pets:
            m = PET_META[pet]
            base = ROOT / "art/anim" / pet
            (base / "prompts").mkdir(parents=True, exist_ok=True)
            (base / "templates").mkdir(parents=True, exist_ok=True)

            f_rgba = ROOT / f"art/master/{pet}-front/master_rgba.png"
            s_rgba = ROOT / f"art/master/{pet}/master_rgba.png"
            make_anchor(f_rgba, base / "templates/front-anchor-2x3.png", 2, 3, 512, 512, m["key_rgb"], 0.66, 0.56, 0.78)
            make_anchor(f_rgba, base / "templates/front-anchor-2x2.png", 2, 2, 512, 512, m["key_rgb"], 0.66, 0.56, 0.78)
            make_anchor(s_rgba, base / "templates/side-anchor-2x4.png", 2, 4, 448, 448, m["key_rgb"], 0.66, 0.56, 0.78)
            make_anchor(s_rgba, base / "templates/side-anchor-2x3.png", 2, 3, 512, 512, m["key_rgb"], 0.66, 0.56, 0.78)

            for action, view, rows, cols, size, use_anchor in ACTIONS:
                pfile = base / "prompts" / f"{action}.txt"
                pfile.write_text(build_prompt(pet, action, rows, cols, use_anchor), encoding="utf-8")
                anchor_file = None
                if use_anchor:
                    anchor_file = base / "templates" / f"{view}-anchor-{rows}x{cols}.png"
                master_png = ROOT / f"art/master/{pet}{'-front' if view == 'front' else ''}/master.png"
                gen_jobs.append({
                    "pet": pet, "action": action, "size": size,
                    "prompt_file": pfile, "master": master_png, "anchor": anchor_file,
                    "out_dir": base / "raw" / action,
                })

        print(f"Generating {len(gen_jobs)} sheets for {pets} with --jobs {args.jobs}...")
        failures = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.jobs) as ex:
            futs = [ex.submit(run_generation_job, j) for j in gen_jobs]
            for fut in concurrent.futures.as_completed(futs):
                pet, action, rc, msg = fut.result()
                status = "OK" if rc == 0 else "FAIL"
                print(f"  [{status}] {pet}/{action}: {msg}", flush=True)
                if rc != 0:
                    failures.append((pet, action, msg))

        if failures:
            print(f"ERROR: {len(failures)} generation failure(s): {failures}", file=sys.stderr)
            sys.exit(1)

    for pet in pets:
        print(f"Processing & packing {pet}...", flush=True)
        rep = process_and_pack(pet)
        print(json.dumps({
            "pet": pet, "kb": rep["kb"], "zip_kb": rep["zip_kb"],
            "min_filled": rep["min_sampled_filled"], "empty_above": rep["empty_above"],
            "h": rep["matched_height_px"], "spill_warns": list(rep["spill_warnings"].keys()),
        }), flush=True)


if __name__ == "__main__":
    main()
