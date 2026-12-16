// Decoder is loaded only on the scanning device. No image or URL is uploaded.
const scanNonce = document.currentScript?.nonce;
let decoderPromise, stopCamera = () => {}, cancelQR = () => {};
function decoder() {
  if (!decoderPromise) decoderPromise = new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    script.nonce=scanNonce;
    script.src="/jsQR.min.js";
    script.onload=()=>resolve(window.jsQR);
    script.onerror=()=>{decoderPromise=null;reject(Error("加载扫码组件失败，请重试"));};
    document.head.appendChild(script);
  });
  return decoderPromise;
}
function scanIcon(){
  return '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M3 12h18M8 8v1m4-1v1m4-1v1M8 15v1m4-1v1m4-1v1"/></svg>';
}
async function desktopQR(){
  if(token||busy)return;
  cancelQR();
  formMode="qr";
  authBox("扫码登录","在已登录的观数手机端点「扫一扫」，核对设备和数字后确认。",
    '<div id="loginQR" role="status">正在生成二维码…</div><p id="scanState"></p>'+
    '<button class="btn wide" id="refreshQR" type="button">刷新二维码</button>'+
    '<button class="link wide" id="backLogin" type="button">使用密码和动态码登录</button>',true);
  const box=$("#loginQR"), status=$("#scanState");
  let poll, timer, countdown, closed=false;
  function stop(send=true){
    if(closed)return;
    closed=true;
    clearTimeout(timer);clearInterval(countdown);
    if(send&&poll)api("/qr/cancel",{poll}).catch(()=>{});
  }
  cancelQR=stop;
  $("#refreshQR").onclick=desktopQR;
  $("#backLogin").onclick=()=>{stop();showAuth();};
  function end(text){
    stop();
    box.textContent=text;
    status.textContent="可刷新二维码或使用密码登录";
  }
  try{
    const request=await api("/qr/start",{});
    poll=request.poll;
    if(closed||!box.isConnected){api("/qr/cancel",{poll}).catch(()=>{});return;}
    const n=request.qr.length;
    const path=request.qr.flatMap((line,y)=>Array.from(line,(v,x)=>v==="1"?"M"+x+" "+y+"h1v1h-1z":"")).join("");
    box.innerHTML='<svg viewBox="0 0 '+n+' '+n+'" role="img" aria-label="一次性登录二维码" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="'+path+'"/></svg><div>核对码 <strong>'+safe(request.mark)+'</strong></div>';
    const deadline=Date.now()+request.ttl*1000;
    let message="等待扫码";
    function tick(){
      const seconds=Math.ceil((deadline-Date.now())/1000);
      if(seconds<=0)return end("二维码已过期");
      status.textContent=message+" · "+seconds+" 秒后失效";
    }
    tick();
    countdown=setInterval(tick,1000);
    async function check(){
      if(closed)return;
      try{
        const r=await api("/qr/poll",{poll});
        if(closed||!box.isConnected){
          if(r.token)fetch("/logout",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+r.token},body:"{}"}).catch(()=>{});
          return;
        }
        if(r.state==="ok"){
          stop(false);
          putToken(r.token,r.minutes);
          expiresAt=Math.min(expiresAt,Date.now()+r.remaining*1000);
          box.textContent="已确认，正在登录…";
          status.textContent="";
          return reload();
        }
        if(r.state==="denied")return end("手机已拒绝登录");
        if(r.state==="expired")return end("二维码已失效");
        message=r.state==="scanned"?"已扫码，请在手机确认":"等待扫码";
        tick();
        if(!closed)timer=setTimeout(check,1500);
      }catch(e){if(!closed)end("连接中断，请重试");}
    }
    timer=setTimeout(check,1200);
  }catch(e){if(!closed)end(e.message);}
}
async function phoneScan(){
  if(!token||!d?.me?.canScan||curtain.open)return;
  stopCamera();
  openBox("扫一扫",'<div id="cameraBox"><video autoplay muted playsinline></video><span></span></div>'+
    '<p role="status" id="scanHint">请允许使用相机，对准电脑上的观数登录码。</p>'+
    '<button id="retryCamera" class="outline" hidden>重新打开相机</button>'+
    '<p class="caption">仅识别本站登录码，画面在本机处理。请勿扫描他人发来的截图。</p>');
  const video=$("#cameraBox video"), hint=$("#scanHint"), retry=$("#retryCamera");
  const live=()=>video.isConnected&&modal.open&&!!token;
  let stream,timer,deadline,stopped=false;
  function stop(){
    stopped=true;
    clearTimeout(timer);clearTimeout(deadline);
    stream?.getTracks().forEach(t=>t.stop());
    video.srcObject=null;
  }
  stopCamera=stop;
  function fail(message){
    stop();
    if(!live())return;
    hint.textContent=message;
    retry.hidden=false;
  }
  retry.onclick=phoneScan;
  if(!navigator.mediaDevices?.getUserMedia)return fail("相机不可用，请使用 HTTPS 下的 Safari、Chrome 或已安装的观数。");
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}}});
    if(stopped||!live()||document.hidden)return stop();
    deadline=setTimeout(()=>fail("扫描已超时，相机已关闭。"),90000);
    video.srcObject=stream;
    await video.play();
    const decode=await decoder();
    const canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    hint.textContent="请将电脑登录二维码放入取景框。";
    function read(){
      if(stopped||!live()||document.hidden)return stop();
      try{
        if(video.readyState>=2&&video.videoWidth){
          const size=Math.min(video.videoWidth,video.videoHeight);
          canvas.width=canvas.height=Math.min(720,size);
          ctx.drawImage(video,(video.videoWidth-size)/2,(video.videoHeight-size)/2,size,size,0,0,canvas.width,canvas.height);
          const data=ctx.getImageData(0,0,canvas.width,canvas.height);
          const result=decode(data.data,canvas.width,canvas.height,{inversionAttempts:"dontInvert"});
          if(result){
            if(/^GS1-[A-F0-9]{48}$/.test(result.data)){
              stop();
              hint.textContent="正在核对登录请求…";
              api("/qr/scan",{scan:result.data}).then(r=>{
                if(live())confirmScan(result.data,r);
              }).catch(e=>fail(e.message));
              return;
            }
            hint.textContent="请扫描观数登录码，其他二维码不会打开。";
          }
        }
        timer=setTimeout(read,175);
      }catch{fail("识别失败，请重新开启相机。");}
    }
    read();
  }catch(e){
    fail(e.name==="NotAllowedError"?"相机权限未开启，请在系统或网站设置中允许相机访问后重试。":"相机或识别组件无法启动，请检查相机占用与网络后重试。");
  }
}
function confirmScan(scan,r){
  openBox("确认电脑登录",'<div class="scanReview"><b>'+safe(r.device)+'</b><p>当前账号 · '+safe(d.me.alias)+'</p>核对码 <strong>'+safe(r.mark)+'</strong></div>'+
    '<p>只在本人电脑打开本站、两端数字一致时确认。该设备将获得当前账号的访问权限。</p>'+
    '<button type="button" id="allowQR" class="btn wide">确认登录</button>'+
    '<button type="button" id="denyQR" class="outline wide">拒绝登录</button><p id="decision" role="status"></p>');
  const approve=$("#allowQR"), deny=$("#denyQR"), state=$("#decision");
  const expires=Date.now()+r.ttl*1000;
  let decided=false;
  const tick=setInterval(()=>{
    if(!state.isConnected||decided){clearInterval(tick);return;}
    const left=Math.ceil((expires-Date.now())/1000);
    state.textContent=left>0?"请在 "+left+" 秒内确认":"二维码已失效，请刷新后重新扫描。";
    if(left<=0){approve.disabled=deny.disabled=true;clearInterval(tick);}
  },1000);
  const reject=()=>api("/qr/deny",{scan});
  modal.addEventListener("close",()=>{
    clearInterval(tick);
    if(!decided&&token)reject().catch(()=>{});
  },{once:true});
  async function decide(yes){
    if(decided||curtain.open||document.hidden)return;
    decided=approve.disabled=deny.disabled=true;
    try{
      if(yes)await api("/qr/approve",{scan,mark:r.mark});
      else await reject();
      if(!state.isConnected)return;
      modal.close();
      toast(yes?"已授权，请在电脑查看登录结果":"已拒绝登录");
    }catch(e){state.textContent=e.message;}
  }
  approve.onclick=()=>decide(true);
  deny.onclick=()=>decide(false);
}
window.addEventListener("pagehide",()=>{stopCamera();cancelQR();});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden&&document.querySelector("#cameraBox")){
    stopCamera();
    $("#retryCamera").hidden=false;
    $("#scanHint").textContent="相机已暂停，请重新打开。";
  }
});
