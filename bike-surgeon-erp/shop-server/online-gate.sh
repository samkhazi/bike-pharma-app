#!/bin/bash
# The ONLY thing the shop server's login (bsshop) may run on the online server (its key is fixed to this, through sudo).
# ping = is the link there; kit = today's copy of everything for the shop (a tar stream); nothing else.
set -u
case "${SSH_ORIGINAL_COMMAND:-}" in
  ping) echo pong;;
  kit)  exec /usr/local/sbin/bs-shop-kit;;
  "")   echo "Bike Surgeon shop link: open (tunnel only)."; exec sleep infinity;;   # the tunnel itself (ssh -N gives no command)
  *)    echo "not allowed"; exit 1;;
esac
