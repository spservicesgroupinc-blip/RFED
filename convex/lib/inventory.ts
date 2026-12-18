import { ConvexError } from "convex/values";
import { round2 } from "./helpers";

type StockItem = { id: string; name: string; unit: string; quantity: number; unitCost?: number };
type Line = StockItem & { warehouseItemId?: string };
type Usage = { openCellSets: number; closedCellSets: number; inventory: Line[] };
type Warehouse = Omit<Usage, "inventory"> & { items: StockItem[] };

export function quantity(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 ||
      !Number.isSafeInteger(Math.round(value * 100))) {
    throw new ConvexError("Enter a valid, non-negative material quantity.");
  }
  return round2(value);
}

// Older estimates saved a generated line ID, not the warehouse ID. Resolve a
// unique name only for those rows. Never guess between duplicate stock items.
export function captureUsage(materials: Usage, stock: StockItem[], legacy = false): Usage {
  if (!materials) throw new ConvexError("This job has no material estimate.");
  const ids = new Set<string>();
  const inventory = (materials.inventory ?? []).map(line => {
    if (!line.id || ids.has(line.id)) throw new ConvexError("Invalid or duplicate material line.");
    ids.add(line.id);
    const matches = line.warehouseItemId
      ? stock.filter(item => item.id === line.warehouseItemId)
      : stock.filter(item => item.name === line.name && item.name.trim());
    if (matches.length > 1 || (line.warehouseItemId && !matches.length)) {
      throw new ConvexError("Check the warehouse selection for " + line.name + ".");
    }
    const item = matches[0];
    if (item && item.unit !== line.unit) throw new ConvexError("Check the unit for " + item.name + ".");
    return {
      id: line.id, name: line.name, unit: line.unit, quantity: quantity(line.quantity),
      warehouseItemId: item?.id, unitCost: line.unitCost ?? item?.unitCost ?? 0,
    };
  });
  // The original sale used find(name), so only the first matching row was deducted.
  if (legacy) {
    const seen = new Set<string>();
    for (const line of inventory) {
      if (!line.warehouseItemId) continue;
      if (seen.has(line.warehouseItemId)) line.quantity = 0;
      seen.add(line.warehouseItemId);
    }
  }
  return { openCellSets: quantity(materials.openCellSets), closedCellSets: quantity(materials.closedCellSets), inventory };
}

type ActualInput = Omit<Usage, "inventory"> & { inventory: Pick<Line, "id" | "quantity">[] };

export function getActualUsage(input: ActualInput, planned: Usage, stock: StockItem[]): Usage {
  // Crew submit quantities only. Recover identifiers, units and costs from the
  // company's record, never from a price-redacted or modified crew payload.
  const quantities = new Map(input.inventory.map(item => [item.id, quantity(item.quantity)]));
  if (quantities.size !== input.inventory.length ||
      planned.inventory.some(item => !quantities.has(item.id))) {
    throw new ConvexError("Materials changed. Refresh the job and check all quantities.");
  }
  const inventory = planned.inventory.map(item => {
    const used = quantities.get(item.id)!;
    quantities.delete(item.id);
    return { ...item, quantity: used };
  });
  for (const [id, used] of quantities) {
    const item = stock.find(row => id === "extra:" + row.id);
    if (!item || inventory.some(line => line.warehouseItemId === item.id)) {
      throw new ConvexError("Unknown or duplicate extra material. Refresh the work order.");
    }
    inventory.push({ id, warehouseItemId: item.id, name: item.name, unit: item.unit,
      quantity: used, unitCost: item.unitCost ?? 0 });
  }
  return {
    openCellSets: quantity(input.openCellSets),
    closedCellSets: quantity(input.closedCellSets),
    inventory,
  };
}

// Sale: zero -> commitment. Completion: commitment -> actual.
// Correction: last actual -> corrected actual. Cancellation: commitment -> zero.
export function adjustStock(warehouse: Warehouse, before?: Usage, after?: Usage): Warehouse {
  const changes = new Map<string, number>();
  for (const [usage, sign] of [[before, 1], [after, -1]] as const) {
    for (const line of usage?.inventory ?? []) {
      const id = line.warehouseItemId;
      if (!id) continue;
      changes.set(id, round2((changes.get(id) ?? 0) + sign * line.quantity));
    }
  }
  const items = warehouse.items.map(item => {
    const delta = changes.get(item.id);
    changes.delete(item.id);
    return delta ? { ...item, quantity: round2(item.quantity + delta) } : item;
  });
  if ([...changes.values()].some(delta => delta !== 0)) {
    throw new ConvexError("A committed warehouse item is missing. Restore it before reconciling this job.");
  }
  return {
    ...warehouse, items,
    openCellSets: round2(warehouse.openCellSets + (before?.openCellSets ?? 0) - (after?.openCellSets ?? 0)),
    closedCellSets: round2(warehouse.closedCellSets + (before?.closedCellSets ?? 0) - (after?.closedCellSets ?? 0)),
  };
}

export function completionVersion(job: any): number {
  return job.completionVersion ?? (job.inventoryProcessed || job.executionStatus === "Completed" ? 1 : 0);
}

// Early billing must not strand committed stock. Only a server-recorded sale
// can still have field work pending after billing, never a standalone invoice.
export function hasFieldWork(record: any): boolean {
  return record?.status === "Work Order" || Boolean(record?.materialCommitment &&
    (record.status === "Invoiced" || record.status === "Paid") && !completionVersion(record));
}

export function requireOpenJob(record: any) {
  if (!hasFieldWork(record) || completionVersion(record) > 0) {
    throw new ConvexError("Only an unfinished work order can be started.");
  }
}
