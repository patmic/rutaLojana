#!/usr/bin/env bash
# Publishes the committed version of the demos. Usage: deploy/deploy.sh <ssh key> <user@host>
# Touches only /opt/webs. The proxy file is installed apart, once the DNS names exist (see webs.caddy).
set -euo pipefail
KEY=${1:?ssh key}; HOST=${2:?user@host}
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes "$HOST")
cd "$(dirname "${BASH_SOURCE[0]}")/.."
# git archive only takes a tree from the top folder, so the tree is resolved here first.
TREE=$(git rev-parse HEAD:./)
git -C "$(git rev-parse --show-toplevel)" archive --format=tar.gz "$TREE" | "${SSH[@]}" '
  set -eu
  sudo mkdir -p /opt/webs/next /opt/webs/deploy
  sudo find /opt/webs/next -mindepth 1 -delete
  sudo tar -xzf - -C /opt/webs/next
  sudo cp /opt/webs/next/deploy/compose.yml /opt/webs/deploy/compose.yml
  sudo rm -rf /opt/webs/previous
  if [ -d /opt/webs/app ]; then sudo mv /opt/webs/app /opt/webs/previous; fi
  sudo mv /opt/webs/next /opt/webs/app
  cd /opt/webs/deploy
  sudo docker compose build --quiet
  sudo docker compose up -d --wait
  sudo docker compose ps'
