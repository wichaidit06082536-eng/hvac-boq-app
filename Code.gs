// HVAC BOQ Pro • ใช้กับ Apps Script ที่ผูกกับชีต รัน setupDatabase() ก่อนเผยแพร่
const headers_ = {
  UnitPrices: "ItemCode Category ItemName Unit MaterialPrice LaborPrice",
  SavedBOQ:
    "Timestamp ProjectName TotalMaterial TotalLabor GrandTotal DetailsJSON RequestId ProjectId Travel Other Cost Overhead Profit Net VAT SnapshotJSON",
  Projects:
    "RequestId ProjectId Timestamp DocumentNo ProjectName Client Location Estimator Date GrandTotal",
  BOQItems:
    "RequestId ItemCode ItemName Unit Quantity MaterialPrice LaborPrice",
  Settings: "RequestId Company Terms RulesJSON",
  PriceHistory: "Timestamp ItemCode Source PreviousJSON CurrentJSON",
  ActivityLog: "Timestamp Action Reference",
};
function check_(ok, msg) {
  if (!ok) throw new Error(msg || "INVALID");
}
function locked_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw Error("BUSY");
  try {
    return fn();
  } finally {
    try {
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
  }
}
function schema_(sheet, name, create) {
  const expected = headers_[name].split(" ");
  const width = sheet.getLastColumn();
  const current = width ? sheet.getRange(1, 1, 1, width).getValues()[0] : [];
  check_(
    current.every((h, i) => h === expected[i]),
    "HEADER_" + name,
  );
  if (width < expected.length) {
    check_(create, "SETUP");
    sheet
      .getRange(1, width + 1, 1, expected.length - width)
      .setValues([expected.slice(width)]);
  }
  return sheet;
}
function setupDatabase() {
  locked_(() => {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    check_(ss, "BOUND_SHEET_REQUIRED");
    for (const name of Object.keys(headers_)) {
      const existing = ss.getSheetByName(name);
      const sheet = schema_(existing || ss.insertSheet(name), name, true);
      if (!existing) {
        sheet.setFrozenRows(1);
        sheet
          .getRange(1, 1, 1, sheet.getLastColumn())
          .setBackground("#0f766e")
          .setFontColor("#ffffff");
        if (name === "UnitPrices")
          sheet.getRange(2, 1, 8, 6).setValues([
            [
              "PIPE_1",
              "ChilledWater",
              'ท่อเหล็กดำ Sch.40 ขนาด 1"',
              "ท่อน (6ม.)",
              450,
              180,
            ],
            [
              "PIPE_2",
              "ChilledWater",
              'ท่อเหล็กดำ Sch.40 ขนาด 2"',
              "ท่อน (6ม.)",
              980,
              320,
            ],
            [
              "PIPE_3",
              "ChilledWater",
              'ท่อเหล็กดำ Sch.40 ขนาด 3"',
              "ท่อน (6ม.)",
              1950,
              500,
            ],
            [
              "INS_1",
              "Insulation",
              'ฉนวนยางดำ หนา 1" (สำหรับท่อ 1")',
              "เส้น (1.8ม.)",
              120,
              40,
            ],
            [
              "INS_2",
              "Insulation",
              'ฉนวนยางดำ หนา 1" (สำหรับท่อ 2")',
              "เส้น (1.8ม.)",
              180,
              55,
            ],
            [
              "INS_3",
              "Insulation",
              'ฉนวนยางดำ หนา 1" (สำหรับท่อ 3")',
              "เส้น (1.8ม.)",
              260,
              70,
            ],
            [
              "GLUE_GAL",
              "Consumable",
              "กาวทาฉนวน (ขนาดแกลลอน)",
              "แกลลอน",
              650,
              0,
            ],
            ["TAPE_ROLL", "Consumable", "เทปพันฉนวน (Aerotape)", "ม้วน", 145, 0],
          ]);
      }
    }
    const props = PropertiesService.getScriptProperties();
    props.setProperty("BOQ_SHEET_ID", ss.getId());
    if (!props.getProperty("BOQ_KEY"))
      props.setProperty("BOQ_KEY", Utilities.getUuid() + Utilities.getUuid());
  });
}
function table_(name) {
  const id =
    PropertiesService.getScriptProperties().getProperty("BOQ_SHEET_ID");
  check_(id, "SETUP");
  const sheet = SpreadsheetApp.openById(id).getSheetByName(name);
  check_(sheet, "SETUP");
  return schema_(sheet, name, false);
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
function rows_(s) {
  return s.getDataRange().getValues().slice(1);
}
function safe_(s) {
  return typeof s === "string" && /^\s*[=+@-]/.test(s) ? "'" + s : s;
}
function write_(s, rows, start) {
  if (rows.length)
    s.getRange(
      start || s.getLastRow() + 1,
      1,
      rows.length,
      rows[0].length,
    ).setValues(rows.map((r) => r.map(safe_)));
}
function doGet() {
  return json_({ status: "success", api: 4, private: true });
}
function doPost(e) {
  try {
    check_(e.postData.contents.length < 150000);
    const q = JSON.parse(e.postData.contents);
    const key = PropertiesService.getScriptProperties().getProperty("BOQ_KEY");
    check_(key && q.key === key, "AUTH");
    const data = locked_(() => dispatch_(q));
    return json_({ status: "success", api: 4, data });
  } catch (err) {
    const code = String(err.message);
    return json_({
      status: "error",
      api: 4,
      code: /^(AUTH|INVALID|BUSY|SIZE|SETUP|CONFLICT|HEADER_\w+)$/.test(code)
        ? code
        : "ERROR",
    });
  }
}
function dispatch_(q) {
  if (q.action === "prices") {
    const names = headers_.UnitPrices.split(" ");
    return rows_(table_("UnitPrices"))
      .filter((r) => r[0])
      .map((r) => Object.fromEntries(names.map((n, i) => [n, r[i]])));
  }
  if (q.action === "price") return updatePrice_(q);
  const sheet = table_("SavedBOQ");
  if (q.action === "list") {
    const count = sheet.getLastRow() - 1;
    const offset = Number(q.offset || 0);
    check_(Number.isSafeInteger(offset) && offset >= 0);
    const end = count - offset,
      n = Math.min(40, end);
    if (n <= 0) return [];
    return sheet
      .getRange(end - n + 2, 1, n, 7)
      .getValues()
      .reverse()
      .map((r, i) => ({
        row: end + 1 - i,
        time: r[0],
        name: String(r[1]),
        total: Number(r[4]),
        requestId: r[6] || "",
      }));
  }
  if (q.action === "open") {
    check_(
      Number.isInteger(q.row) && q.row >= 2 && q.row <= sheet.getLastRow(),
    );
    const r = sheet.getRange(q.row, 1, 1, 16).getValues()[0];
    check_(r[6] === q.requestId, "CONFLICT");
    return r[15] ? JSON.parse(r[15]) : { legacy: String(r[5]) };
  }
  if (q.action === "save") return store_(sheet, q);
  throw Error("INVALID");
}
function number_(x, max) {
  check_(typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= max);
}
function string_(x, max) {
  check_(typeof x === "string" && x.length <= max);
}
function price_(a) {
  for (const k of ["code", "name", "unit"]) {
    string_(a[k], 1000);
    check_(a[k].trim());
  }
  check_(/^[A-Za-z]/.test(a.code));
  number_(a.matPrice, 1e9);
  number_(a.labPrice, 1e9);
}
function updatePrice_(q) {
  const a = q.item;
  price_(a);
  const sheet = table_("UnitPrices"),
    rows = rows_(sheet);
  const index = rows.findIndex((r) => r[0] === a.code);
  const old = rows[index] || null;
  check_(rows.filter((r) => r[0] === a.code).length <= 1, "CONFLICT");
  if (old)
    check_(
      q.previous &&
        old[2] === q.previous.name &&
        old[3] === q.previous.unit &&
        old[4] === (q.previous.matPrice ?? "") &&
        old[5] === (q.previous.labPrice ?? ""),
      "CONFLICT",
    );
  else check_(!q.previous, "CONFLICT");
  const row = [
    a.code,
    old ? old[1] : "Custom",
    a.name,
    a.unit,
    a.matPrice,
    a.labPrice,
  ];
  const now = new Date();
  write_(sheet, [row], old ? index + 2 : undefined);
  write_(table_("PriceHistory"), [
    [now, a.code, "Web", JSON.stringify(old), JSON.stringify(row)],
  ]);
  write_(table_("ActivityLog"), [[now, "price", a.code]]);
  return true;
}
function onEdit(e) {
  const s = e.range.getSheet();
  if (s.getName() !== "UnitPrices" || e.range.getLastRow() < 2) return;
  const first = Math.max(2, e.range.getRow());
  const rows = s
    .getRange(first, 1, e.range.getLastRow() - first + 1, 6)
    .getValues();
  const history = e.source.getSheetByName("PriceHistory");
  if (history)
    locked_(() =>
      write_(
        history,
        rows.map((r) => [
          new Date(),
          r[0],
          "Sheet " + e.range.getA1Notation(),
          JSON.stringify(e.oldValue ?? null),
          JSON.stringify(r),
        ]),
      ),
    );
}
function store_(sheet, q) {
  const id = q.requestId,
    p = q.project;
  check_(typeof id === "string" && /^rq_[a-f0-9]{64}$/.test(id));
  check_(typeof p.id === "string" && /^[a-f0-9-]{36}$/.test(p.id));
  for (const k of ["name", "client", "location", "estimator", "date", "number"])
    string_(p[k], 200);
  check_(
    p.name.trim() &&
      ["Margin", "Markup"].includes(p.mode) &&
      typeof p.vat === "boolean",
  );
  for (const k of Object.keys(defaults))
    if (typeof defaults[k] === "number") number_(p[k], 1e9);
  check_(p.stick >= 0.001 && p.sleeve >= 0.001 && p.waste <= 50);
  check_(
    Array.isArray(p.entries) && p.entries.length && p.entries.length <= 500,
  );
  for (const entry of p.entries) {
    for (const k of [
      "kind",
      "system",
      "material",
      "size",
      "ins",
      "unit",
      "note",
    ])
      string_(entry[k], 200);
    number_(entry.length, 1e6);
    check_(entry.length > 0);
  }
  string_(q.company, 200);
  string_(q.terms, 200);
  const snapshot = JSON.stringify({
    project: p,
    company: q.company,
    terms: q.terms,
  });
  const r = estimate(p, p.prices);
  check_(r.valid && r.total === q.total);
  for (const a of r.items) price_(a);
  const details = JSON.stringify(r.items);
  check_(Math.max(snapshot.length, details.length) < 49000, "SIZE");
  const count = sheet.getLastRow() - 1;
  const index = count
    ? sheet
        .getRange(2, 7, count, 1)
        .getValues()
        .findIndex((x) => x[0] === id)
    : -1;
  if (index >= 0) {
    check_(sheet.getRange(index + 2, 16).getValue() === snapshot, "CONFLICT");
    return { duplicate: true, total: r.total };
  }
  const now = new Date();
  // เขียน SavedBOQ เป็นขั้นสุดท้าย หากขัดข้องให้เติมเฉพาะตารางที่ยังขาดเมื่อส่งซ้ำ
  function once(name, col, rows) {
    const t = table_(name),
      n = t.getLastRow() - 1;
    if (
      !n ||
      !t
        .getRange(2, col, n, 1)
        .getValues()
        .some((v) => v[0] === id)
    )
      write_(t, rows);
  }
  once("Projects", 1, [
    [
      id,
      p.id,
      now,
      p.number,
      p.name,
      p.client,
      p.location,
      p.estimator,
      p.date,
      r.total,
    ],
  ]);
  once(
    "BOQItems",
    1,
    r.items.map((a) => [
      id,
      a.code,
      a.name,
      a.unit,
      a.qty,
      a.matPrice,
      a.labPrice,
    ]),
  );
  once("Settings", 1, [
    [
      id,
      q.company,
      q.terms,
      JSON.stringify(
        Object.fromEntries(Object.keys(defaults).map((k) => [k, p[k]])),
      ),
    ],
  ]);
  once("ActivityLog", 3, [[now, "save", id]]);
  write_(sheet, [
    [
      now,
      p.name,
      r.material,
      r.labor,
      r.total,
      details,
      id,
      p.id,
      p.travel,
      p.other,
      r.cost,
      r.overhead,
      r.profit,
      r.net,
      r.vat,
      snapshot,
    ],
  ]);
  return { duplicate: false, total: r.total };
}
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
