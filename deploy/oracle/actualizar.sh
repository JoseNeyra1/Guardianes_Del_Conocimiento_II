#!/usr/bin/env bash
# v0.21.0: actualiza el juego en el servidor de Oracle con el código de /tmp/gdc.tgz.
# Lo corre GitHub Actions (.github/workflows/deploy-oracle.yml) por SSH; también sirve a mano.
# Compila en una carpeta aparte: si la compilación falla, la versión que está en línea sigue igual.
set -euo pipefail

cd ~
rm -rf gdc.new
mkdir gdc.new
tar -xzf /tmp/gdc.tgz -C gdc.new
rm -f /tmp/gdc.tgz
# El .env (contraseñas, GAME_DEBUG) vive solo en el servidor
cp gdc/deploy/oracle/.env gdc.new/deploy/oracle/.env

C="sudo docker compose -f deploy/oracle/docker-compose.yml --env-file deploy/oracle/.env"

echo "== Compilando la imagen nueva (la versión actual sigue en línea) =="
(cd gdc.new && $C build app)

echo "== Cambiando de versión =="
rm -rf gdc.old
mv gdc gdc.old
mv gdc.new gdc
cd gdc
$C up -d

echo "== Esperando a que el juego responda =="
for i in $(seq 1 30); do
  state=$(sudo docker inspect -f '{{.State.Health.Status}}' oracle-app-1 2>/dev/null || echo none)
  if [ "$state" = healthy ]; then
    echo "Juego en línea: $(grep -o '"version": *"[^"]*"' package.json)"
    sudo docker image prune -f >/dev/null
    exit 0
  fi
  sleep 5
done
echo "El juego no quedó sano en 150 s"; sudo docker logs --tail 30 oracle-app-1; exit 1
