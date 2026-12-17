import assert from "node:assert/strict";
import test from "node:test";
import { cleanPin, computeJobFinancials, round2, sha256Hex } from "./helpers";

test("round2 rounds finite values to two decimals and guards invalid inputs", () => {
  assert.equal(round2(10.125), 10.13);
  assert.equal(round2("42.556"), 42.56);
  assert.equal(round2(Number.NaN), 0);
  assert.equal(round2(undefined), 0);
});

test("cleanPin strips leading spreadsheet apostrophes and whitespace", () => {
  assert.equal(cleanPin("'4821 "), "4821");
  assert.equal(cleanPin(" 0099"), "0099");
});

test("sha256Hex produces deterministic 64-char hex digest", async () => {
  const hash = await sha256Hex("rfe-test-token");
  assert.equal(hash.length, 64);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, await sha256Hex("rfe-test-token"));
});

test("computeJobFinancials calculates revenue, COGS, net profit, and margin from actuals", () => {
  const est = {
    totalValue: 10000,
    actuals: {
      openCellSets: 1.5,
      closedCellSets: 1,
      laborHours: 10,
      inventory: [{ name: "Poly Film", quantity: 4, unitCost: 25 }],
    },
    expenses: {
      laborRate: 90,
      tripCharge: 150,
      fuelSurcharge: 50,
      other: { description: "Lift", amount: 200 },
    },
  };

  const result = computeJobFinancials(est, {
    openCell: 2000,
    closedCell: 2600,
    laborRate: 85,
  });

  // Chemical: 1.5*2000 + 1*2600 = 5600
  // Inventory: 4*25 = 100
  // Labor: 10*90 = 900
  // Misc: 150 + 50 + 200 = 400
  // Total COGS: 7000 -> Net Profit: 3000 -> Margin: 0.3
  assert.equal(result.revenue, 10000);
  assert.equal(result.chemicalCost, 5600);
  assert.equal(result.inventoryCost, 100);
  assert.equal(result.laborCost, 900);
  assert.equal(result.miscCost, 400);
  assert.equal(result.totalCOGS, 7000);
  assert.equal(result.netProfit, 3000);
  assert.equal(result.margin, 0.3);
});
