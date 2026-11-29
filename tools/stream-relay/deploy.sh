#!/usr/bin/env bash
# Creates (or updates) the Hearthguard hosted stream relay (P86) in the Firebase project's Google
# Cloud project. Idempotent: each step is skipped when its resource already exists.
# The VM has no service account: it reads only its own instance metadata.
set -euo pipefail

PROJECT=${PROJECT:-hearthguard-2026}
REGION=us-central1
ZONE=us-central1-a
VM=hearthguard-relay
IP_NAME=hearthguard-relay-ip
NETWORK=${NETWORK:-default}
RULE=allow-stream-relay
TAGS=stream-relay
ALLOW="tcp:80,tcp:443,tcp:8555,udp:8555"
DIR=$(cd "$(dirname "$0")" && pwd)
GO2RTC_DIR=$(cd "$DIR/../go2rtc" && pwd)
g() { gcloud --project "$PROJECT" --quiet "$@"; }
step() { printf '\n== %s\n' "$*"; }

METADATA="startup-script=$DIR/startup.sh,guard-py=$GO2RTC_DIR/guard.py,hosted-py=$GO2RTC_DIR/hosted.py,go2rtc-yaml=$DIR/go2rtc.relay.yaml"

step "APIs"
g services enable compute.googleapis.com

step "Static IP ($IP_NAME)"
if ! g compute addresses describe "$IP_NAME" --region "$REGION" >/dev/null 2>&1; then
  g compute addresses create "$IP_NAME" --region "$REGION" --description="Hearthguard stream relay (P86)"
fi
IP=$(g compute addresses describe "$IP_NAME" --region "$REGION" --format='value(address)')
echo "$IP"

step "Network ($NETWORK)"
g compute networks describe "$NETWORK" >/dev/null || { echo "network $NETWORK not found; set NETWORK=<name>" >&2; exit 1; }
echo "exists"

step "Firewall ($RULE)"
if ! g compute firewall-rules describe "$RULE" >/dev/null 2>&1; then
  g compute firewall-rules create "$RULE" --network="$NETWORK" --direction=INGRESS --target-tags="$TAGS" \
    --source-ranges=0.0.0.0/0 --allow="$ALLOW" --description="Hearthguard stream relay: HTTPS and WebRTC media (P86)"
else
  g compute firewall-rules update "$RULE" --allow="$ALLOW" --source-ranges=0.0.0.0/0 --target-tags="$TAGS"
  echo "updated"
fi

step "VM ($VM)"
if ! g compute instances describe "$VM" --zone "$ZONE" >/dev/null 2>&1; then
  g compute instances create "$VM" --zone "$ZONE" --machine-type=e2-micro \
    --image-family=debian-12 --image-project=debian-cloud --boot-disk-size=10GB --boot-disk-type=pd-standard \
    --network="$NETWORK" --address="$IP" --tags="$TAGS" --no-service-account --no-scopes \
    --metadata-from-file="$METADATA"
else
  g compute instances add-metadata "$VM" --zone "$ZONE" --metadata-from-file="$METADATA"
  echo "metadata updated; apply with: gcloud compute instances reset $VM --zone $ZONE --project $PROJECT"
fi

printf '\nRELAY_URL=https://%s.sslip.io\n' "${IP//./-}"
echo "First boot installs packages and gets a certificate (about 2 minutes). Then: tools/stream-relay/selftest.sh <RELAY_URL>"
