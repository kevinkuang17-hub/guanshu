let privateMode = false, screenOwner = "", curtain;
function resetScreen(){
  endPeek();peekPage="";
  if(curtain?.open) curtain.close();
  privateMode=false;
  screenOwner="";
  document.documentElement.classList.remove("protectPrint");
}
function prepareScreen(){
  const nextPage=[d?.me?.alias,page,reg].join("/");
  if(peekPage!==nextPage || !timedPrivacy() || Date.now()>=peekEnd)endPeek();
  peekPage=nextPage;
  const id=d?.me?.alias;
  if(id && screenOwner!==id){
    screenOwner=id;
    privateMode=!!d.me.personal?.includes("hidden");
  }
  document.documentElement.classList.toggle("protectPrint",!!guardOn("capture"));
  if(document.hidden) coverScreen();
}
function watermarkText(){
  const at=new Date(Date.now()+8*3600000).toISOString().slice(5,16).replace("T"," ");
  return (d?.me?.alias || (snapshot?"演示":"个人空间"))+" · "+at;
}
function mark(){
  if(!guardOn("watermark"))return "";
  return '<div class="mark" aria-hidden="true">'+
    ("<span>观数 · "+safe(watermarkText())+"</span>").repeat(72)+"</div>";
}
function coverScreen(capture=false){
  if(timedPrivacy())endPeek();
  if(!token || curtain.open || (d && !guardOn(capture?"capture":"shield")))return;
  curtain.showModal();
}
function initScreen(){
  curtain=document.createElement("dialog");
  curtain.id="screenCurtain";
  curtain.innerHTML='<h2>观数 · 隐私保护</h2><p>内容已遮挡，请确认周围环境安全。</p><button type="button" class="btn wide">继续查看</button><button type="button" class="outline">退出登录</button><p role="status"></p>';
  document.body.appendChild(curtain);
  curtain.oncancel=e=>e.preventDefault();
  curtain.querySelector(".btn").onclick=async()=>{
    idle();
    if(!token)return;
    try {await api("/session",{});curtain.close();}
    catch {curtain.querySelector("[role=status]").textContent="无法验证当前会话，请重试。";}
  };
  curtain.querySelector(".outline").onclick=()=>moreAction("logout");
  modal.addEventListener("close",()=>{if(!modal.open){stopCamera();if(modal.classList.contains("timedDialog"))endPeek();modal.replaceChildren();modal.classList.remove("timedDialog");}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)coverScreen();});
  window.addEventListener("pagehide",()=>coverScreen());
  window.addEventListener("blur",()=>{
    const toggle=document.querySelector('#reveal[aria-pressed="true"]');
    if(toggle)toggle.click();
    coverScreen();
  });
  for(const event of ["keydown","keyup"])window.addEventListener(event,e=>{
    if(e.key==="PrintScreen" || (e.shiftKey && e.metaKey && ["3","4","5","s","S","#","$","%"].includes(e.key)))
      coverScreen(true);
  },true);
  setInterval(()=>{
    if(token && Date.now()-accessTime>=60000)coverScreen();
    if(!d || !guardOn("watermark"))return;
    const label="观数 · "+watermarkText();
    for(const node of document.querySelectorAll(".mark span,.stamp")){
      if(node.textContent!==label)node.textContent=label;
    }
  },5000);
}
function rights() {
  return (
    '<footer class="rights"><div>© 2026 观数 GUANSHU ULTRA V4.1.0　·　软件版权归相应权利人所有</div><div>仅限成年人个人研究　·　历史数据无法保证未来命中</div><div>数据 © marksixdata、XINAO（CC BY 4.0）及各自权利人</div>' +
    btn("隐私与数据", "privacy", "link") +
    (d ? btn("来源与授权", "about", "link") : "") +
    "</footer>"
  );
}
function privacyInfo() {
  openBox(
    "隐私与数据",
    "<h3>隐身和锁屏</h3><p>隐身隐藏当前标签页的用户名、金额、成员和安全记录，保留号码。水印使用随机编号和香港时间。遮屏只隐藏画面，继续查看时检查当前会话。网页无法保证阻止系统截图和录屏。锁屏会退出当前登录。离线演示没有真实账号。</p><h3>收集范围</h3><p>正式版存储密码派生值、验证器密钥、恢复码摘要、偏好、预算与个人记录。会话令牌保存在当前标签页，默认闲置 15 分钟退出，最长登录 12 小时。管理员可为成员设定更短上限。管理员能查看账号状态与最近登录时间，应用按账号分隔账本和预判。</p><h3>保存和访问</h3><p>服务端加密保存，密钥与数据存放在同一私有卷。具备服务器控制权者可能访问数据。保留最近 30 份自动备份和全站最近 1500 条账号安全事件。删除票据后旧备份会保留到轮换。获得导出权限后可导出本人数据，导出文件未加密。其他删除需求由部署者处理。</p><h3>网络和版权</h3><p>部署后访问流量经 Cloudflare 代理，可处理 IP 和请求信息。采集服务仅请求公开数据。隐身不清除日志，也不提供网络匿名。第三方资料及商标归各自权利人所有，引用和整理不代表获得官方认可。</p>",
  );
}
function hideScreen() {
  privateMode = !privateMode;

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

// iOS gives websites no event before a hardware screenshot. Limit what is visible.
const appleTouch = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
let peekEnd=0, peekTimer, peekPage="";
function timedPrivacy(){
  return !!token && !!d && ((appleTouch && guardOn("capture")) || d.me?.personal?.includes("timed"));
}
function endPeek(){
  clearInterval(peekTimer);
  peekEnd=0;
  document.documentElement.classList.remove("viewUnlocked");
  const label=document.getElementById("peekAction");
  if(label)label.textContent="查看 15 秒";
  if(timedPrivacy()){
    const notice=document.getElementById("toast");
    if(notice)notice.textContent="";
  }
}
function beginPeek(){
  endPeek();
  peekEnd=Date.now()+15000;
  document.documentElement.classList.add("viewUnlocked");
  function countdown(){
    const left=Math.ceil((peekEnd-Date.now())/1000);
    if(left<=0){endPeek();return;}
    const label=document.getElementById("peekAction");
    if(label)label.textContent="立即隐藏 · "+left+" 秒";
    const hint=document.getElementById("peekTime");
    if(hint)hint.textContent=left+" 秒后遮挡";
  }
  countdown();
  peekTimer=setInterval(countdown,250);
}
function screened(content,title){
  if(!timedPrivacy())return content;
  return '<section class="privacyBar"><div><b>'+title+'</b><small>限时查看期间仍可截图，请留意周围环境。</small></div>'+
    '<button type="button" class="outline" id="peekAction">'+(peekEnd?"立即隐藏":"查看 15 秒")+'</button></section>'+
    '<div class="personalView">'+content+'</div>';
}
function protectDialog(){
  if(!timedPrivacy() || ![0,1,4,5,6].includes(page) || modal.querySelector("#cameraBox,.scanReview"))return;
  modal.classList.add("timedDialog");
  modal.insertAdjacentHTML("beforeend",'<div class="peekCurtain"><h2>内容已遮挡</h2><p>继续查看时，系统截图仍可保存画面。</p><button type="button" class="btn wide">继续查看 15 秒</button><button type="button" class="outline wide" data-act="close">关闭</button></div><div id="peekTime"></div>');
  modal.querySelector(".peekCurtain .btn").onclick=beginPeek;
  beginPeek();
}
