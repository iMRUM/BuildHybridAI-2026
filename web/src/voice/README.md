# Voice: spoken phrases and alerts (P35)

Spec: `docs/superpowers/specs/2026-11-21-p35-spoken-alerts-tts-design.md` (project spec §10.2).

## Pieces

| File | Does |
|---|---|
| `tts.ts` | `createFirebaseSynth(ai)`: text → WAV bytes via Firebase AI Logic, model `gemini-3.8-flash-lite-tts` (P95; the 3.1 preview shut down 2026-11-17), voice `Kore`, `en-US`, the phrase text verbatim with style `clear and firm` in `speechMetadata`. The reply is a WAV file; a raw PCM reply is wrapped with `pcmToWav`. |
| `wav.ts` | `pcmToWav` (24 kHz mono 16-bit PCM → WAV) and `isWav`. |
| `cache.ts` | `createSpeechCache`: memory → `ClipStore` → TTS. Key = SHA-256 of `model|voice|style|text`. Concurrent requests share one call; failures aren't cached. At most 100 new phrases per browser per day (`hg.ttsCount`); cache hits are free. |
| `idbStore.ts` | IndexedDB `hearthguard-speech` / `clips`. Errors fall back to memory only. |
| `index.ts` | `sharedSpeech()`: the tab's cache (limited-use App Check tokens). |
| `protocol.ts` | Hub → phone wire format (below). |

Every real TTS call logs `[tts] synth <key>` to the console. A repeat of the same phrase logs nothing: that is how to check "repeats cost nothing" in a live run (`stats().synthCalls` in tests).

## Hub → phone

```
hub → {type:"speak", key}                   phone → played | skipped | blocked | need-audio | error
hub → {type:"speak-chunk", key, i, n, data}  phone → ok | error        (only after need-audio)
```

`data` is base64 of ≤ 16 KB; a clip is ≤ 1 MB and must be WAV. The phone keeps the last 20 phrases in memory, so a repeat sends only the key. Speech never goes to Storage: it stays between the hub and its phones.
