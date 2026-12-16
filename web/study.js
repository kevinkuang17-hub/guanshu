const EXAMPLE = [5, 16, 18, 30, 31, 47, 13],
  DRAW = [4, 11, 18, 28, 31, 47, 13];
const grades = [
  "未中奖",
  "一等奖",
  "二等奖",
  "三等奖",
  "四等奖",
  "五等奖",
  "六等奖",
  "七等奖",
];
const baseline = [0, null, null, null, 9600, 640, 320, 40];
const conditions = [
  "不足 3 个正码",
  "6 个正码",
  "5 个 + 特别号",
  "5 个正码",
  "4 个 + 特别号",
  "4 个正码",
  "3 个 + 特别号",
  "3 个正码",
];
function grade(n, s) {
  return n === 6 ? 1 : n >= 3 ? (6 - n) * 2 + Number(!s) : 0;
}
function calc(cents, level, r) {
  const paid = r?.dividends?.[level],
    unit = paid || baseline[level];
  if (level === 0) return { gross: 0, net: -cents, label: "未中奖" };
  if (unit == null) return { gross: null, net: null, label: "待公布派彩" };
  const gross = Number((BigInt(cents) * BigInt(unit) + 5n) / 10n);
  if (!Number.isSafeInteger(gross))
    return { gross: null, net: null, label: "金额超出范围" };
  return {
    gross,
    net: gross - cents,
    label: paid ? "按来源派彩试算" : "按标准额试算",
  };
}
function priceTable(cents, k) {
  if (!Number.isSafeInteger(cents) || cents < 1 || cents > 99999999)
    return muted("请输入 0.01 至 999999.99");
  return (
    table(
      ["命中情形", "奖金", "净额"],
      [0, 7, 6, 5, 4, 3, 2, 1].map((g) => {
        const q = calc(cents, g);
        return [
          conditions[g] + "<br><small>" + probability(g) + "</small>",
          q.gross === null ? "浮动" : money(q.gross, k),
          q.net === null ? "待定" : money(q.net, k),
        ];
      }),
    ) +
    '<p class="caption">百分比为公平独立开奖下一组单式号码的理论概率。金额按同一组 6 个号码计算，以 HK$ 10 为一单位，非整单位仅作等比例演示。特指特别号在这 6 个号码中。前 3 奖浮动，其他奖级也可能调整。实际派彩以<a target="_blank" rel="noreferrer" href="https://www.hkjc.com/chinese/betting/betting_rule.aspx">香港赛马会规例</a>及当期公告为准。</p>'
  );
}
function amountView() {
  if (reg) return "";
  const input = $("#simAmount");
  if (!input) return;
  const x = input.value;
  const amt = /^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(x)
    ? Math.round(Number(x) * 100)
    : 0;
  const k = modal.querySelector('[name="currency"]')?.value || "HKD";
  const q = calc(amt, 7);
  $("#scenario").innerHTML =
    (amt && $("#userEg")
      ? "<p><b>此例奖金 " +
        money(q.gross, k) +
        "，净额 " +
        money(q.net, k) +
        "</b></p>"
      : "") +
    priceTable(amt, k) +
    cap(unitNote(k));
}
function numberList(xs) {
  return xs.length ? xs.map(pad).join("、") : "无";
}
function compareNumbers(p, r, meta) {
  const main = p.slice(0, 6),
    out = r.slice(0, 6);
  const h = main.filter((n) => out.includes(n)),
    extra = main.filter((n) => !out.includes(n)),
    miss = out.filter((n) => !main.includes(n));
  let why = "";
  if (meta?.rank) {
    const rank = (n) => meta.rank.indexOf(n) + 1;
    const missed = miss.map(
      (n) => pad(n) + (rank(n) ? " 排第 " + rank(n) + " 位" : " 在排除清单中"),
    );
    const selected = extra.map((n) => pad(n) + " 排第 " + rank(n) + " 位");
    why =
      "<h3>当时的选择依据</h3><p>按保存的历史得分取前 6 位，同分时小号优先。" +
      (missed.length ? "漏选中，" + missed.join("，") + "。" : "") +
      (selected.length ? "多选中，" + selected.join("，") + "。" : "") +
      "</p>";
    if (p[6] !== r[6])
      why += cap(
        "实际特别号 " +
          pad(r[6]) +
          (meta.specialRank.includes(r[6])
            ? " 在特别号列表中排第 " +
              (meta.specialRank.indexOf(r[6]) + 1) +
              " 位。"
            : " 被列作正码候选或在排除清单中。"),
      );
    why += cap(
      "排名说明模型当时如何取舍。先核对期号、来源和排除设置，再查看后续多期与随机对照的表现。不会用本期开奖结果改写原预判。",
    );
  } else
    why = cap(
      "号码差异本身无法解释随机开奖。可核对录入、来源和期号，持续观察同一规则在后续多期的表现。",
    );
  return (
    '<div class="resultbox stack">' +
    row(
      "<b>正码命中 " + h.length + " 个</b>",
      tag(p[6] === r[6] ? "特别号命中" : "特别号未中"),
    ) +
    row("命中", numberList(h)) +
    row("漏选", numberList(miss)) +
    row("多选", numberList(extra)) +
    "</div>" +
    why
  );
}
function simulation(amount = 1000, focus = null, k = d.currency || "HKD") {
  openBox(
    "奖金与净额试算",
    currencySelect(k) +
      '<label class="field"><span>同一组 6 个号码的总金额</span><input id="simAmount" type="number" min="0.01" max="999999.99" step="0.01" value="' +
      (amount / 100).toFixed(2) +
      '"></label>' +
      (focus
        ? "<p>按个人预判中的 6 个正码试算。另填的特别号不计入票面。</p>" +
          balls(focus.slice(0, 6))
        : "") +
      '<div id="scenario" class="tinyTable"></div>',
  );
  amountView();
}
function example() {
  openBox(
    "偏差复盘 · 用户示例",
    '<h3 id="userEg">示例预判</h3>' +
      balls(EXAMPLE) +
      "<h3>示例开奖</h3>" +
      balls(DRAW) +
      compareNumbers(EXAMPLE, DRAW) +
      "<p>如果实际只买了预判中的 6 个正码，票面没有 13。命中 3 个正码，按七等奖标准试算。另填的特别号正确不额外计奖。</p>" +
      currencySelect("HKD") +
      '<label class="field"><span>试算投入</span><input id="simAmount" type="number" min="0.01" step="0.01" value="10.00"></label><div id="scenario" class="tinyTable"></div>',
  );
  amountView();
}
function manualForm() {
  let n = d.issue,
    previous = d.manual.find((x) => x.issue === n.id);
  const last = previous?.numbers || [];
  openBox(
    "个人预判 · " + n.id,
    authForm(
      "manual",
      '<input name="issue" type="hidden" value="' +
        n.id +
        '"><input name="version" type="hidden" value="' +
        (previous?.version || 0) +
        '">' +
        manualDigits(last) +
        '<div class="row currencyRow">' +
        currencySelect(previous ? cc(previous) : d.currency || "HKD") +
        field(
          "试算总额",
          "amount",
          'id="simAmount" type="number" step="0.01" min="0.01" max="999999.99"',
          previous ? (previous.amount / 100).toFixed(2) : "10.00",
        ) +
        "</div>" +
        cap(
          reg
            ? moLimit(n)
            : "保存为独立预判，保留版本，不产生实购支出。日程截止前 5 分钟停止修改。",
        ) +
        '<div class="tinyTable" id="scenario"></div>',
      "保存个人预判",
    ),
  );
  amountView();
  checkSlots();
  digitSlots()[0].focus();
}
function forecastPage() {
  const n = d.issue,
    m = d.manual,
    cur = m.find((x) => x.issue === n?.id);
  const latest = m.filter(
    (x, i) => m.findIndex((y) => y.issue === x.issue) === i,
  );
  const now = latest.filter((x) => x.actual),
    h = now.reduce(
      (s, x) =>
        s +
        x.numbers.slice(0, 6).filter((a) => x.actual.slice(0, 6).includes(a))
          .length,
      0,
    );
  const samples = now.length
    ? "已核对 " +
      now.length +
      " 期　·　平均命中 " +
      (h / now.length).toFixed(2) +
      " 个正码　·　特别号 " +
      now.filter((x) => x.actual[6] === x.numbers[6]).length +
      " 次"
    : "暂未核对任何个人预判";
  const status = n ? "第 " + n.id + " 期　·　" + n.day : "等待下期日程";
  return (
    (snapshot
      ? '<div class="warn">当前为离线演示，预判和试算均不会写入个人存档。</div>'
      : "") +
    '<div class="grid"><section class="card stack">' +
    row("<h2>" + status + "</h2>", tag("个人填写")) +
    (cur
      ? balls(cur.numbers)
      : "<p>输入自己的 6 个正码、1 个特别号和试算金额，开奖后自动复盘。</p>") +
    row(
      n
        ? btn(cur ? "修改个人预判" : "填写个人预判", "manual", "btn")
        : muted("等待同步"),
      reg ? "" : btn("查看偏差示例", "example", "outline"),
    ) +
    (reg
      ? '</section><section class="card stack"><h2>研究说明</h2><p>仅比对期号、正码与特别号。' + moLimit(n) + '。开售时间待核实。</p>'
      : '</section><section class="card stack"><h2>奖金试算</h2>' +
        muted(
          "按同一组号码的购买总额，分别查看未中奖和各奖级下的奖金与净额。",
        ) +
        btn("输入金额试算", "simulate", "outline")) +
    "</section></div>" +
    (n && d.ledger.some((x) => x.issue === n.id) && estimateForIssue(n.id, cur)
      ? card(estimateForIssue(n.id, cur))
      : "") +
    card(
      '<h2>个人预判历史</h2><p class="muted pad">' +
        samples +
        "。每期仅统计最后版本。</p>" +
        (m.length
          ? table(
              ["期号", "个人号码", "试算投入", "核对", ""],
              m.map((x, i) => [
                x.issue + " · v" + x.version,
                balls(x.numbers),
                money(x.amount, cc(x)),
                latest.includes(x)
                  ? x.actual
                    ? "已开奖"
                    : "待开奖"
                  : "旧版本",
                anchor("复盘", "manualview:" + i),
              ]),
            )
          : '<div class="center">保存第一条个人预判后，历史会显示在这里。</div>'),
    ) +
    card(
      row("<h2>系统预判偏差</h2>", anchor("查看实测记录", "real")) +
        muted("系统预判保留原始排名和命中结果。历史模拟可立即查看选号依据。") +
        (d.back?.length
          ? table(
              ["期号", "当前策略模拟", "正码命中", ""],
              d.back
                .slice(-5)
                .reverse()
                .map((r) => [
                  r.id,
                  balls(r.picks[d.config.mode]),
                  r.scores[d.config.mode].n + " 个",
                  anchor("偏差分析", "back:" + r.id),
                ]),
            )
          : ""),
    )
  );
}
function estimateForIssue(issue, forecast) {
  if (reg) return "";
  const tickets = d.ledger.filter((x) => x.issue === issue);
  return buckets(tickets)
    .map(([k, items]) => issueGroup(items, issue, forecast, k))
    .join("");
}
function issueGroup(tickets, issue, forecast, k) {
  const scenario =
    forecast?.numbers || d.manual.find((x) => x.issue === issue)?.numbers;
  const system =
    d.next?.id === issue
      ? d.next.picks[(d.next.frozen || d.config).mode]
      : d.records[issue]?.picks?.[d.records[issue]?.config.mode];
  const sets = [
    ["按个人预判", scenario],
    ["按系统预判", system],
  ].filter((x) => x[1]);
  if (!sets.length) return "";
  return (
    "<h3>同一期实购票据的假设结果 · " +
    k +
    "</h3>" +
    cap(unitNote(k)) +
    cap(
      "假设下列预判恰好开出，按账本中的 " +
        tickets.length +
        " 条票据测算，总投入 " +
        money(totals(tickets), k) +
        "。不代表未来收入。",
    ) +
    sets
      .map(([title, nos]) => {
        let gross = 0,
          unknown = 0;
        const info = tickets.map((x) => {
          const [levels, prize] = estimateGroup(x, nos);
          if (prize === null || !Number.isSafeInteger(gross + prize)) unknown++;
          else gross += prize;
          return [
            numberList(x.nums) +
              (x.bankers?.length ? " · 胆 " + numberList(x.bankers) : ""),
            levels,
            prize === null ? "待定" : money(prize, k),
          ];
        });
        return (
          '<div class="resultbox"><b>' +
          title +
          "</b>" +
          balls(nos) +
          '<div class="tinyTable">' +
          table(["实购号码", "奖级", "试算奖金"], info) +
          "</div><p>" +
          (unknown
            ? "有 " + unknown + " 条涉及浮动派彩或超出精确范围，合计待定。"
            : "假设奖金 " +
              money(gross, k) +
              "，净额 " +
              money(gross - totals(tickets), k)) +
          "</p></div>"
        );
      })
      .join("")
  );
}
function probability(g) {
  // Single line of six, classified against six main, one extra and 42 other balls.
  const counts = [0, 1, 6, 252, 630, 12915, 17220, 229600],
    total = 13983816;
  counts[0] = total - counts.reduce((a, b) => a + b, 0);
  return (
    ((100 * counts[g]) / total).toFixed(
      g === 1 || g === 2 ? 6 : g === 3 || g === 4 ? 4 : 2,
    ) + "%"
  );
}
function manualSettlement(item) {
  if (reg) return "";
  const x = item.numbers.slice(0, 6),
    a = item.actual;
  const g = grade(
    x.filter((n) => a.slice(0, 6).includes(n)).length,
    x.includes(a[6]),
  );
  const q = calc(
    item.amount,
    g,
    d.rows.find((r) => r.id === item.issue),
  );
  return (
    "<h3>个人预判金额复盘</h3>" +
    cap(unitNote(cc(item))) +
    cap("假设只买预判中的 6 个正码，不含另填的特别号。该金额不计入实购账本。") +
    "<p>" +
    grades[g] +
    " · " +
    (q.gross === null
      ? "浮动派彩待定"
      : q.label +
        "，奖金 " +
        money(q.gross, cc(item)) +
        "，净额 " +
        money(q.net, cc(item))) +
    "</p>"
  );
}
