#!/usr/bin/env bash
# Migrate the default, already-running guanshu Compose service to HTTPS origin mode.
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
die(){ echo "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || die '请以 root 运行'
exec 9>.proxy.lock
flock -n 9 || die '已在配置中'
host=guanshu.aikstar.com
site=/etc/nginx/conf.d/guanshu-18765.conf
for tool in docker nginx curl openssl systemctl ss; do command -v "$tool" >/dev/null || die "缺少 $tool"; done
systemctl is-active --quiet nginx || die '请先确认宿主机 nginx.service 正在运行，脚本不会启动其他 Nginx'
[[ -d /etc/nginx/conf.d ]] || die '找不到标准 Nginx 配置目录'
nginx -t
[[ -z ${COMPOSE_FILE:-} && ! -L .env ]] || die '发现自定义 Compose 环境，请先复核'
mode='COMPOSE_FILE=compose.yaml:compose.origin.yaml'
if [[ -f .env ]] && grep -q COMPOSE_FILE .env; then
  grep -qxF "$mode" .env || die '已有其他 COMPOSE_FILE 设置，不自动覆盖'
fi
id=$(docker compose ps -q app)
[[ -n "$id" ]] || die '未找到运行中的 app，请确认部署目录'
[[ $(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' "$id") == guanshu_data ]] || die '非默认数据卷，请人工确认'
[[ -z $(docker compose --profile tunnel-only ps -q tunnel) ]] || die '请先停止 tunnel'
origin=(docker compose -f compose.yaml -f compose.origin.yaml)
"${origin[@]}" config --quiet
[[ $("${origin[@]}" ps -q app) == "$id" ]] || die '项目名不一致'
if [[ -n $(ss -H -lnt 'sport = :18766') ]]; then
  docker port "$id" 8765/tcp | grep -qxF '127.0.0.1:18766' || die '18766 已被其他服务使用'
fi
if [[ ! -f $site && -n $(ss -H -lnt 'sport = :18765') ]]; then die '18765 已有服务，未覆盖'; fi
if [[ $# == 2 ]]; then
  cert=$1; key=$2
elif [[ $# == 0 ]]; then
  cert=
  for dir in /etc/letsencrypt/live/guanshu-origin-18765 "$PWD/tls" "/etc/letsencrypt/live/$host" /etc/letsencrypt/live/aikstar.com /root; do
    if [[ -s $dir/fullchain.pem && -s $dir/privkey.pem ]] &&
       openssl x509 -in "$dir/fullchain.pem" -noout -checkhost "$host" 2>/dev/null | grep -q 'does match'; then
      cert=$dir/fullchain.pem; key=$dir/privkey.pem; break
    fi
  done
  [[ -n $cert ]] || die "未发现匹配证书。自动申请请执行 bash cert18765.sh。已有证书请执行 bash origin18765.sh /证书绝对路径 /私钥绝对路径"
else die '请同时提供证书链和私钥的绝对路径'; fi
for path in "$cert" "$key"; do
  [[ $path =~ ^/[a-zA-Z0-9_./+-]+$ && -s $path ]] || die '证书路径无效'
done
openssl x509 -in "$cert" -noout -checkend 0
openssl x509 -in "$cert" -noout -checkhost "$host" | grep -q 'does match' || die '证书域名不匹配'
tmp=$(mktemp -d)
new=0; changed=0; envchanged=0; success=0
finish(){
  set +e
  if (( !success )); then
    if ((new)) && cmp -s "$tmp/site" "$site"; then
      mv "$site" "$site.failed-$(date +%s)"
      nginx -t && systemctl reload nginx
    fi
    if ((envchanged)); then
      if [[ -f $tmp/env ]]; then cp -p "$tmp/env" .env; else mv .env "$tmp/unused"; fi
    fi
    if ((changed)); then docker compose up -d --no-build --no-deps app; fi
  fi
  rm -f "$tmp/site" "$tmp/env" "$tmp/unused"
  rmdir "$tmp"
}
trap finish EXIT
sed -e '1,5d' -e 's/listen 443 ssl;/listen 18765 ssl;/' \
 -e 's/127.0.0.1:18765/127.0.0.1:18766/' \
 -e "s|/opt/guanshu/tls/fullchain.pem|$cert|" \
 -e "s|/opt/guanshu/tls/privkey.pem|$key|" guanshu.conf > "$tmp/site"
if [[ -e $site || -L $site ]]; then
  cmp -s "$tmp/site" "$site" || die "已存在其他配置 $site，未覆盖"
else
  install -m 644 "$tmp/site" "$site"
  new=1
fi
nginx -t
conf=$(nginx -T 2>&1)
grep -qF "# configuration file $site:" <<< "$conf" || die '当前 nginx.conf 未包含该站点'
if grep -iF 'conflicting server name "guanshu.aikstar.com"' <<< "$conf" >/dev/null; then die '相同域名监听冲突'; fi
if ! grep -qxF "$mode" .env 2>/dev/null; then
  if [[ -f .env ]]; then cp -p .env "$tmp/env"; fi
  envchanged=1
  printf '\n%s\n' "$mode" >> .env
  changed=1
fi
"${origin[@]}" up -d --no-deps --no-build --wait --wait-timeout 90 app
curl --noproxy '*' -fsS --max-time 6 -H "Host: $host" -H 'X-Forwarded-Proto: https' http://127.0.0.1:18766/public | grep -q '"setup"'
systemctl reload nginx
pin=$(openssl x509 -in "$cert" -pubkey -noout | openssl pkey -pubin -outform DER | openssl dgst -sha256 -binary | openssl base64 -A)
for i in {1..6}; do
  if curl --noproxy '*' --pinnedpubkey "sha256//$pin" --resolve "$host:18765:127.0.0.1" -kfsS --max-time 5 "https://$host:18765/public" | grep -q '"setup"'; then
    success=1
    echo "本机 HTTPS 18765 验证通过，请验证橙云入口 https://$host/public"
    exit 0
  fi
  sleep 1
done
die '本机 HTTPS 检查失败，尝试回退本次变更'
