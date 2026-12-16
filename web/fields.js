const noBlank = /[\s\u200b-\u200f\u2060\ufeff]/u;
const numericTarget = (x) =>
  x?.matches?.(
    "input[type=number],input[inputmode=numeric],input[inputmode=decimal],input[name=issue],input.search",
  );
function manualDigits(last) {
  return (
    '<div class="row digitTop"><b>六个正码</b><small>每格一个号码 · 01–49</small></div><div class="digitGrid">' +
    Array.from({ length: 6 }, (_, i) => oneDigit(i, last[i])).join("") +
    "</div>" +
    '<div class="seventh">' +
    oneDigit(6, last[6]) +
    "<span>特别号单独核对<br><small>七个号码不能重复</small></span>" +
    btn("清空号码", "cleanDigits", "link") +
    '</div><div class="digitWarning" role="alert"></div>'
  );
}
function oneDigit(i, v) {
  const special = i === 6,
    label = special ? "特别号" : "正码 " + (i + 1);
  return (
    '<label class="digit"><span>' +
    label +
    '</span><input type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" name="' +
    (special ? "extra" : "main" + (i + 1)) +
    '" aria-label="' +
    label +
    '" data-ball="' +
    i +
    '" pattern="(0?[1-9]|[1-3][0-9]|4[0-9])" placeholder="–" required value="' +
    (v ? pad(v) : "") +
    '"></label>'
  );
}
function digitSlots() {
  return [...document.querySelectorAll("#manual [data-ball]")];
}
function checkSlots(strict = false) {
  const slots = digitSlots();
  let first = "",
    values = slots.map((t) => t.value);
  for (const t of slots) {
    const val = t.value,
      num = Number(val);
    const message =
      t.dataset.blocked ||
      (!val
        ? strict
          ? "请填满 6 个正码和特别号"
          : ""
        : !/^[0-9]{1,2}$/.test(val)
          ? "每格只允许一至两位数字，不能含空格"
          : num < 1 || num > 49
            ? "号码必须在 01 至 49 之间"
            : values.filter((x) => x !== "" && +x === num).length > 1
              ? "号码重复，请修改标出的号码"
              : "");
    t.setCustomValidity(message);
    t.setAttribute("aria-invalid", String(!!message));
    if (message && !first) first = message;
  }
  const hint = $("#manual .digitWarning");
  if (hint) hint.textContent = first;
  if (strict && first) throw Error(first);
  return values.map(Number);
}
function clearDigits() {
  for (const t of digitSlots()) {
    t.value = "";
    delete t.dataset.blocked;
  }
  checkSlots();
  digitSlots()[0].focus();
}
function badEntry(t, message) {
  t.value = "";
  t.dataset.blocked = message;
  t.setCustomValidity(message);
  t.setAttribute("aria-invalid", "true");
  const hint = t.form?.querySelector(".error");
  if (t.hasAttribute("data-ball")) checkSlots();
  else if (hint) hint.textContent = message;
  else {
    toast(message);
    t.reportValidity();
  }
  if (t.id === "simAmount") amountView();
  if (t.form?.id === "budget") showCost();
  if (t.form?.id === "bill") amount();
}
function interceptDigit(e) {
  const t = e.target;
  if (!numericTarget(t) || t.type === "hidden") return;
  const raw =
    e.clipboardData?.getData("text/plain") ??
    e.dataTransfer?.getData("text/plain") ??
    e.data;
  if (!raw) return;
  const ball = t.hasAttribute("data-ball");
  let reason = noBlank.test(raw)
    ? "数字不允许包含空格、换行或隐藏字符，请重新填写"
    : ball && !/^[0-9]{1,2}$/.test(raw)
      ? "每格只填一个号码，请勿粘贴整组数字"
      : t.type === "number" && !/^[0-9.]+$/.test(raw)
        ? "请输入数字，不支持符号或科学计数法"
        : "";
  if (reason) {
    e.preventDefault();
    badEntry(t, reason);
  }
}
for (const type of ["paste", "drop", "beforeinput"])
  document.addEventListener(type, interceptDigit, true);
document.addEventListener(
  "input",
  (e) => {
    const t = e.target;
    if (!numericTarget(t)) return;
    delete t.dataset.blocked;
    t.setCustomValidity("");
    t.removeAttribute("aria-invalid");
    const h = t.form?.querySelector(".error");
    if (h) h.textContent = "";
    if (noBlank.test(t.value)) {
      badEntry(t, "数字不能包含空格或隐藏字符");
      return;
    }
    if (t.hasAttribute("data-ball")) {
      if (t.value && !/^[0-9]{1,2}$/.test(t.value)) {
        badEntry(t, "每格只填一至两位数字");
        return;
      }
      checkSlots();
      if (
        t.value.length === 2 &&
        t.validity.valid &&
        document.activeElement === t
      ) {
        const next = digitSlots()[+t.dataset.ball + 1];
        if (next && !next.value) next.focus();
      }
    }
  },
  true,
);
document.addEventListener("focusin", (e) => {
  if (e.target.hasAttribute?.("data-ball")) e.target.select();
});
document.addEventListener("focusout", (e) => {
  const t = e.target;
  if (t.hasAttribute?.("data-ball") && /^[1-9]$/.test(t.value)) {
    t.value = pad(t.value);
    checkSlots();
  }
});
document.addEventListener("keydown", (e) => {
  const t = e.target;
  if (!t.hasAttribute?.("data-ball")) return;
  const i = +t.dataset.ball;
  if (e.key === "Backspace" && !t.value && i > 0) {
    e.preventDefault();
    digitSlots()[i - 1].focus();
  }
  if (e.key === "Enter" && i < 6) {
    e.preventDefault();
    digitSlots()[i + 1].focus();
  }
});
function checkNumericForm(f) {
  for (const t of f.querySelectorAll("input")) {
    if (!numericTarget(t)) continue;
    if (t.dataset.blocked || noBlank.test(t.value))
      throw Error(t.dataset.blocked || "数字不能含空格");
    if (
      t.type === "number" &&
      t.value &&
      !/^[0-9]+(?:\.[0-9]{1,2})?$/.test(t.value)
    )
      throw Error("请检查金额、注数及倍数的数字格式");
  }
}
