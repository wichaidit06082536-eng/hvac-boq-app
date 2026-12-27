const rounded = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const ceil = (n) => Math.ceil(+n.toPrecision(14));
const defaults = {
  waste: 10,
  stick: 6,
  sleeve: 1.8,
  tape: 0.15,
  small: 0.015,
  medium: 0.025,
  large: 0.035,
  travel: 0,
  other: 0,
  overhead: 0,
  profit: 0,
  mode: "Markup",
  vat: false,
};
function estimate(p, book) {
  const rows = new Map(),
    groups = new Map();
  function add(code, name, unit, qty) {
    if (!qty) return;
    if (rows.has(code)) {
      rows.get(code).qty = +(rows.get(code).qty + qty).toFixed(3);
      return;
    }
    const r = book[code];
    rows.set(code, {
      code,
      name: r?.name || name,
      unit: r?.unit || unit,
      qty,
      matPrice: r?.matPrice ?? null,
      labPrice: r?.labPrice ?? null,
    });
  }
  for (const e of p.entries) {
    if (e.kind !== "ท่อ") {
      const name = [e.kind, e.material, e.size + '"', e.note]
        .filter(Boolean)
        .join(" ");
      add(
        "PART_" + JSON.stringify([e.kind, e.material, e.size, e.note, e.unit]),
        name,
        e.unit,
        e.length,
      );
      continue;
    }
    const key = JSON.stringify([e.system, e.material, e.size, e.ins, e.note]);
    if (!groups.has(key)) groups.set(key, { ...e, length: 0 });
    groups.get(key).length += e.length;
  }
  let glue = 0,
    tape = 0;
  for (const e of groups.values()) {
    const { size: s, material: m, ins } = e;
    const legacy =
      m === "Black Steel" && ["1", "2", "3"].includes(s) && !e.note;
    const id = legacy ? s : JSON.stringify([m, s, e.note]);
    const len = (1 + p.waste / 100) * e.length;
    const name = m + " " + s + '" ' + e.note;
    add("PIPE_" + id, name, "ท่อน", ceil(len / p.stick));
    if (ins === "ไม่มี") continue;
    const count = ceil(len / p.sleeve);
    add(
      "INS_" + (legacy && ins === "ตามชีต" ? s : JSON.stringify([id, ins])),
      "ฉนวน " + name + " • " + ins,
      "เส้น",
      count,
    );
    glue += len * (+s <= 1 ? p.small : +s <= 2 ? p.medium : p.large);
    tape += count * p.tape;
  }
  add("GLUE_GAL", "กาว", "แกลลอน", ceil(glue));
  add("TAPE_ROLL", "เทปพันฉนวน", "ม้วน", ceil(tape));
  const items = [...rows.values()];
  const missing = items.filter((r) =>
    [r.matPrice, r.labPrice].some((x) => !Number.isFinite(x) || x < 0),
  );
  const result = { items, missing, valid: false };
  if (
    !items.length ||
    missing.length ||
    (p.profit >= 100 && p.mode === "Margin")
  )
    return result;
  const sum = (k) =>
    rounded(items.reduce((v, r) => v + rounded(r.qty * r[k]), 0));
  const material = sum("matPrice"),
    labor = sum("labPrice");
  const cost = rounded(material + labor + p.travel + p.other);
  const overhead = rounded((cost * p.overhead) / 100);
  const base = rounded(cost + overhead);
  const profit = rounded(
    (base * p.profit) / (p.mode === "Margin" ? 100 - p.profit : 100),
  );
  const net = rounded(base + profit),
    vat = p.vat ? rounded(net * 0.07) : 0,
    total = rounded(net + vat);
  return {
    ...result,
    valid: Number.isSafeInteger(Math.round(total * 100)),
    material,
    labor,
    cost,
    overhead,
    profit,
    net,
    vat,
    total,
  };
}
if (typeof module !== "undefined") module.exports = { estimate, defaults };
