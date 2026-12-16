let token = "",
  boot = "",
  pending = "",
  formMode = "login",
  accessTime = Date.now(),
  idleMinutes = 15, expiresAt = Infinity,
  lastSent = 0;
let ticketMonth = "",
  ticketIssue = "",
  ticketNo = 0,
  ticketEdit = null,
  chosen = [],
  busy = false;
const field = (title, name, attrs = "", val = "") =>
  '<label class="field"><span>' +
  title +
  '</span><input name="' +
  name +
  '" ' +
  attrs +
  ' value="' +
  safe(val) +
  '" required></label>';
const pwField = (title = "密码", name = "password") =>
  field(
    title,
    name,
    'type="password" maxlength="128" autocomplete="current-password"',
  );
const otpField = () =>
  field(
    "验证器动态码",
    "code",
    'inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="6 位数字"',
  );
const userField = () =>
  field(
    "用户名",
    "name",
    'autocomplete="username" maxlength="24" pattern="[a-zA-Z0-9_]{3,24}" placeholder="3–24 位字母、数字或下划线"',
  );
const submit = (label) =>
  '<div class="error" role="alert"></div><button class="btn wide" type="submit">' +
  label +
  "</button>";
const authForm = (id, content, label) =>
  '<form class="entry" id="' + id + '">' + content + submit(label) + "</form>";
function putToken(t, minutes = 15) {
  idleMinutes = minutes;
  expiresAt = Date.now() + 43200000;
  token = t;
  accessTime = Date.now();
  lastSent = 0;
  try {
    if (t) sessionStorage.setItem("auth12", t);
    else sessionStorage.removeItem("auth12");
  } catch {}
}
function forget() {
  putToken("");
  resetScreen();
  d = null;
  notified = "";
  ticketEdit = null;
  bookCurrency = "";
  edit = null;
  ticketMonth = ticketIssue = keyword = pending = "";
  chosen = [];
  page = reg = offset = kind = ticketNo = 0;
  modal.close();
  modal.innerHTML = "";
  $("#toast").textContent = "";
}
function loginPanel(){
  const curves=Array.from({length:39},(_,i)=>
    '<path d="M-20 '+(92+i*5)+' C135 '+(40+i*9)+' 219 '+(370-i*10)+' 490 '+(35+i*5)+'"/>').join("");
  return '<aside class="welcome"><div class="wordmark"><i><b></b><b></b><b></b><b></b></i>观数 <small>GUANSHU ULTRA</small></div>'+
    '<div class="welcomeTitle"><small>PERSONAL WORKSPACE</small><h2>个人数据空间</h2><p>香港与澳门 · 开奖记录、预判复盘与个人账本</p></div>'+
    '<svg viewBox="0 0 450 320" preserveAspectRatio="none" aria-hidden="true"><g fill="none" stroke="#8af3d2" stroke-width=".8" opacity=".52">'+curves+
    '</g><path d="M-20 152 C135 148 219 250 490 95" stroke="#b9ffda" stroke-width="2" fill="none"/>'+
    '<g fill="#dbffbe"><circle cx="85" cy="162" r="5"/><circle cx="340" cy="162" r="6"/></g></svg>'+
    '<div class="safeLine">'+ico("shield")+' 双重验证　·　账号数据独立保存</div></aside>';
}
function loginTools(){
  const form=$("#auth");
  if(!form)return;
  const pw=form.elements.namedItem("password"), code=form.elements.namedItem("code");
  pw.placeholder="请输入密码";
  pw.insertAdjacentHTML("afterend",'<button type="button" id="reveal" aria-pressed="false">显示</button>');
  $("#reveal").onclick=()=>{
    const show=pw.type==="password";
    pw.type=show?"text":"password";
    $("#reveal").textContent=show?"隐藏":"显示";
    $("#reveal").setAttribute("aria-pressed",show);
  };
  pw.parentElement.insertAdjacentHTML("afterend",'<div class="caps" hidden>大写锁定已开启</div>');
  for(const key of ["keyup","keydown"])pw.addEventListener(key,e=>{$(".caps").hidden=!e.getModifierState("CapsLock");});
  pw.onblur=()=>{const hint=form.querySelector(".caps");if(hint)hint.hidden=true;};
  code.placeholder="输入 6 位数字";
  const button=form.querySelector('[type="submit"]');
  form.addEventListener("input",()=>{
    if(!busy&&!button.disabled)button.textContent=code.value.length?"安全登录 · "+code.value.length+"/6":"安全登录";
  });
}
function cooldown(form,seconds){
  const button=form.querySelector('[type="submit"]');
  const until=Date.now()+seconds*1000;
  form.dataset.cooldown="1";
  const tick=()=>{
    if(!form.isConnected)return;
    const left=Math.ceil((until-Date.now())/1000);
    button.disabled=left>0;
    if(left<=0){
      delete form.dataset.cooldown;
      button.textContent="安全登录";
      form.querySelector(".error").textContent="";
      return;
    }
    button.textContent="请稍候 · "+left+" 秒";
    setTimeout(tick,1000);
  };
  tick();
}
function authBox(title, sub, s, login=false) {
  const cardBody='<section class="card gate">'+(login?"":'<div class="brand">'+ico("shield")+' 观数　/　个人空间</div>')+
    '<h1>'+title+'</h1><p class="muted">'+sub+'</p>'+s+'</section>';
  app.innerHTML='<main class="gateway'+(login?' signin':'')+'">'+
    (login?'<div class="loginFrame">'+loginPanel()+cardBody+'</div>':cardBody)+
    rights()+'</main>';
  if(login) loginTools();
  const qrButton=$("#useQR");
  if(qrButton)qrButton.onclick=desktopQR;
}
function showAuth(mode = "login", msg = "") {
  formMode = mode;
  const setup = mode === "owner",
    join = mode === "join",
    recover = mode === "recover",
    login = mode === "login";
  const text = setup
    ? "首次启动将创建唯一管理员。请设置独立密码并准备好手机验证器。"
    : join
      ? "输入管理员提供的临时密码或邀请码，设置个人密码并绑定验证器。"
      : recover
        ? "使用密码与一枚恢复码重新绑定验证器。绑定后原验证器和所有旧恢复码会失效。"
        : "输入用户名和密码，填满 6 位动态码后自动登录。";
  let fields =
    userField() +
    (join ? field("临时密码或邀请码", "proof", 'type="password" autocomplete="off"') : "") +
    (login || recover
      ? pwField()
      : field(
          "新密码",
          "password",
          'type="password" autocomplete="new-password" minlength="12" maxlength="128" placeholder="至少 12 个字符"',
        ) +
        field(
          "确认密码",
          "repeat",
          'type="password" autocomplete="new-password"',
        )) +
    (recover
      ? field(
          "一次性恢复码",
          "proof",
          'autocomplete="off" placeholder="16 位恢复码"',
        )
      : login
        ? otpField()
        : "");
  authBox(
    setup
      ? "创建管理员"
      : join
        ? "激活成员账号"
        : recover
          ? "找回二次认证"
          : "登录观数",
    text,
    (msg ? '<div class="warn">' + safe(msg) + "</div>" : "") +
      (setup && !boot
        ? '<div class="warn">请使用管理员首次设置链接。</div>'
        : authForm(
            "auth",
            fields,
            login ? "安全登录" : "下一步 · 绑定验证器",
          )) +
      (setup
        ? ""
        : login
          ? '<button type="button" id="useQR" class="wide outline">'+scanIcon()+'手机扫码登录</button>'+row(
              btn("激活新用户", "auth:join", "link"),
              btn("无法使用验证器", "auth:recover", "link"),
            )
          : btn("返回登录", "auth:login", "link")), login,
  );
}
// Only login submits automatically. Account changes require an explicit click.
document.addEventListener("input", (event) => {
  const code = event.target, form = code.form;
  if (form?.id !== "auth" || formMode !== "login" || code.name !== "code" ||
      busy || form.dataset.cooldown || event.isComposing || !/^[0-9]{6}$/.test(code.value)) return;
  if (form.checkValidity()) form.requestSubmit();
});
function enroll(info) {
  pending = info.handle;
  const cells = info.qr
    .flatMap((line, y) =>
      Array.from(line, (v, x) =>
        v === "1" ? "M" + x + " " + y + "h1v1h-1z" : "",
      ),
    )
    .join("");
  authBox(
    "绑定验证器",
    "用手机验证器扫描二维码，或手动输入下方密钥。请勿转发。此步骤在 10 分钟内有效。",
    '<svg class="qr" role="img" aria-label="服务生成的验证器二维码" viewBox="0 0 ' +
      info.qr.length +
      " " +
      info.qr.length +
      '" shape-rendering="crispEdges"><path d="' +
      cells +
      '"/></svg><code class="secret">' +
      info.secret +
      "</code>" +
      authForm("confirm", otpField(), "验证并启用二次认证") +
      btn("返回", "auth:" + formMode, "link"),
  );
}
function showCodes(codes) {
  authBox(
    "妥善保存恢复码",
    "恢复码只显示一次。每一枚都可以配合密码重新绑定验证器，请在其他安全位置保存。",
    '<div class="codes">' +
      codes.map((c) => "<code>" + c + "</code>").join("") +
      "</div>" +
      btn("我已保存，进入观数", "enter", "btn wide"),
  );
}
async function api(path = "/api", obj, region = reg, check = false) {
  const before = token;
  const sent = accessTime;
  const active = sent > lastSent && path !== "/public";
  const r = await fetch(path, {
    method: obj ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "X-Market": region ? "MO" : "HK",
      "X-Revision": check ? d?.revision || "" : "",
      "X-Activity": active ? "1" : "0",
    },
    body: obj ? JSON.stringify(obj) : null,
    cache: "no-store",
  });
  const result = await r.json();
  if (before !== token) throw Error("登录状态已变化");
  if (r.status === 401) {
    forget();
    showAuth("login", "会话已失效，请重新登录。");
    throw Error("会话已失效");
  }
  if (path==="/login" && r.status===429 && $("#auth") && formMode==="login"){
    cooldown($("#auth"),Number(r.headers.get("Retry-After"))||5);
    throw Error("验证请求过多，请等待倒计时结束。");
  }
  if (!r.ok) throw Error(result.error || "操作未完成，请检查输入或本地服务");
  if (active) lastSent = Math.max(lastSent, sent);
  const limit = path === "/session" ? result : result.limits;
  if (limit && before) {
    idleMinutes = limit.minutes;
    expiresAt = Math.min(expiresAt, Date.now() + limit.remaining * 1000);
    if (sent === accessTime && !active)
      accessTime = Math.min(accessTime, Date.now() - limit.inactive * 1000);
  }
  return result;
}
async function startAuth() {
  boot = location.hash.slice(1);
  history.replaceState(null, "", "/");
  try {
    const r = await api("/public");
    if (r.setup) return showAuth("owner");
    const activation = /^activate=([a-z0-9_]{3,24})\.([A-Za-z0-9_-]{24})$/.exec(boot);
    const first = /^new=([a-z0-9_]{3,24})$/.exec(boot);
    boot = "";
    if (activation || first) {
      putToken("");
      showAuth("join");
      const fields = document.getElementById("auth").elements;
      fields.namedItem("name").value = (activation || first)[1];
      if (activation) fields.namedItem("proof").value = activation[2];
      fields.namedItem(first?"proof":"password").focus();
      return;
    }
    try {
      putToken(sessionStorage.getItem("auth12") || "");
    } catch {}
    if (token) {
      lastSent = accessTime;
      await api("/session", {});
      await reload();
    }
    else showAuth();
  } catch (e) {
    if (!token && document.querySelector("#auth")) return;
    authBox(
      "无法连接",
      "请确认服务在线并检查网络。",
      btn("重试", "retry", "btn"),
    );
  }
}
function security() {
  if (snapshot)
    return card(
      '<h2>账户与安全</h2><p class="pad">离线演示不接收密码、密钥或真实账户信息。正式版需用密码和验证器登录，管理员可邀请普通或只读成员、停用账号和撤销会话。敏感操作须再次输入密码和新动态码。闲置和最长登录时间可分别设置。</p>',
    );
  const u = d.me;
  const members = u.admin
    ? card(
        row(
          "<h2>用户管理</h2>",
          '<div class="flex">' +
            btn("刷新", "refresh", "outline") +
            btn("新增用户", "manage:invite", "btn") +
            "</div>",
        ) +
          securityTable(
            ["用户名", "身份", "状态", "最近登录", "操作"],
            d.members.map((m) => [
              safe(m.admin && u.personal?.includes("alias") ? u.alias : m.name),
              m.admin ? "管理员" : m.readonly ? "只读成员" : "普通成员",
              tag(m.enabled ? "启用" : "停用"),
              fmt(m.last),
              m.admin
                ? "当前账号"
                : btn(
                    m.enabled ? "停用" : "启用",
                    "manage:" +
                      (m.enabled ? "disable" : "enable") +
                      ":" +
                      m.name,
                    "outline",
                  ) + btn("强制退出", "manage:revoke:" + m.name) +
                    btn("权限设置", "manage:access:" + m.name, "outline"),
            ]),
          ) +
          d.invites
            .map((x) =>
              row(
                "<b>" + safe(x.name) + "</b>",
                muted((x.readonly ? "只读" : "普通") + "成员待激活 · " + fmt(x.until) + " 失效") +
                  btn("撤回", "manage:cancel:" + x.name),
              ),
            )
            .join("") +
          '<p class="caption pad">各账号共享开奖资料，个人预判、账本、预算和偏好分别保存。只读成员可管理本人安全设置，个人导出权限单独配置。变更权限或停用时立即撤销该账号的全部登录。</p>',
      )
    : "";
  return (
    card(
      row(
        "<h2>" +
          safe(u.personal?.includes("alias") ? u.alias : u.name) +
          "　" +
          tag(u.admin ? "管理员" : u.readonly ? "只读成员" : "普通成员") +
          "</h2>",
        btn("退出登录", "logout", "outline"),
      ) +
        '<div class="pad">' +
        tag(ico("shield") + "验证器已绑定") +
        '</div><p class="muted pad">最近登录 ' +
        fmt(u.last) +
        '　·　闲置 ' + u.idle + ' 分钟后退出，单次登录最长 ' + u.hours + ' 小时。</p><div class="flex wrap pad">' +
        btn("自动退出设置", "manage:idle", "outline") +
        btn("个人隐私", "manage:privacy", "outline") +
        (permitted("export") ? btn("导出本人数据", "manage:export", "outline") : "") +
        btn("修改密码", "manage:password", "outline") +
        btn("退出所有会话", "manage:logoutAll", "outline") +
        "</div>",
    ) +
    members +
    card(
      row("<h2>我的登录会话</h2>", btn("更新列表", "sessions", "outline")) +
        securityTable(
          ["会话编号", "登录时间", "最近操作", ""],
          d.sessions.map((x) => [
            safe(x.id) + (x.scanned ? " · 扫码" : ""),
            fmt(x.created),
            fmt(x.active),
            x.here
              ? tag("当前会话")
              : btn("退出此会话", "manage:endSession:" + x.id, "outline"),
          ]),
        ) +
        cap("时间为香港时间。退出指定会话需确认密码和新动态码，不影响其他登录。"),
    ) +
    card(
      "<h2>我的安全记录</h2>" +
        d.events
          .map(
            (l) =>
              '<div class="log"><time>' +
              fmt(l.time) +
              "</time><span>" +
              safe(l.label) +
              "</span></div>",
          )
          .join(""),
    )
  );
}
function management(op, target) {
  const label = {
    access: "权限设置",
    privacy: "个人隐私",
    idle: "自动退出设置",
    member: "允许编辑并强制退出",
    reader: "设为只读并强制退出",
    endSession: "退出指定会话",
    export: "导出本人数据",
    invite: "新增用户",
    password: "修改密码",
    logoutAll: "退出所有会话",
    cancel: "撤回邀请",
    disable: "停用账号",
    enable: "启用账号",
    revoke: "强制退出",
  }[op];
  openBox(
    label + (target ? " · " + safe(target) : ""),
    authForm(
      "manage",
      '<input type="hidden" name="op" value="' +
        op +
        '">' +
        (op === "invite"
          ? field(
              "新用户名",
              "target",
              'pattern="[a-zA-Z0-9_]{3,24}" placeholder="3–24 位字母、数字或下划线"',
            )
          : '<input type="hidden" name="target" value="' +
            safe(target || "") +
            '">') +
        accountFields(op, target) +
        pwField("请确认自己的密码") + otpField() +
        cap("请输入未使用过的 6 位动态码。刚登录或操作过，请等验证器刷新。") +
        (op === "password"
          ? field(
              "新密码",
              "new",
              'type="password" minlength="12" autocomplete="new-password"',
            ) +
            field(
              "确认新密码",
              "repeat",
              'type="password" autocomplete="new-password"',
            )
          : "") +
        cap(
          op === "invite"
            ? "仅显示一次，请私下转交。新用户必须设置个人密码并绑定验证器。"
            : op === "access" ? "保存后该用户所有会话将立即退出。" : op === "export"
              ? "导出两地的个人预判、策略、预算和账本，JSON 文件未加密。"
              : "此操作会立即生效。",
        ),
      label,
    ),
  );
  const role = modal.querySelector('[name="role"]');
  if (role) {
    role.onchange = () => {
      for(const el of modal.querySelectorAll('[name="permissions"]')){
        if(el.value === "export")continue;
        el.disabled = role.value === "reader";
        if(el.disabled)el.checked=false;
      }
    };
    role.onchange();
  }
}
function securityTable(labels, records) {
  return '<div class="table accountList"><table><thead><tr>' +
    labels.map(x => '<th>' + x + '</th>').join('') +
    '</tr></thead><tbody>' + records.map(row => '<tr>' +
      row.map((x,i) => '<td data-label="' + labels[i] + '">' + x + '</td>').join('') +
    '</tr>').join('') + '</tbody></table></div>';
}
