// วาง Web App URL ที่ได้จาก Google Apps Script ตรงนี้ (ให้อยู่ในเครื่องหมายคำพูด)
const API_URL = 'https://script.google.com/macros/s/AKfycbw17hzIWLx1RTvFRS6D-LILsV2rTDwTwPF5LjYEthctRZSL0HIgoGu98GbxVpDSao_G/exec';

let priceMap = {};      // เก็บราคากลางที่ดึงมาจาก Google Sheet
let pipeEntries = [];   // เก็บรายการท่อที่ผู้ใช้เพิ่มเข้ามา
let currentBOQ = [];    // เก็บผลลัพธ์ตาราง BOQ ปัจจุบัน

const $ = id => document.getElementById(id);
const waste = $('wastePercent');
const money = value => value.toLocaleString('th-TH', {minimumFractionDigits:2, maximumFractionDigits:2});
let saving = false;

async function loadPrices() {
  const status = $('dbStatus');
  $('retry').hidden = true;
  status.className = 'loading';
  status.textContent = 'กำลังโหลดราคา';
  try {
    const res = await fetch(API_URL, {signal: AbortSignal.timeout(15000)});
    const json = await res.json();
    if (!res.ok || json.status !== 'success' || !json.data?.length) throw Error();
    priceMap = Object.fromEntries(json.data.map(item => [item.ItemCode, item]));
    status.textContent = 'เชื่อมต่อ Google Sheets แล้ว';
    status.className = 'ok';
  } catch {
    status.textContent = 'โหลดราคาไม่ได้';
    status.className = 'error';
    $('retry').hidden = false;
  }
  renderAll();
}
$('retry').onclick = loadPrices;
const lengthInput = $('pipeLength');
lengthInput.oninput = () => lengthInput.setCustomValidity('');
document.querySelector('form').onsubmit = event => {
  event.preventDefault();
  const length = lengthInput.valueAsNumber;
  if (!(length > 0)) {
    lengthInput.setCustomValidity('กรุณาระบุความยาวมากกว่า 0 เมตร');
    return lengthInput.reportValidity();
  }
  pipeEntries.push({size: $('pipeSize').value, length});
  lengthInput.value = '';
  lengthInput.focus();
  renderAll();
};
waste.oninput = renderAll;
function removeEntry(index) {
  pipeEntries.splice(index, 1);
  renderAll();
}

function renderAll() {
  renderInputList();
  calculateBOQ();
}

function renderInputList() {
  const listEl = document.getElementById('inputList');
  listEl.innerHTML = '';
  pipeEntries.forEach((entry, idx) => {
    const li = document.createElement('li');
    li.innerHTML = `
      <span>ท่อขนาด <strong>${entry.size}"</strong> — ความยาว <strong>${entry.length}</strong> เมตร</span>
      <button class="remove-btn" onclick="removeEntry(${idx})">ลบ</button>
    `;
    listEl.appendChild(li);
  });
}

// ตัดความคลาดเคลื่อนจากเลขทศนิยมก่อนปัดขึ้นเป็นจำนวนเต็ม
function roundQuantity(value) {
  return Math.ceil(Number(value.toPrecision(14)));
}

function calculateBOQ() {
  const wasteRate = 1 + (parseFloat(document.getElementById('wastePercent').value) || 0) / 100;
  const tbody = document.getElementById('boqTableBody');
  currentBOQ = [];
  tbody.replaceChildren();
  $('count').textContent = '';
  $('notice').textContent = '';
  $('copyLineBtn').disabled = $('saveSheetBtn').disabled = true;
  $('totalMaterial').textContent = $('totalLabor').textContent = $('grandTotal').textContent = '—';
  if (!waste.validity.valid) {
    $('notice').textContent = 'กรุณาระบุเปอร์เซ็นต์เผื่อวัสดุระหว่าง 0 ถึง 50';
    return;
  }
  if (!pipeEntries.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">
      <svg aria-hidden="true" width="108" height="86" viewBox="0 0 108 86" fill="#daf3ee" stroke="#20746e" stroke-width="2">
      <ellipse cx="54" cy="76" rx="44" ry="5" stroke="none" fill="#e6eff1"/>
      <path d="M16 44L53 22l20 23-38 25M48 44l37-22 17 24-35 24"/>
      <circle cx="26" cy="57" r="16"/><circle cx="26" cy="57" r="9" fill="white"/>
      <circle cx="58" cy="57" r="16"/><circle cx="58" cy="57" r="9" fill="white"/>
      <path d="M32 15L63 3Q85 0 86 25L51 43"/>
      <circle cx="42" cy="28" r="16"/><circle cx="42" cy="28" r="9" fill="white"/></svg>
      <b>ยังไม่มีรายการวัสดุ</b><br>เลือกขนาดท่อและกรอกความยาวเพื่อเริ่มคำนวณ</td></tr>`;
    return;
  }
  let totalGlueGal = 0;
  let totalTapeRoll = 0;

  // รวมความยาวตามขนาดท่อ
  const grouped = {};
  pipeEntries.forEach(e => {
    grouped[e.size] = (grouped[e.size] || 0) + e.length;
  });

  // คำนวณท่อและฉนวนแต่ละขนาด
  Object.keys(grouped).forEach(size => {
    const netLength = grouped[size] * wasteRate;

    // 1. ท่อเหล็ก (ท่อนละ 6 เมตร ปัดขึ้น)
    const pipeQty = roundQuantity(netLength / 6);
    addBOQItem(`PIPE_${size}`, pipeQty);

    // 2. ฉนวนยางดำ (เส้นละ 1.8 เมตร ปัดขึ้น)
    const insQty = roundQuantity(netLength / 1.8);
    addBOQItem(`INS_${size}`, insQty);

    // 3. ประมาณการกาวและเทปตามขนาดท่อ
    const glueFactor = size === '1' ? 0.015 : (size === '2' ? 0.025 : 0.035);
    totalGlueGal += netLength * glueFactor;
    totalTapeRoll += insQty * 0.15;
  });

  // เพิ่มกาวและเทปพันฉนวน (ปัดขึ้นเป็นจำนวนเต็ม)
  if (totalGlueGal > 0) addBOQItem('GLUE_GAL', roundQuantity(totalGlueGal));
  if (totalTapeRoll > 0) addBOQItem('TAPE_ROLL', roundQuantity(totalTapeRoll));
  $('count').textContent = currentBOQ.length + ' รายการ';
  $('copyLineBtn').disabled = false;
  const labels = document.querySelectorAll('th');
  let material = 0, labor = 0, missing = 0;
  for (const item of currentBOQ) {
    const {name, qty, unit, matPrice, labPrice} = item;
    const priced = matPrice !== null && labPrice !== null;
    if (!priced) missing++;
    material += qty * matPrice;
    labor += qty * labPrice;
    const row = tbody.insertRow();
    const values = [name, qty, unit, matPrice === null ? '—' : money(matPrice),
      labPrice === null ? '—' : money(labPrice), priced ? money(qty * (matPrice + labPrice)) : '—'];
    values.forEach((value, i) => {
      const cell = row.insertCell();
      cell.dataset.label = labels[i].textContent;
      cell.textContent = value;
    });
  }
  if (missing) {
    $('notice').textContent = `ราคาไม่ครบ ${missing} รายการ คัดลอกปริมาณได้ แต่ยังสรุปยอดและบันทึกไม่ได้`;
    if ($('dbStatus').className === 'ok') $('retry').hidden = false;
    return;
  }
  $('totalMaterial').textContent = money(material);
  $('totalLabor').textContent = money(labor);
  $('grandTotal').textContent = money(material + labor);
  $('saveSheetBtn').disabled = saving;
}

function price(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
  return Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
}

function addBOQItem(code, qty) {
  const info = priceMap[code] || {};
  const [type, size] = code.split('_');
  const fallback = {
    PIPE: ['ท่อเหล็ก ' + size + ' นิ้ว (6 ม.)', 'ท่อน'],
    INS: ['ฉนวนยางดำ ' + size + ' นิ้ว (1.8 ม.)', 'เส้น'],
    GLUE: ['กาว', 'แกลลอน'], TAPE: ['เทปพันฉนวน', 'ม้วน']
  }[type];
  currentBOQ.push({code, qty, name: info.ItemName || fallback[0], unit: info.Unit || fallback[1],
    matPrice: price(info.MaterialPrice), labPrice: price(info.LaborPrice)});
}
renderAll();
loadPrices();
document.getElementById('copyLineBtn').addEventListener('click', async () => {
  if (currentBOQ.length === 0) return alert('ยังไม่มีรายการให้คัดลอกครับ');
  const project = document.getElementById('projectName').value || 'ไม่ระบุชื่อโปรเจค';
  let text = `📋 รายการสั่งของ: ${project}\n`;
  currentBOQ.forEach((item, i) => {
    text += `${i + 1}. ${item.name} : ${item.qty} ${item.unit}\n`;
  });
  const total = $('grandTotal').textContent;
  text += total === '—' ? 'ยังไม่รวมราคา (ข้อมูลราคาไม่ครบ)' : `💰 ยอดรวมประมาณการ: ${total} บาท`;
  try {
    await navigator.clipboard.writeText(text);
    alert('คัดลอกข้อความแล้ว นำไปวางใน LINE ได้เลย');
  } catch {
    window.prompt('คัดลอกข้อความนี้เพื่อส่งใน LINE', text);
  }
});

// ปุ่มบันทึกลง Google Sheet
document.getElementById('saveSheetBtn').addEventListener('click', async () => {
  if (currentBOQ.length === 0) return alert('ยังไม่มีรายการให้บันทึกครับ');
  const btn = document.getElementById('saveSheetBtn');
  saving = true;
  btn.disabled = true;
  btn.textContent = 'กำลังบันทึก...';

  const totalMaterial = currentBOQ.reduce((s, r) => s + r.qty * r.matPrice, 0);
  const totalLabor = currentBOQ.reduce((s, r) => s + r.qty * r.labPrice, 0);

  const payload = {
    projectName: document.getElementById('projectName').value || 'ไม่มีชื่อโปรเจค',
    totalMaterial,
    totalLabor,
    grandTotal: totalMaterial + totalLabor,
    items: currentBOQ
  };

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    const json = await res.json();
    if (json.status === 'success') {
      alert('บันทึกลงแท็บ SavedBOQ ใน Google Sheet เรียบร้อยแล้วครับ!');
    } else {
      alert('เกิดข้อผิดพลาด: ' + json.message);
    }
  } catch (err) {
    alert('ไม่สามารถบันทึกได้ กรุณาตรวจสอบ API_URL');
    console.error(err);
  } finally {
    saving = false; renderAll();
    btn.textContent = 'บันทึกลง Google Sheets';
  }
});
