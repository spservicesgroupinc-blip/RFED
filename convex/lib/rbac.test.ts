import { canRetireLegacyPin } from "./rbac";
import assert from "node:assert/strict";
import test from "node:test";
import {
  canCrewAccessEstimate,
  canLinkLegacyCompanyByEmail,
  sanitizeEstimateForCrew,
} from "./rbac";

test("sanitizeEstimateForCrew strips all financial, pricing, and invoice fields while keeping field scope", () => {
  const richAdminEstimate = {
    id: "est_123",
    customerId: "cust_1",
    date: "2026-05-01",
    scheduledDate: "2026-05-05",
    status: "Work Order",
    executionStatus: "Not Started",
    totalValue: 18450.5,
    pricingMode: "sqft_pricing",
    sqFtRates: { wall: 2.85, roof: 3.15 },
    invoiceNumber: "INV-9991",
    invoiceDate: "2026-05-02",
    paymentTerms: "Net 15",
    customer: {
      id: "cust_1",
      name: "Riverview Barn",
      address: "120 County Rd",
      city: "Austin",
      state: "TX",
      zip: "78701",
      email: "private-owner@example.com",
      phone: "555-0199",
      notes: "Gate code 1234",
      status: "Active",
    },
    results: {
      perimeter: 140,
      slopeFactor: 1.05,
      baseWallArea: 1400,
      gableArea: 120,
      totalWallArea: 1520,
      baseRoofArea: 1200,
      totalRoofArea: 1260,
      wallBdFt: 3040,
      roofBdFt: 5040,
      totalOpenCellBdFt: 5040,
      totalClosedCellBdFt: 3040,
      openCellSets: 0.35,
      closedCellSets: 0.8,
      openCellStrokes: 2310,
      closedCellStrokes: 5280,
      openCellCost: 700,
      closedCellCost: 2080,
      inventoryCost: 340,
      laborCost: 1200,
      miscExpenses: 400,
      materialCost: 3120,
      totalCost: 18450.5,
    },
    materials: {
      openCellSets: 0.35,
      closedCellSets: 0.8,
      inventory: [
        { id: "inv_1", name: "Poly Roll", quantity: 4, unit: "rolls", unitCost: 85 },
      ],
      equipment: [{ id: "eq_1", name: "Graco E-30", status: "Available" }],
    },
    expenses: {
      manHours: 14,
      laborRate: 95,
      tripCharge: 250,
      fuelSurcharge: 150,
      other: { description: "Scissor lift", amount: 500 },
    },
    estimateLines: [{ id: "l1", item: "Quote", description: "Secret", qty: "1", amount: 18450.5 }],
    invoiceLines: [{ id: "i1", item: "Invoice", description: "Secret", qty: "1", amount: 18450.5 }],
    workOrderLines: [
      { id: "w1", item: "Wall Scope", description: "2 inch closed cell", qty: "1520 sqft", amount: 9500 },
    ],
    financials: {
      revenue: 18450.5,
      totalCOGS: 4720,
      chemicalCost: 2780,
      laborCost: 1200,
      inventoryCost: 340,
      miscCost: 400,
      netProfit: 13730.5,
      margin: 0.74,
    },
    actuals: {
      openCellSets: 0.4,
      closedCellSets: 0.8,
      laborHours: 12,
      inventory: [{ id: "inv_1", name: "Poly Roll", quantity: 4, unit: "rolls", unitCost: 85 }],
      notes: "Completed smoothly",
    },
  };

  const sanitized = sanitizeEstimateForCrew(richAdminEstimate);

  // Operational fields preserved
  assert.equal(sanitized.id, "est_123");
  assert.equal(sanitized.customer.name, "Riverview Barn");
  assert.equal(sanitized.customer.address, "120 County Rd");
  assert.equal(sanitized.results.totalWallArea, 1520);
  assert.equal(sanitized.results.openCellStrokes, 2310);
  assert.equal(sanitized.expenses.manHours, 14);
  assert.equal(sanitized.materials.inventory[0].name, "Poly Roll");
  assert.equal(sanitized.materials.inventory[0].quantity, 4);

  // Financial & private fields stripped / zeroed
  assert.equal(sanitized.totalValue, 0);
  assert.equal(sanitized.financials, undefined);
  assert.equal(sanitized.estimateLines, undefined);
  assert.equal(sanitized.invoiceLines, undefined);
  assert.equal(sanitized.sqFtRates, undefined);
  assert.equal(sanitized.pricingMode, undefined);
  assert.equal(sanitized.invoiceNumber, undefined);
  assert.equal(sanitized.customer.email, "");
  assert.equal("unitCost" in sanitized.materials.inventory[0], false);
  assert.equal("unitCost" in sanitized.actuals.inventory[0], false);
  assert.equal("laborRate" in sanitized.expenses, false);
  assert.equal(sanitized.expenses.tripCharge, 0);
  assert.equal(sanitized.expenses.fuelSurcharge, 0);
  assert.equal(sanitized.expenses.other.amount, 0);
  assert.equal(sanitized.expenses.other.description, "");
  assert.equal(sanitized.workOrderLines[0].amount, 0);
  assert.equal(sanitized.results.openCellCost, 0);
  assert.equal(sanitized.results.closedCellCost, 0);
  assert.equal(sanitized.results.inventoryCost, 0);
  assert.equal(sanitized.results.laborCost, 0);
  assert.equal(sanitized.results.miscExpenses, 0);
  assert.equal(sanitized.results.materialCost, 0);
  assert.equal(sanitized.results.totalCost, 0);

  // Ensure none of the sensitive numeric figures appear anywhere in serialized output
  const json = JSON.stringify(sanitized);
  assert.equal(json.includes("18450"), false);
  assert.equal(json.includes("13730"), false);
  assert.equal(json.includes("9500"), false);
  assert.equal(json.includes("private-owner@example.com"), false);
  assert.equal(json.includes("INV-9991"), false);
});

test("canCrewAccessEstimate allows only authorized Work Orders and blocks Drafts/Invoiced", () => {
  const member = {
    memberId: "mem_alice" as any,
    identity: {
      workosUserId: "user_alice",
      email: "alice@acme.com",
      emailLower: "alice@acme.com",
      emailVerified: true,
      displayName: "Alice",
    },
  };

  assert.equal(canCrewAccessEstimate({ status: "Draft" }, member), false);
  assert.equal(canCrewAccessEstimate({ status: "Invoiced" }, member), false);
  assert.equal(canCrewAccessEstimate({ status: "Paid" }, member), false);

  // Unassigned Work Order is admin only
  assert.equal(canCrewAccessEstimate({ status: "Work Order" }, member), false);
  assert.equal(
    canCrewAccessEstimate({ status: "Work Order", assignedMemberIds: [] }, member),
    false
  );

  // Assigned Work Order restricts access to assigned workers only
  assert.equal(
    canCrewAccessEstimate(
      { status: "Work Order", assignedMemberIds: ["mem_bob"] },
      member
    ),
    false
  );
  assert.equal(
    canCrewAccessEstimate(
      { status: "Work Order", assignedMemberIds: ["mem_bob", "mem_alice"] },
      member
    ),
    true
  );
  assert.equal(
    canCrewAccessEstimate(
      { status: "Work Order", assignedMemberIds: ["user_alice"] },
      member
    ),
    true
  );
});

test("canLinkLegacyCompanyByEmail blocks unverified emails and conflicting WorkOS identities", () => {
  assert.equal(
    canLinkLegacyCompanyByEmail({
      companyWorkosUserId: undefined,
      companyEmailLower: "owner@acme.com",
      incomingWorkosUserId: "user_new",
      incomingEmailLower: "owner@acme.com",
      incomingEmailVerified: false,
    }).allowed,
    false
  );

  assert.equal(
    canLinkLegacyCompanyByEmail({
      companyWorkosUserId: "user_original",
      companyEmailLower: "owner@acme.com",
      incomingWorkosUserId: "user_attacker",
      incomingEmailLower: "owner@acme.com",
      incomingEmailVerified: true,
    }).allowed,
    false
  );

  assert.equal(
    canLinkLegacyCompanyByEmail({
      companyWorkosUserId: undefined,
      companyEmailLower: "owner@acme.com",
      incomingWorkosUserId: "user_other",
      incomingEmailLower: "different@acme.com",
      incomingEmailVerified: true,
    }).allowed,
    false
  );

  assert.equal(
    canLinkLegacyCompanyByEmail({
      companyWorkosUserId: undefined,
      companyEmailLower: "owner@acme.com",
      incomingWorkosUserId: "user_verified_owner",
      incomingEmailLower: "owner@acme.com",
      incomingEmailVerified: true,
    }).allowed,
    true
  );
});

test("legacy verification requires fresh proof for the owner's exact address", () => {
  const email = "owner@example.com";
  assert.equal(canRetireLegacyPin(email, email, "Password"), false);
  assert.equal(canRetireLegacyPin(email, email, "MigratedSession"), false);
  assert.equal(canRetireLegacyPin(email, "other@example.com", "GoogleOAuth"), false);
  assert.equal(canRetireLegacyPin(email, email, "MagicAuth"), true);
  assert.equal(canRetireLegacyPin(email, email, "GoogleOAuth"), true);
});
