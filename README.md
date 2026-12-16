# 观数 ULTRA V4.0.0

个人部署版，适用于香港 Linux 服务器。香港和澳门的研究、历史记录及个人账本分别保存。历史表现不能保证未来命中。澳门数据来自第三方，缺少已核实的官方销售日程。

## ULTRA 4.0.0

已有 18765 源站部署可在原目录升级，保留原数据卷和密钥。升级前请确认已有可恢复的私有备份。

```bash
cd /opt/guanshu && git pull --ff-only && docker compose -f compose.yaml -f compose.origin.yaml up -d --build --no-deps --wait --wait-timeout 120 app
```

### ULTRA 版本变化

- 「数据源 → 澳门」展示最近 30 份快讯的来源标注时间、本机首次获取时间、历史库首次入库时间及 60 秒内取得的期数。中位数和 P95 使用最近秩，未收到快讯的期次不计，补采和服务器停机时间也会影响延迟。
- 从 21:32 起经过 90 秒，若当期接口仍为旧期、网络不可用或返回 502–504，最多每五分钟尝试一次同一发布方的年度接口。仍须通过期号、时间、序列和号码校验。备用接口不增加独立来源计数，不承诺实时发布。
- 「个人预判」可在最近 7、30、60 个有效配对期次间切换，默认 30。图表按命中正码个数的差值绘制。系统与个人以相同样本比较，短期领先不代表未来优势。
- 暂时离线或参考库缺失已发现差异的期次时，保留冲突标记。冲突期暂停系统与个人对比、登记新实收及账本结算汇总，票据和原始流水保留。「购票账本」列出当前筛选中的待复核项和实收差额，旧版本实收可撤销后按新版本重新登记。应得与实收不符但版本有效时仍按实收计算。

### 当期快讯与个人对比

- 澳门在 UTC+8 每晚 21:32 起查询[第三方当期接口](https://api.macaumarksix.com/api/macaujc2.com)。只接受 type 8、日期及年内序号相符、时间为当日 21:32 且已到时、七个号码互异且在 1–49 范围内的记录。前十分钟每次请求后等 15 秒，之后至一小时等 60 秒，再每五分钟重试至次日 06:00。遇限流或拒绝访问退避。取得首份有效结果即结束当期查询，保留最近 366 份快讯。来源标注时间不能证明实际发布时间。
- 首页、开奖记录展示快讯。个人预判页使用当前账户的系统自动策略和截止前最后一版个人号码，正码按交集、特别号单独计分。仅有快讯时先试对，不入主库、正式统计或账本。历史库到达后复核，冲突暂停对比。最近 60 期汇总只取双方有效且多源一致的记录。第三方来源可能有共同上游。
- 实收对比按同期、同币种、六个正码完全匹配的单式票归组。双方同号或任一方未登记完整到账的期次不参与累计净额排名。实际未中奖需登记实收 0。香港另按个人试算金额给两组相同成本，按每 10 港元一注及对应奖级派彩估算，未发布的中奖派彩留空。澳门不代填奖金。试算不改变账本。

### 数据源与策略

- 「数据源」增加香港 [MT](https://github.com/mtmtmtm/mark-six-bet) 和 [MarkSix RD](https://github.com/stevetsang852/marksix-rd)，澳门 [OneWan](https://github.com/onewan698/macau-marksix)。三个第三方库可能共用上游。按期号对齐，正码无序比较，特别号单独比较。日期与号码一致率只统计重叠期次，派彩另核对双方都有的奖级。差异列表最多展示最近十期。参考库只读，不参与结算、开售时间判定或改写主库。
- 每分钟检查是否需要刷新。主库核对字段变化时重新比对，正常每六小时刷新，失败或落后时半小时后重试。失败保留上次结果并提示，超过七小时的结果不计入首页最新核对。主同步保留最近 24 次状态。历史文件网络故障或部分服务端错误时尝试 jsDelivr，同一镜像不重复计数。当前期日程不使用镜像。
- 「智能研究」的同期实测仅比较相同账号、同一市场最近最多 60 期已锁定且完成核对的策略组合。正码总数与公平独立开奖的 95% 参考区间对照，特别号单列。历史回测不计入实测。

## 登录与新增用户

登录页填写用户名和密码后，输入或粘贴完整的 6 位动态码会自动提交。每组动态码只能使用一次。用户管理等敏感操作仍需手动确认。

管理员进入「账户安全 → 用户管理 → 新增用户」，填写用户名与权限，并用管理员密码和新动态码确认。默认生成 24 位临时密码，可一键复制包含用户名、临时密码和首次登录地址的信息。请私下交给本人，转交后清空剪贴板。临时密码不写入网址，只显示一次，服务端仅保存摘要。首次使用需打开激活地址，输入临时密码，设置不同的个人密码并绑定验证器。也可选择旧版邀请链接模式。两种方式都限 24 小时内激活，遗失可撤回后重新新增。

### 用手机扫码登录电脑

1. 在观数手机端用密码及验证器登录。电脑打开同一个站点，点「手机扫码登录」。
2. 在手机顶部点「扫一扫」，允许相机，对准电脑上的登录码。相机仅在 HTTPS 或本机安全上下文中可用。识别组件 jsQR 1.4.0 在本地按需加载，摄像画面不上传。组件来自 npm jsqr 1.4.0，使用 Terser 压缩，许可证见 web/jsQR.LICENSE。
3. 只确认自己发起的请求。核对本站地址、设备提示及两端四位数字，点「确认登录」。设备信息来自浏览器自报，不能据此确认对方身份。不要扫描他人转发的登录码。
4. 二维码 90 秒内有效，只能使用一次，关闭、刷新或拒绝后需重新发起。手机退出或被停用后，未领取的授权失效。电脑端成功后形成独立会话，最长不超过原手机会话的到期时间。需要提前退出时，在「账户安全 → 我的登录会话」中选择带「扫码」的会话退出。扫码登录的会话不能继续授权其他设备。

### 权限与隐私

- 管理员可在「权限设置」分别配置个人预判编辑、账本与收款编辑、预算、策略与币种、个人数据导出。只读角色不允许写入业务数据。变更后成员现有会话失效。
- 「自动退出设置」支持闲置 5、10、15、30、60、120 分钟和最长登录 1、2、4、8、12 小时，以先到期的为准。默认 15 分钟和 12 小时。成员受管理员设置的上限约束，可自行缩短。延长最长时限需下次登录。
- 屏幕保护默认全部开启。使用随机编号和香港时间水印，切后台、失焦或闲置约 60 秒时遮屏。继续查看会校验现有会话，离开设备建议点击锁屏退出。启用「苹果限时查看与打印保护」后，iPhone / iPad 上的预算、账本、个人预判及账户页默认遮挡，点击后可看 15 秒，失焦自动遮挡。其他平台可在个人隐私中开启「全平台限时查看」。网页无法禁止系统截图、录屏或拍照，显示期间内容可能被保存。
- 「个人隐私」可设置登录后默认隐身、用编号代替用户名，或增开管理员没有强制的保护。遮屏和水印属于客户端显示措施。

### 登录保护

同一账号连续失败 5 次后冷却 5 分钟，反复失败逐步延长至 60 分钟。跨用户名在 5 分钟内累计 30 次失败后触发全站 10 秒冷却，持续失败会再次触发。失败记录随加密数据持久保存，重启应用不会清除。验证接口最多允许两个同时处理的请求，超限返回 HTTP 429 和 Retry-After。保留密码及验证器双重验证。当前方案不依赖客户端提供的 IP。可在 Cloudflare 另外为登录接口配置按来源限流，减少流量到达服务器。

多账号使用同一加密数据文件，后端依据会话区分个人记录。公开开奖资料共享，个人预判、账本、预算、偏好和导出仅限本人。管理员可以管理账号状态和权限。服务器系统管理员持有数据文件和密钥，请妥善保护主机和备份。

## 已使用 Nginx 18765 的服务器升级

在已部署的服务器上执行以下命令。保留原数据卷、证书和反代配置，只重建应用。

```bash
cd /opt/guanshu && git pull --ff-only && docker compose -f compose.yaml -f compose.origin.yaml up -d --build --no-deps --wait --wait-timeout 120 app
```

登录后点击右上角的手机图标打开[手机安装中心](https://guanshu.aikstar.com/install)或用系统相机扫描[观数安装码](docs/install.png)。此码指向 guanshu.aikstar.com，其他域名请使用自己网站的 /install 页面生成的二维码。iPhone 请用 Safari 分享到主屏幕，安卓请用 Chrome 菜单安装或添加到主屏幕。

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
