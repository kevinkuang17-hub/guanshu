#!/bin/bash
# Run on the origin host after deploying the app. Never mount TLS keys in Docker.
set -euo pipefail
umask 077
live=/etc/letsencrypt/live/guanshu-origin-18765
if [[ ${1:-} == renew && ${RENEWED_LINEAGE:-} != "$live" ]]; then exit 0; fi
cd /opt/guanshu
[[ $EUID == 0 && ! -L deploy && -d deploy ]] || { echo '请以 root 检查 deploy 目录'; exit 1; }
exec 9>/run/guanshu-clip.lock
flock 9
host=guanshu.aikstar.com
openssl verify -purpose sslserver -verify_hostname "$host" -untrusted "$live/chain.pem" "$live/cert.pem"
tmp=$(mktemp -d deploy/.clip.XXXXXXXX)
trap 'rm -f "$tmp/clip" "$tmp/signed" "$tmp/check" "$tmp/hook"; rmdir "$tmp"' EXIT
python3 -I webclip.py > "$tmp/clip"
openssl cms -sign -binary -nodetach -md sha256 -outform DER -in "$tmp/clip" \
  -signer "$live/cert.pem" -inkey "$live/privkey.pem" -certfile "$live/chain.pem" -out "$tmp/signed"
openssl cms -verify -binary -inform DER -purpose any -in "$tmp/signed" -out "$tmp/check"
cmp "$tmp/clip" "$tmp/check"
docker compose -f compose.yaml -f compose.origin.yaml exec -T app python -c \
 'import sys,os,distribution; distribution.verify(sys.stdin.buffer.read(),os.environ["PUBLIC_ORIGIN"])' < "$tmp/signed"
chmod 755 deploy
chmod 644 "$tmp/signed"
mv -f "$tmp/signed" deploy/guanshu.mobileconfig
if [[ ${1:-} != renew ]]; then
  hook=/etc/letsencrypt/renewal-hooks/deploy/guanshu-webclip
  mkdir -p "$(dirname "$hook")"
  printf '%s\n' '#!/bin/sh' 'exec /bin/bash /opt/guanshu/ios18765.sh renew' > "$tmp/hook"
  if [[ -e $hook ]] && ! cmp -s "$hook" "$tmp/hook"; then echo '已有不同的续约脚本，未覆盖'; exit 1; fi
  install -m 700 "$tmp/hook" "$hook"
fi
curl -fsS --resolve "$host:18765:127.0.0.1" --max-time 15 "https://$host:18765/guanshu.mobileconfig" | cmp - deploy/guanshu.mobileconfig
echo '签名、应用验证及源站下载成功。请在 iPhone Safari 打开 https://guanshu.aikstar.com/install/ios'
