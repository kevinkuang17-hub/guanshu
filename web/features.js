async function moreAction(a, v, w) {
  const x = d?.ledger?.find((x) => x.id === v);
  if (
    privateMode &&
    [
      "ticket",
      "cash",
      "manage",
      "manual",
      "simulate",
      "recalc",
      "budget",
      "ceiling",
      "uncap",
      "remove",
      "example",
    ].includes(a)
  )
    return toast("隐身中，请先点击右上角「显示」");
  switch (a) {
    case "period":
      rollingPeriod = +v;
      return render();
    case "rollback":
      return inspectTrial(+v);
    case "rollinfo":
      return rollInfo();
    case "point":
      return pointTo(+v);
    case "calibrate":
      rateWindow = +v;
      return render();
    case "sampleScore":
      return trialExample();
    case "archiveInfo":
      return archiveInfo();
    case "yearbook":
      keyword = v || "";
      offset = kind = 0;
      page = 1;
      return render();
    case "archiveCSV":
      return downloadArchive();
    case "cleanDigits":
      return clearDigits();
    case "sessions":
      d = await api();
      return render();
    case "labtab":
      labTab = +v;
      return render();
    case "labmethod":
      return explainLab();
    case "labcheck":
      return checkDetail(+v);
    case "ceiling":
      return ceilingForm();
    case "uncap":
      return saveCeiling({ clear: true });
    case "privacy":
      return privacyInfo();
    case "hide":
      return hideScreen();
    case "schedule":
      return timingDetail();
    case "budget":
      return budgetForm();
    case "clearBudget":
      return saveBudget({ clear: true });
    case "preferred":
      editCurrency = v;
      return prefs();
    case "bookcc":
      bookCurrency = v;
      ticketNo = 0;
      return render();
    case "refresh":
      return reload();
    case "retry":
      return startAuth();
    case "auth":
      return showAuth(v);
    case "enter":
      return reload();
    case "logout": {
      const old = token;
      forget();
      showAuth("login", "已锁屏，请重新验证。");
      fetch("/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + old,
        },
        body: "{}",
        keepalive: true,
      }).catch(() => toast("当前页面已锁定，网络恢复后可退出所有会话"));
      return;
    }
    case "manage":
      return management(v, w);
    case "clear":
      bookCurrency = "";
      ticketIssue = ticketMonth = "";
      ticketNo = 0;
      return render();
    case "tickets":
      ticketNo = +v;
      return render();
    case "ticket":
      return ticketDialog(x);
    case "cash":
      return receiptForm(x);
    case "receipt":
      return receipt(x);
    case "remove":
      return openBox(
        "删除购票记录",
        authForm(
          "deletion",
          '<input name="id" type="hidden" value="' +
            v +
            '"><p>确认删除第 ' +
            x.issue +
            " 期 " +
            money(x.total, cc(x)) +
            " 的这条记录？删除后将从本账本和合计中移除。</p>" +
            ticketBalls(x),
          "确认删除",
        ),
      );
    case "evidence":
      return evidence(v);
    case "rules23":
      return rulesDialog();
    case "ticketKind":
      return chooseKind(v);
    case "bankMode":
      bankMode = v === "b";
      return pickGrid();
    case "pick":
      return toggleBall(+v);
    case "example":
      return example();
    case "manual":
      return manualForm();
    case "simulate":
      return simulation();
    case "real":
      page = 1;
      kind = 1;
      offset = 0;
      return render();
    case "manualview": {
      const item = d.manual[+v];
      return openBox(
        item.issue + " 期 · 个人预判",
        "<h3>我的预判 · v" +
          item.version +
          "</h3>" +
          balls(item.numbers) +
          muted(fmt(item.time) + "　试算投入 " + money(item.amount, cc(item))) +
          (item.actual
            ? "<h3>实际开奖</h3>" +
              balls(item.actual) +
              compareNumbers(item.numbers, item.actual) +
              manualSettlement(item)
            : "<p>等待本期结果。</p>" + estimateForIssue(item.issue, item)) +
          (reg ? "" : btn("按此金额试算", "recalc:" + v, "outline")),
      );
    }
    case "recalc":
      return simulation(
        d.manual[+v].amount,
        d.manual[+v].numbers,
        cc(d.manual[+v]),
      );
  }
}
async function handleForm(f) {
  checkNumericForm(f);
  const b = Object.fromEntries(new FormData(f));
  if (f.id === "proofSearch") return evidence(b.issue);
  if (f.id === "ceiling") return saveCeiling(b);
  if (f.id === "budget") return saveBudget(b);
  if (f.id === "auth") {
    if (b.repeat !== undefined && b.password !== b.repeat)
      throw Error("两次密码输入不同");
    if (formMode === "login") {
      const r = await api("/login", b);
      putToken(r.token, r.minutes);
      return reload();
    }
    const info = await api("/enroll", {
      mode: formMode,
      name: b.name,
      password: b.password,
      proof: formMode === "owner" ? boot : b.proof,
    });
    return enroll(info);
  }
  if (f.id === "confirm") {
    const r = await api("/confirm", { handle: pending, code: b.code });
    pending = boot = "";
    putToken(r.token, r.minutes);
    return showCodes(r.codes);
  }
  if (f.id === "manage") {
    if (b.new !== b.repeat) throw Error("两次密码输入不同");
    const info = await api("/manage", b);
    if (info.minutes) idleMinutes = info.minutes;
    modal.close();
    if (info.data) return downloadOwn(info.data);
    if (info.logout) {
      forget();
      return showAuth("login", "已退出所有会话，请重新登录。");
    }
    await reload();
    if (info.invite && token && d?.me?.admin) {
      const name = b.target.toLowerCase();
      const link = location.origin + "/?join#activate=" + name + "." + info.invite;
      openBox(
        "用户已新增 · 待激活",
        "<p>请将激活链接私下交给 <b>" + safe(name) +
          "</b>。链接仅显示一次，24 小时内有效。用户打开后自行设置密码并绑定验证器。</p>" +
          '<code class="secret" id="activationURL">' + safe(link) + '</code>' +
          '<button class="btn wide" type="button" id="copyActivation">复制激活链接</button>' +
          '<p>也可在登录页选择「激活新用户」，输入用户名和以下邀请码。</p><code class="secret">' +
          safe(info.invite) + "</code>",
      );
      const copy = modal.querySelector("#copyActivation");
      copy.onclick = async () => {
        try {
          await navigator.clipboard.writeText(link);
          copy.textContent = "已复制激活链接";
        } catch { copy.textContent = "请长按或选中上方链接复制"; }
      };
      modal.addEventListener("close", () => {
        if (!modal.open && copy.isConnected) modal.replaceChildren();
      }, {once:true});
    }
    else toast("操作完成");
    return;
  }
  if (f.id === "manual") {
    const numbers = checkSlots(true);
    if (snapshot)
      d.manual.unshift({
        issue: b.issue,
        time: d.last,
        numbers,
        version: +b.version + 1,
        currency: b.currency,
        amount: Math.round(+b.amount * 100),
      });
    else
      d = await api("/forecast", {
        issue: b.issue,
        version: +b.version,
        numbers,
        currency: b.currency,
        amount: b.amount,
      });
    modal.close();
    render();
    toast("已保存个人预判，未计入购票支出");
    return;
  }
  if (f.getAttribute("id") === "cashForm") return saveCash(b);
  if (f.id === "bill") {
    if (!linesNow())
      throw Error(
        ticketKind === "single"
          ? "请选择 6 个号码"
          : "请检查是否至少有 7 个号码，胆拖需设 1 至 5 胆",
      );
    if (
      !Number.isSafeInteger(
        Math.round(Number(b.price) * 100) * Number(b.multiple) * linesNow(),
      )
    )
      throw Error("票据总额超出精确记账范围");
    return saveTicket({
      ...b,
      kind: ticketKind,
      bankers: [...bankers].sort((a, b) => a - b),
      lines: linesNow(),
      partial: b.partial === "on",
      paper: b.paper === "on",
      id: ticketEdit?.id,
      revision: ticketEdit?.revision,
      nums: [...chosen].sort((a, b) => a - b),
      multiple: Number(b.multiple),
    });
  }
  if (f.getAttribute("id") === "deletion")
    return saveTicket({
      id: b.id,
      revision: d.ledger.find((t) => t.id === b.id).revision,
      delete: true,
    });
  if (f.id === "filter") {
    ticketMonth = b.month;
    ticketIssue = b.issue;
    ticketNo = 0;
    render();
    return;
  }
  return action("search");
}
function idle() {
  if (!token) return;
  const expired = Date.now() >= expiresAt;
  if (expired || Date.now() - accessTime >= idleMinutes * 60000) {
    const t = token;
    forget();
    showAuth("login", expired ? "登录已满 12 小时，请重新登录。" : "闲置已达设定时间，请重新登录。");
    fetch("/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + t,
      },
      body: "{}",
    }).catch(() => {});
  }
}
function startDemo() {
  for (let view of [d, d.mo]) {
    view.today = view.last.slice(0, 10);
    view.issue ??= view.next;
    view.currency = "HKD";
    view.manual = [];
    view.ledger = [];
    view.budgets = {};
    view.ceilings = {};
  }
  d.today = d.last.slice(0, 10);
  d.issue ??= d.next;
  d.currency = "HKD";
  d.ledger = [];
  d.manual = [];
  const r = d.rows.at(-1);
  demoTicket({
    issue: r.id,
    date: r.day,
    price: "10",
    paper: true,
    multiple: 2,
    nums: [
      ...r.balls.slice(0, 3),
      ...Array.from({ length: 49 }, (_, i) => i + 1)
        .filter((v) => !r.balls.includes(v))
        .slice(0, 3),
    ].sort((a, b) => a - b),
  });
  if (d.issue)
    demoTicket({
      issue: d.issue.id,
      date: d.today,
      price: "10",
      multiple: 1,
      nums: [6, 11, 17, 20, 35, 43],
    });
  demoTicket({
    issue: r.id,
    date: r.day,
    price: "15",
    currency: "CNY",
    multiple: 1,
    nums: [1, 3, 20, 25, 33, 48],
  });
  demoTicket({
    issue: r.id,
    date: r.day,
    price: "5",
    currency: "USD",
    multiple: 2,
    nums: [2, 8, 9, 12, 33, 49],
  });
  const others = Array.from({ length: 49 }, (_, i) => i + 1).filter(
    (n) => !r.balls.includes(n),
  );
  demoTicket({
    issue: r.id,
    date: r.day,
    price: "10",
    multiple: 1,
    kind: "multiple",
    lines: 7,
    nums: [...r.balls.slice(0, 4), r.balls[6], ...others.slice(0, 2)].sort(
      (a, b) => a - b,
    ),
    bankers: [],
  });
  reg = 1;
  d = snapshot.mo;
  page = 3;
  render();
}

document.addEventListener("change", (e) => {
  if (e.target.name === "currency") {
    amountView();
    amount();
  }
});

if (!snapshot && "serviceWorker" in navigator && window.isSecureContext)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
