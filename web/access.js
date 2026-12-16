const grants = {
  forecast:"编辑个人预判", ledger:"编辑账本及收款", budget:"设置预算和限额",
  preferences:"调整策略和币种", export:"导出个人数据"
};
const guardLabels = {watermark:"账号水印", shield:"防偷窥遮屏", capture:"苹果限时查看与打印保护"};
function permitted(key) {
  return !d?.me?.permissions || d.me.permissions.includes(key);
}
function guardOn(key) {
  return d?.me?.personal?.includes(key) || (d?.me?.guards?.includes(key) ?? (key === "watermark"));
}
function timeFields(user, settingCaps) {
  function select(title, key, unit, options, value, max) {
    return '<label class="field"><span>'+title+'</span><select name="'+key+'">' +
      options.filter(n=>n<=max).map(n=>'<option value="'+n+'" '+(value===n?'selected':'')+'>'+n+' '+unit+'</option>').join('')+'</select></label>';
  }
  return '<div class="durationGrid">'+
    select("无操作退出","minutes","分钟",[5,10,15,30,60,120],settingCaps?user.idleCap:user.idle,settingCaps?120:user.idleCap)+
    select("最长登录","hours","小时",[1,2,4,8,12],settingCaps?user.hoursCap:user.hours,settingCaps?12:user.hoursCap)+
    '</div>'+cap(settingCaps?"两项均为成员上限，成员可自行缩短。":"先到期的一项生效。缩短立即生效，延长从下次登录生效。");
}
function checks(title, name, labels, selected) {
  return '<fieldset class="accessChecks"><legend>'+title+'</legend><div>'+
    Object.entries(labels).map(([key,label])=>'<label><input type="checkbox" name="'+name+'" value="'+key+'" '+
      (selected.includes(key)?'checked':'')+'>'+label+'</label>').join('')+'</div></fieldset>';
}
function guardFields(user) {
  return checks("屏幕保护","guards",guardLabels,user.guards)+
    cap("iPhone / iPad 默认遮挡账本、个人预判、预算与账户页，每次显示 15 秒。网页不能阻止系统截图或录屏，显示期间仍可被截取。其他平台隐藏打印内容并响应部分截图快捷键。");
}
function accountFields(op, target) {
  if(op==="privacy"){
    const optional=Object.fromEntries(Object.entries(guardLabels).filter(([key])=>!d.me.guards.includes(key)));
    return checks("个人隐私","personal",{alias:"用编号代替用户名",hidden:"登录后默认隐身",timed:"全平台限时查看",...optional},d.me.personal)+
      cap("默认隐身从下次登录生效，可点顶部「显示」恢复。隐身隐藏金额和账号，保留号码。")+
      cap("账号强制保护："+(d.me.guards.map(k=>guardLabels[k]).join("、")||"无")+"。网页无法禁止系统截图。");
  }
  if(op==="idle") return timeFields(d.me,false)+(d.me.admin?guardFields(d.me):"");
  if(!["invite","access"].includes(op))return "";
  const user = op==="access" ? d.members.find(m=>m.name===target) :
    {idleCap:15,hoursCap:12,permissions:Object.keys(grants),guards:Object.keys(guardLabels)};
  return (op==="invite"?'<label class="field"><span>首次登录方式</span><select name="delivery"><option value="temporary">自动生成临时密码</option><option value="link">一次性邀请链接</option></select></label>':"")+
    '<label class="field"><span>用户角色</span><select name="role"><option value="member">普通成员</option><option value="reader" '+(user.readonly?'selected':'')+'>只读成员</option></select></label>'+
    checks("个人数据权限","permissions",grants,user.permissions)+timeFields(user,true)+guardFields(user);
}
function applyPermissions() {
  const actions = {settings:"preferences",preferred:"preferences",ticket:"ledger",cash:"ledger",remove:"ledger",
    manual:"forecast",budget:"budget",clearBudget:"budget",ceiling:"budget",uncap:"budget",recalc:"forecast"};
  for(const button of app.querySelectorAll("[data-act]")){
    const right=actions[button.dataset.act.split(":")[0]];
    if(right&&!permitted(right)){button.disabled=true;button.title="此账号未获授权";}
  }
  const currency=$("#preferredCurrency");
  if(currency&&!permitted("preferences"))currency.disabled=true;
}
function showCredentials(name, info) {
  const temp=info.temporary;
  const link=location.origin+"/?join#"+(temp?"new="+name:"activate="+name+"."+info.invite);
  const details="观数 · 首次登录\n用户名："+name+"\n"+(temp?"临时密码："+temp+"\n":"")+
    "激活地址："+link+"\n24 小时内有效，请设置个人密码并绑定验证器。";
  openBox("用户已新增 · 待激活",
    '<p>账号信息只显示一次，请私下转交本人。使用后请清空剪贴板。</p>'+
    '<div class="secret credentials">用户名　'+safe(name)+(temp?'<br>临时密码　<b id="temporary">'+safe(temp)+'</b>':'')+
    '<br>激活地址<br><span id="activationURL">'+safe(link)+'</span></div>'+
    '<button class="btn wide" type="button" id="copyActivation">复制账号信息</button>'+
    cap("24 小时内有效，激活后失效。遗失可撤回后重新新增。"));
  if(curtain.open){curtain.close();curtain.showModal();}
  const copy=modal.querySelector("#copyActivation");
  copy.onclick=async()=>{
    try {await navigator.clipboard.writeText(details);copy.textContent="已复制账号信息";}
    catch {copy.textContent="请长按或选中上方信息复制";}
  };
}
