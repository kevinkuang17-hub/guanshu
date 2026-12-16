// All production entries come from the encrypted server ledger. Only the demo simulates posting.
const paymentLabels = {
  date: "开奖日期不符，请复核",
  rules: "仅比对第三方号码",
  precision: "金额不足整分，待复核",
  currency: "待确认实际汇兑",
  stake: "非整单位，待核实",
  dividend: "等待当期派彩",
  range: "金额超出范围",
  lost: "未中奖",
  awarded: "已按当期派彩入账",
};
function sumMoney(xs, get, k) {
  const total = xs.reduce((s, x) => s + BigInt(get(x)), 0n);
  return money(total, k);
}
function settledSummary(entries) {
  if (!entries.length) return "";
  return (
    '<section class="closing"><div class="row"><h3>自动结算</h3>' +
    muted("按购买月份与筛选条件汇总") +
    "</div>" +
    buckets(entries)
      .map(([k, items]) => {
        const closed = items.filter((x) => !x.hold && (x.posting?.due != null || x.receipt));
        const pending = items.length - closed.length;
        const received = closed.filter((x) => x.receipt);
        const value = (x) => x.receipt?.amount ?? x.posting.due;
        const metric = (label, v) =>
          "<div><span>" + label + "</span><strong>" + v + "</strong></div>";
        return (
          '<div class="closeLine"><div><b>' +
          k +
          "</b><small>已结 " +
          closed.length +
          " · 待结 " +
          pending +
          "</small></div>" +
          metric(
            "已结成本",
            closed.length ? sumMoney(closed, (x) => x.total, k) : "—",
          ) +
          metric("结算奖金", closed.length ? sumMoney(closed, value, k) : "—") +
          metric(
            "结算净额",
            closed.length
              ? sumMoney(closed, (x) => value(x) - x.total, k)
              : "—",
          ) +
          metric(
            "已登记到账",
            received.length
              ? sumMoney(received, (x) => x.receipt.amount, k)
              : "—",
          ) +
          "</div>"
        );
      })
      .join("") +
    cap(
      "已结票据按应得奖金统计。登记实收后以实收替换应得，同一张票只算一次。待结成本已列入支出，暂不计入结算净额。",
    ) +
    "</section>"
  );
}
function postingBox(x, detail = false) {
  const p = x.posting;
  if (!p) return "";
  const k = cc(x),
    a = x.receipt;
  const val = (v) => (v == null ? "待确认" : money(v, k));
  const note = x.hold ? safe(x.hold)+" · 暂不计入结算" : a
    ? a.version !== p.version
      ? "派彩已更新，请复核实收"
      : p.due != null && p.due !== a.amount
        ? "实收与应得有差额"
        : "已登记到账"
    : paymentLabels[p.state];
  let out =
    '<div class="postBox ' +
    (a || p.due != null ? "posted" : "waiting") +
    '">' +
    row(
      "<b>" +
        (p.state === "date"
          ? "待复核"
          : reg
            ? "号码已核对"
            : p.counts && p.grade
              ? "最高" +
                grades[p.grade] +
                " · 中 " +
                (x.lines - p.counts[0]) +
                " 注"
              : grades[p.grade]) +
        "</b>",
      muted(note),
    ) +
    '<div class="postValues"><span>' +
    (a ? "实收" : "应得") +
    "<b>" +
    val(a?.amount ?? p.due) +
    "</b></span><span>净额<b>" +
    (x.hold ? "待复核" : val(a?.net ?? p.net)) +
    "</b></span></div>";
  out += claimInfo(x);
  if (detail) {
    if (p.state !== "date") out += breakdown(x);
    if (!p.counts && p.unit && p.state === "awarded")
      out += cap(
        "每 HK$ 10 派 " +
          money(p.unit * 100) +
          " × " +
          x.total / 1000 +
          " 单位，合计应得 " +
          val(p.due) +
          "。",
      );
    if (a && a.version !== p.version)
      out += cap(
        "修订派彩可能另设申领期限和地点，请核对最新公告。已登记实收保持不变。",
      );
    if (a)
      out += cap(
        "到账登记于 " +
          fmt(a.at) +
          (p.due != null ? " · 实收减应得 " + val(a.amount - p.due) : ""),
      );
    if (
      !reg &&
      !p.counts &&
      p.grade &&
      p.due == null &&
      !a &&
      p.state !== "date"
    ) {
      const q = calc(x.total, p.grade, { dividends: { [p.grade]: p.unit } });
      if (q.gross != null)
        out += cap(
          q.label +
            " " +
            val(q.gross) +
            "，仅供参考，未计入奖金。" +
            unitNote(k),
        );
    }
    out += cap(
      "核对时间 " +
        fmt(p.at) +
        " · 第 " +
        p.version +
        " 版" +
        (x.previousPostings?.length
          ? " · 已保留 " + x.previousPostings.length + " 条原记录"
          : ""),
    );
    if (x.previousPostings?.length)
      out +=
        "<details><summary>历史结算版本</summary>" +
        x.previousPostings
          .slice()
          .reverse()
          .map((z) =>
            cap(
              fmt(z.at) +
                " · " +
                z.issue +
                " · " +
                paymentLabels[z.state] +
                " · " +
                (z.due == null ? "待确认" : money(z.due, z.currency)),
            ),
          )
          .join("") +
        "</details>";
    if (!privateMode && (a || (!x.hold && p.state !== "date")))
      out += btn(
        a ? "撤销到账登记" : "登记实际到账",
        "cash:" + x.id,
        "outline",
      );
  }
  return out + "</div>";
}
function receiptForm(x) {
  const p = x.posting,
    a = x.receipt;
  const amt =
    p.due != null
      ? (BigInt(p.due) / 100n).toString() +
        "." +
        String(p.due % 100).padStart(2, "0")
      : "";
  const hidden = Object.entries({
    id: x.id,
    revision: x.revision,
    version: p.version,
  })
    .map(([k, v]) => '<input type="hidden" name="' + k + '" value="' + v + '">')
    .join("");
  openBox(
    a ? "撤销到账登记" : "登记实际到账",
    authForm(
      "cashForm",
      hidden +
        "<p>第 " +
        x.issue +
        " 期 · 成本 " +
        money(x.total, cc(x)) +
        "</p>" +
        ticketBalls(x) +
        (a
          ? '<input type="hidden" name="undo" value="1"><p>撤销本票实收 ' +
            money(a.amount, cc(x)) +
            " 的登记，恢复自动结算结果。此操作不涉及资金转移。</p>"
          : field(
              "本票实收总额 · " + cc(x),
              "amount",
              'type="text" inputmode="decimal" autocomplete="off" placeholder="0.00"',
              amt,
            ) +
            cap(
              "填写实际收到的总奖金，包含全部倍数，未扣购票成本。确认后以该金额计入结算，不再叠加应得奖金。",
            )),
      a ? "确认撤销" : "确认已到账",
    ),
  );
}
async function saveCash(b) {
  b.revision = Number(b.revision);
  b.version = Number(b.version);
  b.undo = b.undo === "1";
  if (!b.undo && !/^[0-9]{1,13}(?:\.[0-9]{1,2})?$/.test(b.amount))
    throw Error("请填写实收总额，最多两位小数");
  if (snapshot) {
    const x = d.ledger.find((t) => t.id === b.id);
    if (b.undo) delete x.receipt;
    else {
      const amount = Number(
        BigInt(b.amount.split(".")[0]) * 100n +
          BigInt((b.amount.split(".")[1] || "").padEnd(2, "0")),
      );
      x.receipt = {
        amount,
        net: amount - x.total,
        at: d.last,
        version: b.version,
      };
    }
    x.revision++;
  } else d = await api("/receipt", b);
  modal.close();
  render();
  toast(b.undo ? "已撤销到账登记" : "已登记到账，净额已更新");
}
