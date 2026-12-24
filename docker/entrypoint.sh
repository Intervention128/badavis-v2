#!/bin/sh
# Trusts the extra CAs in EXTRA_CA_CERTS, if set, then starts the command.
#
# EXTRA_CA_CERTS holds PEM text, e.g. the private CA of an identity provider in a home network.
# Node.js only reads extra CAs when it starts, from the file named in NODE_EXTRA_CA_CERTS.
# A variable instead of a mounted file: tools like Coolify don't fill in variables in volume paths.
set -eu

if [ -n "${EXTRA_CA_CERTS:-}" ]; then
  # %b also turns a literal "\n" into a line break, in case the value arrives on one line.
  printf '%b\n' "$EXTRA_CA_CERTS" > /tmp/extra-ca.pem
  export NODE_EXTRA_CA_CERTS=/tmp/extra-ca.pem
fi

exec "$@"
