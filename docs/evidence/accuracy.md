# Accuracy report

Measured 2026-11-21 (P46) with the cloud verifier harness (`tools/harness`) on the Sprint 2 quota project. Every call went through Firebase AI Logic with App Check, exactly as the app makes it. Raw results: `docs/evidence/runs/`.

## What the app ships

- **Cloud model:** `gemini-3.5-flash-lite`, cloud prompt v5, lowest thinking level (Remote Config `cloud_model_name`, `cloud_prompt_version`).
- **Visual cloud check:** fire and stove send the newest frame only; falls and custom rules send up to 5 frames.
- **Audio cloud check:** a 5 s, 16 kHz mono clip around the trigger: 2 s before and 3 s after it (since P55, 2026-11-22; it was 4 s before and 1 s after). The verdict comes about 2 s later than with the old window, at the same price.
- **On the device:** Gemini Nano checks the sampled camera frames first (on motion and a heartbeat; visual rules only, because Nano takes no audio). A smoke-alarm match also needs the beep pattern the device hears (T3/T4) before the app accepts it.

## Per rule

"Cloud alone" is the model's verdict. "App" is what the app decides: an audio clip that raises no trigger never reaches the cloud, and a cloud smoke-alarm match without the beep pattern is dropped. Precision / recall in %, pooled over every repeat (3 to 8 per clip). Cost is the real token count at Gemini Standard prices (checked 2026-11-21).

| rule | clips (pos / neg) | on-device (Nano) | cloud alone | app | $ per cloud call | p50 cloud |
|---|---|---|---|---|---|---|
| unattended fire | 7 / 11 | 67 / 67 † | 100 / 100 | 100 / 100 | $0.00054 | 1.1 s |
| fire, attended | 2 / 10 § | n too small † | n too small § | n too small § | $0.00055 | 1.2 s |
| stove left on | 5 / 10 | 63 / 100 | 100 / 100 | 100 / 100 | $0.00056 | 1.1 s |
| person fallen | 3 / 3 | 100 / 100 | 100 / 100 | 100 / 100 | $0.00120 (5 frames) | 1.3 s |
| smoke alarm ¶ | 4 / 24 | – (audio) | 59 / 83 | **100** / 83 | $0.00081 ‡ | 1.8 s |
| baby crying ¶ | 4 / 24 | – (audio) | 100 / 100 | 100 / 100 | ‡ | 1.8 s |
| glass breaking ¶ | 5 / 23 | – (audio) | 83 / 67 | 83 / 67 | ‡ | 1.8 s |
| call for help ¶ | 4 / 24 | – (audio) | 78 / 58 | 78 / 58 | ‡ | 1.8 s |

† Six fire clips (candles, a fireplace, one frame of a tree fire) failed to load while Nano ran and are not counted; on-device fire numbers rest on the rest.
‡ One audio call checks all four audio rules at once: $0.00081 per call in total.
¶ Audio rows: the shipped 2 s + 3 s window, run 2026-11-22 (P55), 3 repeats (`docs/evidence/runs/sweep-p55-audio-2026-11-22.json`). The section below compares the windows.
§ The cloud asks one fire question; whether a fire is attended comes from whether a person was seen in the room. So the cloud never scores attended-fire negatives on their own (2 positives, 0 negatives scored), and the on-device run has only 2 positives. Both are too few to report a percentage.

**Hybrid in practice:** Nano's false alarms on fire and stove (precision 63–67%) are dismissed whenever the cloud check answers: each on-device match is confirmed in the cloud, and the cloud check was 100/100 on these clips. If the cloud is unreachable or the daily cloud cap is reached, the app fails open and alerts on the device's verdict. A frame goes to the cloud only after a device match (or with cloud vision switched on), and audio only after a trigger.

### Audio: the old and the shipped window

Same model and prompt; app precision / recall in %. The old window (4 s before + 1 s after) held only about 1 s of the sound after the trigger.

| rule | old 4 s + 1 s (P46 report) | 2 s + 3 s (P46 sweep, 8 repeats) | 2 s + 3 s shipped (P55, 3 repeats) |
|---|---|---|---|
| smoke alarm | 100 / 75 | 100 / 97 | 100 / 83 |
| baby crying | 100 / 63 | 100 / 94 | 100 / 100 |
| glass breaking | 50 / 60 | 95 / 45 | 83 / 67 |
| call for help | 79 / 63 | 81 / 66 | 78 / 58 |

Glass false alarms fall from 18 in 6 repeats to 1 in 8 (P46) and 2 in 3 (P55, `children-playing` twice). Glass recall moves within run-to-run noise (45–67%; one clip is 20% of it). The price per call is unchanged ($0.00081).

## Known misses

Clips the app gets wrong in most repeats (final runs on master's clips, 3 repeats each):

- **Shipped window (2 s + 3 s, P55 run):**
  - Missed: the noisy T3 alarm (`smoke-alarm-t3-noisy`, the beep pattern is heard but the model calls it a microwave timer in 2 of 3), a bottle smash (`glass-break-3`), a shouted "help" (`help-shout-2`) and a wordless scream (`distress-scream`).
  - False glass-breaking alarm: children playing (2 of 3).
- **Old window (4 s + 1 s):**
  - Missed: one real smoke alarm (`smoke-alarm-real-2`), the cat-like baby cry (`baby-crying-2`), a quiet distant baby (`baby-crying-far`), a bottle smash (`glass-break-3`), a shouted "help" (`help-shout-2`) and a wordless scream (`distress-scream`).
  - False glass-breaking alarms: a door slam, children playing and TV dialogue.
- **2 s + 3 s window, P46 sweep:** no false alarms in most repeats, but four of the five glass clips were missed (`glass-break-1`, `-2`, `-3`, `-far`), and `help-shout-2` still was.
- **Custom audio rules (P53, P69):** with the shipped model and prompt, custom audio rules fire on sounds similar to the one they name. On P53's generated outdoor clips (2 repeats), `chainsaw-forest` is 60 / 92 and `frogs-calling` 51 / 96 (cloud-alone P / R): an engine, wind or a stream counts as a chainsaw, and crickets, ducks or birds as frogs. Custom visual rules are not affected (73-100% precision, P53).

## What was tried and not shipped

| change | result |
|---|---|
| 3 or 5 frames for fire and stove | No better than 1 frame, at up to twice the price |
| JPEG 384 px or 960 px (today 640 px) | Same price (Gemini bills images by a fixed token count); no accuracy gain |
| Thinking off or LOW (today MINIMAL) | Same price on flash-lite; no consistent accuracy change (the differences are within the run-to-run noise seen at temperature 0) |
| Audio 3 s instead of 5 s | Saves ~$0.00002 per call; baby-crying recall drops to 38% |
| Prompt v6 (name the sound's source first) | Worse than v5 on smoke and help |
| Example sounds before the clip | The model confuses them with the clip (help matched everything) |
| `gemini-3.8-flash` | 2.5× the price, ~5.5 s per call; better on help, much worse on glass |
| Cheap model first, `gemini-3.8-flash` when unsure | No gain: flash-lite is almost never unsure, and its mistakes are confident |
| Prompt v7: custom audio rules told that the place and similar sources are not evidence (P69) | No change on flash-lite (chainsaw 60 / 92, frogs 54 / 94); on `gemini-3.8-flash` chainsaw 84 / 84, frogs 59 / 90 |
| Prompt v8: describe the sounds without the custom rules, then match them in a text call (P69) | Removes the false alarms on `gemini-3.8-flash` (chainsaw 100 / 83, frogs 94 / 42) but misses most frog calls, which it names as birds, ducks or a cat; flash-lite cannot name the sounds (chainsaw recall 40%). Not shipped: it would need a second model and call per custom-audio event, for a recall too low to claim |

## How it was measured

- **Clips:** 59 labelled clips in `tools/harness/clips/manifest.json` (31 visual, 28 audio). Each clip lists the rules it should and should not match. The labels were written when each clip was added, and the generated clips' labels were checked by the owner (P45 review). They are CC0, public-domain or generated, and each is listed in `tools/harness/clips/LICENSES.md`. Hard negatives include candles, LED candles, a fireplace, steam, microwave beeps, a kettle whistle, music, TV dialogue, children playing and a cat.
- **Audio:** each clip is played into the app's own trigger engine after 4 s of room tone. The window around the first trigger (2 s before, 3 s after) is sent the way the hub records it.
- **Repeats:** the model is not fully repeatable even at temperature 0, so numbers are pooled over repeats.
- **Limits:** with 4–5 positive clips per audio rule, one clip is 20–25% of recall. Falls and attended fire have too few clips to support strong claims.
