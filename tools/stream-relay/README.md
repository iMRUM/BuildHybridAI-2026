# Hosted stream relay (P86)

Browsers cannot open `rtsp://` or `rtmp://`. On the hosted site, the hub sends a **public** stream URL to this relay, which pulls the stream and passes it to the browser over WebRTC. Cameras on a home network never go through it: the hub uses a local go2rtc for those (`tools/go2rtc/`), or tells the user to use a phone as a camera.

- **What:** a Compute Engine e2-micro `hearthguard-relay` (`us-central1-a`, project `hearthguard-2026`) with the static IP `hearthguard-relay-ip` and the firewall rule `allow-stream-relay` (TCP 80, 443, 8555; UDP 8555) for VMs tagged `stream-relay`. It has no service account.
- **Inside:** Caddy (automatic HTTPS for `<ip-with-dashes>.sslip.io`, no access log) → `tools/go2rtc/guard.py` in hosted mode on `127.0.0.1:1984` → go2rtc 1.9.15 on `127.0.0.1:11984`, WebRTC media on `:8555`.
- **Who may use it:** only the hub's hosted pages (`hearthguard-2026.web.app`, `.firebaseapp.com`) with a Firebase ID token, which includes demo guests. One live stream per camera (a new one replaces that camera's old one, so a reload just works), up to 3 cameras per user and 3 streams per client address, and 20 in total. The policy is in `tools/go2rtc/hosted.py`.
- **Safety:**
  - The guard opens only `/api/ws`. Everything else (stream lists, config, snapshots) gets 404, so no one sees another user's streams. It names each stream `u-<uid>-<n>` itself and deletes it when the socket closes.
  - Only `rtsp`, `rtsps`, `rtmp`, `rtmps`, `http` and `https` sources whose host resolves to public addresses are allowed. go2rtc's own source kinds such as `exec:` and `ffmpeg:` are refused.
  - go2rtc runs as its own user, and `iptables` stops that user from opening connections to private, loopback, link-local, CGNAT and metadata addresses, which also covers DNS tricks and redirects.
  - Nothing logs stream URLs or tokens: go2rtc logs at `warn`, the guard logs only refusal codes, and Caddy has no access log.
- **Refusals** reach the hub as one WebSocket message `{"type":"error","value":"hg:<code>"}`, with `unauthenticated`, `busy`, `private` or `bad-src`.
- **Cost:** the VM is about $7 a month. Egress is about $0.12/GB, so about $0.11 an hour for a 2 Mbps stream. With the cap of 20 streams, the worst case is about $53 a day; the project's budget alert covers it.

## Deploy

Requires `gcloud`, signed in with owner rights on `hearthguard-2026`.

```bash
tools/stream-relay/deploy.sh          # creates or updates everything; prints RELAY_URL
gcloud compute ssh hearthguard-relay --zone us-central1-a --project hearthguard-2026 \
  --command 'systemctl is-active go2rtc hg-guard caddy'   # three times "active" after first boot (~2 min)
tools/stream-relay/selftest.sh <RELAY_URL>               # ends with PASS
```

The hub's production relay address is `STREAM_RELAY_URL` in `web/src/sources/hostedRelay.ts` (override with `VITE_STREAM_RELAY_URL`). After changing `guard.py`, `hosted.py`, `startup.sh` or `go2rtc.relay.yaml`, run `deploy.sh` again and reset the VM:

```bash
gcloud compute instances reset hearthguard-relay --zone us-central1-a --project hearthguard-2026
```

## Stop or delete

```bash
gcloud compute instances stop hearthguard-relay --zone us-central1-a --project hearthguard-2026    # stops VM billing; Stream URLs fall back to "relay unreachable"
gcloud compute instances delete hearthguard-relay --zone us-central1-a --project hearthguard-2026
gcloud compute addresses delete hearthguard-relay-ip --region us-central1 --project hearthguard-2026
gcloud compute firewall-rules delete allow-stream-relay --project hearthguard-2026
```
