import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AreaType,
  CalculationMode,
  EstimateDraft,
  FoamType,
} from '../types';
import {
  buildEstimateRecordFromDraft,
  calculateEstimatePricing,
  createBlankEstimateDraft,
  createDraftFromEstimateRecord,
  getSavedEstimateDisplayLines,
} from './estimatePricing';
import {
  validateCustomerStep,
  validateEstimateForSave,
  validateMeasurementsStep,
  validatePricingStep,
} from './estimateValidation';
import {
  clearEstimateDraft,
  findLatestNewEstimateDraft,
  loadEstimateDraft,
  saveEstimateDraft,
  StorageLike,
} from '../services/estimateDraftStore';

const COMPANY_YIELDS = {
  openCell: 16000,
  closedCell: 4000,
  openCellStrokes: 6600,
  closedCellStrokes: 6600,
};

const COMPANY_COSTS = {
  openCell: 2000,
  closedCell: 2600,
  laborRate: 85,
};

const createMemoryStorage = (): StorageLike => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    get length() {
      return map.size;
    },
    key: (index) => Array.from(map.keys())[index] ?? null,
  };
};

const buildSyntheticDraft = (pricingMode: 'level_pricing' | 'sqft_pricing'): EstimateDraft => {
  const draft = createBlankEstimateDraft(
    {
      costs: COMPANY_COSTS,
      wallSettings: { type: FoamType.CLOSED_CELL, thickness: 2, wastePercentage: 5 },
      roofSettings: { type: FoamType.OPEN_CELL, thickness: 4, wastePercentage: 5 },
      showPricing: true,
    },
    {
      id: 'cust-1',
      name: 'John Smith',
      address: '123 Main Street',
      city: 'Fort Wayne',
      state: 'IN',
      zip: '46802',
      email: 'john@example.com',
      phone: '260-555-0101',
      notes: '',
      status: 'Active',
    }
  );

  draft.mode = CalculationMode.BUILDING;
  draft.includeGables = false;
  draft.isMetalSurface = false;
  draft.inputs.length = '40';
  draft.inputs.width = '30';
  draft.inputs.wallHeight = '10';
  draft.inputs.roofPitch = '0';
  draft.inputs.pitchFormat = 'flat';
  draft.inputs.wallThickness = '2';
  draft.inputs.roofThickness = '4';
  draft.inputs.wallWaste = '5';
  draft.inputs.roofWaste = '5';
  draft.inputs.manHours = '2';
  draft.inputs.laborRate = '85';
  draft.inputs.tripCharge = '30';
  draft.pricingMode = pricingMode;
  if (pricingMode === 'sqft_pricing') {
    draft.inputs.wallSqFtRate = '2';
    draft.inputs.roofSqFtRate = '3';
    draft.sqFtRates = { wall: 2, roof: 3 };
  }
  draft.inventory = [
    {
      id: 'job-inv-1',
      warehouseItemId: 'wh-plastic',
      name: 'Plastic sheeting',
      quantity: 3,
      unit: 'rolls',
      unitCost: 20,
    },
    {
      id: 'job-inv-2',
      warehouseItemId: 'wh-tape',
      name: 'Tape',
      quantity: 2,
      unit: 'rolls',
      unitCost: 5,
    },
  ];
  return draft;
};

test('Section 12.2 verified synthetic cost-plus calculation ($2,811 exact)', () => {
  const draft = buildSyntheticDraft('level_pricing');
  const summary = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);

  assert.equal(summary.results.totalWallArea, 1400);
  assert.equal(summary.results.totalRoofArea, 1200);
  assert.equal(summary.results.totalClosedCellBdFt, 2940);
  assert.equal(summary.results.totalOpenCellBdFt, 5040);
  assert.equal(summary.results.closedCellSets, 0.74);
  assert.equal(summary.results.openCellSets, 0.32);

  assert.equal(summary.wallCost, 1911);
  assert.equal(summary.roofCost, 630);
  assert.equal(summary.materialsCost, 70);
  assert.equal(summary.laborCost, 170);
  assert.equal(summary.feesCost, 30);

  // Confirm customer-facing lines match Section 12.2 and fix the $70 discrepancy
  const lineAmounts = Object.fromEntries(summary.finalLines.map((l) => [l.sourceKey, l.amount]));
  assert.deepEqual(lineAmounts, {
    wall: 1911,
    roof: 630,
    materials: 70,
    labor: 170,
    trip: 30,
  });

  assert.equal(summary.finalCustomerTotal, 2811);
  assert.equal(summary.results.totalCost, 2811);
  assert.equal(summary.estimatedProfit, 0);
  assert.equal(summary.estimatedMargin, 0);

  // Saved record & PDF lines must match $2,811.00 with zero discrepancy
  const record = buildEstimateRecordFromDraft(draft, summary, draft.customer);
  const savedDisplay = getSavedEstimateDisplayLines(record, COMPANY_YIELDS, COMPANY_COSTS);
  assert.equal(record.totalValue, 2811);
  assert.equal(savedDisplay.totalValue, 2811);
  // Detailed internal inventory remains intact for warehouse reconciliation
  assert.equal(record.materials.inventory.length, 2);
  assert.equal(record.materials.inventory[0].warehouseItemId, 'wh-plastic');
});

test('Section 12.2 verified synthetic square-foot pricing calculation ($6,500 exact)', () => {
  const draft = buildSyntheticDraft('sqft_pricing');
  const summary = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);

  const lineAmounts = Object.fromEntries(summary.finalLines.map((l) => [l.sourceKey, l.amount]));
  assert.deepEqual(lineAmounts, {
    wall: 2800,
    roof: 3600,
    materials: 70,
    trip: 30,
  });

  // Labor is tracked internally without double-charging in sq-ft pricing
  assert.equal(summary.laborCost, 170);
  assert.equal(summary.internalCost, 2811);
  assert.equal(summary.finalCustomerTotal, 6500);
  assert.equal(summary.estimatedProfit, 3689);
});

test('Manual line overrides persist across measurement changes and expose recalculation delta', () => {
  const draft = buildSyntheticDraft('level_pricing');
  const initial = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  const wallLine = initial.finalLines.find((l) => l.sourceKey === 'wall')!;

  // Override wall line charge to $2,100 and add custom line $250
  draft.lineOverrides.wall = {
    sourceKey: 'wall',
    amount: 2100,
    baseCalculatedAmount: wallLine.calculatedAmount,
  };
  draft.customLines = [
    {
      id: 'custom-1',
      item: 'Scaffolding setup',
      description: 'High bay access',
      qty: '1',
      amount: 250,
      sourceKey: 'custom',
      isEdited: true,
    },
  ];

  // Now change wall height from 10 to 12 ft
  draft.inputs.wallHeight = '12';
  const updated = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  const updatedWall = updated.finalLines.find((l) => l.sourceKey === 'wall')!;
  const updatedCustom = updated.finalLines.find((l) => l.id === 'custom-1')!;

  assert.equal(updatedWall.amount, 2100);
  assert.equal(updatedWall.isEdited, true);
  assert.equal(updatedWall.hasRecalculationDelta, true);
  assert.ok(updatedWall.calculatedAmount > 1911);
  assert.equal(updatedCustom.amount, 250);

  // Removing a customer-facing Materials line does NOT remove planned warehouse inventory
  draft.lineOverrides.materials = {
    sourceKey: 'materials',
    removed: true,
  };
  const afterRemove = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  assert.equal(afterRemove.finalLines.some((l) => l.sourceKey === 'materials'), false);
  assert.equal(afterRemove.materialsCost, 70);
  assert.equal(draft.inventory.length, 2);
});

test('New estimate draft starts blank with zero carryover from previous jobs', () => {
  const blank = createBlankEstimateDraft({
    costs: COMPANY_COSTS,
    wallSettings: { type: FoamType.CLOSED_CELL, thickness: 2, wastePercentage: 5 },
    roofSettings: { type: FoamType.OPEN_CELL, thickness: 4, wastePercentage: 5 },
    showPricing: true,
  });

  assert.equal(blank.inputs.length, '');
  assert.equal(blank.inputs.width, '');
  assert.equal(blank.inputs.wallHeight, '');
  assert.equal(blank.additionalAreas.length, 0);
  assert.equal(blank.inventory.length, 0);
  assert.equal(blank.jobEquipment.length, 0);
  assert.equal(blank.expenses.manHours, 0);
  assert.equal(blank.expenses.tripCharge, 0);
  assert.equal(blank.step, 'customer');

  // Blank measurement validation rejects saving empty dimensions
  const pricing = calculateEstimatePricing(blank, COMPANY_YIELDS, COMPANY_COSTS);
  assert.equal(validateCustomerStep(blank).isValid, false);
  assert.equal(validateMeasurementsStep(blank, pricing).isValid, false);
  assert.equal(validateEstimateForSave(blank, pricing).isValid, false);
});

test('Walls-only mode hides width/roof unless additional roof area exists, and preserves hidden values', () => {
  const draft = buildSyntheticDraft('level_pricing');
  draft.mode = CalculationMode.WALLS_ONLY;

  const wallsOnlySummary = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  assert.equal(wallsOnlySummary.results.totalWallArea, 400); // 40 lf * 10 ft
  assert.equal(wallsOnlySummary.results.totalRoofArea, 0);
  // Width stays preserved in draft inputs for switching back
  assert.equal(draft.inputs.width, '30');

  // Add a roof additional area while in walls-only mode
  draft.additionalAreas = [{ id: 'a1', type: AreaType.ROOF, length: 20, width: 15 }];
  const withRoofArea = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  assert.equal(withRoofArea.results.totalRoofArea, 300);
  assert.equal(validatePricingStep(draft, withRoofArea).isValid, true);
});

test('Account-scoped draft store isolates companies/users and blocks crew access', () => {
  const storage = createMemoryStorage();
  const adminA = { companyId: 'comp-a', userId: 'user-1', username: 'comp-a', role: 'admin' as const };
  const adminB = { companyId: 'comp-b', userId: 'user-2', username: 'comp-b', role: 'admin' as const };
  const crewA = { companyId: 'comp-a', userId: 'crew-1', username: 'comp-a', role: 'crew' as const };

  const draft = buildSyntheticDraft('level_pricing');
  assert.equal(saveEstimateDraft(adminA, draft, storage), true);
  assert.equal(saveEstimateDraft(crewA, draft, storage), false);

  assert.ok(findLatestNewEstimateDraft(adminA, storage));
  assert.equal(findLatestNewEstimateDraft(adminB, storage), null);
  assert.equal(findLatestNewEstimateDraft(crewA, storage), null);

  clearEstimateDraft(adminA, null, storage);
  assert.equal(loadEstimateDraft(adminA, null, storage), null);
});

test('Reopening a saved estimate restores mode, dimensions, overrides and preserves status/commitment', () => {
  const draft = buildSyntheticDraft('level_pricing');
  const summary = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  const record = buildEstimateRecordFromDraft(draft, summary, draft.customer);
  record.status = 'Work Order';
  record.materialCommitment = {
    openCellSets: 0.32,
    closedCellSets: 0.74,
    inventory: [{ id: 'wh-plastic', warehouseItemId: 'wh-plastic', name: 'Plastic sheeting', quantity: 3, unit: 'rolls' }],
  };

  const reopened = createDraftFromEstimateRecord(
    record,
    { costs: COMPANY_COSTS, yields: COMPANY_YIELDS, showPricing: true },
    'measurements'
  );

  assert.equal(reopened.step, 'measurements');
  assert.equal(reopened.inputs.length, '40');
  assert.equal(reopened.inputs.width, '30');
  assert.equal(reopened.existingStatus, 'Work Order');

  const resavedSummary = calculateEstimatePricing(reopened, COMPANY_YIELDS, COMPANY_COSTS);
  const resaved = buildEstimateRecordFromDraft(reopened, resavedSummary, reopened.customer);
  assert.equal(resaved.status, 'Work Order');
  assert.deepEqual(resaved.materialCommitment, record.materialCommitment);
  assert.equal(resaved.totalValue, 2811);
});

test('buildDocumentPDF generates a valid PDF from a wizard EstimateRecord without crashing', async () => {
  const { buildDocumentPDF } = await import('./pdfGenerator');
  const draft = buildSyntheticDraft('level_pricing');
  const summary = calculateEstimatePricing(draft, COMPANY_YIELDS, COMPANY_COSTS);
  const record = buildEstimateRecordFromDraft(draft, summary, draft.customer);

  const minimalState: any = {
    mode: CalculationMode.BUILDING,
    length: 40,
    width: 30,
    wallHeight: 10,
    roofPitch: '0/12',
    includeGables: false,
    isMetalSurface: false,
    wallSettings: record.wallSettings,
    roofSettings: record.roofSettings,
    yields: COMPANY_YIELDS,
    costs: COMPANY_COSTS,
    warehouse: { openCellSets: 5, closedCellSets: 5, items: [] },
    equipment: [],
    showPricing: true,
    additionalAreas: [],
    inventory: record.materials.inventory,
    jobEquipment: [],
    companyProfile: {
      companyName: 'RFE Foam Pro',
      addressLine1: '500 Industrial Way',
      addressLine2: '',
      city: 'Fort Wayne',
      state: 'IN',
      zip: '46802',
      phone: '260-555-0199',
      email: 'office@rfe.example',
      website: '',
      logoUrl: '',
      crewAccessPin: '',
    },
    customers: [record.customer],
    customerProfile: record.customer,
    pricingMode: record.pricingMode,
    sqFtRates: record.sqFtRates,
    expenses: record.expenses,
    savedEstimates: [record],
    purchaseOrders: [],
    materialLogs: [],
    lifetimeUsage: { openCell: 0, closedCell: 0 },
  };

  const { doc, filename } = await buildDocumentPDF(minimalState, record.results, 'ESTIMATE', record);
  assert.equal(filename, 'John_Smith_Spray_Foam_Estimate.pdf');
  const bytes = doc.output('arraybuffer');
  assert.ok(bytes.byteLength > 1000);
});
