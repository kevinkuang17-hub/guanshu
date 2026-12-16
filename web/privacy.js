let privateMode = false;
try {
  privateMode = sessionStorage.getItem("screen") === "1";
} catch {}
function mark() {
  let alias = d?.me?.alias || (snapshot ? "演示" : "私人空间");
  return (
    '<div class="mark" aria-hidden="true">' +
    ("<span>观数　·　" + safe(alias) + "</span>").repeat(48) +
    "</div>"
  );
}
function rights() {
  return (
    '<footer class="rights"><div>© 2026 观数 GUANSHU V2.8.4　·　软件版权归相应权利人所有</div><div>仅限成年人个人研究　·　历史数据无法保证未来命中</div><div>数据 © marksixdata、XINAO（CC BY 4.0）及各自权利人</div>' +
    btn("隐私与数据", "privacy", "link") +
    (d ? btn("来源与授权", "about", "link") : "") +
    "</footer>"
  );
}
function privacyInfo() {
  openBox(
    "隐私与数据",
    "<h3>隐身和锁屏</h3><p>隐身隐藏当前标签页的用户名、金额、成员和安全记录，保留号码与随机编号水印。水印用于辨认截图来源，不能阻止截屏。锁屏会退出当前登录。离线演示没有真实账号。</p><h3>收集范围</h3><p>正式版存储密码派生值、验证器密钥、恢复码摘要、偏好、预算与个人记录。会话令牌保存在当前标签页，闲置默认 15 分钟失效，可设为 5、15 或 30 分钟，最长登录 12 小时。管理员能查看账号状态与最近登录时间，应用按账号分隔账本和预判。</p><h3>保存和访问</h3><p>服务端加密保存，密钥与数据存放在同一私有卷。具备服务器控制权者可能访问数据。保留最近 30 份自动备份和全站最近 1500 条账号安全事件。删除票据后旧备份会保留到轮换。账户安全页可导出本人数据，导出文件未加密。其他删除需求由部署者处理。</p><h3>网络和版权</h3><p>部署后访问流量经 Cloudflare 代理，可处理 IP 和请求信息。采集服务仅请求公开数据。隐身不清除日志，也不提供网络匿名。第三方资料及商标归各自权利人所有，引用和整理不代表获得官方认可。</p>",
  );
}
function hideScreen() {
  privateMode = !privateMode;
  try {
    sessionStorage.setItem("screen", privateMode ? "1" : "0");
  } catch {}
  modal.innerHTML = "";
  $("#toast").textContent = "";
  render();
}
function downloadOwn(data) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = "guanshu-" + d.today + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast("已生成个人明文存档，请妥善保管");
}
