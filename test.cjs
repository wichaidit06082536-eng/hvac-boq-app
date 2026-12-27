const { estimate, defaults } = require("./calc.js");
const assert = require("node:assert/strict");
const p = {
  ...defaults,
  entries: [
    {
      kind: "ท่อ",
      material: "Black Steel",
      size: "1",
      ins: "ตามชีต",
      length: 10,
      note: "",
    },
  ],
};
let r = estimate(p, {});
assert.deepEqual(
  r.items.map((a) => a.qty),
  [2, 7, 1, 2],
);
assert.equal(r.valid, false);
const book = Object.fromEntries(
  r.items.map(({ code }, i) => [
    code,
    { matPrice: i ? 0 : 50000, labPrice: i ? 0 : 15000 },
  ]),
);
Object.assign(p, {
  travel: 5000,
  other: 5000,
  overhead: 10,
  profit: 15,
  vat: true,
});
assert.equal(estimate(p, book).total, 189497);
p.mode = "Margin";
assert.equal(estimate(p, book).total, 193858.82);
p.profit = 100;
assert.equal(estimate(p, book).valid, false);
p.entries[0].ins = "ไม่มี";
assert.equal(estimate(p, book).items.length, 1);
