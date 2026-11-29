#!/usr/bin/env bash
# GCE startup script for hearthguard-relay (P86). Runs on every boot; each step is idempotent.
# Caddy (TLS on <ip>.sslip.io) -> guard.py hosted mode on 127.0.0.1:1984 -> go2rtc on 127.0.0.1:11984,
# with WebRTC media on :8555. go2rtc runs as its own user, and iptables stops that user from
# opening connections to private, loopback, link-local, CGNAT or metadata addresses.
set -euo pipefail

GO2RTC_VERSION="1.9.15"
GO2RTC_SHA="20b46c6910734cb05ecefb234066f36868ff19b42ba1418a7a32e13a3e035712"  # linux_amd64, as tools/go2rtc/run.sh
MD=http://metadata.google.internal/computeMetadata/v1
md() { curl -fsS -H "Metadata-Flavor: Google" "$MD/$1"; }

PUBLIC_IP=$(md instance/network-interfaces/0/access-configs/0/external-ip)
HOST="${PUBLIC_IP//./-}.sslip.io"

if ! command -v caddy >/dev/null || ! python3 -c 'import jwt, cryptography' 2>/dev/null; then
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q caddy python3-jwt python3-cryptography iptables unattended-upgrades
fi

BIN=/opt/hg/go2rtc-$GO2RTC_VERSION
mkdir -p /opt/hg /etc/go2rtc
if [ ! -x "$BIN" ]; then
  curl -fsSL "https://github.com/AlexxIT/go2rtc/releases/download/v$GO2RTC_VERSION/go2rtc_linux_amd64" -o "$BIN.part"
  [ "$(sha256sum "$BIN.part" | cut -d' ' -f1)" = "$GO2RTC_SHA" ] || { rm -f "$BIN.part"; echo "go2rtc checksum mismatch" >&2; exit 1; }
  mv "$BIN.part" "$BIN"
  chmod 755 "$BIN"
fi

id go2rtc >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin go2rtc
id hgguard >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin hgguard

md instance/attributes/guard-py > /opt/hg/guard.py
md instance/attributes/hosted-py > /opt/hg/hosted.py
md instance/attributes/go2rtc-yaml | sed "s/@PUBLIC_IP@/$PUBLIC_IP/" > /etc/go2rtc/relay.yaml
chmod 644 /opt/hg/guard.py /opt/hg/hosted.py /etc/go2rtc/relay.yaml

# Egress block for the go2rtc user only (new connections; replies on its own loopback API are not new).
iptables -N HG_GO2RTC 2>/dev/null || iptables -F HG_GO2RTC
# GCE's DNS resolver is the metadata server: allow DNS to it, block everything else there.
iptables -A HG_GO2RTC -d 169.254.169.254 -p udp --dport 53 -j RETURN
iptables -A HG_GO2RTC -d 169.254.169.254 -p tcp --dport 53 -j RETURN
for net in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/4 240.0.0.0/4 "$PUBLIC_IP/32"; do
  iptables -A HG_GO2RTC -d "$net" -j REJECT
done
iptables -C OUTPUT -m owner --uid-owner go2rtc -m conntrack --ctstate NEW -j HG_GO2RTC 2>/dev/null ||
  iptables -A OUTPUT -m owner --uid-owner go2rtc -m conntrack --ctstate NEW -j HG_GO2RTC
if command -v ip6tables >/dev/null; then
  ip6tables -N HG_GO2RTC 2>/dev/null || ip6tables -F HG_GO2RTC
  for net in ::1/128 fc00::/7 fe80::/10 ::ffff:0:0/96; do ip6tables -A HG_GO2RTC -d "$net" -j REJECT; done
  ip6tables -C OUTPUT -m owner --uid-owner go2rtc -m conntrack --ctstate NEW -j HG_GO2RTC 2>/dev/null ||
    ip6tables -A OUTPUT -m owner --uid-owner go2rtc -m conntrack --ctstate NEW -j HG_GO2RTC
fi

cat > /etc/systemd/system/go2rtc.service <<EOF
[Unit]
Description=go2rtc for the Hearthguard stream relay
After=network-online.target
[Service]
User=go2rtc
ExecStart=$BIN -config /etc/go2rtc/relay.yaml
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
[Install]
WantedBy=multi-user.target
EOF

cat > /etc/systemd/system/hg-guard.service <<EOF
[Unit]
Description=Hearthguard stream relay guard
After=network-online.target go2rtc.service
[Service]
User=hgguard
Environment=GUARD_HOSTED=1 GUARD_PUBLIC_HOST=$HOST
ExecStart=/usr/bin/python3 -I /opt/hg/guard.py --listen 127.0.0.1:1984 --upstream 127.0.0.1:11984
Restart=always
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
[Install]
WantedBy=multi-user.target
EOF

# No `log` directive: Caddy writes no access log. Its HTTP error log is excluded too, since an
# error entry (say, a 502 while the guard restarts) carries the request URI: token and camera URL.
cat > /etc/caddy/Caddyfile <<EOF
{
	log default {
		exclude http.log.error
	}
}
$HOST {
	reverse_proxy 127.0.0.1:1984
}
EOF

systemctl daemon-reload
systemctl enable go2rtc hg-guard caddy
systemctl restart go2rtc hg-guard caddy
echo "relay ready: https://$HOST"
