# Accuracy report

Measured 2026-11-21 (P46) with the cloud verifier harness (`tools/harness`) on the Sprint 2 quota project. Every call went through Firebase AI Logic with App Check, exactly as the app makes it. Raw results: `docs/evidence/runs/`.

## What the app ships

- **Cloud model:** `gemini-3.5-flash-lite`, cloud prompt v5, lowest thinking level (Remote Config `cloud_model_name`, `cloud_prompt_version`).
- **Visual cloud check:** fire and stove send the newest frame only; falls and custom rules send up to 5 frames.
- **Audio cloud check:** a 5 s, 16 kHz mono clip around the trigger: 4 s before and 1 s after today. A follow-up item moves it to 2 s before and 3 s after (P47 owns the trigger code).
- **On the device:** Gemini Nano checks the sampled camera frames first (on motion and a heartbeat) (visual rules only, because Nano takes no audio). A smoke-alarm match also needs the beep pattern the device hears (T3/T4) before the app accepts it.

## Per rule

"Cloud alone" is the model's verdict. "App" is what the app decides: an audio clip that raises no trigger never reaches the cloud, and a cloud smoke-alarm match without the beep pattern is dropped. Precision / recall in %, pooled over every repeat (3 to 8 per clip). Cost is the real token count at Gemini Standard prices (checked 2026-11-21).

| rule | clips (pos / neg) | on-device (Nano) | cloud alone | app | $ per cloud call | p50 cloud |
|---|---|---|---|---|---|---|
| unattended fire | 7 / 11 | 67 / 67 † | 100 / 100 | 100 / 100 | $0.00054 | 1.1 s |
| fire, attended | 2 / 0 | 67 / 100 † | 100 / 100 | 100 / 100 | $0.00055 | 1.2 s |
| stove left on | 5 / 10 | 63 / 100 | 100 / 100 | 100 / 100 | $0.00056 | 1.1 s |
| person fallen | 3 / 3 | 100 / 100 | 100 / 100 | 100 / 100 | $0.00120 (5 frames) | 1.1 s |
| smoke alarm | 4 / 24 | – (audio) | 72 / 75 | **100** / 75 | $0.00081 ‡ | 1.9 s |
| baby crying | 4 / 24 | – (audio) | 100 / 63 | 100 / 63 | ‡ | 1.9 s |
| glass breaking | 5 / 23 | – (audio) | 50 / 60 | 50 / 60 | ‡ | 1.9 s |
| call for help | 4 / 24 | – (audio) | 79 / 63 | 79 / 63 | ‡ | 1.9 s |

† Six fire clips (candles, a fireplace, one frame of a tree fire) failed to load while Nano ran and are not counted; on-device fire numbers rest on the rest.
‡ One audio call checks all four audio rules at once: $0.00081 per call in total.

**Hybrid in practice:** Nano's false alarms on fire and stove (precision 63–67%) never reach the caregiver. Each on-device match is confirmed in the cloud, and the cloud check was 100/100 on these clips. A frame goes to the cloud only after a device match (or with cloud vision switched on), and audio only after a trigger.

### Audio after the window change (follow-up)

Same model and prompt, clip 2 s before + 3 s after the trigger, 8 repeats:

| rule | cloud alone | app |
|---|---|---|
| smoke alarm | 69 / 97 | 100 / 97 |
| baby crying | 100 / 94 | 100 / 94 |
| glass breaking | 95 / 45 | 95 / 45 |
| call for help | 81 / 66 | 81 / 66 |

Glass false alarms fall from 18 to 1 in 8 repeats, and glass recall falls from 60% to 45%. The price is unchanged.

## What was tried and not shipped

| change | result |
|---|---|
| 3 or 5 frames for fire and stove | No better than 1 frame, at up to twice the price |
| JPEG 384 px or 960 px (today 640 px) | Same price (Gemini bills images by a fixed token count); no accuracy gain |
| Thinking off or LOW (today MINIMAL) | Same price and accuracy on flash-lite |
| Audio 3 s instead of 5 s | Saves ~$0.00002 per call; baby-crying recall drops to 38% |
| Prompt v6 (name the sound's source first) | Worse than v5 on smoke and help |
| Example sounds before the clip | The model confuses them with the clip (help matched everything) |
| `gemini-3.8-flash` | 2.5× the price, ~5.5 s per call; better on help, much worse on glass |
| Cheap model first, `gemini-3.8-flash` when unsure | No gain: flash-lite is almost never unsure, and its mistakes are confident |

## How it was measured

- **Clips:** 59 labelled clips in `tools/harness/clips/manifest.json` (31 visual, 28 audio). They are CC0, public-domain or generated, and each is listed in `tools/harness/clips/LICENSES.md`. Hard negatives include candles, LED candles, a fireplace, steam, microwave beeps, a kettle whistle, music, TV dialogue, children playing and a cat.
- **Audio:** each clip is played into the app's own trigger engine after 4 s of room tone. The window around the first trigger is sent the way the hub records it.
- **Repeats:** the model is not fully repeatable even at temperature 0, so numbers are pooled over repeats.
- **Limits:** with 4–5 positive clips per audio rule, one clip is 20–25% of recall. Falls and attended fire have too few clips to support strong claims.
