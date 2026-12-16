#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
docker compose version >/dev/null
case "${1:-build}" in
 build) docker compose build app ;;
 offline)
   [[ -f GuanShu-2.8.6-images-amd64.tar.xz && "$(uname -m)" == x86_64 ]] || { echo "请在 x86_64 主机把镜像包放在脚本旁并命名为 GuanShu-2.8.6-images-amd64.tar.xz"; exit 1; }
   sha256sum --check images.sha256
   docker load --input GuanShu-2.8.6-images-amd64.tar.xz
   ;;
 start) docker image inspect guanshu-app:2.8.6 >/dev/null ;;
 *) echo '用法 bash deploy.sh [build|offline|start]'; exit 1 ;;
esac
mkdir -p secrets deploy
chmod 700 secrets
chmod 755 deploy
if [[ -f deploy/guanshu.mobileconfig ]]; then chmod 644 deploy/guanshu.mobileconfig; fi
if [[ ! -s secrets/tunnel.token ]]; then
  read -rsp '在此粘贴 Cloudflare Tunnel 的令牌（隐藏输入，仅令牌本身） ' CF_TOKEN
  printf '\n'
  [[ "$CF_TOKEN" =~ ^[a-zA-Z0-9_+/=-]{40,}$ ]] || { echo "格式异常，请只粘贴令牌"; exit 1; }
  printf '%s' "$CF_TOKEN" >secrets/tunnel.token
  unset CF_TOKEN
fi
if (( EUID == 0 )); then
  chown 65532:65532 secrets/tunnel.token
elif [[ "$(stat -c %u secrets/tunnel.token)" != "$EUID" ]]; then
  echo "令牌文件属于其他用户，请由原部署用户运行"; exit 1
fi
chmod 600 secrets/tunnel.token
export TUNNEL_UID="$(stat -c %u secrets/tunnel.token)"
export TUNNEL_GID="$(stat -c %g secrets/tunnel.token)"
docker compose config --quiet
if [[ "${1:-build}" == offline ]]; then
  docker compose up -d --no-build --pull never
else
  docker compose up -d --no-build
fi
docker compose ps
echo '请确认 Cloudflare 路由可用。若需初始化，在私人 SSH 窗口执行以下命令读取一次性地址'
echo 'docker compose exec -T app cat /data/first-login.txt'
echo '安装中心 https://guanshu.aikstar.com/install'
