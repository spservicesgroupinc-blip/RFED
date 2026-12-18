
import { jsPDF } from 'jspdf';
import autoTableModule from 'jspdf-autotable';
import { CalculatorState, CalculationResults, EstimateRecord, FoamType, PurchaseOrder } from '../types';
import { formatScopeSummary, getSavedEstimateDisplayLines, roundCents } from './estimatePricing';

const runAutoTable: typeof autoTableModule =
  typeof autoTableModule === 'function'
    ? autoTableModule
    : ((autoTableModule as any)?.default as typeof autoTableModule);

const BRAND_COLOR: [number, number, number] = [15, 23, 42]; // Slate 900 (Black/Dark Blue)
const ACCENT_COLOR: [number, number, number] = [227, 6, 19]; // RFE Red (#E30613)

const formatCurrency = (val: number) => {
  const safe = Number.isFinite(val) ? val : 0;
  return `$${safe.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const sanitizeFilename = (raw: string): string => {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'document';
};

const savePdfSafely = (doc: jsPDF, filename: string): void => {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    doc.save(filename);
    return;
  }

  // Explicitly trigger a blob anchor download so sandboxed iframes or mobile browsers
  // never fall back to navigating the current window to a blob: URL (blank screen).
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup errors
      }
    }, 30000);
  }
};

const getImageData = (url: string, timeoutMs = 4000): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Image loading unavailable'));
      return;
    }
    let settled = false;
    const img = new Image();
    img.crossOrigin = 'Anonymous';

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      reject(new Error('Logo image load timed out'));
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        if (!img.width || !img.height) {
          reject(new Error('Invalid logo image dimensions'));
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } else {
          reject(new Error('Canvas context failed'));
        }
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    };
    img.src = url;
  });
};

const drawCompanyHeader = async (doc: jsPDF, state: CalculatorState, title: string) => {
  const pageWidth = doc.internal.pageSize.width;
  const profile = state.companyProfile || ({} as CalculatorState['companyProfile']);

  // Logo
  if (profile.logoUrl) {
    try {
      let logoData = profile.logoUrl;

      // If it is a remote URL, fetch and convert to base64 with timeout protection
      if (logoData.startsWith('http')) {
        try {
          logoData = await getImageData(logoData);
        } catch (err) {
          console.warn('Failed to load remote logo for PDF', err);
          logoData = '';
        }
      }

      if (logoData) {
        const imgProps = doc.getImageProperties(logoData);
        if (imgProps && imgProps.width > 0 && imgProps.height > 0) {
          const ratio = imgProps.height / imgProps.width;
          const width = 40;
          const height = Math.min(30, width * ratio);
          doc.addImage(logoData, 'PNG', 15, 15, width, height);
        }
      }
    } catch (e) {
      console.error('Error adding logo', e);
    }
  }

  // Company Info
  doc.setFontSize(18);
  doc.setTextColor(BRAND_COLOR[0], BRAND_COLOR[1], BRAND_COLOR[2]);
  doc.text(String(profile.companyName || title), pageWidth - 15, 25, { align: 'right' });

  doc.setFontSize(10);
  doc.setTextColor(100);
  let yPos = 32;
  const cityStateZip = [
    profile.city ? `${profile.city},` : '',
    profile.state || '',
    profile.zip || '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  const companyLines = [
    profile.addressLine1,
    profile.addressLine2,
    cityStateZip,
    profile.phone,
    profile.email,
    profile.website,
  ]
    .map((line) => (typeof line === 'string' ? line.trim() : ''))
    .filter(Boolean);

  companyLines.forEach((line) => {
    doc.text(line, pageWidth - 15, yPos, { align: 'right' });
    yPos += 5;
  });

  return Math.max(yPos, 40) + 10;
};

const drawCustomerBox = (
  doc: jsPDF,
  customer: any,
  startY: number,
  title: string,
  metaData: { date: string; label: string; value: string; terms?: string }
) => {
  const pageWidth = doc.internal.pageSize.width;
  const safeCustomer = customer || {};

  doc.setFillColor(241, 245, 249); // Slate 100
  doc.roundedRect(15, startY, pageWidth - 30, 35, 3, 3, 'F');

  doc.setFontSize(14);
  doc.setTextColor(BRAND_COLOR[0], BRAND_COLOR[1], BRAND_COLOR[2]);
  doc.text(title, 20, startY + 10);

  doc.setFontSize(11);
  doc.setTextColor(0);
  doc.text(String(safeCustomer.name || 'Valued Customer'), 20, startY + 18);
  doc.setFontSize(10);
  doc.setTextColor(60);
  doc.text(String(safeCustomer.address || ''), 20, startY + 23);
  const custCityLine = [safeCustomer.city, safeCustomer.state, safeCustomer.zip]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(' ');
  doc.text(custCityLine, 20, startY + 28);

  const parsedDate = new Date(metaData.date);
  const formattedDate = Number.isNaN(parsedDate.getTime())
    ? new Date().toLocaleDateString()
    : parsedDate.toLocaleDateString();

  doc.setFontSize(10);
  doc.text(`Date: ${formattedDate}`, pageWidth - 25, startY + 10, { align: 'right' });
  doc.text(`${metaData.label}: ${metaData.value}`, pageWidth - 25, startY + 15, { align: 'right' });

  if (metaData.terms) {
    doc.setFont(undefined, 'bold');
    doc.text(`Terms: ${metaData.terms}`, pageWidth - 25, startY + 22, { align: 'right' });
    doc.setFont(undefined, 'normal');
  }
};

// Builder function that returns the doc object (exported for automated regression tests)
export const buildDocumentPDF = async (
  state: CalculatorState,
  results: CalculationResults,
  type: 'ESTIMATE' | 'INVOICE' | 'RECEIPT',
  record?: EstimateRecord
) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;

  const customer = record?.customer || state.customerProfile;
  const wallSettings = record?.wallSettings || state.wallSettings;
  const roofSettings = record?.roofSettings || state.roofSettings;
  const inventory = record?.materials?.inventory || state.inventory || [];
  const pricingMode = record ? record.pricingMode || 'level_pricing' : state.pricingMode;
  const sqFtRates = record ? record.sqFtRates || { wall: 0, roof: 0 } : state.sqFtRates;
  const safeResults = record?.results || results;

  // Logic for dates: Invoices use 'invoiceDate', Estimates use 'date' (created)
  let displayDate = record?.date || new Date().toISOString();
  if (type === 'INVOICE' && record?.invoiceDate) {
    displayDate = record.invoiceDate;
  }

  let docTitle = 'Spray Foam Estimate';
  if (type === 'INVOICE') docTitle = 'INVOICE';
  if (type === 'RECEIPT') docTitle = 'PAYMENT RECEIPT';

  const metaLabel = type === 'ESTIMATE' ? 'Estimate #' : 'Invoice #';
  const metaValue =
    (type === 'INVOICE' || type === 'RECEIPT') && record?.invoiceNumber
      ? record.invoiceNumber
      : record?.id?.substring(0, 8).toUpperCase() || Math.floor(Math.random() * 10000) + 1000;

  let yPos = await drawCompanyHeader(doc, state, docTitle);
  drawCustomerBox(doc, customer, yPos, type === 'ESTIMATE' ? 'Estimate For:' : 'Bill To:', {
    date: displayDate,
    label: metaLabel,
    value: String(metaValue),
    terms: type === 'INVOICE' ? record?.paymentTerms || 'Due on Receipt' : undefined,
  });

  yPos += 45;
  doc.setFontSize(12);
  doc.setTextColor(BRAND_COLOR[0], BRAND_COLOR[1], BRAND_COLOR[2]);
  doc.text('Job Configuration', 15, yPos);
  yPos += 5;

  const effectiveInputs = record?.inputs || {
    mode: state.mode,
    length: state.length,
    width: state.width,
    wallHeight: state.wallHeight,
    roofPitch: state.roofPitch,
    includeGables: state.includeGables,
    isMetalSurface: state.isMetalSurface,
    additionalAreas: state.additionalAreas,
  };
  const scopeDescription = formatScopeSummary(effectiveInputs);
  const metalFactorDisplay = effectiveInputs.isMetalSurface ? 'Yes (+15%)' : 'No';
  const showPricing = record?.showPricing ?? state.showPricing;
  const totalSprayArea = Math.round(
    (safeResults?.totalWallArea || 0) + (safeResults?.totalRoofArea || 0)
  );

  runAutoTable(doc, {
    startY: yPos,
    head: [['Project Scope', 'Metal Surface Adjustment', 'Total Spray Area']],
    body: [[scopeDescription, metalFactorDisplay, `${totalSprayArea.toLocaleString()} sq ft`]],
    theme: 'striped',
    headStyles: { fillColor: ACCENT_COLOR },
    styles: { fontSize: 9 },
  });

  // @ts-ignore
  let finalY = (doc.lastAutoTable?.finalY ?? yPos + 20) + 15;
  doc.setFontSize(12);
  doc.text(type === 'ESTIMATE' ? 'Estimate Breakdown' : 'Invoice Details', 15, finalY);
  finalY += 5;

  let tableRows: string[][] = [];
  let authoritativeTotal = safeResults?.totalCost || 0;

  if (type === 'ESTIMATE' && record) {
    // Single source of truth for saved estimates (preserves manual edits & combined Materials line)
    const display = getSavedEstimateDisplayLines(record, state.yields, state.costs);
    tableRows = display.lines.map((line) => [
      String(line.item ?? ''),
      String(line.description ?? ''),
      String(line.qty ?? ''),
      showPricing ? formatCurrency(Number(line.amount) || 0) : '-',
    ]);
    authoritativeTotal = display.totalValue;
  } else {
    const customLines = type === 'ESTIMATE' ? record?.estimateLines : record?.invoiceLines;

    if (customLines && customLines.length > 0) {
      tableRows = customLines.map((line) => [
        String(line.item ?? ''),
        String(line.description ?? ''),
        String(line.qty ?? ''),
        showPricing ? formatCurrency(Number(line.amount) || 0) : '-',
      ]);
      authoritativeTotal = customLines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
    } else {
      // Fallback: Automatic Generation
      if ((safeResults?.wallBdFt || 0) > 0) {
        const foamType = wallSettings.type;
        let lineCost = 0;
        if (pricingMode === 'sqft_pricing') {
          lineCost = roundCents((safeResults?.totalWallArea || 0) * (sqFtRates.wall || 0));
        } else {
          const costPerSet =
            foamType === FoamType.OPEN_CELL ? state.costs.openCell : state.costs.closedCell;
          const yieldPerSet =
            foamType === FoamType.OPEN_CELL ? state.yields.openCell : state.yields.closedCell;
          lineCost =
            yieldPerSet > 0 ? roundCents(((safeResults?.wallBdFt || 0) / yieldPerSet) * costPerSet) : 0;
        }
        tableRows.push([
          pricingMode === 'sqft_pricing' ? 'Walls' : 'Wall insulation',
          `${wallSettings.thickness}" ${foamType} spray foam`,
          `${Math.round(safeResults?.totalWallArea || 0).toLocaleString()} ft²`,
          showPricing ? formatCurrency(lineCost) : '-',
        ]);
      }

      if ((safeResults?.roofBdFt || 0) > 0) {
        const foamType = roofSettings.type;
        let lineCost = 0;
        if (pricingMode === 'sqft_pricing') {
          lineCost = roundCents((safeResults?.totalRoofArea || 0) * (sqFtRates.roof || 0));
        } else {
          const costPerSet =
            foamType === FoamType.OPEN_CELL ? state.costs.openCell : state.costs.closedCell;
          const yieldPerSet =
            foamType === FoamType.OPEN_CELL ? state.yields.openCell : state.yields.closedCell;
          lineCost =
            yieldPerSet > 0 ? roundCents(((safeResults?.roofBdFt || 0) / yieldPerSet) * costPerSet) : 0;
        }
        tableRows.push([
          pricingMode === 'sqft_pricing' ? 'Roof' : 'Roof insulation',
          `${roofSettings.thickness}" ${foamType} spray foam`,
          `${Math.round(safeResults?.totalRoofArea || 0).toLocaleString()} ft²`,
          showPricing ? formatCurrency(lineCost) : '-',
        ]);
      }

      const materialsCost = roundCents(
        inventory.reduce(
          (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitCost) || 0),
          0
        )
      );
      if (materialsCost > 0) {
        const matNames = inventory.map((i) => i.name).filter(Boolean);
        tableRows.push([
          'Materials',
          matNames.length > 0 ? matNames.slice(0, 3).join(', ') : 'Job supplies & prep materials',
          `${inventory.length} ${inventory.length === 1 ? 'item' : 'items'}`,
          showPricing ? formatCurrency(materialsCost) : '-',
        ]);
      }

      const expensesObj = record?.expenses || state.expenses;
      if (pricingMode === 'level_pricing' && (safeResults?.laborCost || 0) > 0) {
        tableRows.push([
          'Labor',
          `Installation labor (${expensesObj.manHours} hrs)`,
          `${expensesObj.manHours} hrs`,
          showPricing ? formatCurrency(safeResults?.laborCost || 0) : '-',
        ]);
      }
      if (expensesObj.tripCharge > 0)
        tableRows.push([
          'Trip charge',
          'Travel & mobilization',
          '1',
          showPricing ? formatCurrency(expensesObj.tripCharge) : '-',
        ]);
      if (expensesObj.fuelSurcharge > 0)
        tableRows.push([
          'Fuel surcharge',
          'Equipment fuel & generator',
          '1',
          showPricing ? formatCurrency(expensesObj.fuelSurcharge) : '-',
        ]);
      if (expensesObj.other?.amount !== 0 && expensesObj.other?.amount)
        tableRows.push([
          expensesObj.other.description || 'Additional fee',
          'Additional job fee',
          '1',
          showPricing ? formatCurrency(expensesObj.other.amount) : '-',
        ]);

      if (record?.totalValue) {
        authoritativeTotal = record.totalValue;
      }
    }
  }

  runAutoTable(doc, {
    startY: finalY,
    head: [['Item', 'Description', 'Qty/Area', 'Amount']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: BRAND_COLOR },
    columnStyles: {
      1: { cellWidth: 'auto' },
      3: { halign: 'right' },
    },
    styles: { overflow: 'linebreak', fontSize: 9 },
  });

  if (showPricing) {
    // @ts-ignore
    finalY = (doc.lastAutoTable?.finalY ?? finalY + 20) + 10;
    doc.setFontSize(12);
    doc.setFont(undefined, 'bold');

    doc.text(`Total Due: ${formatCurrency(authoritativeTotal)}`, pageWidth - 15, finalY, {
      align: 'right',
    });

    if (type === 'RECEIPT') {
      finalY += 10;
      doc.setTextColor(22, 163, 74);
      doc.text('PAID IN FULL', pageWidth - 15, finalY, { align: 'right' });
    }
  }

  const pageHeight = doc.internal.pageSize.height;
  doc.setFontSize(8);
  doc.setTextColor(150);
  doc.setFont(undefined, 'normal');

  if (type === 'INVOICE')
    doc.text(
      'Thank you for your business. Payment is due upon receipt.',
      pageWidth / 2,
      pageHeight - 15,
      { align: 'center' }
    );
  else if (type === 'RECEIPT')
    doc.text('Thank you for your payment!', pageWidth / 2, pageHeight - 15, { align: 'center' });
  else
    doc.text(
      'This is an estimate only. Actual material usage may vary based on site conditions.',
      pageWidth / 2,
      pageHeight - 15,
      { align: 'center' }
    );

  doc.text('Generated by RFE Foam Pro', pageWidth / 2, pageHeight - 10, { align: 'center' });

  const customerPart = sanitizeFilename(customer?.name || 'Customer');
  const docPart = sanitizeFilename(docTitle);
  return { doc, filename: `${customerPart}_${docPart}.pdf` };
};

export const generateDocumentPDF = async (
  state: CalculatorState,
  results: CalculationResults,
  type: 'ESTIMATE' | 'INVOICE' | 'RECEIPT',
  record?: EstimateRecord
) => {
  const { doc, filename } = await buildDocumentPDF(state, results, type, record);
  savePdfSafely(doc, filename);
};

export const generateEstimatePDF = async (
  state: CalculatorState,
  results: CalculationResults,
  record?: EstimateRecord
) => {
  return generateDocumentPDF(state, results, 'ESTIMATE', record);
};

// Purchase Order PDF
export const generatePurchaseOrderPDF = async (state: CalculatorState, po: PurchaseOrder) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;
  let yPos = await drawCompanyHeader(doc, state, "PURCHASE ORDER");
  
  doc.setFillColor(ACCENT_COLOR[0], ACCENT_COLOR[1], ACCENT_COLOR[2]); 
  doc.rect(15, yPos, pageWidth - 30, 10, 'F');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.setFont(undefined, 'bold');
  doc.text(`PO #${po.id.substring(0, 8).toUpperCase()}`, 20, yPos + 7);
  doc.text(`DATE: ${new Date(po.date).toLocaleDateString()}`, pageWidth - 20, yPos + 7, { align: 'right' });
  yPos += 20;
  
  doc.setFontSize(14);
  doc.setTextColor(0, 0, 0);
  doc.text("Vendor:", 20, yPos);
  doc.setFont(undefined, 'normal');
  doc.text(po.vendorName, 20, yPos + 7);
  yPos += 20;
  
  const tableRows = po.items.map(item => [item.description, item.quantity, formatCurrency(item.unitCost), formatCurrency(item.total)]);
  
  runAutoTable(doc, {
    startY: yPos,
    head: [['Item Description', 'Qty', 'Unit Cost', 'Total']],
    body: tableRows,
    theme: 'grid',
    headStyles: { fillColor: BRAND_COLOR },
    columnStyles: { 3: { halign: 'right' } }
  });
  
  // @ts-ignore
  let finalY = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(12);
  doc.setFont(undefined, 'bold');
  doc.text(`Total Order Value: ${formatCurrency(po.totalCost)}`, pageWidth - 15, finalY, { align: 'right' });
  
  if (po.notes) {
      finalY += 15;
      doc.setFontSize(10);
      doc.setTextColor(100);
      doc.text("Notes:", 15, finalY);
      doc.setFont(undefined, 'normal');
      doc.text(po.notes, 15, finalY + 5);
  }
  savePdfSafely(doc, `PO_${sanitizeFilename(po.vendorName || 'Vendor')}_${po.id.substring(0, 6)}.pdf`);
};

// Work Order - Designed for Crew (No Pricing)
export const generateWorkOrderPDF = async (state: CalculatorState, record: EstimateRecord) => {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;

  let yPos = await drawCompanyHeader(doc, state, "WORK ORDER");
  
  doc.setFillColor(ACCENT_COLOR[0], ACCENT_COLOR[1], ACCENT_COLOR[2]); 
  doc.rect(15, yPos, pageWidth - 30, 10, 'F');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.setFont(undefined, 'bold');
  doc.text(`JOB #${record.id.substring(0, 8).toUpperCase()}`, 20, yPos + 7);
  doc.text(`CREATED: ${new Date(record.date).toLocaleDateString()}`, pageWidth - 20, yPos + 7, { align: 'right' });
  
  yPos += 15;
  doc.setFontSize(14);
  doc.setTextColor(0, 0, 0);
  doc.text(record.customer.name, 20, yPos);
  doc.setFontSize(11);
  doc.setFont(undefined, 'normal');
  doc.text(record.customer.address, 20, yPos + 5);
  doc.text(`${record.customer.city}, ${record.customer.state} ${record.customer.zip}`, 20, yPos + 10);
  if (record.customer.phone) doc.text(`Phone: ${record.customer.phone}`, 20, yPos + 18);

  if (record.scheduledDate) {
      doc.setFont(undefined, 'bold');
      doc.setTextColor(ACCENT_COLOR[0], ACCENT_COLOR[1], ACCENT_COLOR[2]);
      doc.text(`SCHEDULED: ${new Date(record.scheduledDate).toLocaleDateString()}`, pageWidth - 20, yPos, { align: 'right' });
      doc.setTextColor(0, 0, 0);
  }
  yPos += 30;
  
  // --- CUSTOM WORK ORDER LINES ---
  if (record.workOrderLines && record.workOrderLines.length > 0) {
      doc.setFontSize(12);
      doc.setFont(undefined, 'bold');
      doc.setTextColor(BRAND_COLOR[0], BRAND_COLOR[1], BRAND_COLOR[2]);
      doc.text("JOB SCOPE & MATERIALS", 15, yPos);
      yPos += 5;

      const rows = record.workOrderLines.map(l => [l.item, l.description, l.qty]);
      runAutoTable(doc, {
          startY: yPos,
          head: [['Item', 'Instructions', 'Quantity']],
          body: rows,
          theme: 'grid',
          headStyles: { fillColor: BRAND_COLOR }
      });
      // @ts-ignore
      yPos = doc.lastAutoTable.finalY + 15;

  } else {
      // Fallback Auto-Gen
      doc.setFontSize(12);
      doc.setFont(undefined, 'bold');
      doc.setTextColor(BRAND_COLOR[0], BRAND_COLOR[1], BRAND_COLOR[2]);
      doc.text("INSTALLATION SCOPE", 15, yPos);
      yPos += 5;
      
      const scopeRows = [];
      if (record.results.wallBdFt > 0) {
          scopeRows.push(['WALLS', `${record.wallSettings.type} @ ${record.wallSettings.thickness}"`, `${Math.round(record.results.wallBdFt).toLocaleString()} bdft`]);
      }
      if (record.results.roofBdFt > 0) {
          scopeRows.push(['ROOF/CEILING', `${record.roofSettings.type} @ ${record.roofSettings.thickness}"`, `${Math.round(record.results.roofBdFt).toLocaleString()} bdft`]);
      }
      
      runAutoTable(doc, { startY: yPos, head: [['Area', 'Spec', 'Volume']], body: scopeRows, theme: 'grid', headStyles: { fillColor: BRAND_COLOR } });
      
      // @ts-ignore
      yPos = doc.lastAutoTable.finalY + 15;
      doc.text("MATERIALS & EQUIPMENT", 15, yPos);
      yPos += 5;
      
      const matRows = [];
      if (record.materials.openCellSets > 0) {
          const sets = record.materials.openCellSets;
          // Calculate strokes for default WO if available in results
          const strokes = record.results.openCellStrokes ? ` (${record.results.openCellStrokes.toLocaleString()} Strokes)` : '';
          matRows.push(['Open Cell Foam', `${sets.toFixed(2)} Sets${strokes}`]);
      }
      if (record.materials.closedCellSets > 0) {
          const sets = record.materials.closedCellSets;
          const strokes = record.results.closedCellStrokes ? ` (${record.results.closedCellStrokes.toLocaleString()} Strokes)` : '';
          matRows.push(['Closed Cell Foam', `${sets.toFixed(2)} Sets${strokes}`]);
      }
      record.materials.inventory.forEach(item => matRows.push([item.name, `${item.quantity} ${item.unit}`]));
      if (record.materials.equipment && record.materials.equipment.length > 0) {
          record.materials.equipment.forEach(tool => matRows.push([`EQUIPMENT: ${tool.name}`, "Assigned"]));
      }
      
      runAutoTable(doc, { startY: yPos, head: [['Item', 'Quantity/Status']], body: matRows, theme: 'grid', headStyles: { fillColor: ACCENT_COLOR } });
      // @ts-ignore
      yPos = doc.lastAutoTable.finalY + 15;
  }
  
  if (record.notes) {
      doc.text("CREW NOTES / GATE CODES / INSTRUCTIONS", 15, yPos);
      doc.setFont(undefined, 'normal');
      doc.setFontSize(10);
      doc.setTextColor(0);
      doc.text(record.notes, 15, yPos + 5, { maxWidth: pageWidth - 30 });
  }

  savePdfSafely(doc, `${sanitizeFilename(record.customer?.name || 'Customer')}_WorkOrder.pdf`);
};
