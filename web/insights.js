let rollingPeriod = 300,
  rateWindow = 30;
const dualRow = (r) =>
  reg
    ? r.sources.includes("macau") && r.sources.includes("xinao")
    : r.sources.includes("archive") && r.sources.length > 1;
const percent = (v) => (v == null ? "—" : v.toFixed(2) + "%");
const signed = (n) => (n > 0 ? "+" : "") + n;
function scoreCards() {
  const s = d.calibration[rateWindow],
    n = s.count,
    a = s.paired;
  const all = Object.values(d.records),
    pending = all.filter((x) => x.status === "locked").length;
  const latest = d.rows.at(-1);
  return (
    '<div class="liveStrip">' +
    row(
      "<h2>自动核对</h2>",
      seg(
        [
          [30, "近 30 期"],
          [60, "近 60 期"],
          [0, "全部"],
        ],
        rateWindow,
        "calibrate",
      ),
    ) +
    '<div class="miniStatus">' +
    (snapshot
      ? "离线演示 · 不会刷新开奖结果"
      : d.error
        ? "同步异常 · 等待恢复后补核"
        : "后台自动核对 · 最近同步 " + fmt(d.last)) +
    "　来源最新 " +
    (latest?.id || "暂无") +
    "　待核对 " +
    pending +
    " 期</div>" +
    '<div class="scoreGrid">' +
    [
      ["所选策略 · 已核对", n + " 期"],
      ["正码命中率", percent(s.rate)],
      ["特别号命中率", percent(s.extraRate)],
      ["七个号码全中", n ? s.full + " 期" : "—"],
    ]
      .map(([k, v]) => "<div><span>" + k + "</span><b>" + v + "</b></div>")
      .join("") +
    "</div>" +
    (n
      ? '<div class="liveTiles">' +
        s.series
          .map(
            (x) =>
              '<button data-act="live:' +
              x.id +
              '" title="' +
              x.id +
              ' 期" class="t' +
              Math.min(x.n, 3) +
              '">' +
              x.n +
              (x.special ? "★" : "") +
              "</button>",
          )
          .join("") +
        "</div>" +
        muted(
          "正码 " +
            s.hits +
            " / " +
            6 * n +
            " 个，特别号 " +
            s.extra +
            " / " +
            n +
            " 期。" +
            (s.prior
              ? "与前 " +
                n +
                " 期相比，正码命中率变化 " +
                signed(+(s.rate - s.prior.rate).toFixed(2)) +
                " 个百分点。"
              : "") +
            "最后核对 " +
            fmt(s.checked) +
            "。色块为最近最多 60 期，★ 表示特别号命中。",
        ) +
        (a.count
          ? '<div class="scoreGrid autoScores">' +
            [
              ["自动策略 · 已核对", a.count + " 期"],
              ["正码命中率", percent((100 * a.auto) / (6 * a.count))],
              ["特别号命中率", percent((100 * a.extra) / a.count)],
              ["七个号码全中", a.full + " 期"],
            ]
              .map(
                ([k, v]) => "<div><span>" + k + "</span><b>" + v + "</b></div>",
              )
              .join("") +
            '</div><div class="compareLine">同期 ' +
            a.count +
            " 期正码命中　所选策略 <b>" +
            a.personal +
            "</b>　自动策略 <b>" +
            a.auto +
            "</b>　随机对照 <b>" +
            a.base +
            "</b></div>" +
            muted(
              a.count < 30
                ? "实测不足 30 期，请继续积累样本。单期结果不作为调整依据。"
                : "下一期按更新后的历史重新筛选策略。历史表现无法保证下期命中。",
            )
          : "")
      : muted(
          "暂时没有已核对的实测。来源公布结果后，服务会按地区、期号、开奖日期核对，并补查迟到结果。",
        )) +
    row(
      cap("仅统计锁定后已开奖的系统预判。个人手填记录在「个人预判」中核对。"),
      btn("看核对示例", "sampleScore", "link"),
    ) +
    "</div>"
  );
}
function trialExample() {
  openBox(
    "核对示例 · 不计入实测",
    "<h3>锁定号码</h3>" +
      balls(EXAMPLE) +
      "<h3>示例结果</h3>" +
      balls(DRAW) +
      compareNumbers(EXAMPLE, DRAW) +
      muted(
        "这一期正码命中 3 / 6，特别号命中 1 / 1。多期按正码命中总数除以 6 倍有效期数，特别号单独统计。",
      ),
  );
}
function liveRows(items) {
  return (
    '<div class="liveList">' +
    items
      .map((x) => {
        const ok = x.status === "done",
          s = ok ? x.scores[x.config.mode] : null;
        return (
          "<article>" +
          row(
            "<b>第 " + x.id + " 期</b>",
            ok
              ? tag(hit(s))
              : tag(
                  { locked: "待核对", invalid: "无效", missed: "漏生成" }[
                    x.status
                  ],
                ),
          ) +
          '<div class="liveMatch"><div>' +
          cap("所选策略 · " + fmt(x.time)) +
          (x.picks ? balls(x.picks[x.config.mode]) : "未锁定") +
          (x.pro
            ? cap(
                "自动策略" +
                  (ok && x.advancedScore ? " · " + hit(x.advancedScore) : ""),
              ) + balls(x.pro.numbers)
            : "") +
          "</div><div>" +
          cap(
            "实际号码 · " +
              (x.actualDay || x.targetDay || x.close?.slice(0, 10) || ""),
          ) +
          (ok && x.actual
            ? balls(x.actual) +
              muted("来源 " + (x.actualSources || []).join(" / "))
            : muted(x.reason || "等待对应期次的开奖结果")) +
          "</div></div>" +
          row(
            muted(
              ok
                ? "命中 " +
                    (s.hits.map(pad).join("、") || "无") +
                    "　核对 " +
                    fmt(x.scored) +
                    (x.revisions ? " · 已重算 " + x.revisions + " 次" : "")
                : safe(x.reason || "未计入准确率"),
            ),
            x.picks ? anchor("详情", "live:" + x.id) : "",
          ) +
          "</article>"
        );
      })
      .join("") +
    "</div>"
  );
}
function originalOrder(x) {
  if (!x.order) return "";
  return (
    "<h3>原始出号顺序</h3>" +
    table(
      ["顺序", "号码", "生肖", "波色", "五行"],
      x.order.map((n, i) => [
        i === 6 ? "特" : i + 1,
        pad(n),
        x.zodiac?.[i] || "—",
        x.wave?.[i] || "—",
        x.element?.[i] || "—",
      ]),
    ) +
    cap("属性按来源原文展示，不用于策略评分。")
  );
}
function archivePanel() {
  if (!reg || !d.rows.length) return "";
  const r = d.rows,
    years = {},
    match = r.filter(dualRow).length;
  for (const x of r)
    years[x.day.slice(0, 4)] = (years[x.day.slice(0, 4)] || 0) + 1;
  return card(
    row("<h2>澳门历史资料</h2>", btn("导出 CSV", "archiveCSV", "outline")) +
      '<p class="miniStatus">' +
      r[0].day +
      " 至 " +
      r.at(-1).day +
      " · 收录 <b>" +
      r.length +
      "</b> 期 · 两库一致 " +
      match +
      " 期 · 单源 " +
      (r.length - match) +
      " 期</p>" +
      '<div class="yearGrid">' +
      Object.entries(years)
        .map(([y, count]) =>
          btn(
            y + " 年 <b>" + count + " 期</b>",
            "yearbook:" + y + "-",
            keyword === y + "-" ? "on" : "",
          ),
        )
        .join("") +
      "</div>" +
      row(
        muted(
          (d.coverage?.alternate ? "" : "副库暂不可用。") +
            "缺口 " +
            (d.coverage?.gaps?.join("、") || "当前范围内未发现") +
            " · " +
            (d.coverage?.rejected?.length || 0) +
            " 条源记录隔离",
        ),
        btn("核查详情", "archiveInfo", "link") +
          btn("显示全部", "yearbook", "link"),
      ),
  );
}
function archiveInfo() {
  const c = d.coverage || {};
  openBox(
    "澳门资料核查",
    "<p>两库按照期号、日期、六个正码集合和特别号核对。两库一致仅表示公开记录相同，无法证明其独立性或官方身份。2020 年早期期号连续，日期存在间隔，未虚构缺失日期的开奖结果。</p>" +
      (c.rejected?.length
        ? table(
            ["来源", "期号", "源日期", "原因"],
            c.rejected.map((x) => [x.source, x.issue, x.day, x.reason]),
          )
        : "") +
      "<p>下次同步会重新检查隔离项。单库某行异常时可用另一库的合格记录。若两个合格来源的结果不同，则暂停本批更新。</p>" +
      (c.gaps?.length
        ? "<p>还没有可信号码的期号为 " +
          c.gaps.join("、") +
          "。这些期次不计入统计。</p>"
        : "") +
      "<h3>已确认更正</h3>" +
      (!d.revisions.length
        ? muted("暂无更正")
        : d.revisions
            .slice(-10)
            .map(
              (x) =>
                "<p>" +
                x.id +
                " · " +
                fmt(x.time) +
                "</p>" +
                balls(x.before) +
                balls(x.after),
            )
            .join("")),
  );
}
function downloadArchive() {
  const cells = [
    [
      "期号",
      "开奖日期",
      "正码1",
      "正码2",
      "正码3",
      "正码4",
      "正码5",
      "正码6",
      "特别号",
      "生肖顺序",
      "波色顺序",
      "五行顺序",
      "数据源",
      "核对状态",
      "首次记录时间",
    ],
    ...d.rows.map((r) => [
      "20" + r.id.replace("/", ""),
      r.day,
      ...(r.order || r.balls).map(pad),
      r.zodiac || "",
      r.wave || "",
      r.element || "",
      r.sources.join("/"),
      dualRow(r) ? "两库一致" : "单源",
      r.firstSeen,
    ]),
  ];
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\ufeff" + cells.map((r) => r.join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    }),
  );
  a.download = "Macau-marksixdata-XINAO-CCBY4.0-" + d.today + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 12000);
}
function seriesNow() {
  return d.roll.trials.slice(-rollingPeriod);
}
function rollInfo() {
  openBox(
    "滚动验证如何计算",
    "<h3>每一期都回到开奖前</h3><p>仅使用目标之前的 304 期。最初 124 期供模型初始化，接着 120 期比较 9 种策略，最后 60 期只检验入选策略。用选定的规则和当时已知数据生成下一组号码，再揭示结果。每向前走一期，整套流程重做一次。</p><h3>如何读图</h3><p>绿线是重选策略的累计正码命中数，蓝线是同一排除清单下的固定伪随机对照。浅色带是独立公平 6/49 模型在每个累计期数的 95% 参考范围。各点单独计算，不是整条曲线的联合保证。</p><p>固定验证页只检查本轮入选策略。滚动验证模拟历史操作，使用当前资料与排除设置，可能受补录和更正影响。真实成绩仅以事前锁定记录为准。特别号独立核对。</p>",
  );
}
function rollingDashboard() {
  if (!d.roll?.ready)
    return card(
      "<h2>等待足够的历史数据</h2>" +
        muted(
          "滚动验证至少需要 364 期。当前收录 " +
            d.rows.length +
            " 期。可先查看固定验证或运行诊断。",
        ),
    );
  const sizes = Object.keys(d.roll.reports).map(Number);
  if (!sizes.includes(rollingPeriod)) rollingPeriod = sizes.at(-1);
  const r = d.roll.reports[rollingPeriod],
    list = seriesNow(),
    [lo, hi] = r.limits;
  const options = seg(
    sizes.map((n) => [n, n + " 期"]),
    rollingPeriod,
    "period",
  );
  const remark =
    r.hits < lo
      ? "低于随机参考区间"
      : r.hits > hi
        ? "高于随机参考区间"
        : "处于随机波动范围";
  const selected = d.pro && d.lab.summary.digest !== d.pro.digest;
  return (
    '<div class="grid labHead rollHead">' +
    labHero() +
    '<section class="card validation">' +
    row("<h2>滚动验证</h2>", options) +
    '<div class="vnums"><div>正码命中<strong>' +
    r.hits +
    "</strong></div><div>随机对照<strong>" +
    r.base +
    "</strong></div><div>特别号命中<strong>" +
    r.extra +
    "<small> / " +
    r.size +
    "</small></strong></div></div>" +
    '<div class="reference"><b>' +
    remark +
    "</b>" +
    muted(
      "95% 参考区间 " +
        lo +
        "–" +
        hi +
        " 个 · 比对照 " +
        signed(r.hits - r.base) +
        " 个，期间切换策略 " +
        r.switches +
        " 次。",
    ) +
    "</div></section></div>" +
    accuracyPanel(d.accuracy?.replay?.[rollingPeriod],false) +
    jointCard(d.accuracy?.comparison?.[rollingPeriod],false) +
    (selected
      ? '<div class="warn">本期已锁定。验证结果使用最新资料与当前设置，锁定号码保持原样。</div>'
      : "") +
    '<div class="rollGrid"><section class="card plotCard">' +
    row(
      "<h2>累计正码命中</h2>",
      btn("计算说明" + ico("info"), "rollinfo", "link"),
    ) +
    '<div class="key21"><span>逐期重选</span><span>随机对照</span><span>95% 参考区间</span></div>' +
    '<div id="walkPlot"></div><input aria-label="选择滚动回放期次" id="walkSeek" type="range" min="0" max="' +
    (r.size - 1) +
    '" value="' +
    (r.size - 1) +
    '">' +
    row(muted(list[0].id), muted("滑动查看每期"), muted(list.at(-1).id)) +
    '</section><section class="card trace" id="trace" aria-live="polite"></section></div>' +
    '<div class="rollGrid">' +
    card(
      row("<h2>分段表现</h2>", muted("每 30 期一段")) +
        blockChart(r, list) +
        cap("点击分段可查看段末期次。每段单独统计，合计与上图一致。"),
    ) +
    card(
      "<h2>每期正码命中分布</h2>" +
        distributionBars(r) +
        muted(
          "与对照相比，" +
            r.won +
            " 期命中更多，" +
            (r.size - r.won - r.lost) +
            " 期相同，" +
            r.lost +
            " 期更少。",
        ),
    ) +
    "</div>" +
    limitPanel(false)
  );
}
function blockChart(r, list) {
  const max = Math.max(...r.segments.flatMap((x) => [x.hits, x.base]), 1);
  return (
    '<div class="blocks">' +
    r.segments
      .map(
        (s, i) =>
          '<button data-act="point:' +
          ((i + 1) * 30 - 1) +
          '" title="' +
          list[i * 30].id +
          " 至 " +
          list[(i + 1) * 30 - 1].id +
          '"><span><b>' +
          s.hits +
          "</b> / " +
          s.base +
          '</span><div><i style="height:' +
          (100 * s.hits) / max +
          '%"></i><i style="height:' +
          (100 * s.base) / max +
          '%"></i></div><small>' +
          (i + 1) +
          "</small></button>",
      )
      .join("") +
    "</div>"
  );
}
function distributionBars(r) {
  const b = r.distribution,
    counts = [...b.slice(0, 3), b.slice(3).reduce((a, v) => a + v, 0)],
    m = Math.max(...counts);
  return (
    '<div class="counts">' +
    counts
      .map(
        (v, i) =>
          "<div><span>" +
          (i === 3 ? "≥3" : i) +
          ' 个</span><div><i style="width:' +
          (100 * v) / m +
          '%"></i></div><b>' +
          v +
          " 期</b></div>",
      )
      .join("") +
    "</div>"
  );
}
let graphState = null;
function initTrace() {
  graphState = null;
  if (!$("#walkPlot")) return;
  const list = seriesNow(),
    a = [0],
    b = [0],
    low = [0],
    high = [0],
    size = list.length;
  list.forEach((r, i) => {
    a.push(a.at(-1) + r.n);
    b.push(b.at(-1) + r.base);
    low.push(d.roll.band[i][0]);
    high.push(d.roll.band[i][1]);
  });
  const max = Math.ceil(Math.max(high[size], a[size], b[size]) / 20) * 20;
  const xx = (i) => 36 + (i * 600) / size,
    yy = (v) => 222 - (v * 202) / max;
  const path = (arr) =>
    arr.map((v, i) => xx(i).toFixed(2) + "," + yy(v).toFixed(2));
  const axis = Array.from(
    { length: 5 },
    (_, i) =>
      '<path stroke="#e3ebe9" d="M36 ' +
      yy((max * i) / 4) +
      'H636"/><text x="28" y="' +
      (yy((max * i) / 4) + 4) +
      '" text-anchor="end">' +
      (max * i) / 4 +
      '</text><text x="' +
      xx((size * i) / 4) +
      '" y="244" text-anchor="middle">' +
      (size * i) / 4 +
      "</text>",
  ).join("");
  const line = (v, c) =>
    '<polyline points="' +
    path(v).join(" ") +
    '" fill="none" stroke="' +
    c +
    '" stroke-width="2.6" stroke-linejoin="round"/>';
  $("#walkPlot").innerHTML =
    '<svg viewBox="0 0 660 255" role="img" aria-label="累计命中与随机对照的折线图，浅色为随机参考范围">' +
    axis +
    '<polygon fill="#cfe8df" opacity=".72" points="' +
    path(high).concat(path(low).reverse()).join(" ") +
    '"/>' +
    line(b, "#768abb") +
    line(a, "#00785d") +
    '<g id="probe21"><path d="M0 14V222" stroke="#376b5c" stroke-dasharray="3 3"/><circle id="dot21b" r="4.5" fill="#768abb"/><circle id="dot21a" r="5" fill="#00785d"/></g></svg>';
  graphState = { a, b, xx, yy, list };
  pointTo(size - 1);
  const plot = $("#walkPlot svg");
  function move(e) {
    const box = plot.getBoundingClientRect();
    pointTo(
      Math.round(
        ((((e.clientX - box.left) / box.width) * 660 - 36) / 600) * size,
      ) - 1,
    );
  }
  plot.onpointerdown = (e) => {
    plot.setPointerCapture(e.pointerId);
    move(e);
  };
  plot.onpointermove = (e) => {
    if (e.buttons === 1) move(e);
  };
}
document.addEventListener("input", (e) => {
  if (e.target.id === "walkSeek") pointTo(+e.target.value);
});
function pointTo(index) {
  if (!graphState) return;
  const { list, a, b, xx, yy } = graphState;
  const i = Math.min(list.length - 1, Math.max(0, index)),
    x = list[i],
    r = d.rows.at(i - list.length);
  $("#walkSeek").value = i;
  $("#probe21").setAttribute("transform", "translate(" + xx(i + 1) + " 0)");
  $("#dot21a").setAttribute("cy", yy(a[i + 1]));
  $("#dot21b").setAttribute("cy", yy(b[i + 1]));
  $("#trace").innerHTML =
    row("<h2>" + x.id + " 期回放</h2>", tag("模拟")) +
    muted(r.day + " · " + strategyName(x)) +
    "<div><small>当期推算</small>" +
    balls(x.numbers) +
    "</div><div><small>实际开奖</small>" +
    balls(r.balls) +
    "</div>" +
    row(
      "<b>正码 " +
        x.n +
        " 个 · 特别号" +
        (x.special ? "命中" : "未中") +
        "</b>",
      anchor("复盘", "rollback:" + i),
    ) +
    cap("至此累计命中 " + a[i + 1] + " 个 · 对照 " + b[i + 1] + " 个");
}
function inspectTrial(i) {
  const list = seriesNow(),
    x = list[i],
    r = d.rows.at(i - list.length);
  openBox(
    x.id + " 期 · 逐期重选",
    muted(
      "策略 " +
        strategyName(x) +
        " · 选优阶段三段命中 " +
        x.blocks.join(" / ") +
        " 个。",
    ) +
      "<h3>当期推算</h3>" +
      balls(x.numbers) +
      "<h3>实际号码</h3>" +
      balls(r.balls) +
      compareNumbers(x.numbers, r.balls) +
      "<h3>随机对照</h3>" +
      balls(x.control) +
      muted("命中 " + x.base + " 个正码。仅供历史回放，不计入锁定实测。"),
  );
}
