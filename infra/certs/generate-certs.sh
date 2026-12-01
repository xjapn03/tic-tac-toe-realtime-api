#!/bin/sh
# Script to generate self-signed certificates for Nginx TLS proxy
mkdir -p infra/certs
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout infra/certs/server.key -out infra/certs/server.crt \
  -subj "/C=US/ST=State/L=City/O=Organization/CN=localhost"
echo "Certificates generated in infra/certs/"
