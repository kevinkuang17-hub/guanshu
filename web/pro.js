// Smart study is recorded in parallel with the original personal strategy.
let labTab = 3;
const strategyName = (x) => modes[x.mode] + " · " + x.window + " 期";
function advancedDetail(x) {
  if (!x?.pro) return "";
  const p = x.pro;
  return (
    "<h3>自动策略 · " +
    strategyName(p) +
    "</h3>" +
    balls(p.numbers) +
    muted(
      (x.status === "invalid"
        ? "该期无效"
        : x.advancedScore
          ? hit(x.advancedScore) + "　对照 " + hit(x.advancedControl)
          : "等待核对") +
        " · 锁定 " +
        fmt(x.time),
    ) +
    cap(
      "验证范围 " +
        p.start +
        " 至 " +
        p.end +
        " · 版本 " +
        p.version +
        " · 数据摘要 " +
        p.digest.slice(0, 12),
    ) +
    (x.actual ? compareNumbers(p.numbers, x.actual, p) : "") +
    (p.observer && x.actual ? '<details><summary>近期加权观察 · 开奖前已锁定</summary>'+
      balls(p.observer.numbers)+cap(safe(p.observer.version)+" · 正码命中 "+p.observer.numbers.slice(0,6).filter(n=>x.actual.slice(0,6).includes(n)).length+
      " 个 · 特别号"+(p.observer.numbers[6]===x.actual[6]?"命中":"未中"))+"</details>" : "")+
    (p.challenger && x.actual ? '<details><summary>双目标候选 · 开奖前已锁定</summary>'+
      balls(p.challenger.numbers)+cap("正码命中 "+p.challenger.numbers.slice(0,6).filter(n=>x.actual.slice(0,6).includes(n)).length+
      " 个 · 特别号"+(p.challenger.numbers[6]===x.actual[6]?"命中":"未中"))+"</details>" : "")
  );
}
function labLink() {
  const p = d.pro;
  return (
    '<div class="labLink">' +
    "<span><b>智能研究</b>　" +
    (p ? strategyName(p) : "等待可用预判") +
    "</span>" +
    btn("查看独立验证" + ico("arrow"), "page:7", "link") +
    "</div>"
  );
}
function explainLab() {
  const s = d.lab.summary;
  openBox(
    "自动策略如何选出",
    "<h3>01　按时间分段</h3><p>保留最近 304 期。最早 124 期提供历史窗口和自适应权重的初始样本。随后 120 期用于选策略，最近 60 期只用于验证。本页的自动策略与个人偏好并行保存。</p>" +
      "<h3>02　比较九组策略</h3><p>在 " +
      s.first +
      " 至 " +
      s.split +
      " 期，比较 30、60、100 期窗口下的历史频次、近期加权和自适应组合。每 40 期统计一次正码命中总数。按三段中位数从高到低排序，同分先比总和，再按固定的窗口和策略顺序决定。特别号单独核对。</p>" +
      "<h3>03　逐期验证</h3><p>固定入选策略和窗口，从 " +
      s.start +
      " 至 " +
      s.end +
      " 逐期推算。每次只读取目标之前的历史。随机对照使用同一排除清单与地区期号。近期分数不参与本轮选优。相邻轮次样本重叠，回放可能受历史修订和个人排除清单影响。</p>" +
      "<h3>04　开奖后留证</h3><p>正式版锁定时保存自动策略、号码、对照和数据摘要。旧版历史不补写。公平独立开奖下，每期正码命中均值为 36/49，特别号命中概率为 1/49。短期领先无法证明未来存在优势。</p>" +
      '<p class="proof">版本 ' +
      s.version +
      " · SHA-256<br>" +
      s.digest +
      "</p>",
  );
}
function checkDetail(i) {
  const x = d.lab.checks[i],
    r = d.rows.find((y) => y.id === x.id);
  openBox(
    x.id + " 期 · 验证回放",
    "<h3>实际号码</h3>" +
      balls(r.balls) +
      "<h3>自动策略</h3>" +
      balls(x.numbers) +
      muted(
        "正码命中 " + x.hits + " 个 · 特别号" + (x.extra ? "命中" : "未中"),
      ) +
      "<h3>随机对照</h3>" +
      balls(x.reference) +
      muted(
        "正码命中 " + x.base + " 个 · 特别号" + (x.baseExtra ? "命中" : "未中"),
      ) +
      compareNumbers(x.numbers, r.balls) +
      "<h3>当时正码排名</h3>" +
      muted(
        r.balls
          .slice(0, 6)
          .map(
            (n, j) =>
              pad(n) +
              " 号" +
              (x.positions[j] ? " 排第 " + x.positions[j] : " 已排除"),
          )
          .join("　"),
      ) +
      cap("按现有历史逐期重算，不计入锁定实测。"),
  );
}
function labHero() {
  const p = d.pro,
    n = d.next;
  const status = snapshot ? "快照模拟" : n?.frozen ? "已锁定" : "自动草稿";
  return (
    '<section class="card hero proHero">' +
    lines() +
    row(
      '<div class="flex"><h2>' +
        (p ? "第 " + p.target + " 期" : "自动策略") +
        "</h2>" +
        tag(p ? status : "等待") +
        "</div>",
      muted("ULTRA　4.4.0"),
    ) +
    (p
      ? balls(p.numbers)
      : "<p>本期没有可展示的自动预判。等待有效日程，已过截止的期次不补写。</p>") +
    '<div class="row strip">' +
    muted(p ? strategyName(p) + "　·　金色为特别号" : "核对历史仍可使用") +
    btn("选择依据" + ico("arrow"), "labmethod", "link") +
    "</div></section>"
  );
}
function validationCard() {
  const s = d.lab.summary,
    [lo, hi] = s.range;
  return (
    '<section class="card validation">' +
    row("<h2>近 60 期验证</h2>", tag("逐期回放")) +
    '<div class="vnums"><div>正码命中<strong>' +
    s.hits +
    "</strong></div><div>随机对照<strong>" +
    s.random +
    "</strong></div><div>特别号命中<strong>" +
    s.extra +
    "<small> / 60</small></strong></div></div>" +
    '<div class="reference">' +
    muted(
      "累计正码命中的 95% 随机参考区间为 " +
        lo +
        "–" +
        hi +
        " 个。" +
        (s.hits >= lo && s.hits <= hi
          ? "结果在随机波动范围内。"
          : "结果超出参考区间，仍需独立验证。"),
    ) +
    "</div></section>"
  );
}
function validationChart() {
  const data = d.lab.checks;
  let a = [0],
    b = [0];
  for (const x of data) {
    a.push(a.at(-1) + x.hits);
    b.push(b.at(-1) + x.base);
  }
  const max = Math.ceil(Math.max(1, a.at(-1), b.at(-1)) / 12) * 12;
  const x = (i) => 30 + i * 8.2,
    y = (n) => 178 - (156 * n) / max;
  const trace = (arr, color) =>
    '<polyline points="' +
    arr.map((v, i) => x(i) + "," + y(v)).join(" ") +
    '" stroke="' +
    color +
    '" stroke-width="2.8" stroke-linejoin="round" fill="none" />';
  const axis = Array.from(
    { length: 5 },
    (_, i) =>
      '<path d="M30 ' +
      y((i * max) / 4) +
      'H522" stroke="#e2eae7"/><text x="20" text-anchor="end" y="' +
      (4 + y((i * max) / 4)) +
      '">' +
      (i * max) / 4 +
      '</text><text y="198" text-anchor="middle" x="' +
      x(15 * i) +
      '">' +
      15 * i +
      "</text>",
  ).join("");
  return (
    '<section class="card trend">' +
    row(
      "<h2>累计正码命中</h2>",
      '<div class="legend"><i></i>自动策略<i></i>对照</div>',
    ) +
    muted(data[0].id + " 至 " + data.at(-1).id + " · 横轴为验证期数") +
    '<svg role="img" aria-label="自动策略与随机对照的累计正码命中曲线" viewBox="0 0 542 208">' +
    axis +
    trace(b, "#8092be") +
    trace(a, "#00846b") +
    '<g id="probe"><path id="cursor" d="M0 12V178" stroke="#63867f" stroke-dasharray="3 3"/><circle id="pinB" r="4" fill="#8092be"/><circle id="pinA" r="4" fill="#00846b"/></g></svg>' +
    '<input type="range" id="labIndex" aria-label="查看验证期次" min="0" max="59" value="59"><div id="labReading"></div></section>'
  );
}
function readChart() {
  const input = $("#labIndex");
  if (!input) return;
  const data = d.lab.checks,
    i = +input.value,
    x = data[i];
  const sum = (rows, k) => rows.reduce((s, r) => s + r[k], 0);
  const max =
    Math.ceil(Math.max(1, sum(data, "hits"), sum(data, "base")) / 12) * 12;
  $("#probe").setAttribute(
    "transform",
    "translate(" + (30 + (i + 1) * 8.2) + " 0)",
  );
  for (const [key, id] of [
    ["hits", "#pinA"],
    ["base", "#pinB"],
  ])
    $(id).setAttribute(
      "cy",
      178 - (156 * sum(data.slice(0, i + 1), key)) / max,
    );
  $("#labReading").innerHTML = row(
    "<span><b>" +
      x.id +
      " 期</b>　当期 " +
      x.hits +
      " 个 · 对照 " +
      x.base +
      " 个</span>",
    btn("回放" + ico("arrow"), "labcheck:" + i, "link"),
  );
}
document.addEventListener("input", (e) => {
  if (e.target.id === "labIndex") readChart();
});
function selection() {
  const s = d.lab.summary;
  return (
    '<section class="card board">' +
    row("<h2>策略筛选</h2>", btn("计算方法", "labmethod", "link")) +
    muted(s.first + " 至 " + s.split + " · 每段 40 期，按正码命中中位数排序") +
    '<div class="ranks"><div><span>策略 / 窗口</span><span>前段</span><span>中段</span><span>后段</span><span>中位数</span></div>' +
    d.lab.board
      .map(
        (x, i) =>
          '<div class="' +
          (i ? "" : "winner") +
          '"><b>' +
          strategyName(x) +
          "</b>" +
          x.blocks.map((v) => "<span>" + v + "</span>").join("") +
          "<strong>" +
          x.median +
          "</strong></div>",
      )
      .join("") +
    "</div></section>"
  );
}
function labHistory() {
  const records = Object.values(d.records)
      .filter((r) => r.pro)
      .reverse(),
    done = records.filter((r) => r.status === "done" && r.advancedScore);
  const count = (k) => done.reduce((t, r) => t + r[k].n, 0);
  return card(
    '<h2>自动策略实测</h2><p class="muted pad">已核对 ' +
      done.length +
      " 期 · 正码累计 " +
      count("advancedScore") +
      " 个 · 随机对照 " +
      count("advancedControl") +
      " 个 · 特别号命中 " +
      done.filter((r) => r.advancedScore.special).length +
      " 次</p>" +
      (records.length
        ? table(
            ["期号", "锁定时间", "策略", "自动号码", "核对", ""],
            records.map((r) => [
              r.id,
              fmt(r.time),
              strategyName(r.pro),
              balls(r.pro.numbers),
              r.status === "invalid"
                ? "无效"
                : r.advancedScore
                  ? hit(r.advancedScore)
                  : "待核对",
              r.status === "done" ? anchor("详情", "live:" + r.id) : "",
            ]),
          )
        : muted("暂无锁定实测。升级前的期次不补写，离线演示不生成实测。")),
  );
}
function diagnostics() {
  const rows = d.rows.slice(-30),
    overlap = rows.filter((r) => dualRow(r)).length;
  const now = snapshot ? Date.parse(d.last) : Date.now(),
    old = !d.last || now - Date.parse(d.last) > 3600000;
  const lag = rows.length
    ? Math.round((Date.parse(d.today) - Date.parse(rows.at(-1).day)) / 86400000)
    : null;
  const recent = Object.values(d.records).slice(-30),
    problems = recent.filter((r) => ["invalid", "missed"].includes(r.status));
  const issue = d.issue || d.next;
  const check = (label, value, warn) =>
    '<div class="diagnosis"><span class="' +
    (warn ? "caution" : "ok") +
    '"></span><b>' +
    label +
    "</b><span>" +
    safe(value) +
    "</span></div>";
  return card(
    row("<h2>数据与任务检查</h2>", btn("查看日志", "page:3", "link")) +
      check(
        "采集状态",
        d.error
          ? "连续失败 " + d.failureCount + " 次"
          : old
            ? "超过 60 分钟未成功更新"
            : "最近成功 " + fmt(d.last),
        old || d.error,
      ) +
      check(
        "最新资料",
        lag === null ? "尚未同步" : "最新一期距今天 " + lag + " 天",
        lag === null || lag > (reg ? 1 : 5),
      ) +
      check(
        "来源核对",
        (reg ? "第三方 · " : "") +
          rows.length +
          " 期中 " +
          overlap +
          " 期双源一致",
        overlap < rows.length || !rows.length,
      ) +
      check(
        "锁定记录",
        recent.length
          ? "最近 " +
              recent.length +
              " 期中 " +
              problems.length +
              " 期漏生成或无效"
          : "待积累实测",
        problems.length > 0,
      ) +
      check(
        "开售时间",
        reg
          ? "缺少官方时间"
          : issue?.open
            ? issue.open.length > 10
              ? fmt(issue.open)
              : issue.open + "，缺少时刻"
            : "无可用日程",
        reg || !issue?.open || issue.open.length === 10,
      ) +
      check(
        "备份检查",
        snapshot ? "离线快照不执行备份" : d.saved || "等待首次备份",
        !snapshot && d.saved !== d.today,
      ) +
      cap(
        "黄色标记表示需要留意。单源或缺少时刻时，仅展示能够核对的内容。" +
          (snapshot ? "快照状态以生成时为准。" : "时间以香港时区显示。"),
      ),
  );
}

function reviewMisses() {
  const s = d.lab.summary,
    [excluded, near, far] = s.misses;
  const parts = [
    ["正码命中", s.hits, "#087c67"],
    ["排第 7–12 位", near, "#80bcb4"],
    ["排第 13 位及以后", far, "#aab9d2"],
    ["被排除", excluded, "#db9a3a"],
  ];
  return card(
    row("<h2>漏选分析</h2>", btn("排除设置", "settings", "link")) +
      muted("回看验证期的 360 个实际正码，按当时的策略排名分组。") +
      '<div class="bands" aria-hidden="true">' +
      parts
        .map(
          ([name, n, c]) =>
            '<i style="background:' + c + ";width:" + n / 3.6 + '%"></i>',
        )
        .join("") +
      "</div>" +
      '<div class="partNames">' +
      parts
        .map(
          ([name, n, c]) =>
            '<span><i style="background:' +
            c +
            '"></i>' +
            name +
            "　<b>" +
            n +
            "</b></span>",
        )
        .join("") +
      "</div>" +
      cap(
        excluded
          ? "当前排除清单涉及 " +
              excluded +
              " 个实际正码。修改清单会重算历史验证，已锁定记录保持原样。"
          : "本轮没有因排除设置漏选的正码。号码排名解释当时的取舍，无法确定随机开奖的原因。",
      ),
  );
}
function labPage() {
  const tabs = seg(
    [
      [3, "滚动验证"],
      ...(!snapshot ? [[4,"长期验证"]] : []),
      [0, "固定验证"],
      [1, "锁定实测"],
      [2, "运行诊断"],
    ],
    labTab,
    "labtab",
  );
  const intro =
    '<div class="labTools">' +
    tabs +
    muted("个人策略与自动策略分别记录，历史命中无法保证未来结果。") +
    "</div>";
  if (labTab === 4) return intro + longDashboard();
  if (labTab === 3) return intro + rollingDashboard();
  if (labTab === 2) return intro + maxSources() + diagnostics() + archivePanel();
  if (labTab === 1) return intro + accuracyPanel(d.accuracy?.live,true) + jointCard(d.accuracy?.prospective,true) + maxLive() + labHistory();
  if (!d.lab?.ready)
    return (
      intro +
      card(
        "<h2>等待完整样本</h2>" +
          muted("已收录 " + d.rows.length + " 期，自动策略至少需要 304 期。"),
      )
    );
  return (
    intro +
    (d.pro && d.pro.digest !== d.lab.summary.digest
      ? '<div class="warn">本期自动预判已经锁定。下方验证和筛选使用最新资料与排除设置，历史锁定号码保留原样。</div>'
      : "") +
    '<div class="grid labHead">' +
    labHero() +
    validationCard() +
    "</div>" +
    '<div class="labGrid">' +
    validationChart() +
    selection() +
    "</div>" +
    reviewMisses() +
    limitPanel(false)
  );
}

function monthState(k) {
  const limit = d.ceilings?.[k],
    month = d.today.slice(0, 7);
  const all = d.ledger.filter((x) => cc(x) === k);
  const used = totals(all.filter((x) => x.date.startsWith(month)));
  const paid = d.next ? totals(all.filter((x) => x.issue === d.next.id)) : 0;
  const extra = d.next ? Math.max(0, (d.budgets?.[k]?.total || 0) - paid) : 0;
  const projected = used + extra;
  return { limit, month, used, extra, projected };
}
function limitPanel(compact) {
  const k = d.currency,
    { limit, month, used, extra, projected } = monthState(k);
  const warning = limit && projected >= limit,
    ratio = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const label = !limit
    ? "未设每月提醒额度"
    : used >= limit
      ? "本月已达限额"
      : warning
        ? "计入剩余计划后将达限额"
        : used >= limit * 0.8
          ? "已使用至少 80%"
          : "额度内";
  if (privateMode) return "";
  return (
    '<section class="limitBar ' +
    (warning || used >= limit * 0.8 ? "near" : "") +
    '"><div><b>' +
    k +
    " · " +
    month +
    " 已记 " +
    money(used, k) +
    "</b>" +
    (limit ? " / " + money(limit, k) : "") +
    (limit
      ? '<div class="meter"><i style="width:' + ratio + '%"></i></div>'
      : "") +
    "</div>" +
    "<div>" +
    label +
    (!compact || warning
      ? "　" + muted("若本月补足当前计划，合计 " + money(projected, k))
      : "") +
    "</div>" +
    btn("月度限额", "ceiling", "outline") +
    "</section>"
  );
}
function ceilingForm() {
  let k = d.currency,
    c = d.ceilings?.[k];
  openBox(
    (reg ? "澳门" : "香港") + " · " + k + " 月度限额",
    authForm(
      "ceiling",
      field(
        "每月支出提醒额度",
        "value",
        'type="number" step="0.01" min="0.01" max="999999999.99"',
        c ? (c / 100).toFixed(2) : "",
      ) +
        cap(
          "按购买月份统计该地区、本币种的记录。达到 80% 或计划合计触及额度时提醒。计划扣除同期已记金额，不重复累计。仅作提醒，可继续如实记账。",
        ),
      "保存限额",
    ) + (c ? btn("清除限额", "uncap", "danger") : ""),
  );
}
async function saveCeiling(b) {
  b.currency = d.currency;
  if (snapshot) {
    if (b.clear) delete d.ceilings[d.currency];
    else d.ceilings[d.currency] = Math.round(+b.value * 100);
  } else d = await api("/ceiling", b);
  modal.close();
  render();
  toast(b.clear ? "已清除月度限额" : "已保存月度限额");
}
