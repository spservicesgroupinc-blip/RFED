import { ConvexError } from "convex/values";
import type { GenericMutationCtx, GenericQueryCtx } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";

export interface VerifiedWorkosIdentity {
  workosUserId: string;
  email: string;
  emailLower: string;
  emailVerified: boolean;
  displayName: string;
}

export interface VerifiedMemberContext {
  identity: VerifiedWorkosIdentity;
  memberId: Id<"companyMembers">;
  companyId: Id<"companies">;
  role: "admin" | "crew";
  displayName: string;
  email: string;
}

/**
 * Verifies the caller via Convex's native WorkOS AuthKit JWT validation
 * (`ctx.auth.getUserIdentity()`) and resolves authoritative email/verification
 * metadata from `workosUsers` (synced strictly from api.workos.com responses).
 */
export async function requireVerifiedIdentity(
  ctx: GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>
): Promise<VerifiedWorkosIdentity> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || !identity.subject) {
    throw new ConvexError("Unauthorized: Please sign in with WorkOS.");
  }

  const workosUserId = String(identity.subject);
  const profile = await ctx.db
    .query("workosUsers")
    .withIndex("by_workos_user_id", (q) => q.eq("workosUserId", workosUserId))
    .unique();

  const email = (profile?.email || identity.email || "").trim();
  const emailLower = email.toLowerCase();
  const emailVerified = Boolean(
    profile ? profile.emailVerified : identity.emailVerified
  );
  const displayName =
    (profile?.displayName || identity.name || email.split("@")[0] || "User").trim();

  return {
    workosUserId,
    email,
    emailLower,
    emailVerified,
    displayName,
  };
}

/**
 * Enforces active company membership and optional role (`admin` vs `crew`).
 * Also supports safe migration for legacy company owners whose `companies.workosUserId`
 * matches `identity.workosUserId` directly.
 */
export async function requireMember(
  ctx: GenericQueryCtx<DataModel> | GenericMutationCtx<DataModel>,
  requiredRole?: "admin" | "crew"
): Promise<VerifiedMemberContext> {
  const identity = await requireVerifiedIdentity(ctx);

  const memberships = await ctx.db
    .query("companyMembers")
    .withIndex("by_workos_user_id", (q) =>
      q.eq("workosUserId", identity.workosUserId)
    )
    .collect();

  const activeMember = memberships.find((m) => m.status === "active");

  if (!activeMember) {
    if (memberships.some((m) => m.status === "revoked")) {
      throw new ConvexError(
        "Forbidden: Your workspace access has been revoked by an administrator."
      );
    }

    // Read-safe migration fallback: check if user directly owns an existing company by workosUserId
    const ownedCompany = await ctx.db
      .query("companies")
      .withIndex("by_workos_user_id", (q) =>
        q.eq("workosUserId", identity.workosUserId)
      )
      .unique();

    if (ownedCompany) {
      if (requiredRole && requiredRole !== "admin") {
        throw new ConvexError("Forbidden: Insufficient permissions for this action.");
      }
      return {
        identity,
        memberId: ("legacy_owner" as unknown) as Id<"companyMembers">,
        companyId: ownedCompany._id,
        role: "admin",
        displayName: identity.displayName,
        email: identity.email || ownedCompany.email || "",
      };
    }

    throw new ConvexError(
      "Workspace membership required. Please complete setup or accept an invitation."
    );
  }

  if (requiredRole && activeMember.role !== requiredRole) {
    throw new ConvexError("Forbidden: Administrator access required.");
  }

  return {
    identity,
    memberId: activeMember._id,
    companyId: activeMember.companyId,
    role: activeMember.role,
    displayName: activeMember.displayName || identity.displayName,
    email: activeMember.email || identity.email,
  };
}

/**
 * Determines whether a crew member is authorized to view or act on an estimate.
 * Only Work Orders are accessible, and if `assignedMemberIds` is non-empty,
 * the crew member must be explicitly assigned.
 */
export function canCrewAccessEstimate(
  estimate: any,
  member: Pick<VerifiedMemberContext, "memberId" | "identity">
): boolean {
  if (!estimate || estimate.status !== "Work Order") {
    return false;
  }
  const assigned = estimate.assignedMemberIds;
  if (Array.isArray(assigned) && assigned.length > 0) {
    return (
      assigned.includes(String(member.memberId)) ||
      assigned.includes(member.identity.workosUserId)
    );
  }
  return true;
}

/**
 * Strict allowlist sanitizer for Crew Work Orders.
 * Never spreads raw estimate records; explicitly picks ONLY field-operational fields
 * so prices, unit costs, labor rates, margins, quotes, and invoices can never leak.
 */
export function sanitizeEstimateForCrew(est: any): Record<string, any> {
  const safeInventory = (list: any) =>
    Array.isArray(list)
      ? list.map((item: any) => ({
          id: String(item?.id ?? ""),
          name: String(item?.name ?? ""),
          quantity: Number(item?.quantity) || 0,
          unit: String(item?.unit ?? "pcs"),
        }))
      : [];

  const safeEquipment = (list: any) =>
    Array.isArray(list)
      ? list.map((eq: any) => ({
          id: String(eq?.id ?? ""),
          name: String(eq?.name ?? ""),
          status: eq?.status || "Available",
          lastSeen: eq?.lastSeen
            ? {
                customerName: String(eq.lastSeen.customerName ?? ""),
                date: String(eq.lastSeen.date ?? ""),
                crewMember: String(eq.lastSeen.crewMember ?? ""),
                jobId: String(eq.lastSeen.jobId ?? ""),
              }
            : undefined,
        }))
      : [];

  const safeResults = est?.results
    ? {
        perimeter: Number(est.results.perimeter) || 0,
        slopeFactor: Number(est.results.slopeFactor) || 1,
        baseWallArea: Number(est.results.baseWallArea) || 0,
        gableArea: Number(est.results.gableArea) || 0,
        totalWallArea: Number(est.results.totalWallArea) || 0,
        baseRoofArea: Number(est.results.baseRoofArea) || 0,
        totalRoofArea: Number(est.results.totalRoofArea) || 0,
        wallBdFt: Number(est.results.wallBdFt) || 0,
        roofBdFt: Number(est.results.roofBdFt) || 0,
        totalOpenCellBdFt: Number(est.results.totalOpenCellBdFt) || 0,
        totalClosedCellBdFt: Number(est.results.totalClosedCellBdFt) || 0,
        openCellSets: Number(est.results.openCellSets) || 0,
        closedCellSets: Number(est.results.closedCellSets) || 0,
        openCellStrokes: Number(est.results.openCellStrokes) || 0,
        closedCellStrokes: Number(est.results.closedCellStrokes) || 0,
        openCellCost: 0,
        closedCellCost: 0,
        inventoryCost: 0,
        laborCost: 0,
        miscExpenses: 0,
        materialCost: 0,
        totalCost: 0,
      }
    : undefined;

  const safeWorkOrderLines = Array.isArray(est?.workOrderLines)
    ? est.workOrderLines.map((line: any) => ({
        id: String(line?.id ?? ""),
        item: String(line?.item ?? ""),
        description: String(line?.description ?? ""),
        qty: String(line?.qty ?? ""),
        amount: 0,
      }))
    : undefined;

  const safeActuals = est?.actuals
    ? {
        openCellSets: Number(est.actuals.openCellSets) || 0,
        closedCellSets: Number(est.actuals.closedCellSets) || 0,
        openCellStrokes: Number(est.actuals.openCellStrokes) || 0,
        closedCellStrokes: Number(est.actuals.closedCellStrokes) || 0,
        laborHours: Number(est.actuals.laborHours) || 0,
        inventory: safeInventory(est.actuals.inventory),
        notes: String(est.actuals.notes ?? ""),
        completedBy: est.actuals.completedBy
          ? String(est.actuals.completedBy)
          : undefined,
        completionDate: est.actuals.completionDate
          ? String(est.actuals.completionDate)
          : undefined,
        lastStartedAt: est.actuals.lastStartedAt
          ? String(est.actuals.lastStartedAt)
          : undefined,
      }
    : undefined;

  return {
    id: String(est?.id ?? ""),
    customerId: String(est?.customerId ?? ""),
    date: String(est?.date ?? ""),
    scheduledDate: est?.scheduledDate ? String(est.scheduledDate) : undefined,
    status: "Work Order" as const,
    executionStatus: est?.executionStatus || "Not Started",
    customer: {
      id: String(est?.customer?.id ?? ""),
      name: String(est?.customer?.name ?? ""),
      address: String(est?.customer?.address ?? ""),
      city: String(est?.customer?.city ?? ""),
      state: String(est?.customer?.state ?? ""),
      zip: String(est?.customer?.zip ?? ""),
      email: "",
      phone: String(est?.customer?.phone ?? ""),
      notes: String(est?.customer?.notes ?? ""),
      status: est?.customer?.status || "Active",
    },
    inputs: est?.inputs
      ? {
          mode: est.inputs.mode,
          length: Number(est.inputs.length) || 0,
          width: Number(est.inputs.width) || 0,
          wallHeight: Number(est.inputs.wallHeight) || 0,
          roofPitch: String(est.inputs.roofPitch ?? "4/12"),
          includeGables: Boolean(est.inputs.includeGables),
          isMetalSurface: Boolean(est.inputs.isMetalSurface),
          additionalAreas: Array.isArray(est.inputs.additionalAreas)
            ? est.inputs.additionalAreas
            : [],
        }
      : undefined,
    results: safeResults,
    materials: {
      openCellSets: Number(est?.materials?.openCellSets) || 0,
      closedCellSets: Number(est?.materials?.closedCellSets) || 0,
      inventory: safeInventory(est?.materials?.inventory),
      equipment: safeEquipment(est?.materials?.equipment),
    },
    wallSettings: est?.wallSettings
      ? {
          type: est.wallSettings.type,
          thickness: Number(est.wallSettings.thickness) || 0,
          wastePercentage: Number(est.wallSettings.wastePercentage) || 0,
        }
      : undefined,
    roofSettings: est?.roofSettings
      ? {
          type: est.roofSettings.type,
          thickness: Number(est.roofSettings.thickness) || 0,
          wastePercentage: Number(est.roofSettings.wastePercentage) || 0,
        }
      : undefined,
    expenses: {
      manHours: Number(est?.expenses?.manHours) || 0,
      tripCharge: 0,
      fuelSurcharge: 0,
      other: { description: "", amount: 0 },
    },
    notes: est?.notes ? String(est.notes) : undefined,
    workOrderLines: safeWorkOrderLines,
    actuals: safeActuals,
    workOrderSheetUrl: est?.workOrderSheetUrl
      ? String(est.workOrderSheetUrl)
      : undefined,
    inventoryProcessed: Boolean(est?.inventoryProcessed),
    lastModified: est?.lastModified ? String(est.lastModified) : undefined,
    assignedMemberIds: Array.isArray(est?.assignedMemberIds)
      ? est.assignedMemberIds.map(String)
      : undefined,
    totalValue: 0,
  };
}

export function sanitizeCompanyProfileForCrew(company: Doc<"companies">) {
  return {
    companyName:
      String(company.companyProfile?.companyName || company.companyName || ""),
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    zip: "",
    phone: String(company.companyProfile?.phone || ""),
    email: "",
    website: "",
    logoUrl: String(company.companyProfile?.logoUrl || ""),
    crewAccessPin: "",
  };
}

/**
 * Guard against unverified or conflicting email-based account linking.
 */
export function canLinkLegacyCompanyByEmail(params: {
  companyWorkosUserId?: string;
  companyEmailLower?: string;
  incomingWorkosUserId: string;
  incomingEmailLower: string;
  incomingEmailVerified: boolean;
}): { allowed: boolean; reason?: string } {
  if (!params.incomingEmailVerified) {
    return { allowed: false, reason: "Email is not verified by WorkOS." };
  }
  if (
    params.companyWorkosUserId &&
    params.companyWorkosUserId !== params.incomingWorkosUserId
  ) {
    return {
      allowed: false,
      reason: "Company is already linked to a different WorkOS identity.",
    };
  }
  if (
    !params.companyEmailLower ||
    params.companyEmailLower !== params.incomingEmailLower
  ) {
    return { allowed: false, reason: "Email address does not match." };
  }
  return { allowed: true };
}
