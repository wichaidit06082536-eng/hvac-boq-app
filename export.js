async function output(action) {
  const r = result,
    project = p;
  if (!r.items.length || (!r.valid && ["excel", "quote"].includes(action)))
    return;
  const text = [
    project.name || project.number,
    ...r.items.map((a) => a.name + " × " + a.qty + " " + a.unit),
    r.valid ? "ยอดเสนอขาย " + fmt(r.total) + " บาท" : "ยังไม่สรุปราคา",
  ].join("\n");
  if (action === "line") {
    try {
      await navigator.clipboard.writeText(text);
      toast("คัดลอกแล้ว • วางใน LINE ได้เลย");
    } catch {
      popup(
        "คัดลอกข้อความ",
        '<textarea class="wide" rows="10">' + esc(text) + "</textarea>",
        () => {},
      );
    }
    return;
  }
  if (action === "excel") {
    try {
      if (!window.ExcelJS)
        await new Promise((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "vendor/exceljs.min.js";
          s.onload = resolve;
          s.onerror = reject;
          document.head.append(s);
        });
      const wb = new ExcelJS.Workbook(),
        ws = wb.addWorksheet("BOQ");
      ws.addRow(["ต้นทุนภายใน", project.name, project.number]);
      ws.addRow([
        "วัสดุ",
        "หน่วย",
        "จำนวน",
        "วัสดุ/หน่วย",
        "แรง/หน่วย",
        "วัสดุรวม",
        "แรงรวม",
        "รวม",
      ]);
      const calc = (formula, result) => ({ formula, result });
      r.items.forEach((a, j) => {
        const i = j + 3,
          m = rounded(a.qty * a.matPrice),
          l = rounded(a.qty * a.labPrice);
        ws.addRow([
          a.name,
          a.unit,
          a.qty,
          a.matPrice,
          a.labPrice,
          calc("ROUND(C" + i + "*D" + i + ",2)", m),
          calc("ROUND(C" + i + "*E" + i + ",2)", l),
          calc("F" + i + "+G" + i, m + l),
        ]);
      });
      const n = ws.rowCount;
      const line = (name, value, formula, total) =>
        ws.addRow([
          name,
          null,
          null,
          null,
          null,
          null,
          value,
          calc("ROUND(" + formula + ",2)", total),
        ]);
      line(
        "ต้นทุนรวมเดินทางและอื่น ๆ",
        project.travel + project.other,
        "SUM(H3:H" + n + ")+G" + (n + 1),
        r.cost,
      );
      line(
        "Overhead %",
        project.overhead,
        "H" + (n + 1) + "*G" + (n + 2) + "/100",
        r.overhead,
      );
      line(
        project.mode + " %",
        project.profit,
        "SUM(H" +
          (n + 1) +
          ":H" +
          (n + 2) +
          ")*G" +
          (n + 3) +
          (project.mode === "Margin" ? "/(100-G" + (n + 3) + ")" : "/100"),
        r.profit,
      );
      line(
        "VAT %",
        project.vat ? 7 : 0,
        "SUM(H" + (n + 1) + ":H" + (n + 3) + ")*G" + (n + 4) + "/100",
        r.vat,
      );
      line("ราคาสุทธิ", null, "SUM(H" + (n + 1) + ":H" + (n + 4) + ")", r.total);
      ws.columns.forEach((c, i) => {
        c.width = i ? 19 : 48;
        if (i >= 3) c.numFmt = "#,##0.00";
      });
      for (const i of [1, 2, n + 5])
        ws.getRow(i).font = { bold: true, color: { argb: "FF00796C" } };
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()]));
      a.download = "BOQ-internal.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      toast("สร้างไฟล์ Excel ไม่สำเร็จ");
    }
    return;
  }
  const quote = action === "quote";
  $("paper").innerHTML =
    (db.logo ? '<img width="90" src="' + esc(db.logo) + '">' : "") +
    "<h2>" +
    esc(db.company) +
    "</h2><h1>" +
    (quote ? "ใบเสนอราคา" : "ใบสั่งซื้อวัสดุ") +
    "</h1>" +
    [
      project.number,
      project.date,
      project.name,
      quote ? project.client : "",
      project.location,
    ]
      .map(esc)
      .join(" ") +
    "<table><thead><tr><th>รายการ</th><th>จำนวน</th><th>หน่วย</th></tr></thead><tbody>" +
    r.items
      .map(
        (a) =>
          "<tr><td>" +
          esc(a.name) +
          "</td><td>" +
          esc(a.qty) +
          "</td><td>" +
          esc(a.unit) +
          "</td></tr>",
      )
      .join("") +
    "</tbody></table>" +
    (quote
      ? "<p>ราคาก่อนภาษี " +
        fmt(r.net) +
        " บาท • VAT " +
        fmt(r.vat) +
        " บาท</p><h2>ราคาสุทธิ " +
        fmt(r.total) +
        " บาท</h2>" +
        esc(db.terms)
      : "") +
    "<p>ผู้จัดทำ " +
    esc(project.estimator) +
    "</p><br>ลงชื่อ _____________________    ผู้อนุมัติ _____________________";
  await Promise.all(
    [...$("paper").querySelectorAll("img")].map((a) =>
      a.decode().catch(() => {}),
    ),
  );
  window.print();
}
window.onafterprint = () => $("paper").replaceChildren();
