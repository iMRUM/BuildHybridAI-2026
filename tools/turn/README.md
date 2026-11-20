# TURN relay (P27)

Phones on the same Wi-Fi as the hub often cannot reach it directly. Android 17 blocks Chrome's local-network traffic, and laptop firewalls drop inbound UDP. This relay gives WebRTC a path through the internet. ICE still prefers a direct path whenever one works, so the relay carries traffic only when nothing else connects.

- **What:** coturn on a Compute Engine e2-micro called `hearthguard-turn` (`us-central1-a`), with the static IP `hearthguard-turn-ip`. The firewall rule `allow-turn` opens UDP/TCP 3478 and UDP 49152–49252 to VMs tagged `turn`.
- **Credentials:** coturn runs in TURN REST mode. The Cloud Function `getIceServers` (`functions/src/turn.ts`) signs credentials with the shared secret `turn-shared-secret` from Secret Manager. Each user gets one username per UTC day, valid for 24 to 48 h, so the relay's per-username quota acts as a per-user quota. The relay's IP is in the secret `turn-host`. Neither value is ever in the repo or the app bundle.
- **Safety:** the relay only relays UDP (`no-tcp-relay`, so it is not a TCP proxy). It refuses peers in private, loopback, link-local and CGNAT ranges, the metadata server and its own public address, and it has per-user and total quotas.
- **Privacy:** media is DTLS-SRTP encrypted from end to end. The relay forwards ciphertext and cannot see or hear the stream.

## Deploy

Requires `gcloud`, signed in with owner rights on `hearthguard-2026`.

```bash
tools/turn/deploy.sh                      # creates or updates everything; prints the IP
gcloud compute ssh hearthguard-turn --zone us-central1-a --project hearthguard-2026 \
  --command 'systemctl is-active coturn'  # -> active (first boot installs coturn, ~1 min)
npx -y firebase-tools@latest deploy --only functions:getIceServers --project hearthguard-2026
```

Self-test on the VM: an allocation with signed credentials over UDP and TCP, and a wrong password, which must be refused. It ends with `PASS` (exit 0) or `FAIL (<n>)` (exit 1).

```bash
gcloud compute scp tools/turn/selftest.sh hearthguard-turn:/tmp/ --zone us-central1-a --project hearthguard-2026
gcloud compute ssh hearthguard-turn --zone us-central1-a --project hearthguard-2026 --command 'bash /tmp/selftest.sh'
```

`deploy.sh` is idempotent. It uses the `default` network (set `NETWORK=<name>` for another) and stops if that network is missing. If `allow-turn` already exists with other ports, source ranges or tags, it updates the rule to the expected ones. A second run after editing `startup.sh` or the template updates the VM metadata. Then reset the VM to apply it: `gcloud compute instances reset hearthguard-turn --zone us-central1-a --project hearthguard-2026`.

## Rotate the secret

```bash
openssl rand -base64 32 | tr -d '\n' | gcloud secrets versions add turn-shared-secret --data-file=- --project hearthguard-2026
gcloud compute instances reset hearthguard-turn --zone us-central1-a --project hearthguard-2026
npx -y firebase-tools@latest deploy --only functions:getIceServers --project hearthguard-2026
```

Credentials already issued stop working at once. Phones fetch new ones on their next reconnect.

## Stop or delete

```bash
gcloud compute instances stop hearthguard-turn --zone us-central1-a --project hearthguard-2026
# after judging ends (2026-12-16):
gcloud compute instances delete hearthguard-turn --zone us-central1-a --project hearthguard-2026
gcloud compute addresses delete hearthguard-turn-ip --region us-central1 --project hearthguard-2026
gcloud compute firewall-rules delete allow-turn --project hearthguard-2026
```

While the VM is stopped, phones that need the relay show "Can't reach the hub". Direct paths still work.

## Cost

| Item | Cost |
|---|---|
| e2-micro VM, 10 GB standard disk | Always-free tier (one instance per month in `us-central1`) |
| Static external IPv4 while in use | About $0.005/h, about $3.60/month (check the billing SKU) |
| Egress through the relay | First 1 GB/month free, then about $0.12/GB. A phone's 720p video is about 0.7 GB/h: about $0.08 per relayed hour, but **about $60/month for one phone relayed 24/7**. Stop the VM (or the node) when not demoing |
