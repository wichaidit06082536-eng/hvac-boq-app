// วาง Web App URL ที่ได้จาก Google Apps Script ตรงนี้ (ให้อยู่ในเครื่องหมายคำพูด)
const API_URL =
  "https://script.google.com/macros/s/AKfycbw17hzIWLx1RTvFRS6D-LILsV2rTDwTwPF5LjYEthctRZSL0HIgoGu98GbxVpDSao_G/exec";
const $ = (id) => document.getElementById(id);
const fmt = (n) =>
  n == null
    ? "—"
    : n.toLocaleString("th-TH", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (i) => '<i data-lucide="' + i + '"></i>';
const btn = (label, action, i = "", cls = "") =>
  '<button class="' +
  cls +
  '" data-act="' +
  esc(action) +
  '" title="' +
  esc(label) +
  '">' +
  (i ? icon(i) : "") +
  "<span>" +
  esc(label) +
  "</span></button>";
const opts = (arr) =>
  arr.map((x) => "<option>" + esc(x) + "</option>").join("");
const date = () => new Date().toLocaleString("sv-SE").slice(0, 10);
const uid = () => crypto.randomUUID();
const fresh = () => ({
  ...defaults,
  id: uid(),
  name: "",
  client: "",
  location: "",
  estimator: "",
  number: "BOQ-" + Date.now().toString().slice(-7),
  date: date(),
  entries: [],
  prices: {},
});
const team = document.body.dataset.team;
const storage = team ? sessionStorage : localStorage;
const key = "hvacBoq3-" + (team || "personal");
const db = JSON.parse(storage.getItem(key) || "null") || {
  p: fresh(),
  versions: [],
  book: {},
  remote: {},
  company: "",
  terms: "",
  sent: {},
};
let p = db.p,
  page = 1,
  undo = [],
  editing = -1,
  result,
  timer,
  loading = false,
  sending = false;
const book = () => ({ ...db.remote, ...db.book, ...p.prices });
function toast(t) {
  $("toast").textContent = t;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 3600);
}
function save() {
  db.p = p;
  try {
    storage.setItem(key, JSON.stringify(db));
    $("saveState").textContent = team
      ? "ร่างในแท็บนี้ • " + team
      : "บันทึกร่างในเครื่องแล้ว • " + new Date().toLocaleTimeString("th-TH");
    return true;
  } catch {
    $("saveState").textContent = "พื้นที่เต็ม • ยังไม่ได้บันทึก";
    return false;
  }
}
function popup(title, html, ok) {
  $("dialogTitle").textContent = title;
  $("fields").innerHTML = html;
  $("dialog").showModal();
  $("popup").onsubmit = (e) => {
    e.preventDefault();
    if (ok() !== false) $("dialog").close();
  };
}
$("close").onclick = () => $("dialog").close();
function field(k, label, v, type = "text", min = 0, max = 1000000000) {
  return (
    "<label>" +
    label +
    '<input id="f-' +
    k +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '" ' +
    (type === "number"
      ? 'required step="any" min="' +
        min +
        '" max="' +
        max +
        '" inputmode="decimal"'
      : 'maxlength="200"') +
    "></label>"
  );
}
const val = (k) => $("f-" + k).value.trim();
const tabs = ["ภาพรวม", "สร้าง BOQ", "โครงการ", "ฐานราคา", "ตั้งค่า"];
$("nav").innerHTML = tabs
  .map((s, i) =>
    btn(
      s,
      "tab:" + i,
      ["layout-dashboard", "calculator", "folder", "database", "settings"][i],
    ),
  )
  .join("");
for (const [id, a] of Object.entries({
  system: [
    "Chilled Water",
    "Condenser Water",
    "Refrigerant",
    "Drain Pipe",
    "Ventilation",
    "งานห้องเย็น",
  ],
  kind: [
    "ท่อ",
    "Elbow",
    "Tee",
    "Reducer",
    "Coupling",
    "Butterfly Valve",
    "Ball Valve",
    "Check Valve",
    "Hanger",
    "Threaded Rod",
    "Clamp",
    "กาว",
    "เทป",
    "ลวดเชื่อม",
    "สีรองพื้น",
    "อื่น ๆ",
  ],
  material: ["Black Steel", "Galvanized", "Copper", "PVC", "PPR", "ไม่ระบุ"],
  size: [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12],
  ins: ["ตามชีต", "½ นิ้ว", "¾ นิ้ว", "1 นิ้ว", "1½ นิ้ว", "2 นิ้ว", "ไม่มี"],
  unit: ["ชิ้น", "ชุด", "เมตร", "กก.", "ม้วน", "แกลลอน", "งาน"],
}))
  $(id).innerHTML = opts(a);
$("size").value = "1";
$("kind").onchange = () => {
  const pipe = $("kind").value === "ท่อ";
  $("unitLabel").hidden = pipe;
  $("insLabel").hidden = !pipe;
  $("lengthLabel").textContent = pipe ? "ความยาว (ม.)" : "จำนวน";
  $("note").required = $("kind").value === "อื่น ๆ";
};
const entryKeys = ["kind", "system", "material", "size", "ins", "unit", "note"];
function checkpoint() {
  undo.push(structuredClone(p.entries));
  if (undo.length > 30) undo.shift();
}
function cancel() {
  editing = -1;
  $("cancel").hidden = true;
  $("add").textContent = "＋ เพิ่มรายการ";
  $("length").value = "";
}
$("cancel").onclick = cancel;
$("entry").onsubmit = (e) => {
  e.preventDefault();
  const item = Object.fromEntries(entryKeys.map((k) => [k, $(k).value.trim()]));
  item.length = $("length").valueAsNumber;
  checkpoint();
  if (editing < 0) p.entries.push(item);
  else p.entries[editing] = item;
  cancel();
  render();
  $("length").focus();
};
$("clear").onclick = () => {
  if (confirm("ล้างรายการทั้งหมดของโครงการนี้?")) {
    checkpoint();
    cancel();
    p.entries = [];
    render();
  }
};
$("undo").onclick = () => {
  if (undo.length) {
    p.entries = undo.pop();
    cancel();
    render();
  }
};
const charges = {
  travel: "เดินทาง (บาท)",
  other: "อื่น ๆ (บาท)",
  overhead: "Overhead (%)",
  profit: "กำไร (%)",
};
function form() {
  $("waste").value = p.waste;
  $("meta").innerHTML = Object.entries({
    name: "โครงการ",
    client: "ลูกค้า",
    location: "สถานที่",
    estimator: "ผู้ประมาณราคา",
    number: "เลขที่เอกสาร",
    date: "วันที่",
  })
    .map(([k, l]) => field(k, l, p[k], k === "date" ? "date" : "text"))
    .join("");
  $("charges").innerHTML =
    Object.entries(charges)
      .map(([k, l]) =>
        field(
          k,
          l,
          p[k],
          "number",
          0,
          k === "profit" || k === "overhead" ? 1000 : 1e9,
        ),
      )
      .join("") +
    '<label>วิธีกำไร<select id="mode">' +
    opts(["Markup", "Margin"]) +
    '</select></label><label>VAT 7%<input type="checkbox" id="vat"></label>';
  $("mode").value = p.mode;
  $("vat").checked = p.vat;
}
$("meta").oninput = (e) => {
  p[e.target.id.slice(2)] = e.target.value;
  save();
  $("title").textContent = p.name || "ประมาณราคางานระบบ";
};
function numeric() {
  for (const k of Object.keys(charges))
    if ($("f-" + k).validity.valid) p[k] = +val(k);
  if ($("waste").validity.valid) p.waste = +$("waste").value;
  p.mode = $("mode").value;
  p.vat = $("vat").checked;
  draw();
}
$("charges").oninput = $("waste").oninput = numeric;
function draw() {
  result = estimate(p, book());
  const r = result;
  const invalid =
    document.querySelector("#charges :invalid,#waste:invalid") ||
    (p.mode === "Margin" && p.profit >= 100);
  if (invalid) r.valid = false;
  $("stats").innerHTML = [
    ["package", "ค่าวัสดุ", r.material],
    ["hard-hat", "ค่าแรง", r.labor],
    ["wallet", "ราคาเสนอขาย", r.total],
  ]
    .map(
      ([i, l, n]) =>
        "<div>" +
        icon(i) +
        l +
        "<strong>฿ " +
        (r.valid ? fmt(n) : "—") +
        "</strong></div>",
    )
    .join("");
  $("sticky").textContent = "ราคาเสนอขาย   ฿ " + (r.valid ? fmt(r.total) : "—");
  $("rows").innerHTML = r.items
    .map(
      (a, i) =>
        "<tr><td>" +
        btn(a.name, "price:" + i, "pencil", "link") +
        "</td><td>" +
        esc(a.qty) +
        " " +
        esc(a.unit) +
        "</td><td>" +
        fmt(a.matPrice) +
        "</td><td>" +
        fmt(a.labPrice) +
        "</td><td>" +
        fmt(
          r.missing.includes(a)
            ? null
            : rounded(a.qty * a.matPrice) + rounded(a.qty * a.labPrice),
        ) +
        "</td></tr>",
    )
    .join("");
  $("empty").hidden = !!r.items.length;
  $("warning").textContent = invalid
    ? "ตรวจตัวเลขทุกช่องและระบุ Margin ต่ำกว่า 100%"
    : r.missing.length
      ? "ขาดราคา " + r.missing.length + " รายการ • แตะชื่อวัสดุเพื่อกรอกราคา"
      : r.items.length && !r.valid
        ? "ยอดสูงเกินขอบเขตการคำนวณ"
        : "";
  $("totals").innerHTML = r.valid
    ? Object.entries({
        cost: "ต้นทุนรวม",
        overhead: "Overhead",
        profit: "กำไร",
        net: "ก่อนภาษี",
        vat: "VAT",
        total: "ยอดสุทธิ",
      })
        .map(([k, l]) => "<div>" + l + "<b>" + fmt(r[k]) + "</b></div>")
        .join("")
    : "";
  $("actions").innerHTML =
    btn("บันทึกเวอร์ชัน", "store", "save", "primary") +
    (r.items.length && !invalid
      ? btn("LINE", "line", "copy") + btn("ใบสั่งซื้อ", "order", "printer")
      : "") +
    (r.valid
      ? btn("Excel ต้นทุน", "excel", "file-spreadsheet") +
        btn("ใบเสนอราคา PDF", "quote", "file-text") +
        (team
          ? ""
          : btn(sending ? "กำลังส่ง" : "Google Sheets", "sheet", "cloud-upload"))
      : "");
  save();
  lucide.createIcons();
}
function render() {
  $("title").textContent = p.name || "ประมาณราคางานระบบ";
  $("clear").hidden = !p.entries.length;
  $("undo").disabled = !undo.length;
  $("lineCount").textContent = p.entries.length + " รายการ";
  $("lines").innerHTML = p.entries
    .map(
      (a, i) =>
        '<div class="line"><b>' +
        esc(
          a.kind +
            " " +
            a.material +
            " " +
            a.size +
            '" • ' +
            a.length +
            " " +
            (a.kind === "ท่อ" ? "ม." : a.unit),
        ) +
        "</b><small>" +
        esc(a.system + " " + (a.kind === "ท่อ" ? a.ins : "") + " " + a.note) +
        "</small>" +
        btn("แก้ไข", "edit:" + i) +
        btn("ทำซ้ำ", "duplicate:" + i) +
        btn("ลบ", "delete:" + i) +
        "</div>",
    )
    .join("");
  draw();
}
function priceEdit(row) {
  popup(
    "ราคาต่อหน่วย • " + row.name,
    field("mat", "วัสดุ", row.matPrice, "number") +
      field("lab", "ค่าแรง", row.labPrice, "number") +
      '<small class="wide">บันทึกในโครงการและฐานราคาของเครื่องนี้</small>',
    () => {
      const a = { ...row, matPrice: +val("mat"), labPrice: +val("lab") };
      delete a.qty;
      db.book[a.code] = p.prices[a.code] = a;
      save();
      if (page === 1) render();
      else show(page);
    },
  );
}
function version() {
  if (!p.name.trim()) {
    $("meta").parentNode.open = true;
    $("f-name").focus();
    toast("ระบุชื่อโครงการก่อนบันทึก");
    return false;
  }
  if (
    (p.mode === "Margin" && p.profit >= 100) ||
    (!result.valid && result.items.length && !result.missing.length) ||
    document.querySelector("#charges :invalid,#waste:invalid")
  ) {
    toast("ตรวจข้อมูลก่อนบันทึก");
    return false;
  }
  const snap = structuredClone(p);
  for (const a of result.items) {
    const { qty, ...price } = a;
    snap.prices[a.code] = price;
  }
  const last = db.versions.find((v) => v.p.id === p.id);
  if (JSON.stringify(last?.p) === JSON.stringify(snap)) {
    toast("บันทึกเวอร์ชันนี้แล้ว");
    return true;
  }
  db.versions.unshift({
    p: snap,
    time: new Date().toLocaleString("th-TH"),
    total: result.valid ? result.total : null,
  });
  if (!save()) {
    db.versions.shift();
    return false;
  }
  toast("บันทึกเวอร์ชันแล้ว");
  return true;
}
function replace(next) {
  if (
    (p.entries.length || p.name) &&
    !confirm("เปลี่ยนร่างปัจจุบัน? บันทึกเวอร์ชันก่อนหากต้องการเก็บร่างนี้")
  )
    return;
  p = next;
  undo = [];
  cancel();
  form();
  show(1);
}
$("new").onclick = () => replace(fresh());
function show(n) {
  page = n;
  $("editor").hidden = n !== 1;
  $("other").hidden = n === 1;
  $("sticky").hidden = n !== 1;
  $("stats").hidden = n > 1;
  [...$("nav").children].forEach((a, i) =>
    a.classList.toggle("active", n === i),
  );
  if (n === 1) return render();
  $("title").textContent = tabs[n];
  const el = $("other");
  if (n === 0 || n === 2) {
    const latest = db.versions.filter(
      (v, i, all) => all.findIndex((x) => x.p.id === v.p.id) === i,
    );
    if (!n)
      $("stats").innerHTML =
        "<div>โครงการ<strong>" +
        latest.length +
        "</strong></div><div>เวอร์ชัน<strong>" +
        db.versions.length +
        "</strong></div><div>ยอดที่มีราคาครบ<strong>฿ " +
        fmt(latest.reduce((s, v) => s + (v.total || 0), 0)) +
        "</strong></div>";
    el.innerHTML =
      "<h2>" +
      (n ? "ประวัติทุกเวอร์ชัน" : "โครงการล่าสุด") +
      "</h2>" +
      (db.versions.length ? "" : "ยังไม่มีเวอร์ชันที่บันทึก") +
      (n ? db.versions : latest)
        .map((v) => {
          const i = db.versions.indexOf(v);
          return (
            '<div class="line"><b>' +
            esc(v.p.name + " • " + v.p.number) +
            " ฿ " +
            fmt(v.total) +
            "</b><small>" +
            esc(v.time) +
            "</small>" +
            btn("เปิด", "open:" + i) +
            btn("ทำสำเนา", "clone:" + i) +
            "</div>"
          );
        })
        .join("") +
      (team
        ? btn("โหลดข้อมูลทีม", "pull") +
          (team === "editor" ? btn("ส่งข้อมูลขึ้นทีม", "push") : "")
        : "");
  }
  if (n === 3) {
    el.innerHTML =
      "<h2>ฐานราคาต่อหน่วย</h2><p>เพิ่มรายการผ่าน BOQ แล้วแตะชื่อวัสดุเพื่อกำหนดราคา • ราคาในโครงการมีผลก่อนราคาในเครื่องและ Google Sheets</p>" +
      btn("ใช้ราคาล่าสุดแทนราคาที่ตรึง", "unpin") +
      btn("ล้างราคากำหนดเองในเครื่อง", "resetCatalog") +
      '<input id="search" placeholder="ค้นหาชื่อหรือรหัส"><div id="catalog"></div>';
    $("search").oninput = () => {
      const q = $("search").value.toLowerCase();
      $("catalog").innerHTML =
        Object.values(book())
          .filter((a) => (a.name + a.code).toLowerCase().includes(q))
          .map(
            (a) =>
              '<div class="line">' +
              btn(a.name, "catalog:" + a.code, "pencil") +
              " " +
              fmt(a.matPrice) +
              " / " +
              fmt(a.labPrice) +
              " บาท <small>" +
              esc(a.code) +
              " • " +
              (p.prices[a.code]
                ? "โครงการ"
                : db.book[a.code]
                  ? "ในเครื่อง"
                  : "Sheets") +
              "</small></div>",
          )
          .join("") || "ไม่พบข้อมูลราคา";
      lucide.createIcons();
    };
    $("search").oninput();
  }
  if (n === 4) settings(el);
  lucide.createIcons();
}
function settings(el) {
  const rules = {
    stick: "เมตร/ท่อน",
    sleeve: "เมตร/เส้นฉนวน",
    tape: "ม้วน/เส้นฉนวน",
    small: "กาว ≤ 1″",
    medium: "กาว ≤ 2″",
    large: "กาว > 2″",
  };
  el.innerHTML =
    '<h2>บริษัทและสูตรของโครงการ</h2><p>กาวเป็นแกลลอนต่อเมตร • ตรวจสเปก ความยาวมาตรฐาน และอัตราใช้ก่อนเสนอราคา ค่าชุดนี้ใช้กับทุกขนาดในโครงการ</p><form class="grid" id="settings">' +
    field("company", "บริษัท", db.company) +
    field("terms", "เงื่อนไข", db.terms) +
    '<label class="wide">โลโก้ PNG / JPEG ≤ 200 KB<input id="logo" type="file" accept="image/png,image/jpeg"></label>' +
    Object.entries(rules)
      .map(([k, l]) =>
        field(
          k,
          l,
          p[k],
          "number",
          ["stick", "sleeve"].includes(k) ? 0.001 : 0,
          10000,
        ),
      )
      .join("") +
    '<button class="primary wide">บันทึก</button></form><p>' +
    (team
      ? "โหมดทีม • สำรองเวอร์ชันผ่านหน้าโครงการ"
      : "โหมดส่วนตัว • ข้อมูลอยู่ในเบราว์เซอร์นี้ ไม่ควรใช้เครื่องสาธารณะ") +
    "</p>" +
    (team ? btn("ออกจากระบบ", "logout") : "");
  $("settings").onsubmit = async (e) => {
    e.preventDefault();
    const f = $("logo").files[0];
    if (f) {
      if (f.size > 200000 || !["image/png", "image/jpeg"].includes(f.type))
        return toast("ตรวจชนิดและขนาดไฟล์");
      db.logo = await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result);
        fr.readAsDataURL(f);
      });
    }
    db.company = val("company");
    db.terms = val("terms");
    for (const k in rules) p[k] = +val(k);
    if (save()) toast("บันทึกแล้ว");
  };
}
function status() {
  $("status").classList.toggle("loading", loading);
  $("status").textContent =
    (loading ? "กำลังโหลด • " : db.failed ? "โหลดไม่ได้ • ใช้ข้อมูลในเครื่อง • " : "") +
    (db.updated
      ? "Sheets โหลดเมื่อ " + new Date(db.updated).toLocaleString("th-TH")
      : "ยังไม่มีราคาจาก Sheets");
  $("refresh").disabled = loading;
}
async function refresh() {
  if (loading || team) return;
  loading = true;
  status();
  try {
    const res = await fetch(API_URL, {
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok || json.status !== "success" || !json.data?.length)
      throw Error();
    const price = (x) =>
      (typeof x === "number" || (typeof x === "string" && x.trim())) &&
      Number.isFinite(+x) &&
      +x >= 0
        ? +x
        : null;
    const next = {};
    for (const a of json.data) {
      const code = String(a.ItemCode || "").trim();
      if (!code || code in next) continue;
      next[code] = {
        code,
        name: String(a.ItemName || code),
        unit: String(a.Unit || "หน่วย"),
        matPrice: price(a.MaterialPrice),
        labPrice: price(a.LaborPrice),
      };
    }
    if (!Object.keys(next).length) throw Error();
    db.remote = next;
    db.updated = Date.now();
    db.failed = false;
  } catch {
    db.failed = true;
  }
  loading = false;
  status();
  save();
  if (page === 1) draw();
  if (page === 3) show(3);
}
$("refresh").onclick = refresh;
async function sheet() {
  if (sending || !result.valid || team) return;
  if (!p.name.trim()) return toast("ระบุชื่อโครงการก่อนส่ง");
  if (!confirm("ส่งต้นทุนและชื่อโครงการไป Google Sheets? ยอดรวมเฉพาะวัสดุและแรง"))
    return;
  const payload = {
    projectName: p.name,
    totalMaterial: result.material,
    totalLabor: result.labor,
    grandTotal: rounded(result.material + result.labor),
    items: result.items,
  };
  sending = true;
  const hash = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify([p.id, payload])),
      ),
    ),
  ).join("-");
  sending = false;
  if (db.sent[hash] === "ok") return toast("ส่งข้อมูลชุดนี้ไปแล้ว");
  if (
    db.sent[hash] &&
    !confirm("ตรวจ SavedBOQ แล้วว่าไม่มีรายการนี้? การส่งซ้ำอาจบันทึกซ้ำ")
  )
    return;
  db.sent[hash] = "pending";
  if (!save()) return;
  sending = true;
  draw();
  try {
    const res = await fetch(API_URL, {
      method: "POST",
      body: JSON.stringify({ ...payload, requestId: hash }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok || (await res.json()).status !== "success") throw Error();
    db.sent[hash] = "ok";
    toast("บันทึก Google Sheets แล้ว");
  } catch {
    toast("ยืนยันไม่ได้ • ตรวจ SavedBOQ ก่อนส่งซ้ำ");
  } finally {
    sending = false;
    save();
    if (page === 1) draw();
  }
}
async function sync(push) {
  if (
    !team ||
    !confirm(
      push
        ? "ส่งเวอร์ชันและฐานราคาแทนข้อมูลทีม?"
        : "โหลดเวอร์ชันและฐานราคาทีมแทนข้อมูลในแท็บนี้?",
    )
  )
    return;
  try {
    const res = await fetch(
      "/api/team",
      push
        ? {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              revision: db.revision || 0,
              versions: db.versions,
              book: db.book,
            }),
          }
        : { cache: "no-store" },
    );
    if (!res.ok)
      return toast(
        res.status === 409
          ? "ข้อมูลทีมเปลี่ยนแล้ว กรุณาโหลดใหม่"
          : "ตรวจสิทธิ์หรือเข้าสู่ระบบใหม่",
      );
    Object.assign(db, await res.json());
    save();
    show(2);
    toast("ซิงก์สำเร็จ");
  } catch {
    toast("เชื่อมต่อทีมไม่ได้");
  }
}
document.addEventListener("click", (e) => {
  const action = e.target.closest("[data-act]")?.dataset.act;
  if (!action) return;
  const [a, ...args] = action.split(":"),
    key = args.join(":"),
    i = +key;
  switch (a) {
    case "tab":
      show(i);
      break;
    case "edit":
      editing = i;
      for (const k of [...entryKeys, "length"]) $(k).value = p.entries[i][k];
      $("kind").onchange();
      $("cancel").hidden = false;
      $("add").textContent = "บันทึกการแก้ไข";
      $("length").focus();
      break;
    case "duplicate":
    case "delete":
      checkpoint();
      cancel();
      if (a === "duplicate") p.entries.push({ ...p.entries[i] });
      else p.entries.splice(i, 1);
      render();
      break;
    case "price":
      priceEdit(result.items[i]);
      break;
    case "catalog":
      priceEdit(book()[key]);
      break;
    case "resetCatalog":
      if (confirm("ล้างฐานราคาในเครื่องเพื่อใช้ราคา Sheets? ราคาในโครงการยังคงเดิม")) {
        db.book = {};
        save();
        show(3);
      }
      break;
    case "unpin":
      if (confirm("ล้างราคาที่ตรึงในร่างนี้?")) {
        p.prices = {};
        save();
        show(3);
      }
      break;
    case "store":
      version();
      break;
    case "open":
    case "clone": {
      const next = structuredClone(db.versions[i].p);
      if (a === "clone")
        Object.assign(next, {
          id: uid(),
          name: next.name + " (สำเนา)",
          number: fresh().number,
          date: date(),
        });
      replace(next);
      break;
    }
    case "sheet":
      sheet();
      break;
    case "line":
    case "excel":
    case "order":
    case "quote":
      output(a);
      break;
    case "pull":
    case "push":
      sync(a === "push");
      break;
    case "logout":
      fetch("/logout", { method: "POST" }).then(() => {
        sessionStorage.removeItem(key);
        location.replace("/");
      });
      break;
  }
});
document.documentElement.classList.toggle("dark", !!db.dark);
$("theme").onclick = () => {
  db.dark = document.documentElement.classList.toggle("dark");
  save();
};
form();
show(1);
status();
if (team) {
  $("refresh").hidden = true;
  $("status").textContent = "ฐานราคาทีม • โหลดผ่านหน้าโครงการ";
} else {
  if (db.failed || !db.updated || Date.now() - db.updated > 3600000) refresh();
  window.addEventListener("online", refresh);
  if ("serviceWorker" in navigator)
    navigator.serviceWorker
      .register("./sw.js")
      .catch(() => toast("โหมดออฟไลน์ยังไม่พร้อม"));
}
