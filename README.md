# 观数 V2.8.5

个人部署版，适用于香港 Linux 服务器。香港和澳门的研究、历史记录及个人账本分别保存。历史表现不能保证未来命中。澳门数据来自第三方，缺少已核实的官方销售日程。

## 登录与新增用户

登录页填写用户名和密码后，输入或粘贴完整的 6 位动态码会自动提交。每组动态码只能使用一次。用户管理等敏感操作仍需手动确认。

管理员进入「账户安全 → 用户管理 → 新增用户」，填写新用户名和权限，使用自己的密码和新动态码确认。把一次性链接私下交给新用户。链接有效期为 24 小时，由用户自行设密码、绑定验证器并保存恢复码。丢失链接可撤回待激活邀请再新增。

多账号使用同一加密数据文件，后端依据会话区分个人记录。公开开奖资料共享，个人预判、账本、预算、偏好和导出仅限本人。管理员可以管理账号状态和权限。服务器系统管理员持有数据文件和密钥，请妥善保护主机和备份。

## 已使用 Nginx 18765 的服务器升级

在已部署的服务器上执行以下命令。保留原数据卷、证书和反代配置，只重建应用。

```bash
cd /opt/guanshu && git pull --ff-only && docker compose -f compose.yaml -f compose.origin.yaml up -d --build --no-deps --wait --wait-timeout 120 app
```

打开[手机安装中心](https://guanshu.aikstar.com/install)或用系统相机扫描[观数安装码](docs/install.png)。此码指向 guanshu.aikstar.com，其他域名请使用自己网站的 /install 页面生成的二维码。iPhone 请用 Safari 分享到主屏幕，安卓请用 Chrome 菜单安装或添加到主屏幕。

### 启用 iPhone 描述文件（可选）

完成上述升级后，在香港源站以 root 执行 `cd /opt/guanshu && bash ios18765.sh`。仅适用于此域名和 cert18765.sh 申请的证书。已有独立描述文件签名的部署应保留原方案，此脚本会替换 deploy/guanshu.mobileconfig。

脚本用宿主机 OpenSSL 和现有域名证书签署只含可移除网页图标的 Web Clip，私钥留在宿主机。应用校验签名、信任链和完整内容后提供下载。Certbot 续约钩子会再次运行签名脚本，需保持应用运行以及 /opt/guanshu 由 root 管理。续约时若应用不可用，恢复后重新运行签名命令。

在 Safari 打开 [iPhone 安装页](https://guanshu.aikstar.com/install/ios)，点下载并允许，在 8 分钟内进入设置确认。CMS 签名不代表 Apple 官方认证，iOS 可能不信任 TLS 证书的签名用途。如显示未验证，请取消，改用 Safari 分享 → 添加到主屏幕。

## 从 GitHub 部署

使用安装了 Git、Docker Compose v2 和 flock 的服务器。仓库公开，可直接克隆，无需 GitHub 登录。Cloudflare 连接器令牌只保存在服务器本地。

首次安装前在 Cloudflare Tunnel 添加公开应用路由，主机名为 guanshu.aikstar.com，服务为 http://app:8765，启用 HTTPS 并绕过缓存。此方式不占用宿主机 80 和 443 端口。仓库不含离线镜像，首次构建需要联网。

以下命令在 root 私有终端执行。已有 /opt/guanshu 时先备份，保留原项目名和数据卷。不要在已有目录上直接覆盖。

```bash
set -e
docker compose version
test ! -e /opt/guanshu
git clone --depth 1 https://github.com/kevinkuang17-hub/guanshu.git /opt/guanshu
cd /opt/guanshu
chmod 700 /opt/guanshu
bash GuanShu-proxy.sh --version
bash GuanShu-proxy.sh tunnel
docker compose ps
```

仅在服务器隐藏输入中粘贴 Cloudflare 连接器令牌。隧道上线后在私人 SSH 窗口读取一次性地址。

```bash
cd /opt/guanshu
docker compose exec -T app cat /data/first-login.txt
```

使用一次性地址设置管理员密码、绑定验证器、妥善保存恢复码。初始化完成后该文件会被删除。普通入口为 https://guanshu.aikstar.com/ 。请检查实际采集状态并定期备份数据卷 guanshu_data。

## 更新

确认上游提交可信并备份数据卷后，在原部署目录运行。以下命令适用于 Tunnel 方式。更新会重启应用，登录会话会失效。

```bash
set -e
cd /opt/guanshu
git pull --ff-only
docker compose build app
bash GuanShu-proxy.sh tunnel
docker compose ps
```

勿提交用户数据、签名证书、恢复码、令牌或备份。不要执行 docker compose down -v。其他反代选项见《快速部署.md》。

## 已停止 Tunnel，使用 Cloudflare 源站端口重写 18765

适用于现有默认项目 guanshu 和数据卷 guanshu_data。确认 DNS 橙云指向服务器，源站规则仅将本站的回源端口改为 18765，SSL/TLS 使用完全（严格），边缘强制 HTTPS。仅允许 Cloudflare 官方回源网段访问 TCP 18765。不要对公网开放 18766。Nginx 需要 systemd 管理，且包含 /etc/nginx/conf.d/*.conf。证书应由可信机构或 Cloudflare Origin CA 签发并覆盖本站域名。不要向 Git 提交证书或私钥。

在服务器本地准备 tls/fullchain.pem、tls/privkey.pem，或使用现有匹配证书。脚本还会检查 /etc/letsencrypt/live 下的本站及父域名目录、/root。也可以在脚本后依次传入证书链与私钥的绝对路径。

```bash
cd /opt/guanshu
git pull --ff-only
bash origin18765.sh
```

应用将短暂重建，登录会话及未使用的初始化地址将失效。脚本在 .env 中选择 compose.origin.yaml，不启动 Tunnel。此方式升级使用 git pull --ff-only、docker compose build app、bash origin18765.sh，请跳过上文 Tunnel 命令。用 curl -fsS https://guanshu.aikstar.com/public 验证公网入口。

### 自动申请及续约源站证书

已停止 Tunnel 的 18765 方案可在 Debian/Ubuntu 的 systemd 主机上直接运行下列命令。要求使用系统包版 Certbot。服务端可出站访问 Cloudflare API 与 Let’s Encrypt。首次签发后会执行 origin18765.sh，短暂重建应用。日常续约只重载 Nginx。

```bash
cd /opt/guanshu
git pull --ff-only
bash cert18765.sh
```

在 Cloudflare 个人资料 → API 令牌 → 创建令牌中选择编辑区域 DNS 模板。保留区域 DNS 编辑权限，仅授权 aikstar.com。使用 DNS-01 验证，无需开放 80、443 或暂停橙云。仅在服务器的隐藏输入中粘贴令牌，不要用 Tunnel 令牌或 Global API Key。令牌可修改授权域的 DNS，请保护好服务器。输入联系邮箱、确认订户协议。凭据保存在 /etc/letsencrypt/guanshu-18765/cloudflare.ini，权限 600，自动续约需要保留有效凭据。更换令牌使用 bash cert18765.sh rotate，然后执行续约演练。切勿公开凭据文件。

证书名称为 guanshu-origin-18765。certbot.timer 定时检查续约条件，实际成功续约后通过专属 deploy hook 校验 Nginx 配置并重载。续约演练使用 Let’s Encrypt 测试环境，并在成功后单独运行本地重载钩子，不替换正式证书。

```bash
bash cert18765.sh test
systemctl list-timers --all certbot.timer
journalctl -u certbot.service -n 40 --no-pager
curl -fsS https://guanshu.aikstar.com/public
```
