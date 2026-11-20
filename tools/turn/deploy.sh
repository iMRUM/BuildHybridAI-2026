#!/usr/bin/env bash
# Creates (or completes) the Hearthguard TURN relay (P27) in the Firebase project's Google Cloud
# project. Idempotent: every step is skipped when its resource already exists. Never prints the secret.
set -euo pipefail

PROJECT=${PROJECT:-hearthguard-2026}
REGION=us-central1
ZONE=us-central1-a
VM=hearthguard-turn
IP_NAME=hearthguard-turn-ip
SA_NAME=turn-relay
SA="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"
SECRET=turn-shared-secret
HOST_SECRET=turn-host
NETWORK=${NETWORK:-default}
TURN_ALLOW="udp:3478,tcp:3478,udp:49152-49252"
TURN_RANGES=0.0.0.0/0
TURN_TAGS=turn
DIR=$(cd "$(dirname "$0")" && pwd)
g() { gcloud --project "$PROJECT" --quiet "$@"; }
step() { printf '\n== %s\n' "$*"; }

step "APIs"
g services enable compute.googleapis.com secretmanager.googleapis.com

step "Shared secret ($SECRET)"
if ! g secrets describe "$SECRET" >/dev/null 2>&1; then
  openssl rand -base64 32 | tr -d '\n' | g secrets create "$SECRET" --replication-policy=automatic --data-file=-
else
  echo "exists"
fi

step "Service account ($SA)"
if ! g iam service-accounts describe "$SA" >/dev/null 2>&1; then
  g iam service-accounts create "$SA_NAME" --display-name="Hearthguard TURN relay"
fi
# A new service account takes a few seconds to become visible to IAM.
for i in 1 2 3 4 5 6 7 8; do
  if g secrets add-iam-policy-binding "$SECRET" --member="serviceAccount:$SA" \
    --role=roles/secretmanager.secretAccessor >/dev/null 2>&1; then
    break
  fi
  [ "$i" = 8 ] && { echo "could not grant $SA access to $SECRET" >&2; exit 1; }
  sleep 5
done
echo "secret access granted"

step "Static IP ($IP_NAME)"
if ! g compute addresses describe "$IP_NAME" --region "$REGION" >/dev/null 2>&1; then
  g compute addresses create "$IP_NAME" --region "$REGION"
fi
IP=$(g compute addresses describe "$IP_NAME" --region "$REGION" --format='value(address)')
echo "$IP"

step "Network ($NETWORK)"
if ! g compute networks describe "$NETWORK" >/dev/null 2>&1; then
  echo "network $NETWORK not found in $PROJECT; set NETWORK=<name> to use another" >&2
  exit 1
fi
echo "exists"

step "Firewall (allow-turn)"
# "<allowed>|<source ranges>|<target tags>", each sorted and comma-joined, allowed in TURN_ALLOW's form.
fw_shape() {
  python3 -c '
import json, sys
r = json.load(sys.stdin)
allow = sorted(a["IPProtocol"] + ":" + p for a in r.get("allowed", []) for p in a.get("ports", [""]))
print(",".join(allow) + "|" + ",".join(sorted(r.get("sourceRanges", []))) + "|" + ",".join(sorted(r.get("targetTags", []))))
'
}
WANT="$(python3 -c 'import sys; print(",".join(sorted(sys.argv[1].split(","))))' "$TURN_ALLOW")|$TURN_RANGES|$TURN_TAGS"
if ! g compute firewall-rules describe allow-turn >/dev/null 2>&1; then
  g compute firewall-rules create allow-turn --network="$NETWORK" --direction=INGRESS --target-tags="$TURN_TAGS" \
    --source-ranges="$TURN_RANGES" --allow="$TURN_ALLOW"
elif [ "$(g compute firewall-rules describe allow-turn --format=json | fw_shape)" != "$WANT" ]; then
  g compute firewall-rules update allow-turn --allow="$TURN_ALLOW" --source-ranges="$TURN_RANGES" --target-tags="$TURN_TAGS"
  echo "updated to $WANT"
else
  echo "matches"
fi

step "VM ($VM)"
if ! g compute instances describe "$VM" --zone "$ZONE" >/dev/null 2>&1; then
  g compute instances create "$VM" --zone "$ZONE" --machine-type=e2-micro \
    --image-family=debian-12 --image-project=debian-cloud --boot-disk-size=10GB --boot-disk-type=pd-standard \
    --network="$NETWORK" --address="$IP" --tags="$TURN_TAGS" --service-account="$SA" --scopes=cloud-platform \
    --metadata-from-file="startup-script=$DIR/startup.sh,turn-conf=$DIR/turnserver.conf.tmpl"
else
  g compute instances add-metadata "$VM" --zone "$ZONE" \
    --metadata-from-file="startup-script=$DIR/startup.sh,turn-conf=$DIR/turnserver.conf.tmpl"
  echo "metadata updated; run: gcloud compute instances reset $VM --zone $ZONE --project $PROJECT"
fi

step "Relay address for the Cloud Function ($HOST_SECRET)"
if ! g secrets describe "$HOST_SECRET" >/dev/null 2>&1; then
  printf '%s' "$IP" | g secrets create "$HOST_SECRET" --replication-policy=automatic --data-file=-
elif [ "$(g secrets versions access latest --secret="$HOST_SECRET")" != "$IP" ]; then
  printf '%s' "$IP" | g secrets versions add "$HOST_SECRET" --data-file=-
fi

printf '\nRelay: %s (UDP/TCP 3478). Next: deploy functions so getIceServers picks up the secrets.\n' "$IP"
