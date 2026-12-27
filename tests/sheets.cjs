// In-memory adapter for testing the actual Apps Script handlers without Google credentials.
const vm = require("node:vm"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const tabs = {},
  props = {};
class Tab {
  data = [];
  getLastColumn() {
    return this.data[0]?.length || 0;
  }
  getLastRow() {
    return this.data.length;
  }
  getDataRange() {
    return this.getRange(1, 1, this.getLastRow(), this.getLastColumn());
  }
  setFrozenRows() {}
  getRange(y, x, h = 1, w = 1) {
    const getValues = () =>
      Array.from({ length: h }, (_, i) =>
        Array.from(
          { length: w },
          (_, j) => this.data[y + i - 1]?.[x + j - 1] ?? "",
        ),
      );
    return {
      getValues,
      getValue: () => getValues()[0][0],
      setBackground() {
        return this;
      },
      setFontColor() {},
      setValues: (rows) => {
        assert.equal(rows.length, h);
        rows.forEach((row, i) => {
          assert.equal(row.length, w);
          row.forEach((a, j) => {
            (this.data[y + i - 1] ??= [])[x + j - 1] = a;
          });
        });
      },
    };
  }
}
const ss = {
  getId: () => "test",
  getSheetByName: (k) => tabs[k],
  insertSheet: (k) => (tabs[k] = new Tab()),
};
const ctx = {
  SpreadsheetApp: {
    getActiveSpreadsheet: () => ss,
    openById: () => ss,
    flush() {},
  },
  ContentService: {
    MimeType: {},
    createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }),
  },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => props[k],
      setProperty: (k, v) => (props[k] = v),
    }),
  },
  LockService: {
    getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
  },
  Utilities: { getUuid: () => "fixture-key-1234" },
};
const src = fs.readFileSync("Code.gs", "utf8");
vm.runInNewContext(src, ctx);
ctx.setupDatabase();
assert.equal(Object.keys(tabs).length, 7);
tabs.SavedBOQ.data[0].length = 6;
tabs.SavedBOQ.data.push(["date", "old", 1, 2, 3, "[]"]);
tabs.UnitPrices.data[1][4] = 451;
ctx.setupDatabase();
const post = (q) =>
  ctx.doPost({
    postData: { contents: JSON.stringify({ key: props.BOQ_KEY, ...q }) },
  });
assert.equal(ctx.doGet().data, undefined);
assert.equal(post({ action: "list", key: "" }).code, "AUTH");
assert.equal(post({ action: "prices" }).data[0].MaterialPrice, 451);
assert.equal(post({ action: "open", row: 2, requestId: "" }).data.legacy, "[]");
const { defaults, estimate } = require("../calc.js");
const project = {
  ...defaults,
  id: crypto.randomUUID(),
  client: "",
  number: "1",
  location: "",
  estimator: "",
  name: "=1+1",
  date: "",
  profit: 15,
  overhead: 10,
  travel: 100,
  vat: true,
  entries: [
    {
      kind: "ท่อ",
      system: "a",
      material: "Black Steel",
      size: "1",
      ins: "ไม่มี",
      unit: "ชิ้น",
      note: "",
      length: 10,
    },
  ],
  prices: {
    PIPE_1: { name: "pipe", unit: "piece", matPrice: 100, labPrice: 10 },
  },
};
const q = {
  action: "save",
  project,
  company: "",
  terms: "",
  total: estimate(project, project.prices).total,
  requestId: "rq_" + "a".repeat(64),
};
assert.equal(post({ ...q, total: 0 }).code, "INVALID");
assert.equal(post(q).data.duplicate, false);
assert.equal(post(q).data.duplicate, true);
assert.equal(tabs.SavedBOQ.data[2][1], "'=1+1");
for (const k of ["Projects", "Settings", "BOQItems", "ActivityLog"])
  assert.equal(tabs[k].data.length, 2);
assert.equal(post({ action: "list" }).data.length, 2);
assert.deepEqual(
  post({ action: "open", row: 3, requestId: q.requestId }).data.project,
  project,
);
const update = {
  action: "price",
  item: { code: "NEW", name: "new", unit: "m", matPrice: 1, labPrice: 0 },
};
assert.equal(post(update).data, true);
assert.equal(post(update).code, "CONFLICT");
assert.equal(tabs.PriceHistory.data.length, 2);
if (process.argv.includes("--serve")) {
  require("node:readline")
    .createInterface({ input: process.stdin })
    .on("line", (line) =>
      console.log(
        JSON.stringify(line === "GET" ? ctx.doGet() : post(JSON.parse(line))),
      ),
    );
} else
  console.log(
    "Sheets migration, access, pricing, validation, deduplication and retrieval passed",
  );
