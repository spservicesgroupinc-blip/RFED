import assert from "node:assert/strict";
import test from "node:test";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { computeJobFinancials } from "../convex/lib/helpers";

const sale = { kind: "confirm", id: "job" } as const;
const cancel = { kind: "delete", id: "job" } as const;
const item = { id: "line", warehouseItemId: "film", name: "Film", unit: "roll", quantity: 3, unitCost: 5 };
function order(sets = 2, status = "Work Order") {
  return { id: "job", status, assignedMemberIds: ["crew"], customer: { name: "Test" },
    materials: { openCellSets: sets, closedCellSets: 0, inventory: [item] } };
}
async function setup() {
  const t = convexTest(schema, {
    "./_generated/api.js": () => import("../convex/_generated/api"),
    "./data.ts": () => import("../convex/data"),
  });
  const workspaceId = await t.run(async ctx => {
    const companyId = await ctx.db.insert("companies", {
      companyName: "Fixture", username: "test", usernameLower: "test", createdAt: 1, updatedAt: 1,
      costs: {}, companyProfile: {}, yields: {},
      warehouseCounts: { openCellSets: 10, closedCellSets: 5 },
      lifetimeUsage: { openCell: 0, closedCell: 0 },
    });
    for (const role of ["admin", "crew"] as const) {
      const email = role + "@example.test";
      const user = { email, emailLower: email, workosUserId: role, displayName: role };
      await ctx.db.insert("workosUsers", { ...user, emailVerified: true, updatedAt: 1 });
      await ctx.db.insert("companyMembers", { ...user, companyId, role, status: "active", joinedAt: 1 });
    }
    await ctx.db.insert("warehouseItems", {
      companyId, clientId: "film", name: "Film", quantity: 10, unit: "roll", unitCost: 5, updatedAt: 1,
    });
    return companyId;
  });
  const admin = t.withIdentity({ subject: "admin" });
  const crew = t.withIdentity({ subject: "crew" });
  const read = async () => {
    const state = await admin.query(api.data.syncDown, {});
    if (!("workspaceId" in state)) throw new Error("Expected admin workspace");
    return state;
  };
  const save = async (job: ReturnType<typeof order> | null, orderChange?: typeof sale | typeof cancel) => {
    const { warehouse, syncRevision } = await read();
    return admin.mutation(api.data.syncUp, {
      workspaceId, expectedRevision: syncRevision, inventoryProtocol: 2,
      orderChange, state: { savedEstimates: job ? [job] : [], warehouse },
    });
  };
  const finish = (sets: number, expectedCompletionVersion = 0, rolls = 1) =>
    crew.mutation(api.data.completeJob, {
      estimateId: "job", expectedCompletionVersion,
      actuals: { openCellSets: sets, closedCellSets: 0, laborHours: 2, notes: "",
        openCellStrokes: 100, closedCellStrokes: 0, inventory: [{ id: "line", quantity: rolls }] },
    });
  const start = () => crew.mutation(api.data.startJob, { estimateId: "job" });
  return { t, read, save, finish, start, crew, admin, workspaceId };
}

test("10 sets: drafts leave 10, sale leaves 8, schedule and edits leave 8, actual 1.5 leaves 8.5", async () => {
  const { read, save, finish, start, crew } = await setup();
  await save(order(2, "Draft"));
  assert.equal((await read()).warehouse.openCellSets, 10);
  await save(order(), sale);
  assert.equal((await read()).warehouse.openCellSets, 8);
  await save({ ...order(), ...{ scheduledDate: "2026-12-24" } }, sale);
  await save(order(4));
  await start();
  const sold = await read();
  assert.equal(sold.warehouse.openCellSets, 8);
  assert.equal(sold.warehouse.items[0].quantity, 7);
  assert.equal(sold.savedEstimates[0].materialCommitment.openCellSets, 2);
  await finish(1.5);
  await finish(1.5);
  await assert.rejects(start(), /unfinished/);
  const done = await read();
  assert.equal(done.warehouse.openCellSets, 8.5);
  assert.equal(done.warehouse.items[0].quantity, 9);
  assert.equal(done.lifetimeUsage.openCell, 1.5);
  assert.equal(done.materialLogs.length, 2);
  assert.equal(done.savedEstimates[0].actuals.inventory[0].unitCost, 5);
  const field = (await crew.query(api.data.syncDown, {})).savedEstimates[0];
  assert.equal(field.completionVersion, 1);
  assert.equal(field.materialCommitment, undefined);
  assert.equal(field.actuals.inventory[0].unitCost, undefined);
});

test("overrun, stale submission, correction to zero, repeated correction and usage ledger", async () => {
  const { read, save, finish } = await setup();
  await save(order(), sale);
  await finish(2.25);
  assert.equal((await read()).warehouse.openCellSets, 7.75);
  await assert.rejects(finish(1.5), /Another worker/);
  await finish(0, 1, 0);
  await finish(0, 1, 0);
  const done = await read();
  assert.equal(done.warehouse.openCellSets, 10);
  assert.equal(done.warehouse.items[0].quantity, 10);
  assert.equal(done.lifetimeUsage.openCell, 0);
  assert.equal(done.materialLogs.reduce((n, row) => n + row.quantity, 0), 0);
  assert.equal(computeJobFinancials({ ...done.savedEstimates[0], results: { inventoryCost: 15 } }, {}).inventoryCost, 0);
});

test("cancellation returns the original commitment once, deletion after completion never refunds", async () => {
  const { read, save, finish } = await setup();
  await save(order(), sale);
  await save(order(4), sale);
  await save(null, cancel);
  assert.equal((await read()).warehouse.openCellSets, 10);
  await assert.rejects(save(null, cancel));
  await save(order(), sale);
  await finish(1.5);
  await save(null, cancel);
  assert.equal((await read()).warehouse.openCellSets, 8.5);
});

test("invalid usage, stale snapshots and unconfirmed sales leave stock intact", async () => {
  const { admin, workspaceId, read, save, finish, start } = await setup();
  await assert.rejects(save(order()), /Confirm a draft/);
  const before = await read();
  await save(order(), sale);
  await start();
  await assert.rejects(save(null, cancel), /Complete the job/);
  await assert.rejects(finish(-1), /non-negative/);
  await assert.rejects(admin.mutation(api.data.syncUp, {
    workspaceId, inventoryProtocol: 2, expectedRevision: before.syncRevision, state: before,
  }), /Sync blocked/);
  assert.equal((await read()).warehouse.openCellSets, 8);
});

test("legacy sale has already deducted stock and freezes its saved plan on first edit", async () => {
  const { t, workspaceId, save, read, finish } = await setup();
  await t.run(async ctx => {
    await ctx.db.patch(workspaceId, { warehouseCounts: { openCellSets: 8, closedCellSets: 5 } });
    await ctx.db.insert("estimates", { companyId: workspaceId, clientId: "job", customerId: "c",
      date: "2026-01-01", status: "Work Order", executionStatus: "Not Started",
      totalValue: 0, record: order(), updatedAt: 1 });
  });
  await save(order(3), sale);
  await finish(1.5);
  assert.equal((await read()).warehouse.openCellSets, 8.5);
});

test("warehouse items: duplicate lines, zero used, extras, corrections, and cost privacy", async () => {
  const { t, workspaceId, save, read, crew } = await setup();
  await t.run(ctx => ctx.db.insert("warehouseItems", {
    companyId: workspaceId, clientId: "tape", name: "Tape", quantity: 12, unit: "roll", unitCost: 8, updatedAt: 1,
  }));
  const job = order();
  job.materials.inventory.push({ ...item, id: "another", quantity: 2 });
  const counts = async () => {
    const state = await read();
    return Object.fromEntries(state.warehouse.items.map(row => [row.id, row.quantity]));
  };
  await save(job, sale);
  await save(job, sale);
  assert.deepEqual(await counts(), { film: 5, tape: 12 });
  const field = await crew.query(api.data.syncDown, {});
  if (!("supplyOptions" in field)) throw new Error("Expected supply picker");
  assert.deepEqual(field.supplyOptions.find(row => row.id === "tape"), { id: "tape", name: "Tape", unit: "roll" });
  const report = (version: number, tape: number, extra = "extra:tape") =>
    crew.mutation(api.data.completeJob, {
      estimateId: "job", expectedCompletionVersion: version,
      actuals: { openCellSets: 1.5, closedCellSets: 0, openCellStrokes: 0, closedCellStrokes: 0,
        notes: "", laborHours: 1, inventory: [
          { id: "line", quantity: 0 }, { id: "another", quantity: 1.5 }, { id: extra, quantity: tape },
        ] },
    });
  await assert.rejects(report(0, 1, "extra:unknown"));
  await assert.rejects(report(0, 1, "extra:film"));
  await report(0, 4);
  await report(0, 4);
  assert.deepEqual(await counts(), { film: 8.5, tape: 8 });
  await report(1, 2);
  assert.deepEqual(await counts(), { film: 8.5, tape: 10 });
  const state = await read();
  assert.equal(computeJobFinancials(state.savedEstimates[0], {}).inventoryCost, 23.5);
  assert.equal(state.materialLogs.filter(row => row.materialName === "Tape").reduce((n, row) => n + row.quantity, 0), 2);
});

test("editing a sold job to remove a material gives it back only on completion", async () => {
  const { save, read, crew } = await setup();
  await save(order(), sale);
  const revised = order();
  revised.materials.inventory = [];
  await save(revised, sale);
  assert.equal((await read()).warehouse.items[0].quantity, 7);
  await crew.mutation(api.data.completeJob, {
    estimateId: "job", expectedCompletionVersion: 0,
    actuals: { openCellSets: 0, closedCellSets: 1.25, openCellStrokes: 0, closedCellStrokes: 0,
      notes: "", laborHours: 1, inventory: [] },
  });
  const state = await read();
  assert.equal(state.warehouse.items[0].quantity, 10);
  assert.equal(state.warehouse.closedCellSets, 3.75);
  assert.equal(state.warehouse.openCellSets, 10);
});

test("early billing leaves the assigned work available for reconciliation without exposing prices", async () => {
  const { admin, crew, read, save, start, finish, t } = await setup();
  await save(order(), sale);
  await save(order(2, "Invoiced"));
  await admin.mutation(api.data.markJobPaid, { estimateId: "job" });
  const field = (await crew.query(api.data.syncDown, {})).savedEstimates[0];
  assert.equal(field.status, "Work Order");
  assert.equal(field.financials, undefined);
  assert.equal(field.totalValue, 0);
  await start();
  await finish(1.5);
  const done = await read();
  assert.equal(done.savedEstimates[0].status, "Paid");
  assert.equal(done.warehouse.openCellSets, 8.5);
  assert.equal(done.savedEstimates[0].financials.inventoryCost, 5);
  assert.equal((await t.run(ctx => ctx.db.query("pnlRecords").unique()))?.inventoryCost, 5);
  assert.equal((await crew.query(api.data.syncDown, {})).savedEstimates.length, 0);
});

test("a retried time submission only records one shift", async () => {
  const { save, crew, t } = await setup();
  await save(order(), sale);
  const shift = { workOrderRef: "convex-wo:job", startTime: "2026-12-17T10:00:00Z", endTime: "2026-12-17T11:00:00Z" };
  await crew.mutation(api.data.logCrewTime, shift);
  await crew.mutation(api.data.logCrewTime, shift);
  assert.equal((await t.run(ctx => ctx.db.query("crewTimeLogs").unique()))?.durationHours, 1);
});
