# 观数 V2.8.2

私有部署版，适用于香港 Linux 服务器。香港和澳门的研究、历史记录及个人账本分别保存。历史表现不能保证未来命中。澳门数据来自第三方，缺少已核实的官方销售日程。

## 从 GitHub 部署

使用安装了 Git、Docker Compose v2、flock 和 GitHub CLI 的服务器。使用有仓库读取权限的账号登录 GitHub CLI，或使用该仓库的只读部署密钥。不要将 GitHub 凭证拼接到链接中。

首次安装前在 Cloudflare Tunnel 添加公开应用路由，主机名为 guanshu.aikstar.com，服务为 http://app:8765，启用 HTTPS 并绕过缓存。此方式不占用宿主机 80 和 443 端口。仓库不含离线镜像，首次构建需要联网。

以下命令在 root 私有终端执行。已有 /opt/guanshu 时先备份，保留原项目名和数据卷。不要在已有目录上直接覆盖。

```bash
set -e
docker compose version
gh auth status || gh auth login --hostname github.com --git-protocol https --web
gh auth setup-git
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
