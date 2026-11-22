"""Writes tools/livecap/streams.json (P70). Edit the table below, then run: python3 tools/livecap/make_streams.py"""
import json
from pathlib import Path


def yt(id, vid, rules, room, channel, audio=False, people=False):
    url = f"https://www.youtube.com/watch?v={vid}"
    return {"id": id, "url": url, "room": room, "rules": rules, "audio": audio, "people": people,
            "license": {"kind": "scored-only", "source": url, "attribution": channel,
                        "checked": "YouTube live stream by a third party; no free license stated (2026-11-22)"}}


STREAMS = [
    yt("eagle-winterpark", "ADIMaoywNuw", ["bird-on-nest", "night-scene"], "Eagle nest", "Winter Park Eagle Cam"),
    yt("eagle-bigbear", "B4-L2nfGcuE", ["bird-on-nest", "snow-or-rain", "night-scene"], "Eagle nest", "Friends of Big Bear Valley"),
    yt("eagle-nefl", "UANvTm4J18M", ["bird-on-nest", "night-scene"], "Eagle nest", "American Eagle Foundation"),
    yt("waterhole-okaukuejo", "AeMUdOPFcXI", ["animal-at-waterhole", "night-scene"], "Waterhole", "NamibiaCam", audio=True),
    yt("waterhole-tembe", "gdrNUUf-cQw", ["animal-at-waterhole", "night-scene"], "Waterhole", "Africam", audio=True),
    yt("waterhole-lentorre", "bEmFpjwMOvs", ["animal-at-waterhole", "night-scene"], "Waterhole", "Africam", audio=True),
    yt("bees-turin", "L1UUq8bKvRQ", ["bees-at-hive", "night-scene"], "Beehive", "Turin Family Farm"),
    yt("bees-pachamama", "vTsNc6s8fXE", ["bees-at-hive", "night-scene"], "Beehive", "Pachamama Valley Farm"),
    yt("bees-sams", "wChKS0iPlrw", ["bees-at-hive", "night-scene"], "Beehive", "Sam's Bee Cam"),
    yt("beach-lanzarote", "EUkmKa47U7I", ["people-on-beach", "night-scene"], "Beach", "LanzaroteWebcam", people=True),
    yt("beach-jacksonville", "bZ4uxyLqV-E", ["people-on-beach", "night-scene"], "Beach", "911 Surf Report", people=True),
    yt("harbor-friday", "pr2p_uvmXh8", ["boat-in-view", "night-scene"], "Harbour", "Port of Friday Harbor"),
    yt("harbor-duluth", "HPS48TMmNag", ["boat-in-view", "snow-or-rain", "night-scene"], "Harbour", "Duluth Harbor Cam"),
    yt("harbor-oxnard", "Xo2WydpQ1Mk", ["boat-in-view", "night-scene"], "Harbour", "Salt + Noelle"),
    yt("feeder-cornell", "x10vL6_47Dw", ["bird-at-feeder", "birdsong"], "Bird feeder", "Cornell Lab Bird Cams", audio=True),
    yt("feeder-gettysburg", "y9t1g8Ike6g", ["bird-at-feeder", "birdsong", "night-scene"], "Bird feeder", "Gettysburg LiveCam", audio=True),
    yt("feeder-ohio", "QDeHSA9wsPA", ["bird-at-feeder", "birdsong"], "Bird feeder", "Bird Watching HQ", audio=True),
    yt("bear-katmai", "wkVLYfU-Kew", ["bear-in-river", "night-scene"], "River", "explore.org"),
    yt("snow-palisades", "8HOmVCLZszY", ["snow-or-rain", "night-scene"], "Mountain", "Ozolio"),
    yt("snow-levi", "LwihxyJ4V20", ["snow-or-rain", "night-scene"], "Mountain", "Levi Ski Resort"),
    {"id": "volcano-kilauea-usgs", "url": "https://www.youtube.com/watch?v=HggWKlZv9yk", "room": "Volcano crater",
     "rules": ["night-scene"], "audio": False, "people": False,
     "license": {"kind": "public-domain",
                 "source": "https://www.youtube.com/watch?v=HggWKlZv9yk (USGS Hawaiian Volcano Observatory V1cam, USGS channel)",
                 "attribution": "U.S. Geological Survey",
                 "checked": "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits: USGS-produced media are public domain (2026-11-22)"}},
]

if __name__ == "__main__":
    out = Path(__file__).with_name("streams.json")
    out.write_text(json.dumps({"streams": STREAMS}, indent=1) + "\n")
    print(f"{len(STREAMS)} streams -> {out}")
