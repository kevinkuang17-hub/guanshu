#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
export COMPOSE_FILE=compose.yaml:compose.nginx.yaml
docker compose config --quiet
if [[ -n "$(docker compose --profile tunnel-only ps -q tunnel)" ]]; then
  echo "已有 Tunnel 在运行，请先确认切换方案。"; exit 1
fi
mkdir -p deploy
chmod 755 deploy
if [[ -f deploy/guanshu.mobileconfig ]]; then chmod 644 deploy/guanshu.mobileconfig; fi
case "${1:-build}" in
  build) docker compose build app ;;
  offline)
    [[ "$(uname -m)" == x86_64 ]] || { echo "此镜像仅支持 AMD64"; exit 1; }
    sha256sum -c images.sha256
    docker load -i GuanShu-2.8.6-images-amd64.tar.xz ;;
  start) docker image inspect guanshu-app:2.8.6 >/dev/null ;;
  *) echo '用法 bash nginx-app.sh [build|offline|start]'; exit 1 ;;
esac
docker compose up -d --no-build --wait --wait-timeout 90 app
docker compose ps
curl -fsS -H 'Host: guanshu.aikstar.com' -H 'X-Forwarded-Proto: https' http://127.0.0.1:18765/public
echo
