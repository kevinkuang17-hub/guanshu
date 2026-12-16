#!/usr/bin/env bash
# Debian/Ubuntu systemd + packaged Certbot. Never take credentials on the command line.
set +x
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")"
die(){ echo "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || die '请以 root 运行'
host=guanshu.aikstar.com
name=guanshu-origin-18765
base=/etc/letsencrypt
live=$base/live/$name
cred=$base/guanshu-18765/cloudflare.ini
hook=$base/renewal-hooks/deploy/guanshu-18765
site=/etc/nginx/conf.d/guanshu-18765.conf
cb=/usr/bin/certbot
case "${1:-install}" in
  test)
    [[ -f $base/renewal/$name.conf ]] || die '尚未完成签发'
    systemctl is-active --quiet certbot.timer || die 'certbot.timer 未运行'
    "$cb" renew --cert-name "$name" --dry-run
    RENEWED_LINEAGE="$live" "$hook"
    echo '续约演练和 Nginx 重载成功'
    exit 0 ;;
  install|rotate) ;;
  *) die '用法 bash cert18765.sh [install|test|rotate]' ;;
esac
exec 8>/run/guanshu-cert18765.lock
flock -n 8 || die '证书配置正在运行'
systemctl is-active --quiet nginx || die '请先确认 nginx.service 正常'
nginx -t
if [[ -e $site ]] && ! grep -Fq "ssl_certificate $live/fullchain.pem;" "$site"; then
  die '已有其他来源的站点证书配置，未更改'
fi
if [[ -f $base/renewal/$name.conf ]] && ! grep -Fq "$cred" "$base/renewal/$name.conf"; then
  die '已有同名 Certbot 配置，未覆盖'
fi
if [[ ! -x $cb ]] || ! "$cb" plugins 2>/dev/null | grep -w dns-cloudflare >/dev/null; then
  if command -v certbot >/dev/null && [[ $(command -v certbot) != "$cb" ]]; then
    die '检测到非系统包版 Certbot，为避免安装冲突请先核对'
  fi
  command -v apt-get >/dev/null || die '此脚本适用于 Debian 或 Ubuntu'
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y certbot python3-certbot-dns-cloudflare
fi
"$cb" plugins | grep -w dns-cloudflare >/dev/null || die 'DNS 插件未加载'
install -d -m 700 "$(dirname "$cred")"
mkdir -p "$(dirname "$hook")"
tmp=$(mktemp -d "$(dirname "$cred")/tmp.XXXXXXXX")
trap 'rm -f "$tmp/token" "$tmp/hook"; rmdir "$tmp"' EXIT
if [[ ! -s $cred || ${1:-} == rotate ]]; then
  echo "仅需 $host 所属 aikstar.com 的 DNS 编辑 API 令牌。不要粘贴 Tunnel 令牌或全局密钥。"
  IFS= read -rsp 'Cloudflare API Token（隐藏输入） ' secret </dev/tty
  printf '\n'
  [[ $secret =~ ^[A-Za-z0-9_-]{20,180}$ ]] || die '令牌格式异常，未保存'
  printf 'dns_cloudflare_api_token = %s\n' "$secret" > "$tmp/token"
  unset secret
  chmod 600 "$tmp/token"
  mv "$tmp/token" "$cred"
fi
chmod 600 "$cred"
cat > "$tmp/hook" <<'HOOK'
#!/bin/sh
set -eu
[ "${RENEWED_LINEAGE:-}" = /etc/letsencrypt/live/guanshu-origin-18765 ] || exit 0
/usr/sbin/nginx -t
/usr/bin/systemctl reload nginx
HOOK
if [[ -e $hook ]] && ! cmp -s "$hook" "$tmp/hook"; then die '已有不同的同名续约脚本，未覆盖'; fi
install -m 700 "$tmp/hook" "$hook"
systemctl enable --now certbot.timer
systemctl is-active --quiet certbot.timer || die '定时器启动失败'
opts=()
if [[ ! -f $base/renewal/$name.conf ]]; then
  IFS= read -rp 'Let’s Encrypt 联系邮箱 ' email </dev/tty
  [[ $email == ?*@?*.?* && $email != *' '* ]] || die '请填写有效邮箱'
  echo '请阅读 https://letsencrypt.org/repository/ 中的订户协议。'
  IFS= read -rp '同意协议并申请证书？输入 yes 继续 ' agree </dev/tty
  [[ $agree == yes ]] || die '未提交申请'
  opts+=(--agree-tos --email "$email")
fi
"$cb" certonly --non-interactive --keep-until-expiring --cert-name "$name" \
  --dns-cloudflare --dns-cloudflare-credentials "$cred" \
  --dns-cloudflare-propagation-seconds 60 -d "$host" "${opts[@]}"
grep -Fq "$cred" "$base/renewal/$name.conf" || die '请检查续约配置中的 DNS 凭据路径'
bash origin18765.sh "$live/fullchain.pem" "$live/privkey.pem"
openssl x509 -in "$live/fullchain.pem" -noout -dates
systemctl list-timers --all certbot.timer --no-pager
echo '已启用自动续约。验证命令：bash cert18765.sh test'
