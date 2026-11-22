#!/usr/bin/env bash
# GCE startup script for hearthguard-turn (P27, hardened in P30): installs coturn once, then on every
# boot renders /etc/turnserver.conf from the template in instance metadata and the secret in Secret
# Manager.
# - First boot: coturn is masked before it is installed, so the package can never start it with its
#   default (unauthenticated) config. It is unmasked only once the rendered config is in place.
# - The secret read is retried; if it never succeeds, coturn is not (re)started and the script fails.
# - The secret never appears on a command line: it is substituted with bash and written with printf.
set -euo pipefail

MD=http://metadata.google.internal/computeMetadata/v1
md() { curl -fsS -H "Metadata-Flavor: Google" "$MD/$1"; }

if ! command -v turnserver >/dev/null; then
  systemctl mask coturn
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q coturn
fi

read_secret() {
  local i delay
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if TURN_SECRET=$(gcloud secrets versions access latest --secret=turn-shared-secret --quiet) && [ -n "$TURN_SECRET" ]; then
      return 0
    fi
    delay=$((2 ** i)); [ "$delay" -gt 30 ] && delay=30
    echo "turn: secret read failed (attempt $i), retrying in ${delay}s" >&2
    sleep "$delay"
  done
  return 1
}

if ! read_secret; then
  # A previous boot's config (if any) is still valid; a first boot stays masked.
  echo "turn: could not read turn-shared-secret; coturn left as it was" >&2
  exit 1
fi

EXTERNAL_IP=$(md instance/network-interfaces/0/access-configs/0/external-ip)
INTERNAL_IP=$(md instance/network-interfaces/0/ip)
conf=$(md instance/attributes/turn-conf)
conf=${conf//@EXTERNAL_IP@/"$EXTERNAL_IP"}
conf=${conf//@INTERNAL_IP@/"$INTERNAL_IP"}
conf=${conf//@TURN_SECRET@/"$TURN_SECRET"}
unset TURN_SECRET

umask 077
printf '%s\n' "$conf" > /etc/turnserver.conf.new
unset conf
chown turnserver:turnserver /etc/turnserver.conf.new
chmod 600 /etc/turnserver.conf.new
mv /etc/turnserver.conf.new /etc/turnserver.conf

if [ -f /etc/default/coturn ]; then
  sed -i 's/^#\?TURNSERVER_ENABLED=.*/TURNSERVER_ENABLED=1/' /etc/default/coturn
fi
systemctl unmask coturn
systemctl enable coturn
systemctl restart coturn
