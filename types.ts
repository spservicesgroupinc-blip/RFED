
export enum CalculationMode {
  BUILDING = 'Building',
  WALLS_ONLY = 'Walls Only',
  FLAT_AREA = 'Flat Area',
  CUSTOM = 'Custom',
}

export enum FoamType {
  OPEN_CELL = 'Open Cell',
  CLOSED_CELL = 'Closed Cell',
}

export enum AreaType {
  WALL = 'Wall',
  ROOF = 'Roof',
}

export interface FoamSettings {
  type: FoamType;
  thickness: number;
  wastePercentage: number;
}

export interface AdditionalArea {
  id?: string;
  description?: string;
  type: AreaType;
  length: number;
  width: number;
}

export interface InventoryItem {
  warehouseItemId?: string;
  id: string;
  name: string;
  quantity: number;
  unit: string;
  unitCost?: number;
}

export interface WarehouseItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  unitCost: number;
}

export interface EquipmentItem {
  id: string;
  name: string;
  status: 'Available' | 'In Use' | 'Maintenance' | 'Lost';
  lastSeen?: {
    customerName: string;
    date: string;
    crewMember: string;
    jobId: string;
  };
}

export interface CompanyProfile {
  companyName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  website: string;
  logoUrl: string;
  crewAccessPin?: string;
}

export interface CustomerProfile {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  email: string;
  phone: string;
  notes: string;
  status: 'Active' | 'Archived' | 'Lead';
}

export interface EstimateExpenses {
  manHours: number;
  laborRate?: number;
  tripCharge: number;
  fuelSurcharge: number;
  other: {
    description: string;
    amount: number;
  };
}

export type EstimateStep = 'customer' | 'measurements' | 'pricing' | 'review';

export type EstimateLineSource =
  | 'wall'
  | 'roof'
  | 'materials'
  | 'labor'
  | 'trip'
  | 'fuel'
  | 'other'
  | 'custom';

export interface InvoiceLineItem {
  id: string;
  item: string;
  description: string;
  qty: string;
  amount: number;
  sourceKey?: EstimateLineSource;
  isEdited?: boolean;
  calculatedAmount?: number;
}

export interface EstimateLineOverride {
  sourceKey: Exclude<EstimateLineSource, 'custom'>;
  item?: string;
  description?: string;
  qty?: string;
  amount?: number;
  removed?: boolean;
  baseCalculatedAmount?: number;
}

export interface EstimateDraftInputs {
  length: string;
  width: string;
  wallHeight: string;
  roofPitch: string;
  pitchFormat: 'rise' | 'deg' | 'flat';
  wallThickness: string;
  roofThickness: string;
  wallWaste: string;
  roofWaste: string;
  wallSqFtRate: string;
  roofSqFtRate: string;
  manHours: string;
  laborRate: string;
  tripCharge: string;
  fuelSurcharge: string;
  otherAmount: string;
}

export interface EstimateDraft {
  draftId: string;
  editingEstimateId: string | null;
  baseVersionSignature?: string;
  existingStatus?: EstimateRecord['status'];
  existingRecordSnapshot?: Partial<EstimateRecord>;
  step: EstimateStep;
  completedSteps: EstimateStep[];
  customer: CustomerProfile;
  isNewCustomer: boolean;
  mode: CalculationMode;
  inputs: EstimateDraftInputs;
  includeGables: boolean;
  isMetalSurface: boolean;
  additionalAreas: AdditionalArea[];
  wallSettings: FoamSettings;
  roofSettings: FoamSettings;
  pricingMode: 'level_pricing' | 'sqft_pricing';
  sqFtRates: { wall: number; roof: number };
  expenses: EstimateExpenses;
  inventory: InventoryItem[];
  jobEquipment: EquipmentItem[];
  lineOverrides: Record<string, EstimateLineOverride>;
  customLines: InvoiceLineItem[];
  showPricing: boolean;
  jobNotes: string;
  scheduledDate: string;
  invoiceDate: string;
  invoiceNumber: string;
  paymentTerms: string;
  updatedAt: string;
}

export interface EstimatePricingLine extends InvoiceLineItem {
  sourceKey: EstimateLineSource;
  isEdited: boolean;
  calculatedAmount: number;
  hasRecalculationDelta: boolean;
}

export interface EstimatePricingSummary {
  results: CalculationResults;
  generatedLines: EstimatePricingLine[];
  finalLines: EstimatePricingLine[];
  removedGeneratedLines: EstimatePricingLine[];
  foamCost: number;
  wallCost: number;
  roofCost: number;
  materialsCost: number;
  laborCost: number;
  feesCost: number;
  internalCost: number;
  calculatedCustomerTotal: number;
  finalCustomerTotal: number;
  estimatedProfit: number;
  estimatedMargin: number;
  hasManualOverrides: boolean;
  hasCoverage: boolean;
}

export interface MaterialUsageLogEntry {
  id?: string;
  date: string;
  jobId?: string;
  customerName: string;
  materialName: string;
  quantity: number;
  unit: string;
  loggedBy: string;
}

export interface PurchaseOrderItem {
  description: string;
  quantity: number;
  unitCost: number;
  total: number;
  type: 'open_cell' | 'closed_cell' | 'inventory';
  inventoryId?: string;
}

export interface PurchaseOrder {
  id: string;
  date: string;
  vendorName: string;
  status: 'Draft' | 'Sent' | 'Received' | 'Cancelled';
  items: PurchaseOrderItem[];
  totalCost: number;
  notes?: string;
}

export interface CalculationResults {
  perimeter: number;
  slopeFactor: number;
  baseWallArea: number;
  gableArea: number;
  totalWallArea: number;
  baseRoofArea: number;
  totalRoofArea: number;
  
  wallBdFt: number;
  roofBdFt: number;
  
  totalOpenCellBdFt: number;
  totalClosedCellBdFt: number;
  
  openCellSets: number;
  closedCellSets: number;

  // Added Stroke Counts
  openCellStrokes: number;
  closedCellStrokes: number;

  openCellCost: number;
  closedCellCost: number;
  
  inventoryCost: number; 

  laborCost: number;
  miscExpenses: number;
  materialCost: number; 
  totalCost: number; 
}

export interface EstimateRecord {
  id: string;
  customerId: string;
  date: string;
  
  customer: CustomerProfile;
  
  status: 'Draft' | 'Work Order' | 'Invoiced' | 'Paid' | 'Archived';
  executionStatus: 'Not Started' | 'In Progress' | 'Completed';
  
  inputs: {
    mode: CalculationMode;
    length: number;
    width: number;
    wallHeight: number;
    roofPitch: string;
    includeGables: boolean;
    isMetalSurface: boolean;
    additionalAreas: AdditionalArea[];
  };
  
  results: CalculationResults;
  
  materials: {
    openCellSets: number;
    closedCellSets: number;
    openCellStrokes?: number;
    closedCellStrokes?: number;
    inventory: InventoryItem[];
    equipment: EquipmentItem[];
  };
  
  totalValue: number;
  
  wallSettings: FoamSettings;
  roofSettings: FoamSettings;
  expenses: EstimateExpenses;
  
  notes?: string;
  pricingMode?: 'level_pricing' | 'sqft_pricing';
  sqFtRates?: {
    wall: number;
    roof: number;
  };
  showPricing?: boolean;
  
  scheduledDate?: string;
  invoiceDate?: string;
  invoiceNumber?: string;
  paymentTerms?: string;
  
  estimateLines?: InvoiceLineItem[];
  lineOverrides?: Record<string, EstimateLineOverride>;
  customLines?: InvoiceLineItem[];
  invoiceLines?: InvoiceLineItem[];
  workOrderLines?: InvoiceLineItem[];
  
  actuals?: {
    openCellSets: number;
    closedCellSets: number;
    openCellStrokes?: number;
    closedCellStrokes?: number;
    laborHours: number;
    inventory: InventoryItem[];
    notes: string;
    completedBy?: string;
    completionDate?: string;
    lastStartedAt?: string;
  };
  
  financials?: {
    revenue: number;
    totalCOGS: number;
    chemicalCost: number;
    laborCost: number;
    inventoryCost: number;
    miscCost: number;
    netProfit: number;
    margin: number;
  };
  
  workOrderSheetUrl?: string;
  pdfLink?: string;
  sitePhotos?: string[];
  inventoryProcessed?: boolean;
  completionVersion?: number;
  materialCommitment?: Pick<EstimateRecord["materials"], "openCellSets" | "closedCellSets" | "inventory">;
  assignedMemberIds?: string[];
  lastModified?: string;
  updatedAt?: string;
}

export interface CalculatorState {
  mode: CalculationMode;
  length: number;
  width: number;
  wallHeight: number;
  roofPitch: string;
  includeGables: boolean;
  isMetalSurface: boolean; 
  wallSettings: FoamSettings;
  roofSettings: FoamSettings;
  yields: {
    openCell: number;
    closedCell: number;
    // Added Stroke Config
    openCellStrokes: number;
    closedCellStrokes: number;
  };
  costs: {
    openCell: number;
    closedCell: number;
    laborRate: number;
  };
  supplyOptions?: Pick<WarehouseItem, 'id' | 'name' | 'unit'>[];
  warehouse: {
    openCellSets: number;
    closedCellSets: number;
    items: WarehouseItem[]; 
  };
  equipment: EquipmentItem[]; 
  showPricing: boolean;
  additionalAreas: AdditionalArea[];
  inventory: InventoryItem[]; 
  jobEquipment: EquipmentItem[]; 
  companyProfile: CompanyProfile;
  
  customers: CustomerProfile[]; 
  customerProfile: CustomerProfile; 
  
  pricingMode: 'level_pricing' | 'sqft_pricing';
  sqFtRates: {
    wall: number;
    roof: number;
  };

  expenses: EstimateExpenses;
  savedEstimates: EstimateRecord[];
  purchaseOrders?: PurchaseOrder[];
  materialLogs?: MaterialUsageLogEntry[]; 
  
  lifetimeUsage: {
    openCell: number;
    closedCell: number;
  };

  jobNotes?: string;
  scheduledDate?: string;
  invoiceDate?: string;
  invoiceNumber?: string; 
  paymentTerms?: string;
}

export interface UserSession {
  userId: string;
  memberId?: string;
  username: string;
  displayName: string;
  companyName: string;
  email: string;
  emailVerified: boolean;
  spreadsheetId: string;
  folderId?: string;
  role: 'admin' | 'crew';
  authProvider: 'workos';
}

export interface WorkosIdentitySummary {
  id: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

export interface PendingInviteSummary {
  inviteId: string;
  companyName: string;
  role: 'admin' | 'crew';
  displayName: string;
  expiresAt: number;
}

export interface ConvexVerifiedIdentity {
  needsLegacyVerification?: boolean;
  workosUserId: string;
  email: string;
  emailLower: string;
  emailVerified: boolean;
  displayName: string;
}

export type WorkspaceContextResult =
  | {
      status: 'active';
      identity: ConvexVerifiedIdentity;
      role: 'admin' | 'crew';
      memberId: string;
      company: { id: string; companyName: string; username: string };
    }
  | {
      status: 'migrate_owner';
      identity: ConvexVerifiedIdentity;
      company: { id: string; companyName: string; username: string };
    }
  | {
      status: 'invited';
      identity: ConvexVerifiedIdentity;
      pendingInvites: PendingInviteSummary[];
    }
  | {
      status: 'needs_onboarding';
      identity: ConvexVerifiedIdentity;
      emailVerificationRequired: boolean;
      claimableCompany: { id: string; companyName: string } | null;
    }
  | {
      status: 'revoked';
      identity: ConvexVerifiedIdentity;
    };

export interface TeamMemberRecord {
  id: string;
  workosUserId: string;
  email: string;
  displayName: string;
  role: 'admin' | 'crew';
  status: 'active' | 'revoked';
  joinedAt: number;
  lastActiveAt?: number;
  revokedAt?: number;
  isSelf: boolean;
}

export interface TeamInviteRecord {
  id: string;
  email: string;
  displayName: string;
  role: 'admin' | 'crew';
  createdAt: number;
  expiresAt: number;
}

export interface TeamActivityRecord {
  id: string;
  type: 'time_log' | 'material_log';
  actor: string;
  summary: string;
  timestamp: number;
}

export interface TeamAndActivityData {
  members: TeamMemberRecord[];
  invites: TeamInviteRecord[];
  recentActivity: TeamActivityRecord[];
}

