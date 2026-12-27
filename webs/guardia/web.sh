#!/usr/bin/env bash
# One command for the published sites. Run from any folder of the repository:
#   guardia/web.sh publicar        build centro/ and upload it
#   guardia/web.sh aplicar         upload the guard itself and reload it
#   guardia/web.sh baja <slug> [motivo]   take one site down now (reversible)
#   guardia/web.sh alta <slug>     bring it back
#   guardia/web.sh estado          server summary
#   guardia/web.sh respaldo        copy the orders and the visit notes on the server and download the copies to respaldos/ (outside git)
#   guardia/web.sh enlace          private link of the board
set -euo pipefail
HOST=${WEBS_HOST:?set WEBS_HOST=user@server}; KEY=${WEBS_KEY:?set WEBS_KEY=path to the ssh key}
S=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes "$HOST")
G='sudo python3 -I /opt/webs-guardia/guardia.py'
cd "$(dirname "${BASH_SOURCE[0]}")/.."
case ${1:-} in
  publicar)
    npm --prefix centro run build
    test "$(ls centro/dist/og | wc -l)" -ge 1 && test -f centro/dist/trafico/index.html
    # Copied inside the same folder: the container keeps its mount.
    tar -czf - -C centro/dist . | "${S[@]}" 'set -eu; T=$(mktemp -d); tar -xzf - -C "$T"; sudo mkdir -p /opt/webs-guardia/sitio; sudo rsync -a --delete --delay-updates --chown=root:root --chmod=D755,F644 "$T"/ /opt/webs-guardia/sitio/; rm -rf "$T"; sudo du -sh /opt/webs-guardia/sitio' ;;
  aplicar)
    tar -czf - -C guardia . | "${S[@]}" 'set -eu; D=/opt/webs-guardia; T=$(mktemp -d); tar -xzf - -C "$T"; sudo mkdir -p $D/avisos $D/sitio $D/publico $D/logs $D/nginx $D/datos
      # A configuration that nginx refuses stops here, before anything is replaced.
      if [ -f $D/nginx/tablero.conf ]; then sudo docker run --rm --network none --tmpfs /var/log/guardia -v "$T/nginx.conf:/etc/nginx/nginx.conf:ro" -v "$D/nginx:/etc/nginx/guardia:ro" nginx:stable-alpine nginx -t; fi
      python3 -I -m py_compile "$T/guardia.py" && rm -rf "$T/__pycache__"
      sudo install -d -m 700 $D/previo; for f in guardia.py sitios.json caddy.plantilla compose.yml nginx.conf; do sudo cp -p $D/$f $D/previo/ 2>/dev/null || true; done
      for f in guardia.py sitios.json caddy.plantilla compose.yml; do sudo install -m 644 "$T/$f" "$D/$f"; done
      sudo cp "$T"/avisos/*.html $D/avisos/; sudo touch $D/nginx.conf; sudo sh -c "cat $T/nginx.conf > $D/nginx.conf"
      sudo cp "$T"/webs-guardia.service "$T"/webs-guardia.timer /etc/systemd/system/; rm -rf "$T"
      sudo python3 -I $D/guardia.py archivos; cd $D
      # If the new guard does not answer, the previous one returns by itself: every site depends on it.
      if ! sudo docker compose up -d --wait; then
        sudo docker logs --tail 5 webs-guardia; for f in guardia.py sitios.json caddy.plantilla compose.yml; do sudo cp -p $D/previo/$f $D/$f; done; sudo sh -c "cat $D/previo/nginx.conf > $D/nginx.conf"
        sudo docker compose up -d --force-recreate --wait; echo "El guardia nuevo no arrancó; quedó el anterior."; exit 1
      fi
      sudo python3 -I $D/guardia.py aplicar; sudo systemctl daemon-reload; sudo systemctl enable --now webs-guardia.timer' ;;
  baja|alta) [[ ${2:-} =~ ^[a-z0-9-]+$ ]] || { echo "Falta el nombre corto de la web (guardia/REGISTRO.md)"; exit 1; }
    M=$(printf %s "${*:3}" | tr -cd '[:alnum:] .,áéíóúñÁÉÍÓÚÑ-'); "${S[@]}" "$G $1 $2 '$M'" ;;
  estado) "${S[@]}" "sudo python3 -c \"import json;d=json.load(open('/opt/webs-guardia/publico/estado.json'));print(d['servidor'],d['gb_hoy'],'GB hoy',len(d['sitios']),'webs');print('\n'.join(d['avisos']) or 'Todo en orden')\"" ;;
  respaldo) "${S[@]}" "$G respaldo"; mkdir -p respaldos; "${S[@]}" 'sudo tar -cf - -C /opt/webs-guardia/respaldos .' | tar -xf - -C respaldos; ls respaldos ;;
  enlace) "${S[@]}" "$G enlace" ;;
  *) sed -n '2,9p' guardia/web.sh; exit 1 ;;
esac
