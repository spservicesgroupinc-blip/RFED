import assert from "node:assert/strict";
import test from "node:test";
import { mergeEstimateForSync } from "../data";

const now = 1_700_000_000_000;

const baseInc = (overrides: Record<string, any> = {}) => ({
  id: "est-1",
  customerId: "cust-1",
  date: "2026-01-01",
  status: "Draft",
  executionStatus: "Not Started",
  totalValue: 1000,
  ...overrides,
});

const basePrev = (overrides: Record<string, any> = {}) => ({
  _id: "estdoc-1",
  clientId: "est-1",
  record: {
    id: "est-1",
    customerId: "cust-1",
    date: "2026-01-01",
    status: "Draft",
    executionStatus: "Not Started",
    totalValue: 1000,
    actuals: { openCellSets: 1 },
    financials: { revenue: 1000 },
    pdfLink: "https://example.com/old.pdf",
    workOrderSheetUrl: "convex-wo:est-1",
    assignedMemberIds: ["mem-alice"],
    inventoryProcessed: false,
  },
  assignedMemberIds: ["mem-alice"],
  ...overrides,
});

test("mergeEstimateForSync does not revert a Completed job and preserves actuals/inventoryProcessed", () => {
  const merged = mergeEstimateForSync(
    { ...baseInc(), executionStatus: "Not Started", inventoryProcessed: false },
    basePrev({
      record: { ...basePrev().record, executionStatus: "Completed", actuals: { openCellSets: 2 }, inventoryProcessed: true },
    }),
    now
  );
  assert.equal(merged.executionStatus, "Completed");
  assert.equal(merged.inventoryProcessed, true);
  assert.equal(merged.record.actuals.openCellSets, 2);
});

test("mergeEstimateForSync does not revert an In Progress job to Not Started", () => {
  const merged = mergeEstimateForSync(
    { ...baseInc(), executionStatus: "Not Started" },
    basePrev({ record: { ...basePrev().record, executionStatus: "In Progress" } }),
    now
  );
  assert.equal(merged.executionStatus, "In Progress");
});

test("mergeEstimateForSync does not revert a Paid status and preserves financials", () => {
  const merged = mergeEstimateForSync(
    { ...baseInc(), status: "Draft" },
    basePrev({ record: { ...basePrev().record, status: "Paid", financials: { revenue: 5000 } } }),
    now
  );
  assert.equal(merged.status, "Paid");
  assert.equal(merged.record.financials.revenue, 5000);
});

test("mergeEstimateForSync preserves pdfLink and workOrderSheetUrl when incoming omits them", () => {
  const merged = mergeEstimateForSync(
    { ...baseInc(), pdfLink: undefined, workOrderSheetUrl: undefined },
    basePrev(),
    now
  );
  assert.equal(merged.pdfLink, "https://example.com/old.pdf");
  assert.equal(merged.workOrderSheetUrl, "convex-wo:est-1");
});

test("mergeEstimateForSync preserves assignedMemberIds when incoming omits them", () => {
  const merged = mergeEstimateForSync(baseInc(), basePrev(), now);
  assert.deepEqual(merged.assignedMemberIds, ["mem-alice"]);
});

test("mergeEstimateForSync lets incoming values win for a normal Draft merge and rounds totalValue", () => {
  const merged = mergeEstimateForSync(
    {
      ...baseInc(),
      status: "Work Order",
      executionStatus: "In Progress",
      totalValue: 10.125,
    },
    basePrev(),
    now
  );
  assert.equal(merged.status, "Work Order");
  assert.equal(merged.executionStatus, "In Progress");
  assert.equal(merged.totalValue, 10.13);
});

test("mergeEstimateForSync falls back invalid status/executionStatus to defaults", () => {
  const merged = mergeEstimateForSync(
    { ...baseInc(), status: "Nope", executionStatus: "Maybe" },
    basePrev(),
    now
  );
  assert.equal(merged.status, "Draft");
  assert.equal(merged.executionStatus, "Not Started");
});

test("mergeEstimateForSync uses incoming values for a new estimate with no previous doc", () => {
  const merged = mergeEstimateForSync(baseInc(), undefined, now);
  assert.equal(merged.customerId, "cust-1");
  assert.equal(merged.executionStatus, "Not Started");
  assert.equal(merged.status, "Draft");
  assert.equal(merged.record.customerId, "cust-1");
  assert.equal(merged.updatedAt, now);
});

test("mergeEstimateForSync normalizes assignedMemberIds to strings", () => {
  const merged = mergeEstimateForSync(
    { ...baseInc(), assignedMemberIds: [7, 8] },
    basePrev(),
    now
  );
  assert.deepEqual(merged.assignedMemberIds, ["7", "8"]);
});
