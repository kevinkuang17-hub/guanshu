const $ = (s) => document.querySelector(s),
  app = $("#root"),
  modal = $("#modal");
const titles = [
    "分析概览",
    "开奖记录",
    "策略回测",
    "数据源",
    "购票账本",
    "账户安全",
    "个人预判",
    "智能研究",
  ],
  modes = {
    auto: "自适应组合",
    freq: "历史频次",
    decay: "近期加权",
    random: "随机对照",
  };
let d = snapshot,
  page = 0,
  span = 100,
  reg = 0,
  kind = 0,
  offset = 0,
  keyword = "",
  edit,
  hot = 0,
  hover = 0,
  lastToast;
const pad = (n) => String(n).padStart(2, "0"),
  fmt = (t) => (t ? t.slice(0, 16).replace("T", " ") : "尚未同步");
const safe = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icons = {
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3",
  shield: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6",
  tune: "M4 6h8m4 0h4M4 18h4m4 0h8M14 3v6M10 15v6",
  sync: "M20 10a8 8 0 0 0-14-4l-3 3m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6",
  arrow: "M9 5l7 7-7 7",
  close: "M6 6l12 12M6 18L18 6",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 8v.2",
};
const ico = (k) =>
  '<svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="' +
  icons[k] +
  '"/></svg>';
const btn = (s, a, cl = "") =>
  '<button type="button" class="' +
  cl +
  '" data-act="' +
  a +
  '">' +
  s +
  "</button>";
const seg = (xs, x, action) =>
  '<div class="seg">' +
  xs.map(([v, n]) => btn(n, action + ":" + v, v == x ? "on" : "")).join("") +
  "</div>";
const balls = (xs) =>
  '<div class="balls">' +
  xs
    .map(
      (n, i) =>
        (i === 6 ? '<span class="plus">+</span>' : "") +
        '<span class="ball ' +
        (i === 6 ? "sp" : "") +
        '">' +
        pad(n) +
        "</span>",
    )
    .join("") +
  "</div>";
const anchor = (title, a) => btn(title + ico("arrow"), a, "link");
const card = (s) => '<section class="card panel">' + s + "</section>";
const row = (a, b) => '<div class="row">' + a + b + "</div>";
const tag = (s) => '<span class="tag">' + s + "</span>";
const muted = (s) => '<div class="muted">' + s + "</div>";
const cap = (s) => '<div class="caption">' + s + "</div>";
const lines = () =>
  '<svg class="art" viewBox="0 0 750 280" preserveAspectRatio="none" aria-hidden="true">' +
  Array.from(
    { length: 36 },
    (_, i) =>
      '<path d="M ' +
      (155 + i * 7) +
      " 330 Q " +
      (560 + i * 7) +
      " " +
      (230 - i * 8) +
      " 805 " +
      (38 + i * 4) +
      '" fill="none" stroke="#82dabe" stroke-width="0.8" opacity=".21"/>',
  ).join("") +
  "</svg>";
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(lastToast);
  lastToast = setTimeout(() => ($("#toast").textContent = ""), 3300);
}
function render() {
  prepareScreen();
  const head =
    '<header><div class="inner"><div class="logo"><svg width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" rx="12" fill="#087762"/><g fill="white"><circle cx="13.5" cy="13.5" r="4.6"/><circle cx="26" cy="13.5" r="4.6"/><circle cx="13.5" cy="26" r="4.6"/><circle cx="26" cy="26" r="4.6" fill="#acdcca"/></g></svg><div>观数<small>GUANSHU ULTRA</small></div></div><nav class="nav">' +
    [0, 7, 6, 4, 1, 2, 3, 5]
      .map((i) => btn(titles[i], "page:" + i, i === page ? "on" : ""))
      .join("") +
    '</nav><div class="tools"><div class="label">' +
    ico("shield") +
    (snapshot ? "离线演示" : privateMode ? "隐身中" : safe(timedPrivacy() || d.me.personal?.includes("alias") ? d.me.alias : d.me.name)) +
    "</div>" +
    (token && !snapshot && d.me.canScan ? '<button type="button" id="phoneScan" aria-label="扫一扫" title="扫一扫">'+scanIcon()+'<span>扫一扫</span></button>' : "") +
    (token && !snapshot ? '<a class="mobileInstall" href="/install" target="_blank" rel="noopener noreferrer" title="手机安装中心" aria-label="手机安装中心"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 6v8m-3-3 3 3 3-3m-4 7h2"/></svg><span>手机安装</span></a>' : "") +
    btn(ico("tune") + "<span>偏好</span>", "settings").replace(
      "<button",
      '<button aria-label="偏好设置"',
    ) +
    btn(privateMode ? "显示" : "隐身", "hide") +
    (snapshot ? "" : btn("锁屏", "logout")) +
    topCurrency() +
    "</div></div></header>";
  const area =
    page === 5
      ? "<h1>账户安全</h1>"
      : '<div class="flex"><h1>' +
        titles[page] +
        "</h1>" +
        seg(
          [
            [0, "香港"],
            [1, "澳门"],
          ],
          reg,
          "region",
        ) +
        "</div>";
  const status =
    page === 5
      ? tag("独立账户")
      : '<div class="flex">' +
        muted(
          (snapshot
            ? "快照时间 "
            : d.syncing
              ? "同步中 · 上次 "
              : "上次同步 ") +
            fmt(d.last) +
            " (UTC+8)",
        ) +
        (snapshot
          ? btn(ico("info") + "关于快照", "about", "outline")
          : d.me.admin
            ? btn(ico("sync") + "同步", "sync", "outline")
            : "") +
        "</div>";
  let s = '<div class="row top">' + area + status + "</div>";
  if (d.me?.readonly) s += '<div class="warn">只读成员 · 可查看本人记录，账户安全设置仍可修改。</div>';
  if (page === 5)
    s += privateMode
      ? card(
          "<h2>隐身中</h2><p>已隐藏账户、成员与安全记录。点击右上角「显示」可恢复。</p>",
        )
      : screened(security(),"账户与安全记录");
  else {
    if (reg)
      s +=
        '<div class="warn">澳门政府未批准经营“澳门六合彩”。本页仅对照第三方序列，谨防诈骗。 <a href="https://www.gov.mo/zh-hant/news/1098958/" target="_blank" rel="noreferrer">澳门司法警察局通告 ↗</a></div>';
    if (reg && d.issue?.conflict)
      s += '<div class="warn">当期时间冲突，暂停新增预判及票据修改，请核对数据源。</div>';
    else if (reg && d.issue?.saleStop && d.salePhase === "notice")
      s += '<div class="warn">第 ' + safe(d.issue.id) + ' 期将在 ' +
        safe(d.issue.saleStop.slice(11,19)) + ' 停售，届时锁定预判和购票记录。' +
        (d.records?.[d.issue.id]?.picks ? '系统预判已保存。' : '尚无已锁定的系统预判。') + '</div>';
    else if (reg && d.salePhase === "locked" && !d.duels?.[d.issue?.id]?.flash)
      s += '<div class="warn">本期已停售，预判及购票记录已锁定，等待开奖核对。</div>';
    if (!page) s += timePanel() + flashPanel() + maxStrip() + screened(tomorrowPanel() + planPanel() + limitPanel(true),"明日预判、预算与本月支出") + labLink();
    if (d.error)
      s +=
        '<div class="warn">' +
        safe(d.error) +
        "。已暂停新预判，后台将自动重试。" +
        (d.last ? " 以下保留最近成功同步的数据。" : "") +
        "</div>";
    if (
      !snapshot &&
      d.me.admin &&
      page !== 3 &&
      page !== 5 &&
      d.alerts?.length &&
      sessionStorage.getItem("seen24" + reg) !== d.alerts[0].at
    )
      s +=
        '<div class="warn">数据源有更新　' +
        safe(d.alerts[0].text) +
        btn("查看", "page:3", "link") +
        "</div>";
    if (page === 3 && d.alerts?.length && !snapshot)
      sessionStorage.setItem("seen24" + reg, d.alerts[0].at);
    if (page === 7) s += labPage();
    else if (page === 4) s += screened(limitPanel(false) + book(),"私人账本");
    else if (page === 6) s += screened(duelHistory() + forecastPage(),"个人预判记录");
    else if (!d.rows.length && page !== 3)
      s += card(
        '<div class="center"><h2>正在等待首次同步</h2><p>需要联网读取历史、近期结果及日程。系统会自动重试，完成后此处会显示预判。</p>' +
          btn("查看运行日志", "page:3", "btn") +
          "</div>",
      );
    else if (!page)
      s +=
        '<div class="grid">' +
        hero() +
        latest() +
        '</div><div class="grid">' +
        performancePanel() +
        heatmap() +
        "</div>" +
        records(true);
    else if (page === 1)
      s +=
        flashPanel() + (reg && !kind ? archivePanel() : "") +
        records(false) +
        (kind ? liveSummary() : "");
    else if (page === 2) s += performancePanel() + compare() + backtable();
    else s += sourceCenter() + diagnostics() + logs();
  }
  app.innerHTML = head + "<main>" + s + rights() + "</main>" + mark();
  if($("#peekAction"))$("#peekAction").onclick=()=>peekEnd?endPeek():beginPeek();
  applyPermissions();
  if($("#phoneScan"))$("#phoneScan").onclick=phoneScan;
  readChart();
  initTrace();
}
function hero() {
  let n = d.next;
  if (!n)
    return (
      '<section class="card hero">' +
      lines() +
      "<h2>等待下一期有效日程</h2>" +
      muted(
        "日程缺失、已过截止时间或数据异常时，系统暂停生成。已锁定的预判可在实测记录查看。",
      ) +
      "</section>"
    );
  const c = n.frozen || d.config,
    state = n.frozen ? "已锁定" : snapshot ? "快照模拟" : "预判草稿";
  return (
    '<section class="card hero">' +
    lines() +
    row(
      '<div class="flex"><h2>第 ' +
        n.id +
        " 期预判</h2>" +
        tag('<i class="dot"></i>' + state) +
        "</div>",
      muted(n.day),
    ) +
    balls(n.picks[c.mode]) +
    '<div class="row strip">' +
    muted(modes[c.mode] + "　·　近 " + c.window + " 期　·　金色为特别号") +
    anchor("生成依据", "why") +
    "</div></section>"
  );
}
function latest() {
  let r = d.rows.at(-1),
    xs = r.balls.slice(0, 6),
    odd = xs.filter((x) => x % 2).length,
    high = xs.filter((x) => x >= 25).length;
  return (
    '<section class="card latest">' +
    row("<h2>最近开奖</h2>", anchor("全部记录", "page:1")) +
    row("<b>第 " + r.id + " 期</b>", muted(r.day)) +
    balls(r.balls) +
    '<div class="metrics strip">' +
    [
      ["正码和值", xs.reduce((a, b) => a + b, 0)],
      ["奇偶比", odd + " : " + (6 - odd)],
      ["大小比", high + " : " + (6 - high)],
    ]
      .map(([l, x]) => "<div><b>" + x + "</b><small>" + l + "</small></div>")
      .join("") +
    "</div></section>"
  );
}
function stats(ms, k) {
  let n = 0,
    x = 0,
    arr = [0];
  for (const a of ms) {
    let s = a.scores[k];
    n += s.n;
    x += Number(s.special);
    arr.push(n);
  }
  return {
    n,
    x,
    arr,
    avg: (n / ms.length).toFixed(2),
    pct: ((100 * x) / ms.length).toFixed(1) + "%",
  };
}
function chart(a, b) {
  const w = innerWidth < 550 ? 360 : 620,
    h = innerWidth < 550 ? 178 : 160,
    R = w - 14,
    L = 33,
    B = h - 22,
    T = 10,
    last = a.length - 1;
  const high = Math.max(
      5,
      Math.ceil(Math.max(a[last], b[last]) / 4 / 5) * 5 * 4,
    ),
    X = (i) => L + ((R - L) * i) / last,
    Y = (v) => B - ((B - T) * v) / high;
  let s =
    '<svg class="chart" role="img" aria-label="累计命中正码个数" viewBox="0 0 ' +
    w +
    " " +
    h +
    '"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#17ae88" stop-opacity=".18"/><stop offset="1" stop-color="#17ae88" stop-opacity="0"/></linearGradient></defs>';
  for (let i = 0; i < 5; i++) {
    let v = (high * i) / 4,
      p = Math.round((last * i) / 4);
    s +=
      '<path d="M' +
      L +
      " " +
      Y(v) +
      "H" +
      R +
      '" stroke="#e4ecea" stroke-dasharray="4 4"/><g fill="#687f81" font-size="11"><text x="24" y="' +
      (Y(v) + 4) +
      '" text-anchor="end">' +
      v +
      '</text><text x="' +
      X(p) +
      '" y="' +
      (h - 3) +
      '" text-anchor="middle">' +
      p +
      "</text></g>";
  }
  for (const [v, c] of [
    [b, "#98a8c7"],
    [a, "#078469"],
  ]) {
    let line = v
      .map((n, i) => (i ? "L" : "M") + X(i).toFixed(2) + " " + Y(n).toFixed(2))
      .join("");
    if (v === a)
      s += '<path d="' + line + "V" + B + "H" + L + 'Z" fill="url(#fade)"/>';
    s +=
      '<path d="' +
      line +
      '" stroke="' +
      c +
      '" stroke-width="2.2" stroke-linejoin="round" fill="none"/><circle cx="' +
      R +
      '" cy="' +
      Y(v[last]) +
      '" r="4" fill="' +
      c +
      '" stroke="white" stroke-width="1.5"/>';
  }
  return s + "</svg>";
}
function performancePanel() {
  const ms = d.back.slice(-span),
    k = d.config.mode;
  if (!ms.length) return card("回测样本不足");
  let a = stats(ms, k),
    b = stats(ms, "random");
  return (
    '<section class="card flow ' +
    (page ? "panel" : "") +
    '"><div>' +
    row(
      "<h2>滚动回测</h2>",
      seg(
        [30, 100, 200].map((i) => [i, i + " 期"]),
        span,
        "span",
      ),
    ) +
    '<div class="stats">' +
    [
      ["期均正码命中", a.avg],
      ["随机对照均值", b.avg],
      ["特别号命中率", a.pct],
    ]
      .map(
        ([l, v], i) =>
          "<div><small>" +
          l +
          '</small><b class="' +
          (i === 0 ? "accent" : "") +
          '">' +
          v +
          "</b></div>",
      )
      .join("") +
    "</div>" +
    '<div class="legend"><span class="key"><i style="background:#078469"></i>' +
    modes[k] +
    '</span><span class="key"><i style="background:#98a8c7"></i>随机对照</span><span>累计正码命中数</span></div>' +
    chart(a.arr, b.arr) +
    "</div>" +
    row(
      cap(
        "按时间逐期模拟，共 " +
          ms.length +
          " 期。随机理论均值为 0.735 个 / 期。",
      ),
      page ? anchor("回测方法", "about") : anchor("对比策略", "page:2"),
    ) +
    "</section>"
  );
}
function heatmap() {
  const w = d.config.window,
    counts = Array(49).fill(0);
  for (let r of d.rows.slice(-w))
    for (let n of hot ? r.balls.slice(6) : r.balls.slice(0, 6)) counts[n - 1]++;
  let max = Math.max(...counts),
    min = Math.min(...counts),
    palette = [
      "#edf4f2",
      "#d8eee7",
      "#b5e3d5",
      "#7bc8b1",
      "#3ea58e",
      "#117963",
    ];
  return (
    '<section class="card flow"><div>' +
    row(
      "<h2>号码频次</h2>",
      seg(
        [
          [0, "正码"],
          [1, "特别号"],
        ],
        hot,
        "hot",
      ),
    ) +
    '<div class="heat">' +
    counts
      .map((v, i) => {
        let b = Math.round((5 * (v - min)) / Math.max(1, max - min));
        return (
          '<button data-act="heat:' +
          (i + 1) +
          '" style="background:' +
          palette[b] +
          ";color:" +
          (b > 3 ? "#fff" : "#184e42") +
          '" title="' +
          pad(i + 1) +
          " 出现 " +
          v +
          ' 次">' +
          pad(i + 1) +
          "</button>"
        );
      })
      .join("") +
    "</div></div>" +
    row(
      cap("近 " + w + " 期 · 点击号码查看明细"),
      '<div class="key caption">少 ' +
        palette
          .map(
            (x) =>
              '<i style="width:11px;height:11px;background:' + x + '"></i>',
          )
          .join("") +
        " 多</div>",
    ) +
    "</section>"
  );
}
function liveSummary() {
  const all = Object.values(d.records),
    done = all.filter((r) => r.status === "done");
  const parts = {};
  for (const r of done) {
    let key =
      modes[r.config.mode] +
      " · " +
      r.config.window +
      " 期 · 排除 " +
      (r.config.exclude.join("、") || "无") +
      " · v" +
      r.model;
    (parts[key] ??= []).push(r);
  }
  let rows = Object.entries(parts).map(([name, rs]) => {
    let main = stats(rs, rs[0].config.mode),
      base = stats(rs, "random");
    return [name, rs.length, main.avg, base.avg, main.pct];
  });
  let count = (k) => all.filter((x) => x.status === k).length;
  const early = Object.values(d.ahead || {}).filter((x) => x.score);
  const prior = early.filter((x) => x.timing.startsWith("早于开售"));
  return card(
    '<h2>实测汇总</h2><p class="muted pad">已核对 ' +
      done.length +
      " 期 · 等待 " +
      count("locked") +
      " 期 · 漏生成 " +
      count("missed") +
      " 期 · 无效 " +
      count("invalid") +
      " 期</p>" +
      muted(
        "独立提前推算已核对 " +
          early.length +
          " 期 · 其中可按来源确认开售前生成 " +
          prior.length +
          " 期" +
          (prior.length
            ? " · 正码累计命中 " +
              prior.reduce((a, b) => a + b.score.n, 0) +
              " 个，随机对照 " +
              prior.reduce((a, b) => a + b.baseline.n, 0) +
              " 个"
            : ""),
      ) +
      (rows.length
        ? table(
            ["策略与版本", "期数", "正码均值", "对照均值", "特别号命中率"],
            rows,
          )
        : '<p class="muted pad">暂无有效样本。实际记录按策略、窗口、排除清单和版本分别计算。</p>'),
  );
}
function compare() {
  const ms = d.back.slice(-span);
  if (!ms.length) return "";
  const rows = Object.entries(modes).map(([k, l]) => {
    const s = stats(ms, k);
    return [
      l + (k === d.config.mode ? "　" + tag("当前") : ""),
      s.avg,
      s.n,
      s.x + " / " + ms.length,
      s.pct,
    ];
  });
  let range = d.ranges[ms.length],
    actual = stats(ms, d.config.mode).n;
  let info = range
    ? '<div class="resultbox"><b>随机波动参考</b>　' +
      ms.length +
      " 期累计正码命中的 95% 参考区间为 " +
      range[0] +
      " 至 " +
      range[1] +
      " 个。当前策略命中 " +
      actual +
      " 个，" +
      (actual >= range[0] && actual <= range[1]
        ? "在参考区间内。"
        : "在参考区间外，仍需独立验证。") +
      cap(
        "假设每期公平独立开奖，用超几何分布计算单期命中数，再逐期卷积取 2.5% 和 97.5% 分位数。该区间仅适用于事先确定的单一策略。",
      ) +
      "</div>"
    : "";
  return card(
    "<h2>相同样本下的策略对比</h2>" +
      info +
      table(
        ["策略", "期均正码命中", "正码总数", "特别号命中", "特别号命中率"],
        rows,
      ) +
      '<p class="muted pad">所有策略都使用相同的历史窗口和排除清单。随机对照是一组固定伪随机样本，短期领先并不证明存在预测优势。特别号只与实际特别号比较。</p>',
  );
}
function table(head, rows) {
  return (
    '<div class="table"><table><thead><tr>' +
    head.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (r) => "<tr>" + r.map((v) => "<td>" + v + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
const hit = (s) => s.n + " 个 / " + (s.special ? "特号中" : "特号未中");
function pagination(count) {
  return (
    '<div class="row pad">' +
    muted(
      "共 " +
        count +
        " 期 · 第 " +
        (offset + 1) +
        " / " +
        Math.max(1, Math.ceil(count / 12)) +
        " 页",
    ) +
    '<div class="flex">' +
    (offset ? btn("上一页", "offset:" + (offset - 1), "outline") : "") +
    ((offset + 1) * 12 < count
      ? btn("下一页", "offset:" + (offset + 1), "outline")
      : "") +
    "</div></div>"
  );
}
function backtable() {
  let m = d.back.slice(-span).reverse(),
    k = d.config.mode;
  return card(
    row("<h2>逐期模拟明细</h2>", tag("历史模拟")) +
      table(
        ["期号", "模拟号码", "主策略命中", "随机对照", ""],
        m
          .slice(offset * 12, offset * 12 + 12)
          .map((x) => [
            x.id,
            balls(x.picks[k]),
            hit(x.scores[k]),
            hit(x.scores.random),
            anchor("详情", "back:" + x.id),
          ]),
      ) +
      pagination(m.length),
  );
}
function records(home) {
  let a =
    home || !kind
      ? d.rows.slice().reverse()
      : Object.values(d.records).reverse();
  if (!home)
    a = a.filter((x) =>
      (
        x.id +
        " " +
        (x.day || x.targetDay || x.close || x.time) +
        " " +
        (x.time || "") +
        " 20" +
        x.id.replace("/", "")
      ).includes(keyword),
    );
  let tools = home
    ? anchor("查看全部", "page:1")
    : '<form id="finder" class="flex"><input placeholder="期号或日期" aria-label="期号或日期" class="search" value="' +
      safe(keyword) +
      '">' +
      btn("查询", "search", "outline") +
      "</form>";
  let title = home
    ? "<h2>最近开奖记录</h2>"
    : seg(
        [
          [0, "开奖历史"],
          [1, "实测预判"],
        ],
        kind,
        "kind",
      );
  let s = row(title, tools) + (!home && kind ? scoreCards() : "");
  if (!a.length)
    return card(
      s +
        '<div class="center">' +
        (keyword
          ? "没有匹配的期次"
          : "暂无实测预判。正式版在截止时间前自动锁定，历史回测单独保存。") +
        "</div>",
    );
  let z = a.slice(home ? 0 : offset * 12, home ? 5 : offset * 12 + 12);
  if (home || !kind)
    s += table(
      [
        "期号",
        "开奖日期",
        "正码 + 特别号",
        ...(!home ? ["事前锁定号码"] : []),
        "数据来源",
        "",
      ],
      z.map((x) => [
        x.id,
        x.day,
        balls(x.balls),
        ...(!home ? [savedPick(x)] : []),
        sourceTag(x),
        anchor("详情", "draw:" + x.id),
      ]),
    );
  else s += liveRows(z);
  return card(s + (home ? "" : pagination(a.length)));
}
function sourceTag(x) {
  if(d.integrity?.held.includes(x.id))return tag("来源差异待复核");
  const extra = Object.values(d.maxChecks || {}).filter(c => c.current && c.sample.includes(x.id)).length;
  if (extra) return tag((extra + (dualRow(x) ? 2 : 1)) + " 库日期与号码一致");
  if (reg) return dualRow(x) ? tag("两库一致") : tag("第三方单源");
  return x.sources.includes("archive") && x.sources.length > 1
    ? tag("双源一致")
    : '<span class="chip">单源记录</span>';
}
function logs() {
  return (
    card(
      '<h2>采集与保存</h2><div class="stats"><div>历史期数<b>' +
        d.rows.length +
        "</b></div><div>双源一致<b>" +
        d.checked +
        "</b></div><div>预判草稿<b>" +
        d.draftCount +
        "</b></div></div>" +
        muted(
          (snapshot
            ? "生成快照时的记录"
            : "最近加密备份 " +
              (d.saved || "暂无") +
              " · 下次尝试约 " +
              Math.ceil(d.retry / 60) +
              " 分钟后") +
            " · 历史更正 " +
            d.correctionCount +
            " 次",
        ),
    ) +
    card(
      "<h2>最近运行事件</h2>" +
        d.logs
          .map(
            (l) =>
              '<div class="log"><time>' +
              fmt(l.time) +
              '</time><span class="' +
              (l.ok ? "" : "danger") +
              '">' +
              safe(l.text) +
              "</span></div>",
          )
          .join(""),
    )
  );
}
function openBox(title, s) {
  modal.classList.remove("timedDialog");
  modal.innerHTML =
    row("<h2>" + title + "</h2>", btn(ico("close"), "close")) + s;
  if (d && guardOn("watermark"))
    modal.insertAdjacentHTML(
      "beforeend",
      '<div class="stamp" aria-hidden="true">观数 · ' +
        safe(watermarkText()) +
        "</div>",
    );
  protectDialog();
  if (!modal.open) modal.showModal();
}
function prefs() {
  openBox(
    "偏好设置",
    "<h3>默认币种</h3>" +
      seg(currencyNames, editCurrency, "preferred") +
      cap("仅用于新记录。已有金额保留原币种。") +
      "<h3>预判策略</h3>" +
      seg(Object.entries(modes).slice(0, 3), edit.mode, "mode") +
      "<p>" +
      {
        auto: "根据之前最多 24 次模拟的正码命中差异，动态混合两种频次。",
        freq: "窗口内每期的权重相同，按出现次数从高到低选择。",
        decay: "近期记录权重更高，每隔窗口长度的四分之一期数，权重减半。",
      }[edit.mode] +
      "</p><h3>历史窗口</h3>" +
      seg(
        [30, 60, 100].map((x) => [x, x + " 期"]),
        edit.window,
        "window",
      ) +
      (snapshot
        ? "<p>离线快照可以切换预先计算的策略及窗口。正式版还可排除指定号码并自动保存设置。</p>"
        : "<h3>排除号码　<small>" +
          edit.exclude.length +
          ' / 10</small></h3><div class="selgrid">' +
          Array.from({ length: 49 }, (_, i) =>
            btn(
              pad(i + 1),
              "exclude:" + (i + 1),
              edit.exclude.includes(i + 1) ? "chosen" : "",
            ),
          ).join("") +
          "</div><p>排除清单同时作用于正码、特别号和随机对照。设置只改变未锁定的预判与模拟。</p>") +
      '<div class="row strip">' +
      btn("恢复默认", "reset") +
      btn(snapshot ? "应用模拟" : "保存设置", "save", "btn") +
      "</div>",
  );
}
function detail(a, v) {
  const r = d.rows.find((x) => x.id === v),
    item = a === "live" ? d.records[v] : d.back.find((x) => x.id === v);
  if (a === "live" && item?.status === "invalid")
    return openBox(
      v + " · 已排除",
      muted(item.reason || "日程或锁定时刻异常，本期不计分。") +
        balls(item.picks[item.config.mode]),
    );
  let s = r
    ? "<h3>开奖 · " +
      r.day +
      "</h3>" +
      balls(r.balls) +
      sourceTag(r) +
      " " +
      muted(
        r.sources
          .map((x) =>
            x === "macau"
              ? "marksixdata 第三方澳门序列"
              : x === "xinao"
                ? "XINAO 开放历史库"
                : x === "archive"
                  ? "marksixdata 历史库"
                  : "0xED01 " + (x === "current" ? "当前期" : "近期库"),
          )
          .join(" · "),
      )
    : "";
  if (r && a !== "back") s += duel(v);
  if (reg && r) s += originalOrder(r);
  if (a === "draw" && r) s += provenance(r);
  if (a === "live" && item) s += advancedDetail(item);
  if (a !== "draw" && item) {
    let k = a === "live" ? item.config.mode : d.config.mode;
    s +=
      "<h3>" +
      modes[k] +
      "</h3>" +
      balls(item.picks[k]) +
      (item.scores
        ? muted(
            hit(item.scores[k]) +
              "　正码交集 " +
              (item.scores[k].hits.map(pad).join(" ") || "无"),
          )
        : "") +
      "<h3>随机对照</h3>" +
      balls(item.picks.random) +
      (item.scores ? muted(hit(item.scores.random)) : "");
    if (r) s += compareNumbers(item.picks[k], r.balls, item);
    if (a === "live")
      s +=
        "<p>锁定时间 " +
        fmt(item.time) +
        "<br>输入范围 " +
        item.first +
        " 至 " +
        item.last +
        " · 版本 " +
        item.model +
        "<br>排除号码 " +
        (item.config.exclude.join("、") || "无") +
        "</p>";
  } else if (r) {
    s +=
      "<p>该期号码用于历史统计。只有系统在截止前锁定的预判才可计入实测。</p>";
  }
  openBox(
    v + " · " + { live: "实测记录", back: "逐期回测", draw: "开奖详情" }[a],
    s,
  );
}
function about() {
  openBox(
    snapshot ? "离线快照与数据来源" : "数据来源与方法",
    (snapshot
      ? "<p>生成于 " +
        fmt(d.last) +
        "（UTC+8）。此文件不会联网更新或锁定预判，切换选择仅用于模拟。运行个人版可持续同步。</p>"
      : "") +
      '<h3>香港历史及日程</h3><p>使用第三方公开资料，未直接接入香港赛马会。双源一致表示两个资料库的期号、日期、正码和特别号相符，无法替代官方核验。</p><p><a href="https://github.com/marksixdata/marksix-draws-dataset" target="_blank" rel="noreferrer">marksixdata 香港及澳门资料</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>，香港从 2022 年起，澳门按来源最早记录回溯至 2020 年 3 月。澳门另用 <a href="https://github.com/ashin005/chinese-lottery-open-data" target="_blank" rel="noreferrer">XINAO 开放历史库</a>（CC BY 4.0）核对。筛选并排序，澳门序列未经官方核实。<br><a href="https://github.com/0xED01/hk-marksix-data" target="_blank" rel="noreferrer">0xED01 近期结果与日程</a></p><h3>如何解读回测</h3><p>逐期只取该期之前的记录。按选定策略先选六个正码，再独立统计特别号并排除已选号码，同分取小号。对照使用期号生成固定伪随机顺序。图中横轴为累计期数，纵轴为累计命中正码个数。</p><p>公平独立开奖时，任意固定六个号码平均命中 36 / 49 个正码，单个特别号命中率为 1 / 49，约 2.04%。历史频次不等于下期概率。</p>',
  );
}
function why() {
  let n = d.next,
    c = n.frozen || d.config,
    p = n.picks[c.mode];
  let detail =
    c.mode === "auto"
      ? "此前最多 24 期逐期模拟决定混合权重。本期历史频次 " +
        (100 - n.weight).toFixed(2) +
        "%，近期加权 " +
        n.weight +
        "%。"
      : c.mode === "freq"
        ? "按累计出现次数排序，同次数时较小号码优先。"
        : "按近期衰减权重排序，半衰期为 " + c.window / 4 + " 期。";
  openBox(
    "第 " + n.id + " 期 · 生成依据",
    "<p>" +
      n.first +
      " 至 " +
      n.last +
      "，共 " +
      c.window +
      " 期。" +
      detail +
      "</p>" +
      balls(p) +
      '<div class="resultbox">' +
      p
        .map((x, i) =>
          row(
            "<b>" + pad(x) + (i === 6 ? " · 特别号" : "") + "</b>",
            muted(
              "历史出现 " + (i === 6 ? n.special : n.counts)[x - 1] + " 次",
            ),
          ),
        )
        .join("") +
      "</div><h3>同一期随机对照</h3>" +
      balls(n.picks.random) +
      cap(
        "排除号码 " +
          (c.exclude.join("、") || "无") +
          "。" +
          (snapshot
            ? "当前为生成时的快照。"
            : reg
              ? moLimit(d.issue)
              : "日程截止 " +
                fmt(n.close) +
                "，提前 30 分钟尝试锁定，提前 5 分钟停止写入。") +
          " 权重不表示中奖概率。",
      ),
  );
}
async function action(a, v, w) {
  if (a==="ultraRange" && [7,30,60].includes(+v)) {
    ultraRange=+v;
    return render();
  }
  if (
    ![
      "close",
      "why",
      "about",
      "draw",
      "back",
      "live",
      "settings",
      "window",
      "mode",
      "reset",
      "exclude",
      "save",
      "page",
      "region",
      "span",
      "kind",
      "search",
      "offset",
      "hot",
      "heat",
      "sync",
    ].includes(a)
  )
    return moreAction(a, v, w);
  if ((busy || switching) && ["region", "sync", "page"].includes(a)) return;
  if (a === "close") return modal.close();
  if (a === "why") return why();
  if (a === "about") return about();
  if (["draw", "back", "live"].includes(a)) return detail(a, v);
  if (a === "settings") {
    editCurrency = d.currency || "HKD";
    edit = JSON.parse(JSON.stringify(d.config));
    return prefs();
  }
  if (a === "window" || a === "mode" || a === "reset" || a === "exclude") {
    if (a === "window") edit.window = +v;
    if (a === "mode") edit.mode = v;
    if (a === "reset") editCurrency = "HKD";
    if (a === "reset") edit = { mode: "auto", window: 60, exclude: [] };
    if (a === "exclude") {
      if (edit.exclude.includes(+v))
        edit.exclude = edit.exclude.filter((x) => x !== +v);
      else if (edit.exclude.length < 10) edit.exclude.push(+v);
      else return;
    }
    return prefs();
  }
  if (a === "save") {
    offset = 0;
    if (snapshot) {
      demoCurrency(editCurrency);
      d.config = edit;
      Object.assign(d, d.windows[edit.window]);
    } else d = await api("/config", { ...edit, currency: editCurrency });
    modal.close();
    toast(snapshot ? "已更新本次模拟" : "偏好已保存在帐号中");
  }
  if (a === "page" || a === "region") {
    if (a === "page") page = +v;
    else {
      const next = +v;
      if (next === reg) return;
      switching = true;
      try {
        const updated = snapshot
          ? next
            ? snapshot.mo
            : snapshot
          : await api("/api", undefined, next);
        reg = next;
        d = updated;
        bookCurrency = ticketMonth = ticketIssue = "";
        ticketNo = 0;
      } finally {
        switching = false;
      }
    }
    offset = 0;
    keyword = "";
    kind = 0;
    scrollTo(0, 0);
  }
  if (a === "span") {
    span = +v;
    offset = 0;
  }
  if (a === "kind") {
    kind = +v;
    offset = 0;
    keyword = "";
  }
  if (a === "search") {
    if (noBlank.test($(".search").value) || $(".search").dataset.blocked)
      return toast("请输入不含空格的期号或日期");
    keyword = $(".search").value;
    offset = 0;
  }
  if (a === "offset") offset = +v;
  if (a === "hot") hot = +v;
  if (a === "heat") {
    let x = d.rows
      .slice(-d.config.window)
      .filter((r) =>
        (hot ? r.balls.slice(6) : r.balls.slice(0, 6)).includes(+v),
      );
    return openBox(
      pad(v) + " 号 · " + (hot ? "特别号" : "正码"),
      "<p>近 " +
        d.config.window +
        " 期共出现 " +
        x.length +
        " 次。</p>" +
        x
          .reverse()
          .map((r) => '<div class="log">' + r.id + "　" + r.day + "</div>")
          .join(""),
    );
  }
  if (a === "sync") {
    const t = d.last;
    toast("正在检查来源…");
    switching = true;
    try {
      d = await api("/sync", {});
    } finally {
      switching = false;
    }
    toast(
      d.error ||
        (t === d.last ? "已有同步任务或仍在请求间隔内" : "已同步最新记录"),
    );
  }
  render();
}
document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-act]");
  if (b) {
    e.preventDefault();
    action(...b.dataset.act.split(":")).catch((err) => {
      modal.close();
      toast(err.message);
    });
  }
});
document.addEventListener("input", (e) => {
  if (e.target.closest("#budget")) showCost();
  if (e.target.id === "simAmount") amountView();
  if (e.target.closest("#bill")) amount();
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (busy || e.target.dataset.cooldown) return;
  busy = true;
  const f = e.target;
  const loginCode = f.id === "auth" && formMode === "login" && f.elements.namedItem("code");
  if (loginCode) {
    loginCode.readOnly = true;
    f.querySelector('[type="submit"]').textContent="正在验证…";
  }
  const submitter = f.querySelector('[type="submit"]');
  if (submitter) submitter.disabled = true;
  try {
    await handleForm(f);
  } catch (err) {
    if (loginCode && f.isConnected) {
      loginCode.readOnly = false;
      loginCode.value = "";
      loginCode.focus();
    }
    const hint = f.querySelector(".error");
    if (hint) hint.textContent = err.message;
    else toast(err.message);
  } finally {
    busy = false;
    if (loginCode) loginCode.readOnly = false;
    if (submitter && !f.dataset.cooldown) {
      submitter.disabled = false;
      if(loginCode)submitter.textContent="安全登录";
    }
  }
});
async function reload() {
  if (
    !token ||
    switching ||
    modal.open ||
    (document.activeElement.tagName === "INPUT" && d)
  )
    return;
  try {
    const before = reg,
      old = d;
    const updated = await api(
      "/api",
      undefined,
      before,
      !!d && !!document.querySelector("header"),
    );
    if (
      reg !== before ||
      switching ||
      updated.unchanged ||
      old !== d ||
      modal.open
    )
      return;
    const latest = Object.values(updated.records || {}).find(
      (x) => x.status === "done" && old?.records?.[x.id]?.status === "locked",
    );
    const count = updated.ledger.filter(
      (x) =>
        x.posting &&
        old?.ledger?.some(
          (t) => t.id === x.id && t.posting?.version !== x.posting.version,
        ),
    ).length;
    d = updated;
    render();
    if (count) toast("购票账本已更新 " + count + " 张票据，请查看结算详情");
    else if (latest)
      toast(
        latest.id + " 期已核对 · " + hit(latest.scores[latest.config.mode]),
      );
  } catch (e) {
    if (token)
      authBox(
        "服务连接中断",
        "请检查网络或服务状态。",
        btn("重试", "retry", "btn"),
      );
  }
}
initScreen();
if (snapshot) startDemo();
else {
  startAuth();
  for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
    document.addEventListener(
      event,
      (event) => {
        if (!event.isTrusted) return;
        idle();
        accessTime = Date.now();
      },
      { passive: true },
    );
  setInterval(idle, 1000);
  function checkLogin() {
    idle();
    if (token) api("/session", {}).catch(() => {});
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkLogin();
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted) checkLogin(); });
  setInterval(() => {
    if (!token) return;
    if (!d || busy || modal.open || document.activeElement.tagName === "INPUT") checkLogin();
    else reload();
  }, 20000);
}
