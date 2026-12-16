const providerNames = {
  macau: "marksixdata · 澳门",
  xinao: "XINAO · 历史库",
  current: "0xED01 · 当期日程",
  history: "0xED01 · 近期结果",
  archive: "marksixdata · 香港",
};
function dateLabel(v) {
  return !v
    ? "暂未提供"
    : v.length === 10
      ? v + " · 时刻未知"
      : v.slice(0, 19).replace("T", " ");
}
function moLimit(n) {
  if (n?.conflict) return "时间冲突，暂停写入";
  return n?.saleStop ? "第三方停售 " + n.saleStop.slice(11,19) + "（UTC+8）" : "内部研究截止 12:00";
}
function timePanel() {
  const n = d.issue;
  const field = (a, b) =>
    "<div><small>" + a + "</small><strong>" + b + "</strong></div>";
  return (
    '<section class="clockPanel">' +
    row(
      "<h2>" + (n ? "第 " + n.id + " 期" : "等待有效日程") + "</h2>",
      page === 3
        ? "香港时间 · UTC+8"
        : btn("数据源中心 ↗", "page:3", "outline"),
    ) +
    '<div class="moments">' +
    field(
      reg ? "官方开售" : "开盘 · 开售",
      reg ? "未获批准 · 不适用" : dateLabel(n?.open),
    ) +
    field(
      reg ? "官方停售" : "销售截止",
      reg ? "无官方日程" : dateLabel(n?.close),
    ) +
    field(
      reg ? "推算研究日" : "开奖",
      n ? (reg ? n.day : dateLabel(n.drawAt || n.day)) : "—",
    ) +
    "</div>" +
    cap(
      (d.error ? "同步异常，以下为上次有效日程。" : "") +
        (reg
          ? moLimit(n) + "。当期开售时刻未获官方确认。"
          : "0xED01 第三方日程 · " +
            (n?.open?.includes("T")
              ? "来源提供开售时刻，未经官方确认。"
              : "来源未提供具体开售时刻，不推算倒计时。")) +
        (n && !reg
          ? "　" + btn("查看原始日程", "evidence:" + n.id, "link")
          : ""),
    ) +
    "</section>" +
    (reg ? referencePanel(n) : "")
  );
}
function sourceCenter() {
  const items = Object.entries(d.originMap)
    .map(([k, url]) => {
      const f = d.feeds?.[k] || {};
      const state = !f.ok
        ? "未取得"
        : f.behind
          ? "落后 " + f.behind + " 期"
          : f.latest
            ? "已跟上"
            : "仅日程";
      return (
        '<article class="feedCard">' +
        row(
          "<b>" + providerNames[k] + "</b>",
          '<span class="' +
            (!f.ok || f.behind ? "lag" : "good") +
            '">' +
            state +
            "</span>",
        ) +
        "<h3>" +
        (f.latest || "—") +
        "</h3>" +
        (f.mirror ? tag("备用镜像") : "") +
        muted("合格 " + (f.count || 0) + " 期 · 最近成功 " + fmt(f.at)) +
        '<details><summary>来源与校验值</summary><a href="' +
        safe(f.url || url) +
        '" target="_blank" rel="noreferrer">' +
        safe(f.url || url) +
        "</a><p>SHA-256 · 解码文本</p><code>" +
        safe(f.sha || "暂无") +
        "</code></details></article>"
      );
    })
    .join("");
  const notices = reg
    ? card(
        "<h2>澳门公告监测</h2>" +
          Object.entries(d.notices || {})
            .map(
              ([k, r]) =>
                '<p><a href="' +
                safe(r.url) +
                '" target="_blank" rel="noreferrer">' +
                (k === "gov"
                  ? "澳门政府 · 六合彩搜索"
                  : "博彩监察协调局 · 最新消息") +
                " ↗</a>　" +
                (r.ok ? "最近变动 " + fmt(r.changed) : "未能更新") +
                "</p>" +
                (r.titles || []).map((t) => muted(safe(t))).join(""),
            )
            .join("") +
          cap("每日检查公开列表中的相关标题，未覆盖全部公告。"),
      )
    : "";
  return (
    timePanel() + maxSources() +
    (reg ? authorityCard() : "") +
    card(
      row(
        "<h2>数据源管理中心</h2>",
        tag(d.paused ? "暂停结算" : d.error ? "同步异常" : "第三方资料"),
      ) +
        '<div class="feedGrid">' +
        items +
        "</div>" +
        cap(
          "落后期数按本区最近收录结果比较。" +
            (reg ? "两库可能有共同上游。" : "近期结果与当期日程同属 0xED01。") +
            "文件一致不能证明官方认证。",
        ) +
        '<form id="proofSearch" class="filters"><input aria-label="查来源期号" name="issue" class="search" placeholder="期号，如 26/132" required value="' +
        (d.rows.at(-1)?.id || "") +
        '"><button class="outline" type="submit">查原始记录</button></form>' +
        "<h3>近期变动</h3>" +
        (d.alerts || [])
          .slice(0, 6)
          .map(
            (a) =>
              '<div class="event24"><time>' +
              fmt(a.at) +
              "</time>" +
              safe(a.text) +
              "</div>",
          )
          .join(""),
    ) +
    notices
  );
}
async function evidence(id) {
  if (!/^[0-9]{2}[/][0-9]{3}$/.test(id)) throw Error("期号格式如 26/132");
  const region = reg;
  const r = snapshot
    ? d.sampleEvidence?.[id]
    : await api("/evidence", { issue: id });
  if (reg !== region) return;
  openBox(
    id + " · 来源留档",
    cap(
      "每个来源展示最后留档的一版。已留存旧版 " +
        (r?.previous || 0) +
        " 条。校验值仅用于识别内容变化。",
    ) +
      (r?.items?.length
        ? r.items
            .map(
              (x) =>
                '<section class="proof24"><h3>' +
                providerNames[x.key] +
                "</h3>" +
                muted(fmt(x.at) + " · " + (x.valid ? "摘要相符" : "摘要异常")) +
                '<a href="' +
                safe(x.url) +
                '" target="_blank" rel="noreferrer">打开来源 ↗</a><pre>' +
                safe(x.raw) +
                "</pre><code>SHA-256　" +
                safe(x.sha) +
                "</code></section>",
            )
            .join("")
        : muted(
            snapshot ? "离线演示仅附最近五期和可用日程。" : "本期没有留档。",
          )),
  );
}
function authorityCard() {
  const a = d.authority || {},
    checks = a.checks || [];
  const status = {
    matched: "原文关键句相符",
    review: "关键句变化，需复核",
    unavailable: "暂时无法读取",
  };
  const draft =
    "澳門博彩監察協調局您好，請問目前澳門特區是否曾批准任何機構經營「澳門六合彩」？如已批准，煩請提供營辦機構、批給公告及正式開售時間的查詢網址。如未批准，敬請確認。謝謝。";
  return card(
    '<div class="auth25"><h2>澳门官方开售核验</h2><p>澳门特区政府公开通告明确未批准经营“澳门六合彩”。第三方记录只供研究，无法据此确定官方开售时刻。</p>' +
      checks
        .map(
          (x) =>
            '<a target="_blank" rel="noreferrer" href="' +
            safe(x.url) +
            '"><b>' +
            safe(x.name) +
            " ↗</b><small>" +
            safe(x.day) +
            "</small><span>" +
            status[x.state] +
            "</span></a>",
        )
        .join("") +
      cap(
        (a.at ? "检查时间 " + fmt(a.at) : "等待首次检查") +
          " · 仅检查两份历史通告中的关键句。新公告请查看下方监测列表。",
      ) +
      "<details><summary>向博监局查询</summary><p>" +
      draft +
      '</p><a href="mailto:enquiry@dicj.gov.mo?subject=' +
      encodeURIComponent("查詢澳門六合彩批給及開售公告") +
      "&amp;body=" +
      encodeURIComponent(draft) +
      '">起草邮件 · enquiry@dicj.gov.mo</a></details></div>',
  );
}
// Transcription of the supplied public results screenshot. No recurring schedule is inferred.
const observedMO = {
  "26/350": { day: "2026-12-16", stop: "21:15:00" },
  "26/349": {
    day: "2026-12-15",
    draw: "21:32:00",
    numbers: [47, 49, 33, 18, 21, 31, 48],
  },
  "26/348": {
    day: "2026-12-14",
    draw: "21:32:00",
    numbers: [43, 12, 15, 31, 17, 26, 23],
  },
  "26/347": {
    day: "2026-12-13",
    draw: "21:32:00",
    numbers: [46, 15, 49, 4, 41, 32, 2],
  },
  "26/346": {
    day: "2026-12-12",
    draw: "21:32:00",
    numbers: [30, 15, 36, 20, 5, 47, 18],
  },
  "26/345": {
    day: "2026-12-11",
    draw: "21:32:00",
    numbers: [1, 37, 23, 39, 21, 30, 46],
  },
};
function screenshotCheck() {
  let count = 0;
  const list = Object.entries(observedMO)
    .filter(([id, x]) => x.draw)
    .map(([id, x]) => {
      const row = d.rows.find((z) => z.id === id);
      const same =
        row &&
        row.day === x.day &&
        JSON.stringify(row.order) === JSON.stringify(x.numbers);
      if (same) count++;
      return [
        id,
        x.day + " " + x.draw,
        !row?.order ? "缺原序" : same ? "一致" : "需复核",
      ];
    });
  return (
    '<details class="mo26"><summary>截图核对 · ' +
    count +
    " / " +
    list.length +
    " 期日期和号码原序一致</summary>" +
    table(["期号", "截图开奖时间", "比对"], list) +
    cap(
      "截图另列第 26/350 期截止 2026-12-16 21:15:00。仅核对历史日期及号码，资料库不提供开奖时分。",
    ) +
    "</details>"
  );
}
function referencePanel(n) {
  const r = d.reference || {},
    s = r.slots?.[n?.id] || {};
  const observed = observedMO[n?.id],
    stop = observed?.day === n?.day ? observed?.stop : null;
  const valid = r.ok && !s.conflict && n;
  const slot = (k) =>
    !r.ok
      ? "来源未更新"
      : s.conflict
        ? "时间冲突"
        : valid && s[k]
          ? dateLabel(s[k])
          : "未提供";
  return card(
    '<h2>新澳门 · 第三方时间参考</h2><div class="moments">' +
      [
        ["当期开售", slot("open")],
        [
          stop ? "截图停售 · " + n.id : "当期停售",
          stop ? n.day + " " + stop : slot("close"),
        ],
        ...(n?.remindAt && !n.conflict ? [["站内提醒", n.remindAt.slice(11,19)], ["记录锁定", n.saleStop.slice(11,19)]] : []),
        ["截图开奖 · 345–349 期", "21:32:00"],
      ]
        .map(
          ([t, v]) =>
            "<div><small>" +
            t +
            "</small><strong>" +
            safe(v) +
            "</strong></div>",
        )
        .join("") +
      "</div>" +
      cap(
        "截图未标时区，按澳门时间 UTC+8 处理。停售仅适用于对应期次。" +
          (r.replay ? "XINAO 回放标注 " + r.replay + "。" : ""),
      ) +
      (stop && s.close
        ? cap("独立资料页停售 " + dateLabel(s.close) + " UTC+8，请人工核对。")
        : "") +
      screenshotCheck() +
      '<p><a href="https://github.com/ashin005/chinese-lottery-open-data" target="_blank" rel="noreferrer">XINAO 资料说明 ↗</a>　' +
      fmt(r.at) +
      "</p>",
  );
}
