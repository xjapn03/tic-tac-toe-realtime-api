#!/usr/bin/env bash
#
# tls-capture-demo.sh — demo de sustentación (Redes de Computadoras 2).
#
# Genera un mini escenario de sustentación TCP/TLS 1.3 capturado y descifrado:
#   1) s_server TLS de juguete (openssl) DENTRO de un contenedor con NET_RAW
#   2) captura tcpdump de la misma red (dentro del contenedor)
#   3) cliente con -keylogfile (equivalente a SSLKEYLOGFILE del browser)
#   4) verificación con tshark: sin keys → "Application Data"; con keys →
#      Encrypted Extensions, Certificate y el HTTP descifrado.
#
# Requisitos: podman, tshark. Todo lo generado va a /tmp/capstone-demo
# (certificados, pcap, keylog) — NADA de eso se commitea.
#
# Uso:
#   scripts/tls-capture-demo.sh
#   scripts/tls-capture-demo.sh --keep   # deja el contenedor corriendo
#
set -euo pipefail

DEMO_DIR=/tmp/capstone-demo
IMAGE=nicolaka/netshoot

mkdir -p "$DEMO_DIR"
rm -f "$DEMO_DIR"/tls.pcap "$DEMO_DIR"/keys.log "$DEMO_DIR"/s.key "$DEMO_DIR"/s.crt

KEEP=false
[ "${1:-}" = "--keep" ] && KEEP=true

podman run --rm --cap-add=NET_RAW \
  -v "$DEMO_DIR:/pcap:Z" \
  docker.io/$IMAGE sh -c '
cd /pcap
openssl req -x509 -nodes -newkey rsa:2048 -days 30 -keyout s.key -out s.crt -subj "/CN=localhost" >/dev/null 2>&1
openssl s_server -accept 8449 -www -quiet -cert s.crt -key s.key </dev/null >/dev/null 2>&1 &
SRV=$!
sleep 2
tcpdump -i any -s0 port 8449 -w /pcap/tls.pcap >/dev/null 2>&1 &
TCP=$!
sleep 3
printf "GET / HTTP/1.1\r\nHost: localhost:8449\r\nConnection: close\r\n\r\n" \
  | timeout 8 openssl s_client -connect 127.0.0.1:8449 -CAfile s.crt \
      -keylogfile /pcap/keys.log >/dev/null 2>&1 || true
sleep 3
kill $TCP $SRV 2>/dev/null || true
'

echo
echo "=== TCP handshake + TLS (sin decrypt) ==="
tshark -r "$DEMO_DIR/tls.pcap" 2>/dev/null | sed -n '1,7p'
echo
echo "=== TLS descifrado con el SSLKEYLOGFILE del cliente ==="
tshark -r "$DEMO_DIR/tls.pcap" -o "tls.keylog_file:$DEMO_DIR/keys.log" -Y "tls or http" 2>/dev/null | head -12
echo
echo "=== Artefactos ==="
ls -la "$DEMO_DIR"
echo
echo "Sugerencia: abrir Wireshark en $DEMO_DIR/tls.pcap y configurar"
echo "Preferences > Protocols > TLS > (Pre)-Master-Secret log filename = $DEMO_DIR/keys.log"
