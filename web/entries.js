let ticketKind = "single",
  bankers = [],
  bankMode = false;
const kindNames = { single: "单式", multiple: "复式", banker: "胆拖" };
function chooseCount(n, r) {
  if (r < 0 || r > n) return 0;
  let v = 1;
  for (let i = 1; i <= r; i++) v = (v * (n - i + 1)) / i;
  return v;
}
function linesNow() {
  if (ticketKind === "single") return chosen.length === 6 ? 1 : 0;
  if (chosen.length < 7 || (ticketKind === "banker" && !bankers.length))
    return 0;
  return chooseCount(chosen.length - bankers.length, 6 - bankers.length);
}
function chooseKind(v) {
  if (v === ticketKind) return;
  if (v === "single" && chosen.length > 6)
    return toast("请先清空或减少至 6 个号码");
  ticketKind = v;
  bankers = [];
  bankMode = v === "banker";
  pickGrid();
}
function toggleBall(v) {
  if (!v) {
    chosen = [];
    bankers = [];
  } else if (bankMode) {
    if (bankers.includes(v)) bankers = bankers.filter((n) => n !== v);
    else if (bankers.length < 5) {
      bankers.push(v);
      if (!chosen.includes(v)) chosen.push(v);
    } else return toast("胆码最多 5 个");
  } else if (bankers.includes(v)) return toast("请在胆码模式取消该号码");
  else if (chosen.includes(v)) chosen = chosen.filter((n) => n !== v);
  else if (ticketKind !== "single" || chosen.length < 6) chosen.push(v);
  pickGrid();
}
function pickGrid() {
  const n = linesNow();
  $("#kindPicker").innerHTML = reg
    ? ""
    : seg(Object.entries(kindNames), ticketKind, "ticketKind") +
      (ticketKind === "banker"
        ? '<div class="row bankMode">' +
          seg(
            [
              ["b", "设胆码"],
              ["d", "选拖码"],
            ],
            bankMode ? "b" : "d",
            "bankMode",
          ) +
          muted(
            bankers.length +
              " 胆 · " +
              (chosen.length - bankers.length) +
              " 拖",
          ) +
          "</div>"
        : "") +
      cap(
        ticketKind === "banker"
          ? "先指定 1–5 个胆码，再切换到选拖码。总数至少 7 个，每注包含全部胆码。"
          : ticketKind === "multiple"
            ? "选 7 个或以上号码，每 6 个号码构成一注。"
            : "选择票面上的 6 个号码，特别号由开奖决定。",
      );
  $("#choices").innerHTML = Array.from({ length: 49 }, (_, i) =>
    btn(
      pad(i + 1),
      "pick:" + (i + 1),
      bankers.includes(i + 1)
        ? "chosen banker"
        : chosen.includes(i + 1)
          ? "chosen"
          : "",
    ),
  ).join("");
  $("#count").textContent =
    chosen.length + " 个 · " + n.toLocaleString("en-US") + " 注";
  amount();
}
function extraFields(x) {
  if (reg) return "";
  return (
    '<label class="ruleCheck" id="partialBox" hidden><input type="checkbox" name="partial" ' +
    (x?.partial ? "checked" : "") +
    '><span>已核对票面，每注为实际受理的部分单位，按比例核算</span></label><label class="ruleCheck"><input type="checkbox" name="paper" ' +
    (x?.paper ? "checked" : "") +
    "><span>单期实体票，显示 60 天申领期限提示</span></label>"
  );
}
function amount() {
  const f = $("#bill");
  if (!f) return;
  const price = f.elements.price.value,
    c = Math.round(Number(price) * 100),
    m = Number(f.elements.multiple.value),
    n = linesNow(),
    total = c * m * n;
  if (!reg) {
    const visible =
      ticketKind !== "single" &&
      f.elements.currency.value === "HKD" &&
      c > 0 &&
      c < 1000;
    $("#partialBox").hidden = !visible;
    if (!visible) f.elements.partial.checked = false;
  }
  $("#lineBill").textContent =
    n.toLocaleString("en-US") +
    " 注 × " +
    (Number.isInteger(m) && m > 0 ? m : "—") +
    " 倍";
  $("#amount").textContent =
    /^[0-9]{1,6}(\.[0-9]{1,2})?$/.test(price) &&
    c > 0 &&
    n &&
    Number.isInteger(m) &&
    m >= 1 &&
    m <= 10000
      ? Number.isSafeInteger(total)
        ? money(total, f.elements.currency.value)
        : "金额过大"
      : "—";
}
function ticketBalls(x) {
  if (x.nums.length === 6) return balls(x.nums);
  return (
    '<div class="manyBalls">' +
    x.nums
      .map(
        (v) =>
          '<span class="' +
          (x.bankers?.includes(v) ? "bankBall" : "") +
          '">' +
          pad(v) +
          "</span>",
      )
      .join("") +
    "</div>" +
    cap(
      kindNames[x.kind] +
        " · " +
        x.lines.toLocaleString("en-US") +
        " 注" +
        (x.bankers?.length ? " · 胆码 " + numberList(x.bankers) : ""),
    )
  );
}
function histogram(x, nos) {
  const b = x.bankers || [],
    others = x.nums.filter((v) => !b.includes(v)),
    main = nos.slice(0, 6),
    hits = others.filter((v) => main.includes(v)).length,
    forced = b.filter((v) => main.includes(v)).length,
    sp = +others.includes(nos[6]),
    blank = others.length - hits - sp;
  const counts = Array(8).fill(0);
  for (let h = 0; h <= hits; h++)
    for (let s = 0; s <= sp; s++) {
      counts[grade(forced + h, !!s || b.includes(nos[6]))] +=
        chooseCount(hits, h) * chooseCount(blank, 6 - b.length - h - s);
    }
  return counts;
}
const winLevels = (counts) => [1, 2, 3, 4, 5, 6, 7].filter((k) => counts[k]);
function estimateGroup(x, nos) {
  const counts = histogram(x, nos),
    wins = winLevels(counts);
  let gross = 0;
  for (const k of wins) {
    const q = calc(x.cents * x.multiple * counts[k], k);
    if (q.gross == null || !Number.isSafeInteger(gross + q.gross)) {
      gross = null;
      break;
    }
    gross += q.gross;
  }
  return [
    wins.map((k) => grades[k] + " × " + counts[k]).join("、") || grades[0],
    gross,
  ];
}
function demoPost(t, r, old) {
  if (!r) return;
  const counts = reg ? Array(8).fill(0) : histogram(t, r.balls),
    wins = winLevels(counts),
    g = reg ? null : wins[0] || 0;
  const units = Object.fromEntries(
    wins.map((k) => [k, r.dividends?.[k] || null]),
  );
  let state = reg
    ? "rules"
    : !g
      ? "lost"
      : cc(t) !== "HKD"
        ? "currency"
        : t.cents % 1000 && !t.partial
          ? "stake"
          : wins.some((k) => !units[k])
            ? "dividend"
            : "awarded";
  let due = state === "lost" ? 0 : null;
  if (state === "awarded") {
    const parts = wins.map(
      (k) =>
        BigInt(counts[k]) *
        BigInt(units[k]) *
        BigInt(t.cents) *
        BigInt(t.multiple),
    );
    const v = Number(parts.reduce((a, b) => a + b, 0n) / 10n);
    if (parts.some((a) => a % 10n)) state = "precision";
    else if (!Number.isSafeInteger(v)) state = "range";
    else due = v;
  }
  t.posting = {
    grade: g,
    unit: units[g],
    units,
    counts: t.lines > 1 ? counts : null,
    state,
    due,
    net: due === null ? null : due - t.total,
    version: (old?.posting?.version || 0) + 1,
    at: d.last,
  };
  if (t.paper && g)
    t.claimDay = new Date(Date.parse(r.day) + 60 * 86400000)
      .toISOString()
      .slice(0, 10);
}
function claimInfo(x) {
  if (!x.claimDay || x.receipt || x.posting?.state === "date") return "";
  const remaining = Math.round(
    (Date.parse(x.claimDay) - Date.parse(d.today)) / 86400000,
  );
  return (
    '<div class="claimNote ' +
    (remaining <= 7 ? "urgent" : "") +
    '">单期实体票 · 第 60 天 ' +
    x.claimDay +
    "<br>" +
    (remaining < 0
      ? "已过参考时限，请核实领取情况"
      : remaining === 0
        ? "今日为第 60 天，请核实营业安排"
        : "距第 60 天还有 " + remaining + " 天，请在期限内的工作日办理") +
    "</div>"
  );
}
function breakdown(x) {
  const p = x.posting;
  if (!p.counts) return "";
  const wins = winLevels(p.counts);
  const one = (k) => (p.units[k] ? money(p.units[k] * 100) : "待公布");
  return (
    '<div class="breakdown">' +
    (wins.length
      ? table(
          ["奖级", "注数", "每整单位", "小计"],
          wins.map((k) => [
            grades[k],
            p.counts[k],
            one(k),
            p.state === "awarded"
              ? money(
                  (BigInt(p.units[k]) *
                    BigInt(p.counts[k]) *
                    BigInt(x.cents) *
                    BigInt(x.multiple)) /
                    10n,
                )
              : "待核实",
          ]),
        )
      : "") +
    cap(
      "共 " +
        x.lines +
        " 注，其中 " +
        p.counts[0] +
        " 注未中。注数不含倍数，奖金小计含 " +
        x.multiple +
        " 倍。" +
        (x.partial ? "已按票面确认的部分单位折算。" : "") +
        (p.state === "dividend" ? "有奖级缺少当期派彩，整票暂不入账。" : ""),
    ) +
    "</div>"
  );
}
function rulesDialog() {
  const rule = (url, label) =>
    '<a target="_blank" rel="noreferrer" href="' +
    url +
    '">' +
    label +
    " ↗</a>";
  const root =
    "https://www.hkjc.com/chinese/betting/template_betting_rule_files/pdf_ch/Lotteries_Rule_";
  openBox(
    "规则与核对依据",
    '<div class="ruleGuide">' +
      cap("观数 2.3 · 2026-12-16 核阅 · 仅作个人记录") +
      ruleStatus(true) +
      "<h3>香港 · 一张票可以有多注</h3><p>单式选 6 个号码。复式从至少 7 个号码中列出全部六号码组合。胆拖的每个组合都必须含全部胆码。每注只取最高奖级，各注奖金相加。特别号必须在该注的 6 个号码内。</p>" +
      table(
        ["奖级", "每注命中条件", "每整单位参考额"],
        [1, 2, 3, 4, 5, 6, 7].map((g) => [
          grades[g],
          conditions[g],
          g <= 3 ? "浮动" : money(baseline[g] * 100),
        ]),
      ) +
      "<p>实际结算使用资料库公布的当期派彩，标准金额可能调整。部分单位须按已受理票面确认，系统不判断某个面额能否购买。少一个中奖奖级的派彩就保留整票待结。</p>" +
      "<h3>申领与更正</h3><p>按第 2.16 条，单期实体票从开奖日后起计 60 天内的工作日申领。多期票从最后一期开出后起计，请勿勾选单期提醒。第 60 天可能不营业，系统不顺延。修订奖金可能另设期限和地点，按第 2.17 条及公告复核。</p>" +
      rule(root + "1_Chi_20260330.pdf", "第一章 · 定义") +
      rule(root + "2_Chi_20260330.pdf", "第二章 · 第 2.16–2.18 条") +
      rule(
        root + "3_Chi.pdf",
        "第三章 · 第 3.2–3.5、3.9、3.10、3.16、3.17 条",
      ) +
      "<h3>澳门 · 防诈骗提示</h3><p>澳门司法警察局于 2024 年 10 月 18 日通告，特区政府从未批准任何公司经营“澳门六合彩”。本系统仅比对第三方序列，不认定为官方开奖，也不套用香港派彩。</p>" +
      rule("https://www.gov.mo/zh-hant/news/1098958/", "澳门司法警察局通告") +
      rule(
        "https://www.dicj.gov.mo/zh-hant/poster_illegal_online_gambling.html",
        "澳门博彩监察协调局 · 非法网上博彩",
      ) +
      cap(
        "以上为核阅时的公开规例。开奖与派彩由第三方资料库提供，详情以经营者正式记录及最新公告为准。",
      ) +
      "</div>",
  );
}
function ruleStatus(full = false) {
  if (snapshot) return full ? cap("离线快照不执行官网检查。") : "";
  const r = d.official || {};
  const state = r.changed
    ? "官网规例目录或文件已变化，请核对最新条款。结算沿用已核阅版本。"
    : r.state === "same"
      ? "赛马会《奖券规例》第一至三章文件与核阅版一致。"
      : r.state === "unavailable"
        ? "暂时无法核对官网版本，稍后自动重试。"
        : "正在等待首次官网核对。";
  if (!full && !r.changed && r.state !== "unavailable") return "";
  return (
    '<div class="claimNote ' +
    (r.changed ? "urgent" : "") +
    '">' +
    state +
    (r.at ? "　检查时间 " + fmt(r.at) : "") +
    "</div>"
  );
}
