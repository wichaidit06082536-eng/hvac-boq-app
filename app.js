// วาง Web App URL ที่ได้จาก Google Apps Script ตรงนี้ (ให้อยู่ในเครื่องหมายคำพูด)
const API_URL = 'https://script.google.com/macros/s/AKfycbw17hzIWLx1RTvFRS6D-LILsV2rTDwTwPF5LjYEthctRZSL0HIgoGu98GbxVpDSao_G/exec';

let priceMap = {};      // เก็บราคากลางที่ดึงมาจาก Google Sheet
let pipeEntries = [];   // เก็บรายการท่อที่ผู้ใช้เพิ่มเข้ามา
let currentBOQ = [];    // เก็บผลลัพธ์ตาราง BOQ ปัจจุบัน

// โหลดราคากลางทันทีเมื่อเปิดเว็บ
window.addEventListener('DOMContentLoaded', loadPrices);

async function loadPrices() {
  const statusEl = document.getElementById('dbStatus');
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (json.status === 'success') {
      json.data.forEach(item => {
        priceMap[item.ItemCode] = item;
      });
      statusEl.textContent = 'เชื่อมต่อ Google Sheet สำเร็จ';
      statusEl.className = 'status ok';
    } else {
      throw new Error('โหลดข้อมูลไม่สำเร็จ');
    }
  } catch (err) {
    statusEl.textContent = 'เชื่อมต่อไม่สำเร็จ (เช็ก API_URL)';
    statusEl.className = 'status error';
    console.error(err);
  }
}

// ปุ่มเพิ่มรายการท่อ
document.getElementById('addBtn').addEventListener('click', () => {
  const size = document.getElementById('pipeSize').value;
  const length = parseFloat(document.getElementById('pipeLength').value);

  if (!length || length <= 0) {
    alert('กรุณากรอกความยาวท่อ (เมตร)');
    return;
  }

  pipeEntries.push({ size, length });
  document.getElementById('pipeLength').value = '';
  renderAll();
});

// เมื่อเปลี่ยน % เผื่อเสีย ให้คำนวณใหม่ทันที
document.getElementById('wastePercent').addEventListener('input', renderAll);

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

function calculateBOQ() {
  const wasteRate = 1 + (parseFloat(document.getElementById('wastePercent').value) || 0) / 100;
  const tbody = document.getElementById('boqTableBody');
  currentBOQ = [];

  if (pipeEntries.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">ยังไม่มีรายการ กรุณาเพิ่มขนาดท่อด้านบน</td></tr>';
    updateSummary(0, 0);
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
    const pipeQty = Math.ceil(netLength / 6);
    addBOQItem(`PIPE_${size}`, pipeQty);

    // 2. ฉนวนยางดำ (เส้นละ 1.8 เมตร ปัดขึ้น)
    const insQty = Math.ceil(netLength / 1.8);
    addBOQItem(`INS_${size}`, insQty);

    // 3. ประมาณการกาวและเทปตามขนาดท่อ
    const glueFactor = size === '1' ? 0.015 : (size === '2' ? 0.025 : 0.035);
    totalGlueGal += netLength * glueFactor;
    totalTapeRoll += insQty * 0.15;
  });

  // เพิ่มกาวและเทปพันฉนวน (ปัดขึ้นเป็นจำนวนเต็ม)
  if (totalGlueGal > 0) addBOQItem('GLUE_GAL', Math.ceil(totalGlueGal));
  if (totalTapeRoll > 0) addBOQItem('TAPE_ROLL', Math.ceil(totalTapeRoll));

  // แสดงผลลงตาราง
  tbody.innerHTML = '';
  let sumMat = 0;
  let sumLab = 0;

  currentBOQ.forEach(row => {
    sumMat += row.qty * row.matPrice;
    sumLab += row.qty * row.labPrice;
    const rowTotal = row.qty * (row.matPrice + row.labPrice);

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${row.name}</td>
      <td class="num"><strong>${row.qty.toLocaleString()}</strong></td>
      <td>${row.unit}</td>
      <td class="num">${row.matPrice.toLocaleString()}</td>
      <td class="num">${row.labPrice.toLocaleString()}</td>
      <td class="num"><strong>${rowTotal.toLocaleString()}</strong></td>
    `;
    tbody.appendChild(tr);
  });

  updateSummary(sumMat, sumLab);
}

function addBOQItem(code, qty) {
  const info = priceMap[code] || {
    ItemName: code,
    Unit: 'หน่วย',
    MaterialPrice: 0,
    LaborPrice: 0
  };
  currentBOQ.push({
    code,
    name: info.ItemName,
    qty,
    unit: info.Unit,
    matPrice: Number(info.MaterialPrice) || 0,
    labPrice: Number(info.LaborPrice) || 0
  });
}

function updateSummary(sumMat, sumLab) {
  document.getElementById('totalMaterial').textContent = sumMat.toLocaleString();
  document.getElementById('totalLabor').textContent = sumLab.toLocaleString();
  document.getElementById('grandTotal').textContent = (sumMat + sumLab).toLocaleString();
}

// ปุ่มคัดลอกส่ง LINE
document.getElementById('copyLineBtn').addEventListener('click', () => {
  if (currentBOQ.length === 0) return alert('ยังไม่มีรายการให้คัดลอกครับ');
  const project = document.getElementById('projectName').value || 'ไม่ระบุชื่อโปรเจค';
  let text = `📋 รายการสั่งของ: ${project}\n`;
  currentBOQ.forEach((item, i) => {
    text += `${i + 1}. ${item.name} : ${item.qty} ${item.unit}\n`;
  });
  text += `💰 ยอดรวมประมาณการ: ${document.getElementById('grandTotal').textContent} บาท`;

  navigator.clipboard.writeText(text).then(() => {
    alert('คัดลอกข้อความเรียบร้อย! นำไปวางใน LINE ได้เลยครับ');
  });
});

// ปุ่มบันทึกลง Google Sheet
document.getElementById('saveSheetBtn').addEventListener('click', async () => {
  if (currentBOQ.length === 0) return alert('ยังไม่มีรายการให้บันทึกครับ');
  const btn = document.getElementById('saveSheetBtn');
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
    btn.disabled = false;
    btn.textContent = 'บันทึกลง Google Sheet';
  }
});
