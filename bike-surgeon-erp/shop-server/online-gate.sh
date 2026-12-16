#!/bin/bash
# The ONLY thing the shop server's login (bsshop) may run on the online server (its key is fixed to this, through sudo).
# ping = is the link there; kit = today's copy of everything for the shop (a tar stream); nothing else.
set -u
case "${SSH_ORIGINAL_COMMAND:-}" in
  ping) echo pong;;
  kit)  exec /usr/local/sbin/bs-shop-kit;;
  codever) git -C /root/bike-surgeon-erp-src rev-parse HEAD 2>/dev/null; stat -c %Y /home/bikesurgeon-panel/htdocs/*/front-door/server/index.js 2>/dev/null | head -1;;
  code) exec /usr/local/sbin/bs-shop-kit code;;
  "rsync --server "*)
    # files from the shop (bill pictures, job card photos, uploads) into the same folder here, as that folder's owner; only
    # receiving, only these places, never a delete
    set -f; A=($SSH_ORIGINAL_COMMAND); D=${A[${#A[@]}-1]}
    case " $SSH_ORIGINAL_COMMAND " in *" --sender "*|*"--delete"*|*"--remove"*) echo "not allowed"; exit 1;; esac
    case "$D" in /home/bikesurgeon-panel/*|/home/bikesurgeon-inventory/*|/home/bikesurgeon-billing/htdocs/billing.bikesurgeon.online/bills/*|/home/bikesurgeon-api/*) ;; *) echo "not allowed"; exit 1;; esac
    case "$D" in *..*) echo "not allowed"; exit 1;; esac
    T=$D; while [ ! -d "$T" ]; do T=$(dirname "$T"); done
    exec runuser -u "$(stat -c %U "$T")" -- "${A[@]}";;
  "")   echo "Bike Surgeon shop link: open (tunnel only)."; exec sleep infinity;;   # the tunnel itself (ssh -N gives no command)
  *)    echo "not allowed"; exit 1;;
esac
