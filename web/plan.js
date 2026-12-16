let notified = "",
  switching = false;
function topCurrency() {
  return (
    '<select id="preferredCurrency" aria-label="默认币种" title="默认币种">' +
    currencyNames
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (k === d.currency ? "selected" : "") +
          ">" +
          v +
          " " +
          k +
          "</option>",
      )
      .join("") +
    "</select>"
  );
}
function demoCurrency(k) {
  snapshot.currency = snapshot.mo.currency = k;
}
document.addEventListener("change", async (e) => {
  if (e.target.id !== "preferredCurrency") return;
  const k = e.target.value;
  if (switching || busy) {
    e.target.value = d.currency;
    return;
  }
  try {
    switching = true;
    e.target.disabled = true;
    if (snapshot) demoCurrency(k);
    else d = await api("/currency", { currency: k });
    bookCurrency = "";
    ticketNo = 0;
    render();
    toast("默认币种已设为 " + k + "，历史金额不变");
  } catch (e) {
    if (d) render();
    toast(e.message);
  } finally {
    switching = false;
  }
});
function planPanel() {
  const n = d.next,
    b = d.budgets?.[d.currency],
    start = d.initial,
    locked = d.records[n?.id];
  const cost = b ? money(b.total, b.currency) : "未设置";
  const label = n ? "第 " + n.id + " 期 · 预计投入" : "下期预算模板";
  const key = [reg, n?.id, locked?.time, b?.currency, b?.total].join("/");
  if (n && key !== notified) {
    notified = key;
    if (!snapshot && !timedPrivacy()) toast("第 " + n.id + " 期预判已生成 · 预计投入 " + cost);
  }
  return (
    '<section class="plan" aria-live="polite"><div><small>' +
    label +
    "</small><strong>" +
    cost +
    "</strong>" +
    muted(
      !b
        ? "按本人填写的单价、注数与倍数计算"
        : money(b.cents, b.currency) +
            " × " +
            b.count +
            " 注 × " +
            b.multiple +
            " 倍 · 仅作预算",
    ) +
    '</div><div class="planTime"><b>' +
    (n
      ? start
        ? "首版 " + fmt(start.time) + " · " + start.timing
        : "等待首版存档"
      : "等待下期预判") +
    "</b>" +
    muted(
      (snapshot
        ? "离线快照"
        : "每日 08:00 复核 · " + (d.reviewed || "等待执行")) +
        "　" +
        (reg ? moLimit(n) : n ? "日程截止 " + fmt(n.close) : "") +
        "（香港时间）",
    ) +
    '</div><div class="flex">' +
    btn("预算设置", "budget", "outline") +
    btn("任务详情", "schedule", "link") +
    "</div></section>"
  );
}
function timingDetail() {
  const n = d.issue,
    first = d.initial;
  openBox(
    "自动更新与预判",
    "<p>香港时间每日 08:00 复核。已知新期号时立即生成首版，数据或策略变化时保留修订。无有效日程时等待同步，截止后不补写。</p>" +
      (reg
        ? "<p>澳门为未经核实的第三方序列，按连续自然日推算期号，首次有效同步即锁定，取得当期停售时间后提前 30 分钟站内提醒，停售时锁定个人预判与票据。未取得时按内部 12:00 截止个人预判。没有官方开售与截止时刻。</p>"
        : "<p>香港以来源日程为准。截止前 30 分钟开始尝试锁定，提前 5 分钟停止写入。仅有日期时无法确认是否早于当天开售。</p>") +
      (n
        ? "<h3>第 " +
          n.id +
          " 期</h3>" +
          muted(
            "开售 " +
              dateLabel(n.open) +
              " · " +
              (reg ? "研究日 " + n.day : "截止 " + fmt(n.close)),
          ) +
          (first
            ? "<h3>首版 · " +
              fmt(first.time) +
              "</h3>" +
              balls(first.numbers) +
              muted(first.timing)
            : "") +
          (d.records[n.id]?.status === "locked"
            ? "<p>锁定于 " + fmt(d.records[n.id].time) + "</p>"
            : "")
        : "") +
      earlyView(n?.id, false) +
      earlyView(d.following, true) +
      "<p>预算按地区与币种分开保存。预判生成后在此站内提醒，关闭页面后可在下次登录查看。不会自动购买、扣款或根据过去的输赢调整投入。</p>",
  );
}
function budgetForm() {
  let k = d.currency,
    b = d.budgets?.[k];
  openBox(
    (reg ? "澳门研究" : "香港") + " · " + k + " 预算",
    authForm(
      "budget",
      field(
        "每注单价 · " + k,
        "price",
        'type="number" min="0.01" max="999999.99" step=".01"',
        b ? (b.cents / 100).toFixed(2) : "",
      ) +
        field(
          "计划注数",
          "count",
          'type="number" min="1" max="1000"',
          b?.count || 1,
        ) +
        field(
          "倍数",
          "multiple",
          'type="number" min="1" max="1000"',
          b?.multiple || 1,
        ) +
        '<div class="resultbox" id="costPreview"></div>' +
        cap("仅作个人成本试算，不产生实购记录。请自行设定可承担的金额。"),
      "保存预算",
    ) + (b ? btn("清除本币种预算", "clearBudget", "danger") : ""),
  );
  showCost();
}
function showCost() {
  const f = $("#budget");
  if (!f) return;
  const p = f.elements;
  $("#costPreview").textContent =
    "预计投入　" +
    (f.checkValidity()
      ? money(
          Math.round(+p.price.value * 100) * p.count.value * p.multiple.value,
          d.currency,
        )
      : "待填写");
}
async function saveBudget(b) {
  b.currency = d.currency;
  if (!b.clear) {
    b.multiple = +b.multiple;
    b.count = +b.count;
  }
  if (snapshot) {
    if (b.clear) delete d.budgets[d.currency];
    else {
      const cents = Math.round(+b.price * 100);
      d.budgets[d.currency] = {
        ...b,
        cents,
        total: cents * b.multiple * b.count,
      };
    }
  } else d = await api("/budget", b);
  modal.close();
  render();
  toast(
    b.clear
      ? "预算已清除"
      : timedPrivacy() ? "预算已更新" : "预计投入 " +
          money(d.budgets[d.currency].total, d.currency) +
          " · 未计入支出",
  );
}
function savedPick(x) {
  let p = d.records[x.id];
  return p?.picks
    ? balls(p.picks[p.config.mode])
    : p?.status === "missed"
      ? "漏生成"
      : "无事前记录";
}
function provenance(r) {
  const p = d.records[r.id],
    draft = d.lastDrafts?.[r.id];
  return (
    "<p>" +
    Object.entries(r.seenBy || {})
      .map(
        ([key, t]) =>
          '<a href="' +
          safe(d.originMap[key]) +
          '" target="_blank" rel="noreferrer">' +
          safe(key) +
          "</a> · 首次采集 " +
          fmt(t),
      )
      .join("<br>") +
    "</p>" +
    muted("该版数据入库 " + fmt(r.changed)) +
    btn("原始记录", "evidence:" + r.id, "link") +
    earlyView(r.id, false) +
    advancedDetail(p) +
    (p?.picks
      ? "<h3>系统锁定 · " +
        fmt(p.time) +
        "</h3>" +
        savedPick(r) +
        muted(
          "策略 " +
            modes[p.config.mode] +
            " · 模型 " +
            p.model +
            " · " +
            (p.status === "invalid"
              ? "已失效"
              : p.scores
                ? hit(p.scores[p.config.mode])
                : "待核对"),
        ) +
        compareNumbers(p.picks[p.config.mode], r.balls, p)
      : draft
        ? "<h3>未锁定草稿 · " + fmt(draft.time) + "</h3>" + balls(draft.numbers)
        : muted("无本账号事前锁定记录")) +
    d.manual
      .filter((x) => x.issue === r.id)
      .map(
        (x) =>
          "<h3>个人预判 v" +
          x.version +
          " · " +
          fmt(x.time) +
          "</h3>" +
          balls(x.numbers),
      )
      .join("")
  );
}

function earlyView(id, provisional) {
  const x = d.ahead?.[id];
  if (!x) return "";
  return (
    "<h3>" +
    (provisional ? "提前推算 · 暂定 " : "提前推算 · ") +
    safe(id) +
    "</h3>" +
    balls(x.numbers) +
    muted(
      "生成 " +
        fmt(x.time) +
        " · " +
        x.timing +
        " · 使用截至 " +
        x.last +
        " 的数据",
    ) +
    (x.score
      ? muted("单独核对 " + hit(x.score) + " · 对照 " + hit(x.baseline))
      : "") +
    cap(
      "预留一期尚未开出的数据，按连续期号暂估。只保留第一次推算，和临近截止的锁定记录分开统计。",
    )
  );
}

function tomorrowPanel(){
  const x=d.tomorrow;
  if(snapshot||!x)return "";
  const v=x.versions.at(-1), stats=x.replay;
  const title=row('<h2>明日预判 · '+x.day+'</h2>',tag(x.target?'第 '+x.target.id+' 期':'日程待确认'));
  let content="";
  if(!v){
    const msg=x.paused?"当前资料异常，暂停生成。":!reg&&!x.target?
      (d.issue?"已知下一期开奖日为 "+d.issue.day+"，尚无明日开奖日程。":"尚无明日开奖日程。"):
      "等待有效日程和历史数据同步，系统将自动生成。";
    content=cap(msg);
  }else{
    const version=(p)=>'<div class="tomorrowVersion"><b>'+(p.gap?"今晚开奖前 · 隔期首版":reg?"今晚结果入库后":"按已公布日程")+'</b>'+
      balls(p.numbers)+cap("生成 "+fmt(p.time)+" · 数据截至 "+p.through+"（"+p.last+"） · "+modes[p.config.mode]+" "+p.config.window+" 期")+'</div>';
    content=(x.paused?'<p class="warn">同步异常，以下为已保存的记录。</p>':"")+version(v);
    if(x.versions.length>1)content+='<details><summary>查看今晚开奖前的首版</summary>'+version(x.versions[0])+'</details>';
    if(stats?.size)content+=cap("相同提前量回测 · 最近 "+stats.size+" 个有效期次中，"+stats.one+" 期至少中 1 个正码（"+stats.rate.toFixed(2)+"%），正码命中占比 "+studyRate(stats.hits,stats.size*6)+"。");
    content+=cap((reg?"明日期号按第三方每日序列推算。":"香港时间 UTC+8。")+"同一期不同版本分开评分，不合并命中。历史表现不能保证下一期结果。");
  }
  return '<section class="card panel tomorrow">'+title+content+
    '<details><summary>明日预判 · 实测记录</summary>'+tomorrowHistory(x)+'</details></section>';
}
function tomorrowHistory(x){
  if(!x.history.length)return cap("等待首期预判完成开奖核对。历史回测不计入实测。");
  return [1,0].map(g=>{
    const a=x.scored[g],b=x.comparison[g];
    if(!a.size)return "";
    return '<h3>'+(g?"隔一期":"直接下一期")+' · '+a.size+' 期</h3>'+
      cap("至少中 1 个正码 "+a.one+" 期（"+a.rate.toFixed(2)+"%） · 正码命中 "+a.hits+" / "+a.size*6+" · 特别号命中 "+a.special+" 期")+
      (b.size===a.size?cap((g?"隔期双目标":"60 期加权")+"观察 · 至少中 1 个正码 "+b.one+" 期（"+b.rate.toFixed(2)+"%）"):"");
  }).join("")+x.history.map(v=>'<details><summary>'+v.day+' · '+(v.gap?"隔期":"下一期")+' · '+hit(v.score)+'</summary>'+
    cap("生成 "+fmt(v.time))+balls(v.numbers)+cap("实际开奖")+balls(v.actual)+
    (v.observer?cap((v.gap?"隔期双目标":"60 期加权")+"观察 · "+modes[v.observerMode]+" "+v.observerWindow+" 期")+balls(v.observer):"")+'</details>').join("");
}
