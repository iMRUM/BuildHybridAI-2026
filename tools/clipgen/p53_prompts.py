#!/usr/bin/env python3
"""Writes the P53 prompts.json entries: custom rules beyond the home (field and science monitoring).

  python3 tools/clipgen/p53_prompts.py [--write]

Each rule has positive and negative scenes (hard lookalikes) and a list of modifiers (time of day, weather,
camera). A prompt is camera boilerplate + scene + modifier, so every entry is a distinct scene prompt. Modifiers
0-1 form round 1 (batches p53-still/-video/-audio, the 10/15 floor with margin); the rest form round 2 (batches
p53r2-*, extras the Pi generates until the cutoff). Labels are by construction: one custom rule id per entry,
true for a positive scene and false for a lookalike. Rule ids and detect texts: tools/harness/clips/custom-rules.json.
Every entry whose name starts with "p53-" is rewritten; all other entries are kept as they are.
"""
import argparse, hashlib, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPTS = HERE / "prompts.json"
ROUND1_MODS = 2
FRAMES = {"startSec": 1, "count": 4, "spacingMs": 1500}

CAM = {
    "still": "Realistic photo from a fixed outdoor monitoring camera, slightly wide angle, natural colours, plain "
             "unmarked objects only, no people unless described.",
    "video": "Fixed outdoor monitoring camera footage, static camera on a pole, no camera movement, realistic, "
             "plain unmarked objects only, no people unless described.",
    "audio": "Fixed outdoor monitoring camera with a microphone, static shot, no camera movement, realistic, no "
             "people.",
}
AUDIO_TAIL = "The sound is clear and realistic, recorded by the camera's own microphone; no music, no voices, no narration."

# rule id -> room, positive scenes, negative scenes (kind, scene), modifiers.
RULES = {
    "turtle-hatched": {
        "room": "Beach",
        "pos": [
            ("video", "Dozens of tiny dark sea-turtle hatchlings push up out of a sandy nest hollow and crawl towards the sea."),
            ("video", "A handful of sea-turtle hatchlings scramble out of a small crater in the sand beside a wooden nest marker stake."),
            ("still", "A sandy nest hollow with several tiny sea-turtle hatchlings emerging, heads and flippers out of the sand."),
            ("still", "Many tiny sea-turtle hatchlings crawling in a line across the sand away from a broken-open nest."),
            ("still", "Close view of a collapsed sandy nest with hatchlings climbing over each other to get out."),
            ("still", "Small sea-turtle hatchlings spread over the sand a few metres from a nest, heading to the waterline."),
            ("still", "A nest site ringed by a plain wire mesh cage with tiny hatchlings crawling out through the sand inside it."),
        ],
        "neg": [
            ("still", "An undisturbed smooth mound of sand over a sea-turtle nest beside a wooden marker stake, nothing moving."),
            ("still", "A sea-turtle nest ringed by a plain wire mesh cage, the sand inside flat and untouched."),
            ("video", "Small pale ghost crabs scurrying over the sand near a nest marker stake."),
            ("still", "One large adult sea turtle resting on the beach near the dunes."),
            ("still", "Flipper tracks in the sand leading up the beach, no animals visible."),
            ("still", "Dark seaweed clumps and small shells scattered on the sand near the dunes."),
            ("still", "Small dark pebbles and broken shell pieces in a shallow dip in the sand."),
            ("video", "Small shorebirds running along the wet sand at the waterline."),
            ("still", "Empty leathery eggshell fragments lying in an old dug-out nest hollow, no hatchlings anywhere."),
            ("still", "A plain beach towel and footprints in dry sand near the dunes, nobody around."),
        ],
        "mods": ["Moonlit night, grey monochrome night-vision look.", "Early morning light, soft and pale.",
                 "Dusk, warm low sunlight.", "Overcast day, flat light.", "Night, infrared look with slight grain.",
                 "Seen from further away, high angle.", "Light rain falling, wet sand.", "Windy day, blowing sand."],
    },
    "dangerous-waves": {
        "room": "Beach",
        "pos": [
            ("video", "Huge waves break heavily close to the shore, throwing white spray high into the air."),
            ("video", "Powerful surf surges far up the beach, reaching the foot of the dunes."),
            ("video", "A stormy sea with rows of tall breaking waves and thick whitewater covering the whole bay."),
            ("video", "Big waves crash over the end of a stone breakwater with spray flying over it."),
            ("still", "Tall breaking waves and churning whitewater filling the shoreline, foam blown up the beach."),
            ("still", "A massive wave curling and breaking just off the beach under a dark sky."),
            ("video", "Rough surf with strong backwash dragging water and foam back down a steep beach."),
        ],
        "neg": [
            ("video", "A calm flat sea with tiny ripples lapping gently on the sand."),
            ("video", "Small gentle waves of moderate size rolling in and breaking softly on the beach."),
            ("still", "A calm bay at low tide, wet sand shining, still water."),
            ("still", "Wet sand and a thin film of foam left after a small wave, the sea calm beyond."),
            ("video", "Moderate surf with knee-high waves and a little whitewater, nothing reaching the dunes."),
            ("still", "White foam lines on a calm sea, no waves breaking."),
            ("still", "Bright sunlight sparkling on a calm sea near the shore."),
            ("still", "Low white clouds over a calm sea on the horizon."),
            ("video", "A gentle swell lifting slowly under a wooden pier with no breaking waves."),
            ("still", "Smooth glassy water in a sheltered harbour beside a sandy beach."),
        ],
        "mods": ["Midday, clear sky.", "Grey overcast day.", "Evening, low golden light.", "Light rain and mist.",
                 "Seen from a high cliff-top camera.", "Seen from a low camera near the dunes.",
                 "Early morning haze.", "Windy day, clouds moving fast."],
    },
    "wildfire-smoke": {
        "room": "Hillside",
        "pos": [
            ("video", "A column of grey-brown smoke rises from the trees on a distant forested hillside and drifts sideways."),
            ("video", "Thick white and brown smoke billows up from a burning patch of dry brush on a slope."),
            ("still", "A tall plume of wildfire smoke rising behind a ridge of pine forest."),
            ("still", "Several thin smoke columns rising from a dry grassy hillside, with a faint orange glow at the base."),
            ("still", "A dark smoke cloud spreading over a forested valley from a fire on the far slope."),
            ("video", "Smoke rising steadily from the treeline on a hill, thickening as it climbs."),
            ("still", "A brown smoke plume leaning in the wind above a dry scrub-covered mountainside."),
        ],
        "neg": [
            ("still", "Morning fog lying in the valley between forested hills."),
            ("video", "Low white clouds drifting slowly across the tops of forested hills."),
            ("still", "A dusty dirt road on a dry hillside with dust hanging in the air behind a passing tractor."),
            ("still", "A warm orange sunset haze over a range of hills."),
            ("video", "Mist rising gently from a wet forest after rain."),
            ("still", "A clear view of a green forested hillside under a blue sky."),
            ("still", "White cumulus clouds piled up behind a mountain ridge."),
            ("video", "Steam rising from a hot spring pool at the foot of a hill."),
            ("still", "Pollen haze making a forested ridge look pale and hazy on a sunny day."),
            ("still", "Rain falling in grey sheets over distant forested hills."),
        ],
        "mods": ["Midday, bright.", "Late afternoon light.", "Seen from far away across a valley.",
                 "Seen from a closer camera on a facing slope.", "Hazy summer day.", "Evening, dimming light.",
                 "Early morning, low sun.", "Overcast sky."],
    },
    "animal-in-field": {
        "room": "Crop field",
        "pos": [
            ("video", "A deer walks slowly through a field of young green wheat, stopping to graze."),
            ("video", "A wild boar roots through rows of maize at the edge of a field."),
            ("still", "Two deer standing in the middle of a field of tall green crops."),
            ("still", "A wild boar with its snout in the soil between rows of young plants."),
            ("video", "A small group of deer cross a ploughed field with seedlings, heading to the woods."),
            ("still", "A large deer partly hidden in a field of ripe golden wheat, head raised."),
            ("still", "A wild boar and two young boar walking along a row of crops."),
        ],
        "neg": [
            ("still", "An empty field of young green wheat with no animals."),
            ("still", "A plain scarecrow made of sticks and old clothes standing in a crop field."),
            ("still", "Round hay bales lying in a harvested field."),
            ("video", "Wheat in a field swaying in the wind, no animals."),
            ("still", "A brown tree stump and a pile of stones at the edge of a crop field."),
            ("video", "Crows pecking at the soil in a freshly sown field."),
            ("still", "A small rabbit sitting at the edge of a crop field."),
            ("still", "A tractor parked at the edge of a field of maize, nobody around."),
            ("still", "A dark bush and its shadow at the corner of a crop field."),
            ("video", "A pheasant walking along the edge of a wheat field."),
        ],
        "mods": ["Dawn, misty light.", "Midday sun.", "Dusk, low light.", "Night, infrared trail-camera look.",
                 "Overcast day.", "Seen from far away across the field.", "Light rain.", "Late summer evening."],
    },
    "flooding": {
        "room": "River road",
        "pos": [
            ("video", "Brown floodwater flows across a country road, covering it completely between the fences."),
            ("video", "A swollen river overflows its banks and spreads into the fields beside it."),
            ("still", "A town street under knee-deep brown floodwater, parked cars standing in the water."),
            ("still", "A river spilling over its banks around the trees on the shore, water spreading into a meadow."),
            ("video", "Fast brown water pouring over a low bridge across a river."),
            ("still", "A flooded underpass full of brown water up to the walls."),
            ("still", "Fields and a farm track under a sheet of muddy floodwater with fence posts sticking out."),
        ],
        "neg": [
            ("still", "A wet asphalt road shining after rain, no standing water."),
            ("still", "A few shallow puddles on a country road."),
            ("video", "A full, fast river running high but inside its banks under a bridge."),
            ("still", "A calm river well inside its grassy banks."),
            ("video", "Rain falling on a road with water running in the gutter only."),
            ("still", "A pond in a field, its edges neat and grassy."),
            ("still", "A road with a long dark shadow lying across it on a sunny day."),
            ("still", "A drainage ditch beside a road, half full of water."),
            ("video", "A small stream flowing under a road through a culvert, the road dry."),
            ("still", "A wet sandy riverbank after the water has gone down, mud and debris left behind."),
        ],
        "mods": ["Grey rainy day.", "After the rain, bright sky.", "Evening, street lights on.",
                 "Seen from a high pole camera.", "Seen from a low camera at the roadside.", "Early morning mist.",
                 "Overcast, flat light.", "Night, infrared look."],
    },
    "plants-wilting": {
        "room": "Greenhouse",
        "pos": [
            ("still", "A greenhouse bench of tomato plants with limp, drooping leaves and bent stems."),
            ("still", "Rows of potted seedlings collapsed over the edges of their pots, leaves hanging down."),
            ("still", "Cucumber plants in a greenhouse with soft, sagging leaves curling downwards."),
            ("still", "Pepper plants in pots on a greenhouse bench, leaves wilted and hanging, dry soil."),
            ("still", "Lettuce plants in a hydroponic tray, leaves floppy and drooping over the sides."),
            ("still", "A row of young bean plants bent over, their leaves limp and folded."),
            ("still", "Basil plants in pots with drooping, soft leaves on a sunny greenhouse bench."),
        ],
        "neg": [
            ("still", "Healthy upright tomato plants with firm green leaves on a greenhouse bench."),
            ("still", "Rows of healthy seedlings standing straight in their pots."),
            ("still", "Healthy cucumber plants climbing strings, leaves wide and firm."),
            ("still", "Healthy plants on a greenhouse bench in deep shade, leaves upright."),
            ("still", "A weeping fig plant whose branches naturally hang down, leaves glossy and firm."),
            ("still", "Spider plants in hanging pots with long arching leaves, healthy and green."),
            ("still", "Healthy lettuce in a hydroponic tray, crisp upright leaves."),
            ("still", "Healthy pepper plants with firm leaves and green fruit, moist soil."),
            ("still", "A bench of upright succulents and cacti in a greenhouse."),
            ("still", "Healthy basil plants with firm upright leaves beside a watering can."),
        ],
        "mods": ["Bright midday sun through the glass.", "Soft morning light.", "Evening, warm light.",
                 "Seen from a ceiling camera looking down the bench.", "Close camera at bench height.",
                 "Overcast, diffuse light.", "Grow lights on, pinkish light.", "Seen from the end of a long greenhouse."],
    },
    "chainsaw-forest": {
        "room": "Forest",
        "pos": [
            ("audio", "A quiet pine forest. A chainsaw starts nearby and runs, revving up and down while cutting wood."),
            ("audio", "A dense forest. A chainsaw buzzes loudly and steadily, cutting through a log."),
            ("audio", "A forest clearing. A distant chainsaw whines on and off, faint but clear."),
            ("audio", "A rainforest with birds. A chainsaw roars into life and cuts, drowning out the birds."),
            ("audio", "A forest in light wind. A chainsaw idles, then revs hard as it cuts a branch."),
            ("audio", "A forest at dusk. Two short bursts of chainsaw cutting, with pauses between."),
            ("audio", "A forest valley. A chainsaw cuts in the distance, its sound echoing between the trees."),
        ],
        "neg": [
            ("audio", "A forest with strong wind rushing through the tree tops and branches creaking."),
            ("audio", "A forest in steady rain, raindrops pattering on leaves."),
            ("audio", "A forest road. A small motorbike passes by in the distance and fades away."),
            ("audio", "A forest in the morning with many birds singing."),
            ("audio", "A forest. A woodpecker drums on a tree trunk now and then."),
            ("audio", "A forest stream babbling over stones."),
            ("audio", "A forest edge. A light aircraft drones overhead far away."),
            ("audio", "A forest in summer with loud cicadas buzzing in the trees."),
            ("audio", "A forest. A person chops wood with an axe, single sharp knocks."),
            ("audio", "A forest near a farm. A tractor engine rumbles steadily in the distance."),
        ],
        "mods": ["Daytime.", "Early morning.", "Evening.", "Light breeze.", "Seen from a camera high on a tree.",
                 "Seen from a camera at ground level.", "Damp misty day.", "Hot dry afternoon."],
    },
    "frogs-calling": {
        "room": "Wetland",
        "pos": [
            ("audio", "A pond at night. Many frogs croak loudly together in a steady chorus."),
            ("audio", "A marsh. Tree frogs give high repeated chirping calls from the reeds."),
            ("audio", "A pond edge. A single large frog gives deep, slow croaks."),
            ("audio", "A rainforest stream at night. Frogs call with short clicking and peeping calls."),
            ("audio", "A wetland after rain. A frog chorus rises and falls in waves."),
            ("audio", "A garden pond. A few frogs croak on and off, with quiet gaps."),
            ("audio", "A rice paddy at dusk. Loud, rhythmic frog calls fill the air."),
        ],
        "neg": [
            ("audio", "A meadow at night with crickets chirping steadily."),
            ("audio", "A pond in the morning with birds singing in the reeds."),
            ("audio", "A wetland in rain, raindrops falling on leaves and water."),
            ("audio", "A pond. Ducks quack and splash in the water."),
            ("audio", "A marsh with wind blowing through tall reeds."),
            ("audio", "A stream running over rocks, water burbling."),
            ("audio", "A wetland at dusk with mosquitoes whining close by."),
            ("audio", "A pond at night with an owl hooting from the trees."),
            ("audio", "A summer marsh with grasshoppers buzzing in the grass."),
            ("audio", "A lake shore with small waves lapping and a distant dog barking."),
        ],
        "mods": ["Night.", "Dusk.", "Warm humid evening.", "Light breeze.", "Close to the water.",
                 "Further back from the water.", "After rain.", "Late night, very quiet otherwise."],
    },
}


def seed(name: str) -> int:
    return int(hashlib.sha256(name.encode()).hexdigest(), 16) % 2_000_000_000


def entry(rule: str, cfg: dict, positive: bool, i: int, kind: str, scene: str, m: int) -> dict:
    name = f"p53-{rule}-{'p' if positive else 'n'}{i}-{m}"
    mods = all_mods(cfg)
    rnd = "p53" if m < ROUND1_MODS else "p53r2" if m < len(cfg["mods"]) else "p53r3"
    prompt = f"{CAM[kind]} {scene} {mods[m]}" + (f" {AUDIO_TAIL}" if kind == "audio" else "")
    e = {"name": name, "kind": kind, "batch": f"{rnd}-{kind}", "seed": seed(name), "room": cfg["room"],
         "prompt": prompt, "labels": {rule: positive}}
    if kind == "video":
        e["frames"] = dict(FRAMES)
    return e


# Round 3 (owner, 2026-11-21: keep the Pi generating until the cutoff): more variations of every scene, batches
# p53r3-*. Visual: camera, distance, season, weather, light and image quality. Audio: distance and conditions.
R3_VISUAL = ["Seen from slightly to the left.", "Seen from slightly to the right.", "Very wide view, the scene small in frame.",
             "Closer view, the scene filling the frame.", "Spring, fresh green surroundings.", "Autumn colours.",
             "Winter, cold pale light.", "Humid day with light haze.", "A few water droplets on the camera lens.",
             "Slightly blurry, low-cost camera image.", "Harsh noon shadows.", "Blue hour just after sunset."]
R3_AUDIO = ["Heard from far away, faint.", "Heard from very close, loud.", "Gusty wind now and then.", "Light drizzle in the background.",
            "Early dawn.", "Late night.", "Cold still air.", "Hot afternoon.", "Low-quality microphone with slight hiss.",
            "Leaves rustling nearby.", "Sound partly muffled by vegetation.", "Echo from nearby trees."]


def all_mods(cfg: dict) -> list:
    audio = all(k == "audio" for k, _ in cfg["pos"] + cfg["neg"])
    return cfg["mods"] + (R3_AUDIO if audio else R3_VISUAL)


def build_entries() -> list:
    out = []
    for rule, cfg in RULES.items():
        for m in range(len(all_mods(cfg))):
            for positive, scenes in ((True, cfg["pos"]), (False, cfg["neg"])):
                for i, (kind, scene) in enumerate(scenes):
                    out.append(entry(rule, cfg, positive, i, kind, scene, m))
    return out


def merge(existing: list) -> list:
    return [c for c in existing if not c["name"].startswith("p53-")] + build_entries()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    spec = json.loads(PROMPTS.read_text())
    spec["clips"] = merge(spec["clips"])
    from collections import Counter
    print(dict(Counter(c["batch"] for c in spec["clips"] if c["name"].startswith("p53-"))))
    if a.write:
        PROMPTS.write_text(json.dumps(spec, indent=2, ensure_ascii=False) + "\n")
        print(f"wrote {PROMPTS}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
