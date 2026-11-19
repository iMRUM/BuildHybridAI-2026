#!/usr/bin/env bash
# GCE startup script for hearthguard-turn (P27): installs coturn once, then on every boot renders
# /etc/turnserver.conf from the template in instance metadata and the secret in Secret Manager.
set -euo pipefail

MD=http://metadata.google.internal/computeMetadata/v1
md() { curl -fsS -H "Metadata-Flavor: Google" "$MD/$1"; }

if ! command -v turnserver >/dev/null; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q coturn
fi

EXTERNAL_IP=$(md instance/network-interfaces/0/access-configs/0/external-ip)
INTERNAL_IP=$(md instance/network-interfaces/0/ip)
TURN_SECRET=$(gcloud secrets versions access latest --secret=turn-shared-secret --quiet)

umask 077
md instance/attributes/turn-conf \
  | sed -e "s|@EXTERNAL_IP@|${EXTERNAL_IP}|g" -e "s|@INTERNAL_IP@|${INTERNAL_IP}|g" -e "s|@TURN_SECRET@|${TURN_SECRET}|g" \
  > /etc/turnserver.conf.new
chown turnserver:turnserver /etc/turnserver.conf.new
chmod 600 /etc/turnserver.conf.new
mv /etc/turnserver.conf.new /etc/turnserver.conf
unset TURN_SECRET

if [ -f /etc/default/coturn ]; then
  sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn
fi
systemctl enable coturn
systemctl restart coturn
