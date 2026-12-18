import {
  AreaType,
  CalculationMode,
  EstimateDraft,
  EstimatePricingSummary,
} from '../types';
import { parseDraftNumber } from './estimatePricing';

export interface StepValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
  summaryMessage?: string;
}

const isIncompleteOrNegative = (raw: string): 'empty' | 'negative' | 'invalid' | 'ok' => {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  if (trimmed === '.' || trimmed === '-' || trimmed === '-.') return 'invalid';
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return 'invalid';
  if (num < 0) return 'negative';
  return 'ok';
};

export const validateCustomerStep = (draft: EstimateDraft): StepValidationResult => {
  const errors: Record<string, string> = {};
  if (!draft.customer?.name || !draft.customer.name.trim()) {
    errors.customer = 'Select a customer or add a new customer name to continue.';
  }
  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    summaryMessage: errors.customer,
  };
};

export const validateMeasurementsStep = (
  draft: EstimateDraft,
  pricing?: EstimatePricingSummary
): StepValidationResult => {
  const errors: Record<string, string> = {};
  const hasAdditionalWall = draft.additionalAreas.some(
    (a) => a.type === AreaType.WALL && a.length > 0 && a.width > 0
  );
  const hasAdditionalRoof = draft.additionalAreas.some(
    (a) => a.type === AreaType.ROOF && a.length > 0 && a.width > 0
  );
  const hasAnyAdditional = hasAdditionalWall || hasAdditionalRoof;

  const checkDim = (key: 'length' | 'width' | 'wallHeight', label: string, required: boolean) => {
    const raw = draft.inputs[key];
    const status = isIncompleteOrNegative(raw);
    if (status === 'negative') {
      errors[key] = `${label} cannot be negative.`;
      return;
    }
    if (status === 'invalid') {
      errors[key] = `Enter a valid number for ${label.toLowerCase()}.`;
      return;
    }
    if (required && (status === 'empty' || parseDraftNumber(raw) <= 0)) {
      errors[key] = `Enter ${label.toLowerCase()} greater than 0.`;
    }
  };

  if (draft.mode === CalculationMode.BUILDING) {
    const requirePrimary = !hasAnyAdditional;
    checkDim('length', 'Length', requirePrimary);
    checkDim('width', 'Width', requirePrimary);
    checkDim('wallHeight', 'Wall height', requirePrimary);
  } else if (draft.mode === CalculationMode.WALLS_ONLY) {
    const requirePrimary = !hasAnyAdditional;
    checkDim('length', 'Total linear feet', requirePrimary);
    checkDim('wallHeight', 'Wall height', requirePrimary);
  } else if (draft.mode === CalculationMode.FLAT_AREA) {
    const requirePrimary = !hasAnyAdditional;
    checkDim('length', 'Length', requirePrimary);
    checkDim('width', 'Width', requirePrimary);
  }

  if (draft.mode !== CalculationMode.WALLS_ONLY && draft.inputs.pitchFormat !== 'flat') {
    const pitchStatus = isIncompleteOrNegative(draft.inputs.roofPitch);
    if (pitchStatus === 'negative' || pitchStatus === 'invalid') {
      errors.roofPitch = 'Enter a valid roof pitch.';
    } else if (draft.inputs.pitchFormat === 'deg' && parseDraftNumber(draft.inputs.roofPitch) >= 85) {
      errors.roofPitch = 'Roof angle must be under 85°.';
    }
  }

  if (Object.keys(errors).length === 0 && pricing && !pricing.hasCoverage) {
    errors.coverage = 'Enter building dimensions or add an area before continuing.';
  }

  const firstError = Object.values(errors)[0];
  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    summaryMessage: firstError,
  };
};

export const validatePricingStep = (
  draft: EstimateDraft,
  pricing: EstimatePricingSummary
): StepValidationResult => {
  const errors: Record<string, string> = {};
  const hasWalls = pricing.results.totalWallArea > 0;
  const hasRoof = pricing.results.totalRoofArea > 0;

  if (hasWalls) {
    const st = isIncompleteOrNegative(draft.inputs.wallThickness);
    if (st !== 'ok' || parseDraftNumber(draft.inputs.wallThickness) <= 0) {
      errors.wallThickness = 'Enter wall foam thickness greater than 0 in.';
    }
    if (draft.pricingMode === 'sqft_pricing') {
      const rateSt = isIncompleteOrNegative(draft.inputs.wallSqFtRate);
      if (rateSt === 'negative' || rateSt === 'invalid') {
        errors.wallSqFtRate = 'Enter a valid wall price per ft².';
      }
    }
  }

  if (hasRoof) {
    const st = isIncompleteOrNegative(draft.inputs.roofThickness);
    if (st !== 'ok' || parseDraftNumber(draft.inputs.roofThickness) <= 0) {
      errors.roofThickness = 'Enter roof foam thickness greater than 0 in.';
    }
    if (draft.pricingMode === 'sqft_pricing') {
      const rateSt = isIncompleteOrNegative(draft.inputs.roofSqFtRate);
      if (rateSt === 'negative' || rateSt === 'invalid') {
        errors.roofSqFtRate = 'Enter a valid roof price per ft².';
      }
    }
  }

  const firstError = Object.values(errors)[0];
  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    summaryMessage: firstError,
  };
};

export const validateEstimateForSave = (
  draft: EstimateDraft,
  pricing: EstimatePricingSummary
): StepValidationResult => {
  const cust = validateCustomerStep(draft);
  if (!cust.isValid) return cust;

  const meas = validateMeasurementsStep(draft, pricing);
  if (!meas.isValid) return meas;

  const price = validatePricingStep(draft, pricing);
  if (!price.isValid) return price;

  return { isValid: true, errors: {} };
};
