#!/usr/bin/env bash
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")"
if [[ ${1:-} == --version ]]; then cat VERSION; exit 0; fi
echo "观数 V$(cat VERSION)"
[[ $EUID == 0 ]] || { echo "请用 sudo 或 root 运行"; exit 1; }
exec 9>.proxy.lock
flock -n 9 || exit 1
host=guanshu.aikstar.com
case "${1:-}" in
tunnel)
  export COMPOSE_FILE=compose.yaml
  docker compose config --services | grep -qx tunnel
  if [[ -e .env ]] && grep -q 'COMPOSE_FILE' .env && ! grep -qxF 'COMPOSE_FILE=compose.yaml:compose.nginx.yaml' .env; then
    echo "检测到自定义 Compose 配置，保留原文件，请先核对。"; exit 1
  fi
  mode=start
  if ! docker image inspect guanshu-app:4.4.0 cloudflare/cloudflared:2026.12.0 >/dev/null 2>&1; then
    if [[ -f GuanShu-4.4.0-images-amd64.tar.xz ]]; then mode=offline; else mode=build; fi
  fi
  bash deploy.sh "$mode"
  if [[ -f .env ]] && grep -qxF 'COMPOSE_FILE=compose.yaml:compose.nginx.yaml' .env; then
    sed -i".before-tunnel-$(date +%s)" '/^COMPOSE_FILE=compose\.yaml:compose\.nginx\.yaml$/d' .env
  fi
  echo "请在 Cloudflare 检查隧道在线状态与路由 $host → http://app:8765"
  ;;
nginx)
  systemctl is-active --quiet nginx || { echo "宿主机 nginx 服务未在运行，不接管端口。"; exit 1; }
  file=/etc/nginx/conf.d/guanshu.conf
  if [[ -e "$file" || -L "$file" ]]; then
    cmp -s guanshu.conf "$file" || { echo "已存在不同配置，未覆盖"; exit 1; }
  fi
  curl --noproxy '*' -fsS --max-time 6 -H "Host: $host" -H 'X-Forwarded-Proto: https' http://127.0.0.1:18765/public | grep -q '"setup"'
  test -s tls/privkey.pem && test -s tls/fullchain.pem || { echo "请先放置 tls/fullchain.pem 和 tls/privkey.pem"; exit 1; }
  openssl x509 -in tls/fullchain.pem -noout -checkend 0
  openssl x509 -in tls/fullchain.pem -noout -checkhost "$host" | grep -q 'does match' || { echo "证书域名不匹配"; exit 1; }
  created=0
  rollback(){
    if ((created)); then
      if cmp -s guanshu.conf "$file"; then
        mv "$file" "$file.failed-$(date +%s)"
        nginx -t && systemctl reload nginx
      fi
    fi
  }
  trap rollback EXIT
  if [[ ! -e "$file" ]]; then
    nginx -t
    install -m 644 guanshu.conf "$file"
    created=1
  fi
  config=$(nginx -T 2>&1) || { nginx -t; exit 1; }
  grep -qF "# configuration file $file:" <<< "$config" || { echo "nginx.conf 未包含此文件"; exit 1; }
  if grep -iF 'conflicting server name "guanshu.aikstar.com"' <<< "$config" >/dev/null; then
    echo "已有同域名配置，已停止"; exit 1
  fi
  nginx -t && systemctl reload nginx || exit 1
  for i in 1 2 3 4 5; do
    if curl -kfsS --max-time 4 --noproxy '*' --resolve "$host:443:127.0.0.1" "https://$host/public" | grep -q '"setup"'; then
      created=0
      echo "本机反向代理已生效，请从公网验证 https://$host/public"
      exit 0
    fi
    sleep 1
  done
  echo "本机反代检查失败，回退本次新增站点"; exit 1
  ;;
*) echo "请选择 tunnel 或 nginx"; exit 1 ;;
esac
