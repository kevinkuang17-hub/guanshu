const currencyNames = [
  ["CNY", "人民币"],
  ["USD", "美元"],
  ["HKD", "港币"],
];
let bookCurrency = "",
  editCurrency = "HKD";
function cc(x) {
  return x?.currency || "HKD";
}
function currencySelect(value = d.currency || "HKD") {
  return (
    '<label class="field choose"><span>币种</span><select name="currency" aria-label="币种">' +
    currencyNames
      .map(
        ([k, v]) =>
          '<option value="' +
          k +
          '" ' +
          (k === value ? "selected" : "") +
          ">" +
          v +
          " · " +
          k +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
function buckets(entries) {
  return currencyNames
    .map(([k]) => [k, entries.filter((x) => cc(x) === k)])
    .filter((x) => x[1].length);
}
function summary(entries) {
  return (
    buckets(entries)
      .map(([k, a]) => sumMoney(a, (x) => x.total, k))
      .join("　") || money(0, bookCurrency || d.currency)
  );
}
function unitNote(k) {
  return k === "HKD"
    ? "按港币计价。"
    : "外币按买入和兑回使用同一汇率、无手续费且可按比例拆分的假设估算，不提供实时换汇或实际派彩。";
}
function money(c, k = "HKD") {
  if (privateMode) return "••••";
  const value = BigInt(c),
    v = value < 0n ? -value : value;
  return (
    ({ HKD: "HK$ ", CNY: "CN¥ ", USD: "US$ " }[k] || "HK$ ") +
    (value < 0n ? "−" : "") +
    (v / 100n).toLocaleString("en-US") +
    "." +
    String(v % 100n).padStart(2, "0")
  );
}
function ticketScore(x) {
  if (x.status === "done")
    return (
      '<span class="ticket-result">' +
      x.hits.length +
      " 个正码" +
      (x.special ? " + 特别号" : "") +
      "</span>"
    );
  return x.status === "pending"
    ? tag("待开奖")
    : '<span class="chip">未匹配期号</span>';
}
function totals(a) {
  return a.reduce((t, x) => t + x.total, 0);
}
function book() {
  const filtered = d.ledger.filter(
    (x) =>
      (!bookCurrency || cc(x) === bookCurrency) &&
      (!ticketMonth || x.date.slice(0, 7) === ticketMonth) &&
      x.issue.includes(ticketIssue),
  );
  const checked = filtered.filter((x) => x.status === "done").length;
  const list = filtered.slice(ticketNo * 12, ticketNo * 12 + 12);
  const stats =
    '<div class="currencyCards">' +
    currencyNames
      .map(([k, label]) => {
        const arr = d.ledger.filter((x) => cc(x) === k);
        return (
          '<button data-act="bookcc:' +
          k +
          '" class="currencyCard ' +
          (bookCurrency === k ? "active" : "") +
          '"><span>' +
          label +
          " · " +
          k +
          "　累计支出</span><b>" +
          sumMoney(arr, (x) => x.total, k) +
          "</b><small>本月 " +
          sumMoney(
            arr.filter((x) => x.date.startsWith(d.today.slice(0, 7))),
            (x) => x.total,
            k,
          ) +
          "　/　" +
          arr.length +
          " 条</small></button>"
        );
      })
      .join("") +
    "</div>";
  const listBody = list
    .map(
      (x) =>
        '<article class="ticket">' +
        row(
          '<div class="flex wrap"><b>第 ' +
            safe(x.issue) +
            " 期</b>" +
            ticketScore(x) +
            "</div>",
          muted(x.date),
        ) +
        '<div class="row wrap"><div>' +
        ticketBalls(x) +
        '</div><div class="bill">' +
        muted(
          money(x.cents, cc(x)) +
            " × " +
            (x.lines || 1) +
            " 注 × " +
            x.multiple +
            " 倍",
        ) +
        "<strong>" +
        money(x.total, cc(x)) +
        "</strong></div></div>" +
        postingBox(x) +
        row(
          cap(
            x.status === "done"
              ? "正码交集　" +
                  (x.hits.map(pad).join("、") || "无") +
                  (x.special ? "　含特别号" : "")
              : "结果同步后自动核对",
          ),
          "<div>" +
            btn("详情", "receipt:" + x.id, "link") +
            (x.receipt
              ? ""
              : btn("编辑", "ticket:" + x.id) +
                btn("删除", "remove:" + x.id, "danger")) +
            "</div>",
        ) +
        "</article>",
    )
    .join("");
  const empty =
    '<div class="center"><h2>' +
    (d.ledger.length ? "没有匹配的记录" : "还没有购票记录") +
    "</h2><p>" +
    (d.ledger.length
      ? "请调整月份或期号。"
      : "记录已购买的号码、每注单价和倍数，开奖后自动核对。") +
    "</p>" +
    (d.ledger.length
      ? btn("清除筛选", "clear", "outline")
      : btn("添加第一条记录", "ticket", "btn")) +
    "</div>";
  const filter =
    '<form class="filters" id="filter"><input aria-label="购买月份" name="month" type="month" value="' +
    safe(ticketMonth) +
    '"><input class="search" aria-label="期号" name="issue" placeholder="期号，如 26/132" value="' +
    safe(ticketIssue) +
    '"><button class="outline">查询</button>' +
    btn("全部", "clear", "link") +
    "</form>";
  return (
    (snapshot
      ? '<div class="warn">离线演示含虚构购票示例，改动仅在本页生效，刷新后清除。请在正式版记录真实数据。</div>'
      : "") +
    '<section class="card panel book">' +
    row(
      reg ? "<h2>澳门 · 研究账本</h2>" : "<h2>香港 · 购票账本</h2>",
      btn("＋ 记一笔", "ticket", "btn"),
    ) +
    stats +
    "</section>" +
    card(
      row(
        seg([["", "全部币种"], ...currencyNames], bookCurrency, "bookcc"),
        btn("规则依据", "rules23", "link"),
      ) +
        (reg ? "" : ruleStatus()) +
        filter +
        '<div class="row strip wrap"><b>' +
        filtered.length +
        " 条 · 已核对 " +
        checked +
        ' 条</b><b class="accent">筛选合计 ' +
        summary(filtered) +
        "</b></div>" +
        reviewQueue(filtered) + settledSummary(filtered) +
        (listBody ? '<div class="tickets">' + listBody + "</div>" : empty) +
        row(
          ticketNo ? btn("上一页", "tickets:" + (ticketNo - 1), "outline") : "",
          filtered.length > (ticketNo + 1) * 12
            ? btn("下一页", "tickets:" + (ticketNo + 1), "outline")
            : "",
        ) +
        cap(
          reg
            ? "澳门特区政府未批准经营“澳门六合彩”。仅自动核对号码，实际到账可在详情中登记。"
            : "香港每注单独判奖，复式和胆拖按中奖注数汇总。资料源提供当期派彩后自动核算，实收以本人登记为准。",
        ),
    )
  );
}
function ticketDialog(x) {
  ticketEdit = x || null;
  ticketKind = x?.kind || "single";
  bankers = [...(x?.bankers || [])];
  bankMode = ticketKind === "banker" && !bankers.length;
  chosen = x ? [...x.nums] : [];
  const n = d.issue || d.next,
    r = d.rows.at(-1);
  let vals = (n ? [n] : []).concat(d.rows.slice().reverse());
  openBox(
    x ? "编辑购票记录" : "记录已购号码",
    authForm(
      "bill",
      '<div class="row">' +
        field(
          reg ? "澳门序列期号" : "香港期号",
          "issue",
          'list="issues" pattern="[0-9]{2}/[0-9]{3}" placeholder="26/001" autocomplete="off"',
          x?.issue || n?.id || r?.id || "",
        ) +
        '<datalist id="issues">' +
        vals
          .map((z) => '<option value="' + z.id + '">' + z.day + "</option>")
          .join("") +
        "</datalist>" +
        field(
          "购买日期",
          "date",
          'type="date" max="' + d.today + '"',
          x?.date || (n ? d.today : r?.day || d.today),
        ) +
        "</div>" +
        '<div id="kindPicker"></div><div class="row"><b>已购号码　<small id="count"></small></b>' +
        btn("清空", "pick:0", "link") +
        '</div><div id="choices" class="selgrid"></div>' +
        '<div class="row currencyRow">' +
        currencySelect(x ? cc(x) : bookCurrency || d.currency || "HKD") +
        field(
          "每注单价",
          "price",
          'type="number" min="0.01" max="999999.99" step="0.01" placeholder="0.00" inputmode="decimal"',
          x ? (x.cents / 100).toFixed(2) : "",
        ) +
        field(
          "倍数",
          "multiple",
          'type="number" min="1" max="10000" step="1" inputmode="numeric"',
          x?.multiple || 1,
        ) +
        "</div>" +
        extraFields(x) +
        '<div class="row strip"><span id="lineBill">本条合计</span><b id="amount" class="accent"></b></div>',
      x ? "保存修改" : "保存记录",
    ),
  );
  pickGrid();
  amount();
}
function receipt(x) {
  let r = d.rows.find((z) => z.id === x.issue);
  openBox(
    "第 " + x.issue + " 期",
    "<h3>实购号码</h3>" +
      ticketBalls(x) +
      '<div class="ticketCalculation">' +
      muted(x.date + " 购买") +
      "<b>" +
      money(x.cents, cc(x)) +
      " × " +
      (x.lines || 1) +
      " 注 × " +
      x.multiple +
      " 倍 = " +
      money(x.total, cc(x)) +
      "</b></div>" +
      (r
        ? "<h3>实际开奖 · " +
          r.day +
          "</h3>" +
          balls(r.balls) +
          row(ticketScore(x), sourceTag(r)) +
          "<p>命中正码 " +
          (x.hits.map(pad).join("、") || "无") +
          "，" +
          (x.special ? "含特别号 " + pad(r.balls[6]) : "未含特别号") +
          "。</p>" +
          postingBox(x, true)
        : "<p>尚未匹配开奖结果。请确认期号及同步状态。</p>" +
          estimateForIssue(x.issue)) +
      '<div class="strip">' +
      cap(
        "首次记录 " +
          fmt(x.created) +
          "　版本 " +
          x.revision +
          "<br>票据单独统计，不计入预判成绩。已记实收的票据须先撤销到账才能修改。",
      ) +
      "</div>",
  );
}
function demoTicket(x) {
  let i = d.ledger.findIndex((r) => r.id === x.id);
  if (x.delete) {
    d.ledger.splice(i, 1);
    return;
  }
  if (
    !/^[0-9]{2}\/[0-9]{3}$/.test(x.issue) ||
    +x.issue.slice(3) < 1 ||
    +x.issue.slice(3) > (reg ? 366 : 200)
  )
    throw Error("请检查期号");
  const r = d.rows.find((z) => z.id === x.issue);
  if (r && r.day < x.date) throw Error("购买日期不能晚于开奖日");
  const cents = Math.round(Number(x.price) * 100),
    id = x.id || crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
  const t = {
    ...x,
    id,
    cents,
    lines: x.lines || 1,
    total: cents * x.multiple * (x.lines || 1),
    created: i < 0 ? d.last : d.ledger[i].created,
    revision: (x.revision || 0) + 1,
    status: r ? "done" : d.issue?.id === x.issue ? "pending" : "unknown",
    hits: r ? x.nums.filter((a) => r.balls.slice(0, 6).includes(a)) : [],
    special: r && x.nums.includes(r.balls[6]),
  };
  demoPost(t, r, d.ledger[i]);
  if (i >= 0) d.ledger.splice(i, 1);
  d.ledger.unshift(t);
  d.ledger.sort((a, b) => b.date.localeCompare(a.date));
}
async function saveTicket(payload) {
  if (snapshot) demoTicket(payload);
  else d = await api("/ticket", payload);
  if (bookCurrency && !payload.delete) bookCurrency = cc(payload);
  ticketMonth = ticketIssue = "";
  ticketNo = 0;
  modal.close();
  render();
  toast(payload.delete ? "已删除记录" : "购票记录已保存");
}
