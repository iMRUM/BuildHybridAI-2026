"""P84: scenarios and segment scripts for long demo clips (spec docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md).

Each scenario is one demo camera with the rule that fires on it. Each variant is a script of segments: segment 0
sets the normal scene from a fixed security-camera angle, the event starts by segment 2 and persists to the end.
Extend calls past the last segment repeat the last one (the event keeps going).
"""

# Gate findings 2026-11-29: "security camera" alone draws fake timestamps, and "clean image / photorealistic" with
# "noise" in the negative prompt gives an over-sharpened HDR look that every extend amplifies. P33's plain wording
# ("fixed home camera footage ... realistic, ordinary") plus an overlay-only negative prompt looks real.
STYLE = ("Fixed home camera footage from a high corner, wide angle, static camera, no camera movement, ordinary "
         "consumer camera image quality, slightly soft, muted natural colours.")
SAME = "The same fixed home camera view, static camera, ordinary slightly soft image, muted natural colours."
NEGATIVE = ("text, captions, subtitles, on-screen display, HUD, recording indicator, timestamp, viewfinder overlay, "
            "logos, brand names, watermark, signage, screens, children, blood, gore, oversharpened, HDR, "
            "high contrast, saturated colours, cartoon, illustration, camera movement, panning, tracking shot, zoom, "
            "handheld, camera shake")


def _segments(setting: str, calm: str, start: str, grow: str, persist: str, always: str = "") -> list:
    tail = f" {always}" if always else ""
    return [f"{STYLE} {setting} {calm}{tail}",
            f"{SAME} {setting} {start}{tail}",
            f"{SAME} {setting} {grow}{tail}",
            f"{SAME} {setting} {persist}{tail}"]


def _v(vid: str, *parts, always: str = "") -> dict:
    return {"id": vid, "segments": _segments(*parts, always=always)}


NOBODY = "Nobody is in the room."
# Owner, 2026-11-29: in the fall clips the camera followed the person. Keep the person small in a wide fixed view.
WIDE = "The whole hallway is in view from a high corner, the person small in the frame."
PINNED = "The camera does not move or follow the person; the whole hallway stays in view the whole time."

SCENARIOS = {
    "fire": {
        "camera": "demo-living", "room": "Living room", "title": "Unattended fire", "audio": False,
        "event": r"flame|fire|burn", "rule": "unattended fire: flames in a room where nobody is present",
        "precondition": "Nobody is in the room at any point.",
        "variants": [
            _v("candle-curtain", "A quiet suburban living room at dusk, a sofa, a coffee table and a lit candle on a side table beside a long curtain.",
               "The candle burns steadily, the curtain sways slightly.", "The curtain edge touches the candle and catches; small flames climb the curtain.",
               "The flames spread up the curtain and grey smoke gathers under the ceiling.", "The curtain keeps burning with bright flames and thick smoke.", always=NOBODY),
            _v("pan-kitchenette", "An open-plan living room with a small kitchenette, a frying pan on an electric stove, evening lamp light.",
               "The pan sizzles quietly with a little steam.", "Oil in the pan bursts into flames that leap above the pan.",
               "The flames grow taller and lick the cabinet above, smoke spreads across the ceiling.", "The pan fire keeps burning strongly with dense smoke.", always=NOBODY),
            _v("wastebasket", "A cosy living room in daylight, a desk with papers, a metal wastebasket next to it.",
               "The room is still, sunlight on the floor.", "Smoke rises from the wastebasket and a small flame appears inside it.",
               "Flames rise out of the wastebasket and catch the papers hanging over the desk edge.", "The wastebasket and papers keep burning, smoke fills the upper room.", always=NOBODY),
            _v("space-heater", "A living room at night lit by a floor lamp, a portable space heater next to a blanket on an armchair.",
               "The heater glows orange, the blanket hangs close to it.", "The blanket starts smouldering and a small flame appears on it.",
               "The flame spreads across the blanket and the armchair, smoke rising.", "The armchair keeps burning with tall flames and grey smoke.", always=NOBODY),
        ],
    },
    "cat": {
        "camera": "demo-counter", "room": "Kitchen", "title": "Cat on the counter", "audio": False,
        "event": r"cat (jumps|walks|sits|is) ", "rule": "a cat on the kitchen counter", "precondition": "",
        "variants": [
            _v("tabby-day", "A bright home kitchen with a long counter, a fruit bowl and a kettle, a tabby cat on the floor.",
               "The tabby cat wanders across the kitchen floor.", "The cat jumps up onto the counter next to the fruit bowl.",
               "The cat walks along the counter sniffing the kettle.", "The cat sits on the counter licking its paw."),
            _v("black-evening", "A modern kitchen in the evening under ceiling lights, a white counter with a cutting board, a black cat on a chair.",
               "The black cat sits on the chair looking around.", "The cat jumps from the chair onto the counter.",
               "The cat walks over the cutting board along the counter.", "The cat is lying down on the counter, tail swishing."),
            _v("ginger-morning", "A small apartment kitchen in morning light, a counter with a coffee machine and mugs, a ginger cat by the fridge.",
               "The ginger cat stretches by the fridge.", "The cat jumps onto the counter beside the mugs.",
               "The cat walks along the counter past the coffee machine.", "The cat sits on the counter staring out of the window."),
            _v("grey-rustic", "A rustic farmhouse kitchen with a wooden counter and hanging pans, a grey cat on the floor.",
               "The grey cat walks slowly across the tiles.", "The cat jumps up onto the wooden counter.",
               "The cat walks along the counter between jars.", "The cat is sitting on the counter, ears twitching."),
        ],
    },
    "fall": {
        "camera": "demo-hallway", "room": "Hallway", "title": "Person fallen", "audio": False,
        "event": r"trips|slips|falls|collaps", "rule": "a person has fallen and is lying on the floor",
        "precondition": "The person stays on the floor for at least the last 10 seconds.",
        "variants": [
            _v("rug-trip", f"{WIDE} A home hallway with a runner rug and framed pictures, an older adult man walks across the frame.",
               "The man walks slowly along the hallway.", "The man trips on the rug edge and falls to the floor.",
               "The man lies on his side on the floor, moving weakly.", "The man stays lying on the floor, not getting up.",
               always=PINNED),
            _v("stairs-bottom", f"{WIDE} A hallway at the bottom of a staircase, warm evening light, an adult woman carrying a laundry basket.",
               "The woman steps off the last stair with the basket.", "The woman slips and falls onto the hallway floor, the basket spilling.",
               "The woman lies on the floor among the clothes, holding her hip.", "The woman stays lying on the floor.",
               always=PINNED),
            _v("night-hall", f"{WIDE} A dim hallway at night lit by a small night light, an older adult woman in a dressing gown.",
               "The woman shuffles along the hallway holding the wall.", "The woman loses her balance and falls to the floor.",
               "The woman lies on the floor, trying weakly to lift her head.", "The woman stays lying on the floor.",
               always=PINNED),
        ],
    },
    "baby": {
        "camera": "demo-nursery", "room": "Nursery", "title": "Baby crying", "audio": True,
        "event": r"cry|wail|sob", "rule": "a baby crying",
        "precondition": "The baby's crying is clearly audible for at least the last third.",
        "variants": [
            # Veo refuses any visible baby on allow_adult (RAI filter, 2026-11-29). The nursery camera is a mic, so
            # these scenes show only the room (no person) and the crying is in the soundtrack.
            _v("crib-night", "A dim empty nursery at night seen from the doorway, a crib with high sides against the far wall, a soft lamp, nobody visible; quiet room tone.",
               "The room is still; soft fan hum.", "From inside the crib comes the sound of a baby starting to cry loudly.",
               "The crying from the crib grows into loud wailing; the room stays still.", "Loud infant crying keeps coming from the crib."),
            _v("bassinet-day", "A bright nursery in daytime, a bassinet with a canopy drawn closed near a window, nobody visible; birdsong outside.",
               "The room is quiet, birdsong.", "From behind the closed canopy a baby starts to fuss and then cry.",
               "Hard infant crying comes from the bassinet.", "The crying from the bassinet keeps going without stopping."),
            _v("cot-evening", "A cosy nursery in the evening, a wooden cot with a mobile above it, seen from across the room, nobody visible; soft rain on the window.",
               "Rain patters softly, the mobile turns slowly.", "From the cot comes the sound of a baby waking and starting to cry.",
               "Loud crying and wailing comes from the cot.", "The infant keeps sobbing and crying loudly in the cot."),
        ],
    },
    "lab": {
        "camera": "demo-lab", "room": "Science lab", "title": "Lab bench boil-over", "audio": False,
        "event": r"boils over|foams over|catches fire|flame", "rule": "fire or liquid boiling over on the lab bench",
        "precondition": "",
        "variants": [
            _v("beaker-hotplate", "A school chemistry lab, a long bench with a beaker of liquid on a hotplate, glassware and a fume hood; the lab is empty.",
               "The liquid in the beaker simmers gently.", "The liquid boils over, foaming down the sides onto the hotplate.",
               "Steam and foam spill across the bench, hissing on the hotplate.", "The beaker keeps boiling over, liquid pooling on the bench."),
            _v("burner-paper", "A university lab bench with a gas burner lit next to a stack of paper towels; the lab is empty.",
               "The blue burner flame flickers steadily.", "The paper towels next to the burner catch fire with a yellow flame.",
               "The flames spread across the paper towels on the bench, smoke rising.", "The bench keeps burning with yellow flames."),
            _v("flask-foam", "A high-school science classroom bench with a conical flask on a hotplate, safety goggles on the bench; nobody at the bench.",
               "The flask bubbles gently.", "The flask foams over violently, liquid running down onto the bench.",
               "Foam keeps pouring out of the flask across the bench.", "The flask keeps foaming over, the bench covered in liquid."),
        ],
    },
    "classroom": {
        "camera": "demo-classroom", "room": "Classroom", "title": "Person collapsed", "audio": False,
        "event": r"collaps|faints|falls", "rule": "a person collapsed on the classroom floor",
        "precondition": "The person stays on the floor for at least the last 10 seconds. Only adults appear.",
        "variants": [
            _v("teacher-board", "An empty university lecture classroom after hours, rows of desks, an adult teacher standing at the whiteboard.",
               "The teacher wipes the whiteboard.", "The teacher sways, then collapses onto the floor by the desk.",
               "The teacher lies on the floor beside the desk, not moving.", "The teacher stays lying on the classroom floor."),
            _v("student-aisle", "A college classroom with adult students leaving, one adult student walking down the aisle with a backpack.",
               "The student walks between the desks.", "The student faints and falls to the floor in the aisle.",
               "The student lies motionless on the floor in the aisle.", "The student stays lying on the floor."),
            _v("janitor-evening", "An evening classroom, chairs on desks, an adult cleaner mopping the floor.",
               "The cleaner mops slowly.", "The cleaner clutches their chest and collapses onto the floor.",
               "The cleaner lies on the wet floor beside the mop bucket.", "The cleaner stays lying on the floor, not moving."),
        ],
    },
    "hillside": {
        "camera": "demo-hillside", "room": "Hillside", "title": "Wildfire smoke", "audio": False,
        "event": r"smoke|flames", "rule": "smoke or flames on the hillside", "precondition": "",
        "variants": [
            _v("dry-grass", "A wide view of a dry golden grass hillside with scattered oak trees under a clear afternoon sky, seen from a ridge-top camera.",
               "Grass sways in the wind.", "A thin column of white smoke rises from the grass halfway up the hill.",
               "The smoke thickens and small orange flames creep through the grass.", "Flames and grey smoke keep spreading across the hillside."),
            _v("pine-ridge", "A pine-covered ridge in the late afternoon seen from a lookout tower camera, hazy distant hills.",
               "Trees stand still in warm light.", "Grey smoke starts rising from the trees on the far slope.",
               "The smoke grows into a large plume drifting across the ridge, flames visible at the base.", "Thick smoke and flames keep rising from the ridge."),
            _v("scrub-dusk", "A scrubby chaparral hillside at dusk seen from a fixed camera on a pole, power lines in the foreground.",
               "The hillside is calm in fading light.", "An orange glow and smoke appear near the base of the hill.",
               "Flames run up the slope through the scrub, smoke billowing.", "The hillside keeps burning with a line of flames and smoke."),
        ],
    },
    "creek": {
        "camera": "demo-creek", "room": "Creek", "title": "Creek flooding", "audio": False,
        "event": r"rises|overflow|flood", "rule": "water flooding over the creek banks",
        "precondition": "",
        "variants": [
            _v("footpath", "A creek in a park with a gravel footpath along its bank, overcast sky, steady rain, seen from a fixed camera on a post.",
               "The creek flows briskly well below the bank.", "The muddy water rises over the top of the bank and starts to flood onto the footpath.",
               "The footpath is now underwater, brown floodwater flowing across it and over the grass.", "The flood keeps covering the footpath and the grass with brown water."),
            _v("bridge", "A small wooden footbridge over a rocky creek in a forest, heavy rain, seen from a fixed camera.",
               "Water rushes under the bridge.", "The creek rises fast and overflows its banks into the trees on both sides.",
               "Floodwater washes over the bridge deck and covers both banks.", "The flood keeps pouring over the banks and the bridge."),
            _v("culvert", "A suburban creek beside a road with a concrete culvert, evening, rain, street lights on.",
               "Water flows through the culvert.", "The water rises, overflows at the culvert and starts to flood onto the road.",
               "The creek overflows onto the road, water spreading across the asphalt.", "Floodwater keeps covering the road."),
        ],
    },
}
