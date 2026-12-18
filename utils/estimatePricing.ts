import {
  CalculationMode,
  CalculationResults,
  CalculatorState,
  CustomerProfile,
  EstimateDraft,
  EstimateDraftInputs,
  EstimateLineOverride,
  EstimateLineSource,
  EstimatePricingLine,
  EstimatePricingSummary,
  EstimateRecord,
  FoamType,
  InventoryItem,
  InvoiceLineItem,
} from '../types';
import { calculateResults } from './calculatorHelpers';

export const roundCents = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
};

export const toCents = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100);
};

export const fromCents = (cents: number): number => {
  return Math.round(cents) / 100;
};

export const parseDraftNumber = (raw: string | number | undefined | null): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim().replace(/,/g, '');
  if (!trimmed || trimmed === '.' || trimmed === '-' || trimmed === '-.') return 0;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const formatDraftNumber = (value: number | undefined | null): string => {
  if (value === undefined || value === null || !Number.isFinite(value) || value === 0) return '';
  return String(value);
};

export const formatMoney = (amount: number, includeCents = false): string => {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasCents = Math.abs(toCents(safe) % 100) !== 0;
  const fractionDigits = includeCents || hasCents ? 2 : 0;
  return safe.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
};

export const formatMoneyExact = (amount: number): string => {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const resolvePitchString = (inputs: Pick<EstimateDraftInputs, 'roofPitch' | 'pitchFormat'>): string => {
  if (inputs.pitchFormat === 'flat') return '0/12';
  const raw = (inputs.roofPitch || '').trim();
  if (!raw) return '0/12';
  if (inputs.pitchFormat === 'deg') {
    if (/deg/i.test(raw)) return raw;
    const degVal = parseDraftNumber(raw);
    return degVal > 0 ? `${degVal} deg` : '0/12';
  }
  // rise/12 format
  if (raw.includes('/')) return raw;
  const riseVal = parseDraftNumber(raw);
  return `${riseVal}/12`;
};

export const parsePitchIntoInputs = (
  roofPitch: string | undefined
): Pick<EstimateDraftInputs, 'roofPitch' | 'pitchFormat'> => {
  const raw = (roofPitch || '').trim();
  if (!raw || /^flat$/i.test(raw) || raw === '0' || raw === '0/12' || raw === '0 deg') {
    return { roofPitch: '0', pitchFormat: 'flat' };
  }
  if (/deg|°/i.test(raw)) {
    const num = raw.replace(/[^0-9.]/g, '');
    return { roofPitch: num, pitchFormat: 'deg' };
  }
  if (raw.includes('/')) {
    const [rise] = raw.split('/');
    const riseNum = parseDraftNumber(rise);
    if (riseNum === 0) return { roofPitch: '0', pitchFormat: 'flat' };
    return { roofPitch: rise.trim(), pitchFormat: 'rise' };
  }
  const parsed = parseDraftNumber(raw);
  if (parsed === 0) return { roofPitch: '0', pitchFormat: 'flat' };
  return { roofPitch: raw, pitchFormat: 'rise' };
};

export const formatPitchDisplay = (roofPitch: string | undefined): string => {
  const parsed = parsePitchIntoInputs(roofPitch);
  if (parsed.pitchFormat === 'flat') return 'Flat';
  if (parsed.pitchFormat === 'deg') return `${parsed.roofPitch || '0'}°`;
  return `${parsed.roofPitch || '0'}/12`;
};

export const createEmptyCustomer = (): CustomerProfile => ({
  id: '',
  name: '',
  address: '',
  city: '',
  state: '',
  zip: '',
  email: '',
  phone: '',
  notes: '',
  status: 'Active',
});

export const createRecordVersionSignature = (record: EstimateRecord): string => {
  return JSON.stringify({
    id: record.id,
    updatedAt: record.updatedAt || record.date,
    status: record.status,
    totalValue: record.totalValue,
    scheduledDate: record.scheduledDate || '',
    executionStatus: record.executionStatus || '',
    completionVersion: record.completionVersion || 0,
  });
};

export const generateDraftId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 12);
  }
  return Math.random().toString(36).substring(2, 11);
};

export const createBlankEstimateDraft = (
  companyState: Pick<CalculatorState, 'costs' | 'wallSettings' | 'roofSettings' | 'showPricing'>,
  preselectedCustomer?: CustomerProfile | null
): EstimateDraft => {
  const wallType = companyState.wallSettings?.type || FoamType.CLOSED_CELL;
  const wallThickness = companyState.wallSettings?.thickness ?? 2;
  const wallWaste = companyState.wallSettings?.wastePercentage ?? 5;

  const roofType = companyState.roofSettings?.type || FoamType.OPEN_CELL;
  const roofThickness = companyState.roofSettings?.thickness ?? 4;
  const roofWaste = companyState.roofSettings?.wastePercentage ?? 5;

  const defaultLaborRate = companyState.costs?.laborRate ?? 85;
  const hasCustomer = Boolean(preselectedCustomer && preselectedCustomer.name.trim());

  return {
    draftId: generateDraftId(),
    editingEstimateId: null,
    step: hasCustomer ? 'measurements' : 'customer',
    completedSteps: hasCustomer ? ['customer'] : [],
    customer: hasCustomer && preselectedCustomer ? { ...preselectedCustomer } : createEmptyCustomer(),
    isNewCustomer: false,
    mode: CalculationMode.BUILDING,
    inputs: {
      length: '',
      width: '',
      wallHeight: '',
      roofPitch: '4',
      pitchFormat: 'rise',
      wallThickness: String(wallThickness),
      roofThickness: String(roofThickness),
      wallWaste: String(wallWaste),
      roofWaste: String(roofWaste),
      wallSqFtRate: '',
      roofSqFtRate: '',
      manHours: '',
      laborRate: String(defaultLaborRate),
      tripCharge: '',
      fuelSurcharge: '',
      otherAmount: '',
    },
    includeGables: true,
    isMetalSurface: false,
    additionalAreas: [],
    wallSettings: {
      type: wallType,
      thickness: wallThickness,
      wastePercentage: wallWaste,
    },
    roofSettings: {
      type: roofType,
      thickness: roofThickness,
      wastePercentage: roofWaste,
    },
    pricingMode: 'level_pricing',
    sqFtRates: { wall: 0, roof: 0 },
    expenses: {
      manHours: 0,
      laborRate: defaultLaborRate,
      tripCharge: 0,
      fuelSurcharge: 0,
      other: { description: 'Misc', amount: 0 },
    },
    inventory: [],
    jobEquipment: [],
    lineOverrides: {},
    customLines: [],
    showPricing: companyState.showPricing ?? true,
    jobNotes: '',
    scheduledDate: '',
    invoiceDate: '',
    invoiceNumber: '',
    paymentTerms: 'Due on Receipt',
    updatedAt: new Date().toISOString(),
  };
};

export const createDraftFromEstimateRecord = (
  record: EstimateRecord,
  companyState: Pick<CalculatorState, 'costs' | 'yields' | 'showPricing'>,
  initialStep: 'customer' | 'measurements' | 'pricing' | 'review' = 'review'
): EstimateDraft => {
  const mode = record.inputs?.mode || CalculationMode.BUILDING;
  const pitchInputs = parsePitchIntoInputs(record.inputs?.roofPitch);
  const laborRate = record.expenses?.laborRate ?? companyState.costs?.laborRate ?? 85;
  const wallThickness = record.wallSettings?.thickness ?? 2;
  const roofThickness = record.roofSettings?.thickness ?? 4;
  const wallWaste = record.wallSettings?.wastePercentage ?? 5;
  const roofWaste = record.roofSettings?.wastePercentage ?? 5;
  const sqFtRates = record.sqFtRates || { wall: 0, roof: 0 };

  const lineOverrides: Record<string, EstimateLineOverride> = record.lineOverrides
    ? { ...record.lineOverrides }
    : {};
  const customLines: InvoiceLineItem[] = record.customLines ? [...record.customLines] : [];

  // Reconstruct overrides/custom lines from legacy saved estimateLines if no explicit override map exists
  if (
    !record.lineOverrides &&
    !record.customLines &&
    Array.isArray(record.estimateLines) &&
    record.estimateLines.length > 0
  ) {
    const tempState = buildCalculatorStateForPricing(
      {
        mode,
        length: record.inputs?.length || 0,
        width: record.inputs?.width || 0,
        wallHeight: record.inputs?.wallHeight || 0,
        roofPitch: record.inputs?.roofPitch || '0/12',
        includeGables: record.inputs?.includeGables ?? true,
        isMetalSurface: record.inputs?.isMetalSurface ?? false,
        additionalAreas: record.inputs?.additionalAreas || [],
        wallSettings: record.wallSettings,
        roofSettings: record.roofSettings,
        pricingMode: record.pricingMode || 'level_pricing',
        sqFtRates,
        expenses: record.expenses || {
          manHours: 0,
          laborRate,
          tripCharge: 0,
          fuelSurcharge: 0,
          other: { description: 'Misc', amount: 0 },
        },
        inventory: record.materials?.inventory || [],
      },
      companyState.yields,
      companyState.costs
    );
    const baseline = computeGeneratedLinesAndCosts(tempState);
    const matchedSources = new Set<string>();

    record.estimateLines.forEach((line) => {
      const inferredSource = inferLineSource(line);
      if (inferredSource && inferredSource !== 'custom' && !matchedSources.has(inferredSource)) {
        const gen = baseline.generatedLines.find((g) => g.sourceKey === inferredSource);
        if (gen) {
          matchedSources.add(inferredSource);
          const amountDiff = Math.abs(toCents(line.amount) - toCents(gen.calculatedAmount)) > 0;
          const textDiff =
            line.item !== gen.item || line.description !== gen.description || line.qty !== gen.qty;
          if (amountDiff || textDiff) {
            lineOverrides[inferredSource] = {
              sourceKey: inferredSource,
              item: line.item,
              description: line.description,
              qty: line.qty,
              amount: roundCents(line.amount),
              baseCalculatedAmount: gen.calculatedAmount,
            };
          }
          return;
        }
      }
      // Skip legacy $0 itemized inventory lines that were replaced by combined Materials line
      if (line.id?.startsWith('inv-') && toCents(line.amount) === 0) {
        return;
      }
      customLines.push({
        ...line,
        sourceKey: 'custom',
        isEdited: true,
      });
    });
  }

  return {
    draftId: record.id,
    editingEstimateId: record.id,
    baseVersionSignature: createRecordVersionSignature(record),
    existingStatus: record.status,
    existingRecordSnapshot: {
      date: record.date,
      status: record.status,
      executionStatus: record.executionStatus,
      assignedMemberIds: record.assignedMemberIds,
      workOrderLines: record.workOrderLines,
      invoiceLines: record.invoiceLines,
      actuals: record.actuals,
      materialCommitment: record.materialCommitment,
      completionVersion: record.completionVersion,
      financials: record.financials,
      workOrderSheetUrl: record.workOrderSheetUrl,
      pdfLink: record.pdfLink,
    },
    step: initialStep,
    completedSteps: ['customer', 'measurements', 'pricing', 'review'],
    customer: { ...record.customer },
    isNewCustomer: false,
    mode,
    inputs: {
      length: formatDraftNumber(record.inputs?.length),
      width: formatDraftNumber(record.inputs?.width),
      wallHeight: formatDraftNumber(record.inputs?.wallHeight),
      roofPitch: pitchInputs.roofPitch,
      pitchFormat: pitchInputs.pitchFormat,
      wallThickness: String(wallThickness),
      roofThickness: String(roofThickness),
      wallWaste: String(wallWaste),
      roofWaste: String(roofWaste),
      wallSqFtRate: formatDraftNumber(sqFtRates.wall),
      roofSqFtRate: formatDraftNumber(sqFtRates.roof),
      manHours: formatDraftNumber(record.expenses?.manHours),
      laborRate: String(laborRate),
      tripCharge: formatDraftNumber(record.expenses?.tripCharge),
      fuelSurcharge: formatDraftNumber(record.expenses?.fuelSurcharge),
      otherAmount: formatDraftNumber(record.expenses?.other?.amount),
    },
    includeGables: record.inputs?.includeGables ?? true,
    isMetalSurface: record.inputs?.isMetalSurface ?? false,
    additionalAreas: (record.inputs?.additionalAreas || []).map((a) => ({ ...a })),
    wallSettings: { ...record.wallSettings },
    roofSettings: { ...record.roofSettings },
    pricingMode: record.pricingMode || 'level_pricing',
    sqFtRates: { ...sqFtRates },
    expenses: {
      manHours: record.expenses?.manHours || 0,
      laborRate,
      tripCharge: record.expenses?.tripCharge || 0,
      fuelSurcharge: record.expenses?.fuelSurcharge || 0,
      other: {
        description: record.expenses?.other?.description || 'Misc',
        amount: record.expenses?.other?.amount || 0,
      },
    },
    inventory: (record.materials?.inventory || []).map((item) => ({ ...item })),
    jobEquipment: (record.materials?.equipment || []).map((eq) => ({ ...eq })),
    lineOverrides,
    customLines,
    showPricing: record.showPricing ?? companyState.showPricing ?? true,
    jobNotes: record.notes || '',
    scheduledDate: record.scheduledDate || '',
    invoiceDate: record.invoiceDate || '',
    invoiceNumber: record.invoiceNumber || '',
    paymentTerms: record.paymentTerms || 'Due on Receipt',
    updatedAt: record.updatedAt || record.date || new Date().toISOString(),
  };
};

const inferLineSource = (line: InvoiceLineItem): EstimateLineSource | null => {
  if (line.sourceKey) return line.sourceKey;
  if (line.id === 'wall') return 'wall';
  if (line.id === 'roof') return 'roof';
  if (line.id === 'materials') return 'materials';
  if (line.id === 'labor') return 'labor';
  if (line.id === 'trip') return 'trip';
  if (line.id === 'fuel') return 'fuel';
  if (line.id === 'other') return 'other';
  return null;
};

interface PricingStateInput {
  mode: CalculationMode;
  length: number;
  width: number;
  wallHeight: number;
  roofPitch: string;
  includeGables: boolean;
  isMetalSurface: boolean;
  additionalAreas: EstimateDraft['additionalAreas'];
  wallSettings: EstimateDraft['wallSettings'];
  roofSettings: EstimateDraft['roofSettings'];
  pricingMode: 'level_pricing' | 'sqft_pricing';
  sqFtRates: { wall: number; roof: number };
  expenses: EstimateDraft['expenses'];
  inventory: InventoryItem[];
}

const buildCalculatorStateForPricing = (
  input: PricingStateInput,
  yields: CalculatorState['yields'],
  costs: CalculatorState['costs']
): CalculatorState => {
  return {
    mode: input.mode,
    length: input.length,
    width: input.width,
    wallHeight: input.wallHeight,
    roofPitch: input.roofPitch,
    includeGables: input.includeGables,
    isMetalSurface: input.isMetalSurface,
    wallSettings: input.wallSettings,
    roofSettings: input.roofSettings,
    yields,
    costs,
    warehouse: { openCellSets: 0, closedCellSets: 0, items: [] },
    equipment: [],
    showPricing: true,
    additionalAreas: input.additionalAreas,
    inventory: input.inventory,
    jobEquipment: [],
    companyProfile: {
      companyName: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      zip: '',
      phone: '',
      email: '',
      website: '',
      logoUrl: '',
      crewAccessPin: '',
    },
    customers: [],
    customerProfile: createEmptyCustomer(),
    pricingMode: input.pricingMode,
    sqFtRates: input.sqFtRates,
    expenses: input.expenses,
    savedEstimates: [],
    purchaseOrders: [],
    materialLogs: [],
    lifetimeUsage: { openCell: 0, closedCell: 0 },
  };
};

const describeMaterialsLine = (inventory: InventoryItem[]): { qty: string; description: string } => {
  const count = inventory.length;
  const qty = count === 1 ? '1 item' : `${count} items`;
  const names = inventory
    .map((item) => item.name?.trim())
    .filter((name): name is string => Boolean(name));
  if (names.length === 0) {
    return { qty, description: 'Job supplies & prep materials' };
  }
  if (names.length <= 3) {
    return { qty, description: names.join(', ') };
  }
  return {
    qty,
    description: `${names.slice(0, 2).join(', ')} + ${names.length - 2} more`,
  };
};

const computeGeneratedLinesAndCosts = (calcState: CalculatorState) => {
  const results = calculateResults(calcState);

  const ocYield = calcState.yields.openCell > 0 ? calcState.yields.openCell : 16000;
  const ccYield = calcState.yields.closedCell > 0 ? calcState.yields.closedCell : 4000;

  // Compute exact unrounded foam costs per surface from board feet / yield
  const wallYield = calcState.wallSettings.type === FoamType.OPEN_CELL ? ocYield : ccYield;
  const wallUnitSetCost =
    calcState.wallSettings.type === FoamType.OPEN_CELL
      ? calcState.costs.openCell
      : calcState.costs.closedCell;
  const rawWallFoamCost =
    results.wallBdFt > 0 ? (results.wallBdFt / wallYield) * wallUnitSetCost : 0;

  const roofYield = calcState.roofSettings.type === FoamType.OPEN_CELL ? ocYield : ccYield;
  const roofUnitSetCost =
    calcState.roofSettings.type === FoamType.OPEN_CELL
      ? calcState.costs.openCell
      : calcState.costs.closedCell;
  const rawRoofFoamCost =
    results.roofBdFt > 0 ? (results.roofBdFt / roofYield) * roofUnitSetCost : 0;

  const wallCost = roundCents(rawWallFoamCost);
  const roofCost = roundCents(rawRoofFoamCost);
  const foamCost = roundCents(rawWallFoamCost + rawRoofFoamCost);

  // Sum itemized inventory costs using full precision, rounded to cents
  const rawMaterialsCost = calcState.inventory.reduce((sum, item) => {
    const qty = Number(item.quantity) || 0;
    const unitCost = Number(item.unitCost) || 0;
    return sum + qty * unitCost;
  }, 0);
  const materialsCost = roundCents(rawMaterialsCost);

  const laborRate = calcState.expenses.laborRate ?? calcState.costs.laborRate ?? 0;
  const laborCost = roundCents((calcState.expenses.manHours || 0) * laborRate);

  const tripCost = roundCents(calcState.expenses.tripCharge || 0);
  const fuelCost = roundCents(calcState.expenses.fuelSurcharge || 0);
  const otherCost = roundCents(calcState.expenses.other?.amount || 0);
  const feesCost = fromCents(toCents(tripCost) + toCents(fuelCost) + toCents(otherCost));

  const internalCost = fromCents(
    toCents(foamCost) + toCents(materialsCost) + toCents(laborCost) + toCents(feesCost)
  );

  const generatedLines: EstimatePricingLine[] = [];
  const isSqFt = calcState.pricingMode === 'sqft_pricing';

  if (results.totalWallArea > 0 && calcState.wallSettings.thickness > 0) {
    const wallCharge = isSqFt
      ? roundCents(results.totalWallArea * (calcState.sqFtRates?.wall || 0))
      : wallCost;
    generatedLines.push({
      id: 'wall',
      sourceKey: 'wall',
      item: isSqFt ? 'Walls' : 'Wall insulation',
      description: isSqFt
        ? `${calcState.wallSettings.thickness}" ${calcState.wallSettings.type} @ ${formatMoneyExact(
            calcState.sqFtRates?.wall || 0
          )}/ft²`
        : `${calcState.wallSettings.thickness}" ${calcState.wallSettings.type} spray foam`,
      qty: `${Math.round(results.totalWallArea).toLocaleString()} ft²`,
      amount: wallCharge,
      calculatedAmount: wallCharge,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  if (results.totalRoofArea > 0 && calcState.roofSettings.thickness > 0) {
    const roofCharge = isSqFt
      ? roundCents(results.totalRoofArea * (calcState.sqFtRates?.roof || 0))
      : roofCost;
    generatedLines.push({
      id: 'roof',
      sourceKey: 'roof',
      item: isSqFt ? 'Roof' : 'Roof insulation',
      description: isSqFt
        ? `${calcState.roofSettings.thickness}" ${calcState.roofSettings.type} @ ${formatMoneyExact(
            calcState.sqFtRates?.roof || 0
          )}/ft²`
        : `${calcState.roofSettings.thickness}" ${calcState.roofSettings.type} spray foam`,
      qty: `${Math.round(results.totalRoofArea).toLocaleString()} ft²`,
      amount: roofCharge,
      calculatedAmount: roofCharge,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  // Single combined customer-facing Materials line (fixes the $0 inventory discrepancy!)
  if (materialsCost > 0) {
    const matMeta = describeMaterialsLine(calcState.inventory);
    generatedLines.push({
      id: 'materials',
      sourceKey: 'materials',
      item: 'Materials',
      description: matMeta.description,
      qty: matMeta.qty,
      amount: materialsCost,
      calculatedAmount: materialsCost,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  // Labor is billed separately in cost-plus; included in sq-ft rates under sqft_pricing
  if (!isSqFt && laborCost > 0) {
    const hrs = calcState.expenses.manHours || 0;
    generatedLines.push({
      id: 'labor',
      sourceKey: 'labor',
      item: 'Labor',
      description: 'Installation labor',
      qty: `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`,
      amount: laborCost,
      calculatedAmount: laborCost,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  if (tripCost > 0) {
    generatedLines.push({
      id: 'trip',
      sourceKey: 'trip',
      item: 'Trip charge',
      description: 'Travel & mobilization',
      qty: '1',
      amount: tripCost,
      calculatedAmount: tripCost,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  if (fuelCost > 0) {
    generatedLines.push({
      id: 'fuel',
      sourceKey: 'fuel',
      item: 'Fuel surcharge',
      description: 'Equipment fuel & generator',
      qty: '1',
      amount: fuelCost,
      calculatedAmount: fuelCost,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  if (otherCost > 0) {
    generatedLines.push({
      id: 'other',
      sourceKey: 'other',
      item: calcState.expenses.other?.description?.trim() || 'Additional fee',
      description: 'Additional job fee',
      qty: '1',
      amount: otherCost,
      calculatedAmount: otherCost,
      isEdited: false,
      hasRecalculationDelta: false,
    });
  }

  const calculatedCustomerCents = generatedLines.reduce((sum, l) => sum + toCents(l.amount), 0);
  const calculatedCustomerTotal = fromCents(calculatedCustomerCents);

  // Align CalculationResults financial fields to cents-exact authoritative figures
  const normalizedResults: CalculationResults = {
    ...results,
    openCellCost: roundCents(
      results.totalOpenCellBdFt > 0 ? (results.totalOpenCellBdFt / ocYield) * calcState.costs.openCell : 0
    ),
    closedCellCost: roundCents(
      results.totalClosedCellBdFt > 0
        ? (results.totalClosedCellBdFt / ccYield) * calcState.costs.closedCell
        : 0
    ),
    inventoryCost: materialsCost,
    materialCost: fromCents(toCents(foamCost) + toCents(materialsCost)),
    laborCost,
    miscExpenses: feesCost,
    totalCost: calculatedCustomerTotal,
  };

  return {
    results: normalizedResults,
    generatedLines,
    foamCost,
    wallCost,
    roofCost,
    materialsCost,
    laborCost,
    feesCost,
    internalCost,
    calculatedCustomerTotal,
  };
};

export const calculateEstimatePricing = (
  draft: EstimateDraft,
  yields: CalculatorState['yields'],
  costs: CalculatorState['costs']
): EstimatePricingSummary => {
  const length = Math.max(0, parseDraftNumber(draft.inputs.length));
  const width = Math.max(0, parseDraftNumber(draft.inputs.width));
  const wallHeight = Math.max(0, parseDraftNumber(draft.inputs.wallHeight));
  const roofPitch = resolvePitchString(draft.inputs);

  const wallThickness = Math.max(0, parseDraftNumber(draft.inputs.wallThickness));
  const roofThickness = Math.max(0, parseDraftNumber(draft.inputs.roofThickness));
  const wallWaste = Math.max(0, parseDraftNumber(draft.inputs.wallWaste));
  const roofWaste = Math.max(0, parseDraftNumber(draft.inputs.roofWaste));

  const wallRate = Math.max(0, parseDraftNumber(draft.inputs.wallSqFtRate));
  const roofRate = Math.max(0, parseDraftNumber(draft.inputs.roofSqFtRate));

  const manHours = Math.max(0, parseDraftNumber(draft.inputs.manHours));
  const laborRate =
    draft.inputs.laborRate.trim() === ''
      ? costs.laborRate
      : Math.max(0, parseDraftNumber(draft.inputs.laborRate));
  const tripCharge = Math.max(0, parseDraftNumber(draft.inputs.tripCharge));
  const fuelSurcharge = Math.max(0, parseDraftNumber(draft.inputs.fuelSurcharge));
  const otherAmount = Math.max(0, parseDraftNumber(draft.inputs.otherAmount));

  const calcState = buildCalculatorStateForPricing(
    {
      mode: draft.mode,
      length,
      width: draft.mode === CalculationMode.WALLS_ONLY ? 0 : width,
      wallHeight: draft.mode === CalculationMode.FLAT_AREA ? 0 : wallHeight,
      roofPitch: draft.mode === CalculationMode.WALLS_ONLY ? '0/12' : roofPitch,
      includeGables: draft.mode === CalculationMode.BUILDING ? draft.includeGables : false,
      isMetalSurface: draft.isMetalSurface,
      additionalAreas: draft.additionalAreas,
      wallSettings: {
        ...draft.wallSettings,
        thickness: wallThickness,
        wastePercentage: wallWaste,
      },
      roofSettings: {
        ...draft.roofSettings,
        thickness: roofThickness,
        wastePercentage: roofWaste,
      },
      pricingMode: draft.pricingMode,
      sqFtRates: { wall: wallRate, roof: roofRate },
      expenses: {
        manHours,
        laborRate,
        tripCharge,
        fuelSurcharge,
        other: {
          description: draft.expenses.other?.description || 'Misc',
          amount: otherAmount,
        },
      },
      inventory: draft.inventory,
    },
    yields,
    costs
  );

  const base = computeGeneratedLinesAndCosts(calcState);

  const finalLines: EstimatePricingLine[] = [];
  const removedGeneratedLines: EstimatePricingLine[] = [];
  let hasManualOverrides = false;

  for (const gen of base.generatedLines) {
    const override = draft.lineOverrides[gen.sourceKey];
    if (override?.removed) {
      hasManualOverrides = true;
      removedGeneratedLines.push({
        ...gen,
        isEdited: true,
      });
      continue;
    }

    if (override) {
      const overriddenAmount =
        override.amount !== undefined ? roundCents(override.amount) : gen.calculatedAmount;
      const amountEdited =
        override.amount !== undefined &&
        toCents(overriddenAmount) !== toCents(gen.calculatedAmount);
      const textEdited =
        (override.item !== undefined && override.item !== gen.item) ||
        (override.description !== undefined && override.description !== gen.description) ||
        (override.qty !== undefined && override.qty !== gen.qty);
      const isEdited = amountEdited || textEdited;
      const hasRecalculationDelta =
        override.amount !== undefined &&
        override.baseCalculatedAmount !== undefined &&
        toCents(gen.calculatedAmount) !== toCents(override.baseCalculatedAmount);

      if (isEdited) hasManualOverrides = true;

      finalLines.push({
        ...gen,
        item: override.item ?? gen.item,
        description: override.description ?? gen.description,
        qty: override.qty ?? gen.qty,
        amount: overriddenAmount,
        calculatedAmount: gen.calculatedAmount,
        isEdited,
        hasRecalculationDelta,
      });
    } else {
      finalLines.push(gen);
    }
  }

  for (const custom of draft.customLines) {
    hasManualOverrides = true;
    finalLines.push({
      ...custom,
      amount: roundCents(custom.amount),
      sourceKey: 'custom',
      isEdited: true,
      calculatedAmount: roundCents(custom.amount),
      hasRecalculationDelta: false,
    });
  }

  const finalCustomerCents = finalLines.reduce((sum, line) => sum + toCents(line.amount), 0);
  const finalCustomerTotal = fromCents(finalCustomerCents);
  const estimatedProfit = fromCents(finalCustomerCents - toCents(base.internalCost));
  const estimatedMargin =
    finalCustomerTotal > 0 ? roundCents((estimatedProfit / finalCustomerTotal) * 100) : 0;

  return {
    results: {
      ...base.results,
      totalCost: finalCustomerTotal,
    },
    generatedLines: base.generatedLines,
    finalLines,
    removedGeneratedLines,
    foamCost: base.foamCost,
    wallCost: base.wallCost,
    roofCost: base.roofCost,
    materialsCost: base.materialsCost,
    laborCost: base.laborCost,
    feesCost: base.feesCost,
    internalCost: base.internalCost,
    calculatedCustomerTotal: base.calculatedCustomerTotal,
    finalCustomerTotal,
    estimatedProfit,
    estimatedMargin,
    hasManualOverrides,
    hasCoverage: base.results.totalWallArea > 0 || base.results.totalRoofArea > 0,
  };
};

/**
 * Authoritative summary for an already-saved EstimateRecord.
 * Preserves the saved customer lines and totalValue without silently mutating historical jobs
 * when company costs change later.
 */
export const getSavedEstimateDisplayLines = (
  record: EstimateRecord,
  yields: CalculatorState['yields'],
  costs: CalculatorState['costs']
): { lines: EstimatePricingLine[]; totalValue: number; internalCost: number; profit: number; margin: number } => {
  const savedLines = record.estimateLines;
  const hasRealSavedLines = Array.isArray(savedLines) && savedLines.length > 0;

  const laborRate = record.expenses?.laborRate ?? costs.laborRate ?? 0;
  const laborCost = roundCents((record.expenses?.manHours || 0) * laborRate);
  const feesCost = roundCents(
    (record.expenses?.tripCharge || 0) +
      (record.expenses?.fuelSurcharge || 0) +
      (record.expenses?.other?.amount || 0)
  );
  const materialsCost = roundCents(
    (record.materials?.inventory || []).reduce(
      (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitCost) || 0),
      0
    )
  );
  const foamCost = roundCents(
    Math.max(0, (record.results?.openCellCost || 0) + (record.results?.closedCellCost || 0)) ||
      Math.max(0, (record.results?.materialCost || 0) - materialsCost)
  );
  const internalCost = fromCents(
    toCents(foamCost) + toCents(materialsCost) + toCents(laborCost) + toCents(feesCost)
  );

  if (hasRealSavedLines) {
    // Check for legacy records that have $0 inv-* rows when inventory actually had a cost
    const hasZeroInvRows = savedLines.some(
      (l) => l.id?.startsWith('inv-') && toCents(l.amount) === 0
    );
    const hasMaterialsRow = savedLines.some(
      (l) => l.sourceKey === 'materials' || l.id === 'materials'
    );

    const normalized: EstimatePricingLine[] = [];
    savedLines.forEach((line) => {
      if (hasZeroInvRows && !hasMaterialsRow && line.id?.startsWith('inv-') && toCents(line.amount) === 0) {
        return;
      }
      const amt = roundCents(line.amount);
      normalized.push({
        ...line,
        amount: amt,
        sourceKey: line.sourceKey || inferLineSource(line) || 'custom',
        isEdited: Boolean(line.isEdited),
        calculatedAmount: line.calculatedAmount !== undefined ? roundCents(line.calculatedAmount) : amt,
        hasRecalculationDelta: false,
      });
    });

    if (hasZeroInvRows && !hasMaterialsRow && materialsCost > 0) {
      const matMeta = describeMaterialsLine(record.materials?.inventory || []);
      normalized.push({
        id: 'materials',
        sourceKey: 'materials',
        item: 'Materials',
        description: matMeta.description,
        qty: matMeta.qty,
        amount: materialsCost,
        calculatedAmount: materialsCost,
        isEdited: false,
        hasRecalculationDelta: false,
      });
    }

    const linesTotal = fromCents(normalized.reduce((s, l) => s + toCents(l.amount), 0));
    const totalValue = linesTotal > 0 ? linesTotal : roundCents(record.totalValue || 0);
    const profit = fromCents(toCents(totalValue) - toCents(internalCost));
    const margin = totalValue > 0 ? roundCents((profit / totalValue) * 100) : 0;
    return { lines: normalized, totalValue, internalCost, profit, margin };
  }

  // Fallback for legacy saved records without saved estimateLines: synthesize from saved snapshot
  const draft = createDraftFromEstimateRecord(record, { costs, yields, showPricing: record.showPricing ?? true });
  const pricing = calculateEstimatePricing(draft, yields, costs);
  const totalValue = record.totalValue > 0 ? roundCents(record.totalValue) : pricing.finalCustomerTotal;
  const profit = fromCents(toCents(totalValue) - toCents(pricing.internalCost));
  const margin = totalValue > 0 ? roundCents((profit / totalValue) * 100) : 0;

  return {
    lines: pricing.finalLines,
    totalValue,
    internalCost: pricing.internalCost,
    profit,
    margin,
  };
};

export const buildEstimateRecordFromDraft = (
  draft: EstimateDraft,
  pricing: EstimatePricingSummary,
  customer: CustomerProfile
): EstimateRecord => {
  const nowIso = new Date().toISOString();
  const prev = draft.existingRecordSnapshot || {};

  const length = Math.max(0, parseDraftNumber(draft.inputs.length));
  const width =
    draft.mode === CalculationMode.WALLS_ONLY ? 0 : Math.max(0, parseDraftNumber(draft.inputs.width));
  const wallHeight =
    draft.mode === CalculationMode.FLAT_AREA
      ? 0
      : Math.max(0, parseDraftNumber(draft.inputs.wallHeight));
  const roofPitch =
    draft.mode === CalculationMode.WALLS_ONLY ? '0/12' : resolvePitchString(draft.inputs);

  const wallThickness = Math.max(0, parseDraftNumber(draft.inputs.wallThickness));
  const roofThickness = Math.max(0, parseDraftNumber(draft.inputs.roofThickness));
  const wallWaste = Math.max(0, parseDraftNumber(draft.inputs.wallWaste));
  const roofWaste = Math.max(0, parseDraftNumber(draft.inputs.roofWaste));
  const wallRate = Math.max(0, parseDraftNumber(draft.inputs.wallSqFtRate));
  const roofRate = Math.max(0, parseDraftNumber(draft.inputs.roofSqFtRate));
  const manHours = Math.max(0, parseDraftNumber(draft.inputs.manHours));
  const laborRate = Math.max(0, parseDraftNumber(draft.inputs.laborRate));
  const tripCharge = Math.max(0, parseDraftNumber(draft.inputs.tripCharge));
  const fuelSurcharge = Math.max(0, parseDraftNumber(draft.inputs.fuelSurcharge));
  const otherAmount = Math.max(0, parseDraftNumber(draft.inputs.otherAmount));

  const estimateLines: InvoiceLineItem[] = pricing.finalLines.map((l) => ({
    id: l.id,
    item: l.item,
    description: l.description,
    qty: l.qty,
    amount: roundCents(l.amount),
    sourceKey: l.sourceKey,
    isEdited: l.isEdited,
    calculatedAmount: roundCents(l.calculatedAmount),
  }));

  return {
    id: draft.editingEstimateId || draft.draftId,
    customerId: customer.id,
    date: prev.date || nowIso,
    updatedAt: nowIso,
    scheduledDate: draft.scheduledDate || prev.scheduledDate || '',
    invoiceDate: draft.invoiceDate || prev.invoiceDate || '',
    invoiceNumber: draft.invoiceNumber || prev.invoiceNumber || '',
    paymentTerms: draft.paymentTerms || prev.paymentTerms || 'Due on Receipt',
    customer: { ...customer },
    status: draft.existingStatus || prev.status || 'Draft',
    executionStatus: prev.executionStatus || 'Not Started',
    assignedMemberIds: prev.assignedMemberIds,
    inputs: {
      mode: draft.mode,
      length,
      width,
      wallHeight,
      roofPitch,
      includeGables: draft.mode === CalculationMode.BUILDING ? draft.includeGables : false,
      isMetalSurface: draft.isMetalSurface,
      additionalAreas: draft.additionalAreas.map((a) => ({ ...a })),
    },
    results: { ...pricing.results, totalCost: pricing.finalCustomerTotal },
    materials: {
      openCellSets: pricing.results.openCellSets,
      closedCellSets: pricing.results.closedCellSets,
      openCellStrokes: pricing.results.openCellStrokes,
      closedCellStrokes: pricing.results.closedCellStrokes,
      inventory: draft.inventory.map((i) => ({ ...i })),
      equipment: draft.jobEquipment.map((e) => ({ ...e })),
    },
    totalValue: pricing.finalCustomerTotal,
    wallSettings: {
      ...draft.wallSettings,
      thickness: wallThickness,
      wastePercentage: wallWaste,
    },
    roofSettings: {
      ...draft.roofSettings,
      thickness: roofThickness,
      wastePercentage: roofWaste,
    },
    expenses: {
      manHours,
      laborRate,
      tripCharge,
      fuelSurcharge,
      other: {
        description: draft.expenses.other?.description || 'Misc',
        amount: otherAmount,
      },
    },
    notes: draft.jobNotes,
    pricingMode: draft.pricingMode,
    sqFtRates: { wall: wallRate, roof: roofRate },
    showPricing: draft.showPricing,
    estimateLines,
    lineOverrides: { ...draft.lineOverrides },
    customLines: draft.customLines.map((c) => ({ ...c })),
    workOrderLines: prev.workOrderLines,
    invoiceLines: prev.invoiceLines,
    actuals: prev.actuals,
    materialCommitment: prev.materialCommitment,
    completionVersion: prev.completionVersion,
    financials: prev.financials,
    workOrderSheetUrl: prev.workOrderSheetUrl,
    pdfLink: prev.pdfLink,
  };
};

export const formatScopeSummary = (
  inputs: EstimateRecord['inputs'] | undefined
): string => {
  if (!inputs) return 'Custom scope';
  const mode = inputs.mode || CalculationMode.BUILDING;
  const parts: string[] = [];

  if (mode === CalculationMode.BUILDING) {
    if (inputs.length > 0 || inputs.width > 0 || inputs.wallHeight > 0) {
      parts.push(`${inputs.length} × ${inputs.width} × ${inputs.wallHeight} ft Building`);
    } else {
      parts.push('Full building');
    }
    if (inputs.roofPitch) {
      parts.push(`Pitch ${formatPitchDisplay(inputs.roofPitch)}`);
    }
    if (inputs.includeGables === false) {
      parts.push('No gables');
    }
  } else if (mode === CalculationMode.WALLS_ONLY) {
    if (inputs.length > 0 || inputs.wallHeight > 0) {
      parts.push(`${inputs.length} lf × ${inputs.wallHeight} ft Walls only`);
    } else {
      parts.push('Walls only');
    }
  } else if (mode === CalculationMode.FLAT_AREA) {
    if (inputs.length > 0 || inputs.width > 0) {
      parts.push(`${inputs.length} × ${inputs.width} ft Flat area`);
    } else {
      parts.push('Flat area');
    }
    const pitchDisp = formatPitchDisplay(inputs.roofPitch);
    if (pitchDisp !== 'Flat') {
      parts.push(`Slope ${pitchDisp}`);
    }
  } else {
    parts.push('Custom project');
  }

  if (inputs.isMetalSurface) {
    parts.push('Metal (+15%)');
  }

  const extraCount = inputs.additionalAreas?.length || 0;
  if (extraCount > 0) {
    parts.push(`+${extraCount} ${extraCount === 1 ? 'area' : 'areas'}`);
  }

  return parts.join(' · ');
};
