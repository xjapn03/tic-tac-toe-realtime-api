# Tutorial: capturar y descifrar paquetes TLS (Wireshark / tshark)

Este tutorial deja listo el **punto conceptual de paquetes** que la materia de
Redes de Computadoras 2 pide para T-14 (analisis con Wireshark). Todo lo que
ves aqui se sostiene con el proyecto capstone (tres invenciones de
sustentacion: TCP 3-way handshake, sesion TLS 1.3 y el upgrade de WebSocket
/socket.io).

## Concepto clave

El trafico HTTPS/WSS del capstone (y del propio deploy en Azure) viaja
encriptado. Con solo `tcpdump` empacas bytes opacos; para que Wireshark muestre
el contenido hay que darle los **secrets de sesion TLS 1.3** con un
`SSLKEYLOGFILE`:

1. El `-keylogfile` del cliente (`openssl s_client`) y
   `SSLKEYLOGFILE=/path.log` del navegador exportan los secrets de la sesion.
2. Wireshark decodfica los frames `Client/Server Hello`, `Encrypted
   Extensions`, `Certificate`, `Finished` — sin las keys se ven como
   `Application Data` opaco.

## Demo self-contained (sin tocar el capstone)

El script `scripts/tls-capture-demo.sh` despliega un server TLS de juguete,
captura su trafico y descifra los frames en vivo. Requiere `podman` y
`tshark`; los artefactos quedan en `/tmp/capstone-demo` (pcap + keylog):

```bash
scripts/tls-capture-demo.sh
```

Salida esperada (verificada en local):

1. **TCP 3-way handshake** — `SYN → SYN-ACK → ACK` justo antes del `Client Hello`.
2. **Sin descifrar**: `Server Hello, ... Application Data ...` (opaco).
3. **Con `tls.keylog_file`**: aparece `Encrypted Extensions, Certificate,
   Certificate Verify, Finished` y el `HTTP GET / HTTP/1.1` descifrado.

## Abrir el pcap en la GUI de Wireshark

```bash
wireshark /tmp/capstone-demo/tls.pcap
# Tras abrir: Edit > Preferences > Protocols > TLS
#   (Pre)-Master-Secret log filename = /tmp/capstone-demo/keys.log
#   → aplica inmediatamente a los frames cargados.
```

Filtros utiles (display filters, no BPF) para la sustentacion:

- `tcp.flags.syn==1 && tcp.flags.ack==0` → solo SYN del handshake TCP.
- `tls.handshake.type == 1 or tls.handshake.type == 2` → Client/Server Hello.
- `tls.handshake.type == 11` → machaca certificado descifrado (solo con keys).
- `websocket` / `websocket.message` en el traffic de la app del capstone.
- `ssl.record.content_type == 23` → payload de app-data (TLS 1.2).
- `Follow > TCP Stream` para ver el byte streams del tramo completo.

## Sesion TLS del browser (Chrome / Firefox)

Si quieres capturar tu sesion contra el stack de prod (nginx 443), ejecuta el
browser con la variable de sesion:

```bash
# Chrome/Chromium (Firefox: ver about:config para el mismo mecanismo)
SSLKEYLOGFILE=/tmp/keys.log your-favorite-browser https://68.211.88.170 &
```

En otra terminal (`sudo tcpdump -i en0` o el interfaz activo) captura el
trafico del puerto 443, y en Wireshark (`Preferences > Protocols > TLS` apunta
`SSLKEYLOGFILE` al log y hacia atras decodfica los frames de la sesion).

## Con el stack del capstone en local

```bash
docker compose -f docker-compose.monitoring.yml --profile demo up -d
curl http://localhost:3010/health     # genera GET /health en el log
bash scripts/tls-capture-demo.sh       # sesion TLS simples para el pcap de demo
```

Para el WebSocket (socket.io vs HTTP): el upgrade vive en frames df marshal de
HTTP/1.1 especial (`Upgrade: websocket`, `Sec-WebSocket-Key`), y el los frames
de socket.io son en Engine.IO text/msgpack. En Wireshark usa el display filter
`websocket` y en el navegador Божеств abre DevTools > Network > WS con lo
frames ya descifrados (la clave de sesion no es necesaria porque el browser
bonus ya descifra para mostrar frames en la UI de DevTools).

## A que responde (por si te lo preguntan)

- **Que TLS cipher suite uso la sesion?** El panel TLS handshake en el frame
  `Server Hello` lo refleja (una cifra de `TLS_AES_*` o del lado OpenSSL).
- **Como es un HTTPo (la del WebSocket upgrade) dia SOAP?** El `Upgrade:
  websocket` request-sale de `/socket.io/?EIO=4` con `Connection: Upgrade`,
  `Sec-WebSocket-Key` y el server responde `101 Switching Protocols`.
- **Como requiere TLS 1.3 vs TLS 1.2 (frames)?** El bonus de TLS 1.3 es que el
  handshake completo ocurre en 1-RTT y el `Application Data` se marca en el
  mismo `Server Hello` que la cipher suite (los motivos del frame count).
- **Como se descifra el payload de app-data sin las sesion TLS keys?** No se
  puede (TLS 1.3 esta correctamente descifrado conruptaciones), a menos que
  tengas el log de secrets: por eso esta la API de `SSLKEYLOGFILE`.
