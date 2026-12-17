import { ConvexError } from "convex/values";
import type { GenericMutationCtx, GenericQueryCtx } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

export function round2(num: unknown): number {
  const n = Number(num);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function cleanPin(val: unknown): string {
  return String(val ?? "").replace(/^'/, "").trim();
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export interface VerifiedSession {
  sessionId: Id<"sessions">;
  companyId: Id<"companies">;
  username: string;
  role: "admin" | "crew";
}

export async function requireSession(
  ctx: GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>,
  token: string,
  requiredRole?: "admin" | "crew"
): Promise<VerifiedSession> {
  const rawToken = String(token || "").trim();
  if (!rawToken) {
    throw new ConvexError("Unauthorized: Missing session token.");
  }

  const tokenHash = await sha256Hex(rawToken);
  const session = await ctx.db
    .query("sessions")
    .withIndex("by_token_hash", (q) => q.eq("tokenHash", tokenHash))
    .unique();

  if (!session) {
    throw new ConvexError("Unauthorized: Invalid session. Please log in again.");
  }

  if (Date.now() > session.expiresAt) {
    throw new ConvexError("Unauthorized: Session expired. Please log in again.");
  }

  if (requiredRole && session.role !== requiredRole) {
    throw new ConvexError("Forbidden: Insufficient permissions for this action.");
  }

  return {
    sessionId: session._id,
    companyId: session.companyId,
    username: session.username,
    role: session.role,
  };
}

export interface ComputedFinancials {
  revenue: number;
  totalCOGS: number;
  chemicalCost: number;
  laborCost: number;
  inventoryCost: number;
  miscCost: number;
  netProfit: number;
  margin: number;
}

export function computeJobFinancials(
  est: any,
  companyCosts: { openCell?: number; closedCell?: number; laborRate?: number }
): ComputedFinancials {
  const revenue = round2(est?.totalValue);

  const ocSets =
    est?.actuals?.openCellSets !== undefined
      ? Number(est.actuals.openCellSets) || 0
      : Number(est?.results?.openCellSets) || 0;
  const ccSets =
    est?.actuals?.closedCellSets !== undefined
      ? Number(est.actuals.closedCellSets) || 0
      : Number(est?.results?.closedCellSets) || 0;

  let chemicalCost = round2(
    ocSets * (Number(companyCosts?.openCell) || 0) +
      ccSets * (Number(companyCosts?.closedCell) || 0)
  );

  if (
    !est?.actuals &&
    est?.results &&
    (Number(est.results.openCellCost) || Number(est.results.closedCellCost))
  ) {
    chemicalCost = round2(
      (Number(est.results.openCellCost) || 0) +
        (Number(est.results.closedCellCost) || 0)
    );
  }

  const invItems = Array.isArray(est?.actuals?.inventory)
    ? est.actuals.inventory
    : Array.isArray(est?.materials?.inventory)
      ? est.materials.inventory
      : [];

  let inventoryCost = 0;
  for (const item of invItems) {
    inventoryCost += (Number(item?.quantity) || 0) * (Number(item?.unitCost) || 0);
  }
  inventoryCost = round2(inventoryCost || est?.results?.inventoryCost || 0);

  const laborHours =
    est?.actuals?.laborHours !== undefined
      ? Number(est.actuals.laborHours) || 0
      : Number(est?.expenses?.manHours) || 0;

  const laborRate =
    est?.expenses?.laborRate !== undefined && est?.expenses?.laborRate !== null
      ? Number(est.expenses.laborRate) || 0
      : Number(companyCosts?.laborRate) || 0;

  const laborCost = round2(laborHours * laborRate);

  const miscCost = round2(
    (Number(est?.expenses?.tripCharge) || 0) +
      (Number(est?.expenses?.fuelSurcharge) || 0) +
      (Number(est?.expenses?.other?.amount) || 0)
  );

  const totalCOGS = round2(chemicalCost + inventoryCost + laborCost + miscCost);
  const netProfit = round2(revenue - totalCOGS);
  const margin = revenue > 0 ? round2((netProfit / revenue) * 10000) / 10000 : 0;

  return {
    revenue,
    totalCOGS,
    chemicalCost,
    laborCost,
    inventoryCost,
    miscCost,
    netProfit,
    margin,
  };
}
