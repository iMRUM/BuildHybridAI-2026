# Cameras and stream URLs via go2rtc

Browsers cannot play RTSP. [go2rtc](https://github.com/AlexxIT/go2rtc) runs on the hub
laptop, pulls the camera's RTSP stream and hands it to the hub page over WebRTC. The hub
treats it like any other camera: same triggers, same rules.

```
IP camera ──rtsp://──▶ go2rtc (this laptop) ──WebRTC──▶ Hearthguard hub (Chrome)
```

For demos without a real camera, `publish.sh` loops a video file into go2rtc's own RTSP
server, and go2rtc pulls it back over `rtsp://`, the same way it would from a camera.

## Run it (Linux / macOS)

Needs `curl` and `ffmpeg`.

```bash
tools/go2rtc/run.sh                                    # terminal 1: downloads go2rtc 1.9.15 once (sha256-checked), then runs it
tools/go2rtc/publish.sh assets/demo/fire-unattended.mp4 # terminal 2: the fake camera (any video works)
```

`publish.sh` re-encodes to H.264 and Opus, so a phone recording works with or without sound.

Check it at <http://localhost:1984>: the go2rtc page lists `fakecam`. Optional:
`ffprobe -rtsp_transport tcp rtsp://127.0.0.1:8554/fakecam` shows an h264 (and opus) stream.

## Run it (Windows)

1. Download `go2rtc_win64.zip` from the go2rtc
   [v1.9.15 release](https://github.com/AlexxIT/go2rtc/releases/tag/v1.9.15) and unzip `go2rtc.exe` into `tools\go2rtc\bin\`.
2. In `tools\go2rtc`: `bin\go2rtc.exe -config go2rtc.yaml`
3. Fake camera (needs ffmpeg on PATH), from the repo root:

   ```
   ffmpeg -re -stream_loop -1 -i assets\demo\fire-unattended.mp4 -map 0:v:0 -map 0:a:0? -c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -g 30 -c:a libopus -ar 48000 -ac 2 -f rtsp -rtsp_transport tcp rtsp://127.0.0.1:8554/fakecam_feed
   ```

## Stream URLs (paste any camera or stream)

Hub → **+ Add** → Name, Room → paste the link in **Stream URL** → **Add source**. The hub
decides how to play it:

| URL | How the hub plays it |
|---|---|
| `https://….m3u8` (HLS), `….mp4`, `….webm` | Straight in Chrome when the server allows CORS (go2rtc not needed). Otherwise through go2rtc. |
| `rtsp://`, `rtsps://` (IP cameras) | Through go2rtc |
| `rtmp://`, `rtmps://` | Through go2rtc |
| `http://….flv` (HTTP-FLV), MJPEG (`…mjpg`, `…/video.cgi`), any other `http(s)` link | Through go2rtc |

The hub hands the URL to go2rtc when it connects, over go2rtc's WebSocket API (`/api/ws?src=<url>`). go2rtc keeps it in
memory only, so you never edit YAML and nothing is written to `go2rtc.yaml`. If go2rtc is not
running, the tile says "go2rtc is not running at http://localhost:1984. Start it with
tools/go2rtc/run.sh". Start it, then press retry on the tile.

The URL, and any user name or password in it, is saved only in this browser. The shared household
data holds just the name, room and kind.

Use only your own cameras, or footage you own or generated. YouTube links are not supported.

### Test publishers (no camera needed)

| Command | Paste in the hub |
|---|---|
| `tools/go2rtc/publish.sh assets/demo/fire-unattended.mp4` | `rtsp://127.0.0.1:8554/fakecam_feed` |
| `tools/go2rtc/publish.sh assets/demo/fire-unattended.mp4 --rtmp` | `rtmp://127.0.0.1:1935/rtmpcam` |
| `tools/go2rtc/serve-hls.sh assets/demo/fire-unattended.mp4` | `http://127.0.0.1:8088/live.m3u8` (CORS on: plays directly, even with go2rtc stopped) |
| `tools/go2rtc/serve-hls.sh assets/demo/fire-unattended.mp4 --no-cors --port 8089` | `http://127.0.0.1:8089/live.m3u8` (no CORS: goes through go2rtc) |

Run `run.sh` first for the RTSP and RTMP publishers, which push into go2rtc's own servers on
127.0.0.1 (RTSP 8554, RTMP 1935). `serve-hls.sh` needs ffmpeg and python3, and serves only on
127.0.0.1.

## Add a configured stream by name

The **Stream name** field (under Stream URL) is for a stream set up in `go2rtc.local.yaml`:

Hub → **+ Add** → fill Name and Room → keep the go2rtc address `http://localhost:1984`,
type stream name `fakecam`, and untick **Has audio** if the video has no sound → **Add source**.

The address and stream name are saved only in this browser. The shared household data
holds just the name, room and kind, never a camera URL or password.

## A real camera

Put it in `tools/go2rtc/go2rtc.local.yaml` (gitignored, loaded after `go2rtc.yaml`), never
in the committed config:

```yaml
streams:
  porch:
    - rtsp://USER:PASS@192.168.1.50:554/stream1
    - ffmpeg:rtsp://USER:PASS@192.168.1.50:554/stream1#audio=opus  # browser-friendly audio
```

Then add stream `porch` in the hub. The RTSP path differs per brand (see the camera's manual
or go2rtc's docs). Pick the camera's H.264 stream; Chrome cannot decode H.265 over WebRTC.

## Who can reach it

`go2rtc.yaml` binds the API (1984) and RTSP (8554) to `127.0.0.1`, so only this laptop can
watch the cameras or use go2rtc's API. If you ever open it to your network, set
`api.username` and `api.password` (and `rtsp.username`/`password`) in `go2rtc.local.yaml` first.

## Troubleshooting

| You see | Fix |
|---|---|
| "go2rtc is not running at …" | Start `tools/go2rtc/run.sh`, or fix the go2rtc address. Ports: 1984 (API), 8554 (RTSP), 1935 (RTMP), 8555 (WebRTC). |
| "use one of: stream URL, go2rtc stream name, or video file/URL" | Fill in only one of them. |
| An HLS link goes through go2rtc although it should play directly | Its server does not send `Access-Control-Allow-Origin`, or Chrome cannot decode it. Going through go2rtc is the fallback. |
| "go2rtc: 404 …" or "no video from go2rtc stream …" | The stream name is wrong, or nothing feeds it (start `publish.sh`, or check the camera URL on the go2rtc page). |
| Picture but no audio level | The source was added with Has audio off, or the video has no audio track. |
| Hosted app (https) cannot connect, or Chrome asks about "local network access" | Allow it: the hosted page is reaching `http://localhost:1984` on your laptop. `go2rtc.yaml` already allows the request (`api.origin: "*"`). |
| Source shows "set up this RTSP camera on this hub" | It was added in another browser. Remove it and add it again here. |
