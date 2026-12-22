import * as XLSX from 'xlsx';
import type {
  CommissionAudit,
  FoodCostCatalog,
  FoodCostItem,
  MenuRecipeItem,
  PurchaseOrder,
  PurchaseOrderItem,
  SalesBatch,
  StockBalanceItem,
  StockBalanceSnapshot,
  TopItemMetric,
} from '../src/types/arivu.ts';
import {
  canonicalizeRawMaterialKey,
  extractRecipeIngredientsFromText,
  KNOWN_SKU_RATES_INR,
  parseClosingStockText,
  parsePackSpecFromSkuName,
} from '../src/lib/stockReconciliation.ts';

function toNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[₹,\s]/g, '').replace(/\((.+)\)/, '-$1');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = headers.findIndex((h) => h === candidate || h.includes(candidate));
    if (idx !== -1) return idx;
  }
  return -1;
}

function classifyChannel(raw: string): 'dine_in' | 'swiggy' | 'zomato' | 'takeaway' {
  const s = raw.toLowerCase();
  if (s.includes('swiggy')) return 'swiggy';
  if (s.includes('zomato')) return 'zomato';
  if (s.includes('take') || s.includes('parcel') || s.includes('pick')) return 'takeaway';
  return 'dine_in';
}

function formatExcelDate(raw: unknown): string {
  if (typeof raw === 'number' && raw > 25000 && raw < 70000) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed) {
      const mm = String(parsed.m).padStart(2, '0');
      const dd = String(parsed.d).padStart(2, '0');
      return `${parsed.y}-${mm}-${dd}`;
    }
  }
  const str = String(raw ?? '').trim();
  if (!str) return '';
  const isoMatch = str.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = str.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return str.slice(0, 32);
}

export interface ParsedExcelResult {
  batch: Omit<SalesBatch, 'id' | 'ownerUid'>;
  detectedAudits: Array<Omit<CommissionAudit, 'id' | 'ownerUid'>>;
  sheetNames: string[];
  headersDetected: string[];
}

export function parseSalesWorkbook(
  buffer: Buffer,
  fileName: string,
  sourceType: 'excel' | 'sheets' = 'excel'
): ParsedExcelResult {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  return normalizeSheetsMatrix(workbook, fileName, sourceType);
}

export function normalizeRowsMatrix(
  rowsMatrix: string[][],
  label: string,
  sourceType: 'excel' | 'sheets' = 'sheets'
): Omit<SalesBatch, 'id' | 'ownerUid'> | null {
  if (rowsMatrix.length < 2) return null;
  const headerRow = rowsMatrix[0].map(normalizeHeader);
  const dataRows = rowsMatrix.slice(1).filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
  if (dataRows.length === 0) return null;

  const dateIdx = findColumnIndex(headerRow, ['date', 'order date', 'bill date', 'created', 'day', 'month']);
  const channelIdx = findColumnIndex(headerRow, ['channel', 'source', 'order type', 'aggregator', 'platform', 'type', 'sub order type']);
  const itemIdx = findColumnIndex(headerRow, ['item name', 'item', 'product', 'dish', 'menu item', 'sku', 'particulars']);
  const catIdx = findColumnIndex(headerRow, ['category', 'group', 'department']);
  const qtyIdx = findColumnIndex(headerRow, ['qty', 'quantity', 'units', 'count', 'sold']);
  const grossIdx = findColumnIndex(headerRow, ['gross', 'sub total', 'subtotal', 'item total', 'bill amount', 'amount', 'total sales', 'sales', 'revenue']);
  const netIdx = findColumnIndex(headerRow, ['net', 'net amount', 'net sales', 'net total', 'payout', 'settled', 'final total']);
  const dineInCol = findColumnIndex(headerRow, ['dine in', 'dinein', 'dine']);
  const swiggyCol = findColumnIndex(headerRow, ['swiggy']);
  const zomatoCol = findColumnIndex(headerRow, ['zomato']);
  const takeawayCol = findColumnIndex(headerRow, ['takeaway', 'take away', 'parcel']);

  let totalGross = 0;
  let totalNet = 0;
  let dineInSales = 0;
  let swiggySales = 0;
  let zomatoSales = 0;
  let takeawaySales = 0;
  let minDate = '';
  let maxDate = '';

  const itemMap = new globalThis.Map<string, TopItemMetric>();

  for (const row of dataRows) {
    const dateVal = dateIdx !== -1 ? formatExcelDate(row[dateIdx]) : '';
    if (dateVal && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateVal)) {
      if (!minDate || dateVal < minDate) minDate = dateVal;
      if (!maxDate || dateVal > maxDate) maxDate = dateVal;
    }

    const rowDine = dineInCol !== -1 ? Math.max(0, toNumber(row[dineInCol])) : 0;
    const rowSwiggy = swiggyCol !== -1 ? Math.max(0, toNumber(row[swiggyCol])) : 0;
    const rowZomato = zomatoCol !== -1 ? Math.max(0, toNumber(row[zomatoCol])) : 0;
    const rowTakeaway = takeawayCol !== -1 ? Math.max(0, toNumber(row[takeawayCol])) : 0;

    const splitSum = rowDine + rowSwiggy + rowZomato + rowTakeaway;
    const rawGross = grossIdx !== -1 ? Math.max(0, toNumber(row[grossIdx])) : splitSum;
    const rawNet = netIdx !== -1 ? Math.max(0, toNumber(row[netIdx])) : rawGross;

    const effectiveGross = rawGross > 0 ? rawGross : splitSum;
    const effectiveNet = rawNet > 0 ? rawNet : effectiveGross;

    totalGross += effectiveGross;
    totalNet += effectiveNet;

    if (splitSum > 0) {
      dineInSales += rowDine;
      swiggySales += rowSwiggy;
      zomatoSales += rowZomato;
      takeawaySales += rowTakeaway;
    } else if (channelIdx !== -1) {
      const ch = classifyChannel(String(row[channelIdx] ?? ''));
      if (ch === 'swiggy') swiggySales += effectiveGross;
      else if (ch === 'zomato') zomatoSales += effectiveGross;
      else if (ch === 'takeaway') takeawaySales += effectiveGross;
      else dineInSales += effectiveGross;
    } else {
      dineInSales += effectiveGross;
    }

    if (itemIdx !== -1) {
      const itemName = String(row[itemIdx] ?? '').trim();
      if (itemName && !itemName.toLowerCase().includes('total')) {
        const qty = qtyIdx !== -1 ? Math.max(1, toNumber(row[qtyIdx])) : 1;
        const category = catIdx !== -1 ? String(row[catIdx] ?? 'Menu').trim() || 'Menu' : 'Menu';
        const chLabel = channelIdx !== -1 ? String(row[channelIdx] ?? 'Mixed').trim() || 'Mixed' : 'Mixed';
        const existing = itemMap.get(itemName.toLowerCase());
        if (existing) {
          existing.qty += qty;
          existing.revenue += effectiveGross;
        } else {
          itemMap.set(itemName.toLowerCase(), {
            name: itemName.slice(0, 80),
            category: category.slice(0, 40),
            qty,
            revenue: effectiveGross,
            channel: chLabel.slice(0, 32),
          });
        }
      }
    }
  }

  const topItems = Array.from(itemMap.values())
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, 35)
    .map((item) => ({
      ...item,
      qty: Math.round(item.qty),
      revenue: Math.round(item.revenue * 100) / 100,
    }));

  return {
    sourceType,
    label: label.slice(0, 150),
    periodStart: minDate,
    periodEnd: maxDate,
    totalGross: Math.round(totalGross * 100) / 100,
    totalNet: Math.round(totalNet * 100) / 100,
    dineInSales: Math.round(dineInSales * 100) / 100,
    swiggySales: Math.round(swiggySales * 100) / 100,
    zomatoSales: Math.round(zomatoSales * 100) / 100,
    takeawaySales: Math.round(takeawaySales * 100) / 100,
    rowCount: dataRows.length,
    topItems,
  };
}

function normalizeSheetsMatrix(
  workbook: XLSX.WorkBook,
  fileName: string,
  sourceType: 'excel' | 'sheets'
): ParsedExcelResult {
  const sheetNames = workbook.SheetNames;
  let totalGross = 0;
  let totalNet = 0;
  let dineInSales = 0;
  let swiggySales = 0;
  let zomatoSales = 0;
  let takeawaySales = 0;
  let rowCount = 0;
  let periodStart = '';
  let periodEnd = '';
  let headersDetected: string[] = [];

  const mergedItems = new globalThis.Map<string, TopItemMetric>();
  const detectedAudits: Array<Omit<CommissionAudit, 'id' | 'ownerUid'>> = [];

  for (const sheetName of sheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (rawMatrix.length < 2) continue;

    // Locate the first header-like row (at least 2 non-empty cells)
    let headerRowIdx = 0;
    for (let i = 0; i < Math.min(10, rawMatrix.length); i++) {
      const nonEmpty = rawMatrix[i].filter((c) => String(c ?? '').trim() !== '').length;
      if (nonEmpty >= 2) {
        headerRowIdx = i;
        break;
      }
    }

    const strMatrix = rawMatrix.slice(headerRowIdx).map((row) => row.map((cell) => String(cell ?? '').trim()));
    if (headersDetected.length === 0 && strMatrix[0]) {
      headersDetected = strMatrix[0].filter(Boolean);
    }

    const headersNorm = strMatrix[0].map(normalizeHeader);
    const commIdx = findColumnIndex(headersNorm, ['commission', 'service fee', 'swiggy fee', 'zomato fee', 'platform fee']);
    const payoutIdx = findColumnIndex(headersNorm, ['net payout', 'payout', 'settled amount', 'bank settlement']);
    const grossIdx = findColumnIndex(headersNorm, ['gross', 'order value', 'item total', 'total sales', 'subtotal']);
    const gstIdx = findColumnIndex(headersNorm, ['gst', 'tax', 'tcs', 'tds']);
    const discIdx = findColumnIndex(headersNorm, ['discount', 'promo', 'ads', 'ad spend', 'offer']);
    const platformIdx = findColumnIndex(headersNorm, ['platform', 'aggregator', 'channel', 'source']);

    if (commIdx !== -1 && (payoutIdx !== -1 || grossIdx !== -1)) {
      let swGross = 0, swComm = 0, swGst = 0, swDisc = 0, swNet = 0;
      let zoGross = 0, zoComm = 0, zoGst = 0, zoDisc = 0, zoNet = 0;
      for (const row of strMatrix.slice(1)) {
        const platText = `${sheetName} ${platformIdx !== -1 ? row[platformIdx] : ''}`.toLowerCase();
        const gross = grossIdx !== -1 ? Math.max(0, toNumber(row[grossIdx])) : 0;
        const comm = Math.max(0, toNumber(row[commIdx]));
        const gst = gstIdx !== -1 ? Math.max(0, toNumber(row[gstIdx])) : 0;
        const disc = discIdx !== -1 ? Math.max(0, toNumber(row[discIdx])) : 0;
        const payout = payoutIdx !== -1 ? toNumber(row[payoutIdx]) : Math.max(0, gross - comm - gst - disc);

        if (platText.includes('zomato')) {
          zoGross += gross; zoComm += comm; zoGst += gst; zoDisc += disc; zoNet += payout;
        } else {
          swGross += gross; swComm += comm; swGst += gst; swDisc += disc; swNet += payout;
        }
      }
      if (swGross > 0 || swComm > 0) {
        const eff = swGross > 0 ? Math.min(100, Math.max(0, ((swGross - swNet) / swGross) * 100)) : 0;
        detectedAudits.push({
          platform: 'swiggy',
          periodLabel: `${fileName} (${sheetName})`.slice(0, 110),
          grossSales: Math.round(swGross * 100) / 100,
          commissionFee: Math.round(swComm * 100) / 100,
          gstAndTaxes: Math.round(swGst * 100) / 100,
          discountsAndAds: Math.round(swDisc * 100) / 100,
          netPayout: Math.round(swNet * 100) / 100,
          effectiveDeductionPct: Math.round(eff * 10) / 10,
          sourceSubject: `Excel Upload: ${fileName}`.slice(0, 220),
        });
      }
      if (zoGross > 0 || zoComm > 0) {
        const eff = zoGross > 0 ? Math.min(100, Math.max(0, ((zoGross - zoNet) / zoGross) * 100)) : 0;
        detectedAudits.push({
          platform: 'zomato',
          periodLabel: `${fileName} (${sheetName})`.slice(0, 110),
          grossSales: Math.round(zoGross * 100) / 100,
          commissionFee: Math.round(zoComm * 100) / 100,
          gstAndTaxes: Math.round(zoGst * 100) / 100,
          discountsAndAds: Math.round(zoDisc * 100) / 100,
          netPayout: Math.round(zoNet * 100) / 100,
          effectiveDeductionPct: Math.round(eff * 10) / 10,
          sourceSubject: `Excel Upload: ${fileName}`.slice(0, 220),
        });
      }
    }

    const batchPart = normalizeRowsMatrix(strMatrix, fileName, sourceType);
    if (batchPart) {
      totalGross += batchPart.totalGross;
      totalNet += batchPart.totalNet;
      dineInSales += batchPart.dineInSales;
      swiggySales += batchPart.swiggySales;
      zomatoSales += batchPart.zomatoSales;
      takeawaySales += batchPart.takeawaySales;
      rowCount += batchPart.rowCount;
      if (batchPart.periodStart && (!periodStart || batchPart.periodStart < periodStart)) {
        periodStart = batchPart.periodStart;
      }
      if (batchPart.periodEnd && (!periodEnd || batchPart.periodEnd > periodEnd)) {
        periodEnd = batchPart.periodEnd;
      }
      for (const item of batchPart.topItems) {
        const key = item.name.toLowerCase();
        const prev = mergedItems.get(key);
        if (prev) {
          prev.qty += item.qty;
          prev.revenue += item.revenue;
        } else {
          mergedItems.set(key, { ...item });
        }
      }
    }
  }

  const topItems = Array.from(mergedItems.values())
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, 35)
    .map((item) => ({
      ...item,
      qty: Math.round(item.qty),
      revenue: Math.round(item.revenue * 100) / 100,
    }));

  return {
    batch: {
      sourceType,
      label: fileName.slice(0, 150),
      periodStart,
      periodEnd,
      totalGross: Math.round(totalGross * 100) / 100,
      totalNet: Math.round(totalNet * 100) / 100,
      dineInSales: Math.round(dineInSales * 100) / 100,
      swiggySales: Math.round(swiggySales * 100) / 100,
      zomatoSales: Math.round(zomatoSales * 100) / 100,
      takeawaySales: Math.round(takeawaySales * 100) / 100,
      rowCount,
      topItems,
    },
    detectedAudits,
    sheetNames,
    headersDetected: headersDetected.slice(0, 20),
  };
}

export function workbookToCsvText(buffer: Buffer): string {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const chunks: string[] = [];
  for (const sheetName of workbook.SheetNames.slice(0, 3)) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false });
    if (csv.trim()) {
      chunks.push(`--- Sheet: ${sheetName} ---\n${csv.slice(0, 6000)}`);
    }
  }
  return chunks.join('\n\n').slice(0, 14000);
}

export function parsePurchaseOrderWorkbook(
  buffer: Buffer,
  fileName: string,
  sourceType: 'upload' | 'gmail'
): { po: Omit<PurchaseOrder, 'id' | 'ownerUid'> | null; rawCsvText: string } {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const rawCsvText = workbookToCsvText(buffer);

  let poNumber = '';
  let orderDate = '';
  let deliveryDate = '';
  let vendorName = 'Meat N Eat Franchise';
  let declaredTotal = 0;
  let declaredTax = 0;
  const items: PurchaseOrderItem[] = [];

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (rawMatrix.length === 0) continue;

    // Scan top metadata rows for PO number, dates, vendor
    for (let r = 0; r < Math.min(18, rawMatrix.length); r++) {
      const rowStr = rawMatrix[r].map((c) => String(c ?? '').trim()).filter(Boolean).join(' | ');
      if (!rowStr) continue;
      if (!poNumber) {
        const poMatch = rowStr.match(/(?:po\s*(?:no|number|#)|order\s*(?:no|id)|invoice\s*(?:no|#))[:\s#-]*([a-zA-Z0-9/_-]{3,40})/i);
        if (poMatch) poNumber = poMatch[1];
      }
      if (!orderDate) {
        const odMatch = rowStr.match(/(?:po\s*date|order\s*date|date)[:\s-]*(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/i);
        if (odMatch) orderDate = formatExcelDate(odMatch[1]);
      }
      if (!deliveryDate) {
        const ddMatch = rowStr.match(/(?:delivery\s*date|dispatch\s*date|expected)[:\s-]*(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/i);
        if (ddMatch) deliveryDate = formatExcelDate(ddMatch[1]);
      }
      const lowerRow = rowStr.toLowerCase();
      if (lowerRow.includes('vendor') || lowerRow.includes('supplier') || lowerRow.includes('from:')) {
        const cleaned = rowStr.replace(/(?:vendor|supplier|from)[:\s-]*/i, '').trim();
        if (cleaned.length >= 3 && cleaned.length <= 80) vendorName = cleaned;
      }
    }

    // Locate item table header row
    let headerIdx = -1;
    for (let r = 0; r < Math.min(25, rawMatrix.length); r++) {
      const norm = rawMatrix[r].map(normalizeHeader);
      const hasItemCol =
        findColumnIndex(norm, [
          'raw material',
          'description of goods',
          'item name',
          'item',
          'product',
          'description',
          'particulars',
          'material',
          'sku name',
        ]) !== -1;
      const hasQtyCol =
        findColumnIndex(norm, ['qty', 'quantity', 'order qty', 'ordered qty', 'units', 'nos', 'pcs', 'kg']) !== -1;
      if (hasItemCol && hasQtyCol) {
        headerIdx = r;
        break;
      }
    }

    if (headerIdx === -1) continue;

    const headersNorm = rawMatrix[headerIdx].map(normalizeHeader);
    const itemCol = findColumnIndex(headersNorm, [
      'raw material',
      'description of goods',
      'item name',
      'item',
      'product',
      'description',
      'particulars',
      'material',
      'sku name',
    ]);
    const skuCol = findColumnIndex(headersNorm, ['sku', 'item code', 'code', 'hsn sac', 'hsn', 'material code']);
    const catCol = findColumnIndex(headersNorm, ['category', 'group', 'department']);
    const qtyCol = findColumnIndex(headersNorm, ['ordered qty', 'order qty', 'qty', 'quantity', 'units', 'nos', 'pcs']);
    const unitCol = findColumnIndex(headersNorm, ['uom', 'unit', 'pack']);
    const rateCol = findColumnIndex(headersNorm, ['unit price', 'rate', 'price', 'cost', 'mrp', 'basic rate']);
    const taxCol = findColumnIndex(headersNorm, ['gst', 'tax', 'vat', 'igst', 'cgst']);
    const totalCol = findColumnIndex(headersNorm, ['line total', 'total amount', 'net amount', 'amt', 'amount', 'total', 'value']);

    for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
      const row = rawMatrix[r];
      const rawNameRaw = String(row[itemCol] ?? '').trim();
      const embeddedCatMatch = rawNameRaw.match(/\[Category:\s*([^\]]+)\]/i);
      const rawName = rawNameRaw.replace(/\[Category:[^\]]+\]/gi, '').replace(/\s+/g, ' ').trim();
      const lowerName = rawName.toLowerCase();
      if (!rawName) continue;

      if (lowerName.includes('grand total') || lowerName === 'total' || lowerName.includes('sub total') || lowerName.includes('net payable')) {
        const amt = totalCol !== -1 ? toNumber(row[totalCol]) : 0;
        if (amt > declaredTotal) declaredTotal = amt;
        if (taxCol !== -1) {
          const t = toNumber(row[taxCol]);
          if (t > 0) declaredTax += t;
        }
        continue;
      }

      const qty = Math.max(0, toNumber(row[qtyCol]));
      const unitPrice = rateCol !== -1 ? Math.max(0, toNumber(row[rateCol])) : 0;
      const taxAmount = taxCol !== -1 ? Math.max(0, toNumber(row[taxCol])) : 0;
      let lineTotal = totalCol !== -1 ? Math.max(0, toNumber(row[totalCol])) : 0;
      if (lineTotal === 0 && qty > 0 && unitPrice > 0) {
        lineTotal = qty * unitPrice + taxAmount;
      }

      if (qty === 0 && lineTotal === 0) continue;

      const resolvedCategory =
        catCol !== -1
          ? String(row[catCol] ?? '').trim()
          : embeddedCatMatch?.[1]?.trim() || 'Supply';

      items.push({
        itemName: rawName.slice(0, 100),
        sku: skuCol !== -1 ? String(row[skuCol] ?? '').trim().slice(0, 40) : '',
        category: (resolvedCategory || 'Supply').slice(0, 40),
        orderedQty: Math.round(qty * 100) / 100,
        unit: unitCol !== -1 ? String(row[unitCol] ?? 'units').trim().slice(0, 24) || 'units' : 'units',
        unitPrice: Math.round(unitPrice * 100) / 100,
        taxAmount: Math.round(taxAmount * 100) / 100,
        lineTotal: Math.round(lineTotal * 100) / 100,
      });
    }
  }

  if (items.length === 0) {
    return { po: null, rawCsvText };
  }

  const summedLines = items.reduce((s, i) => s + i.lineTotal, 0);
  const summedTax = items.reduce((s, i) => s + i.taxAmount, 0);
  const totalAmount = declaredTotal > 0 ? declaredTotal : summedLines;
  const taxTotal = declaredTax > 0 ? declaredTax : summedTax;

  return {
    po: {
      poNumber: (poNumber || fileName.replace(/\.[^.]+$/, '')).slice(0, 80),
      orderDate: orderDate || new Date().toISOString().slice(0, 10),
      deliveryDate,
      vendorName: vendorName.slice(0, 120),
      sourceType,
      sourceLabel: fileName.slice(0, 200),
      totalAmount: Math.round(totalAmount * 100) / 100,
      taxTotal: Math.round(taxTotal * 100) / 100,
      itemCount: items.length,
      items: items.slice(0, 80),
    },
    rawCsvText,
  };
}

function parseFoodCostMatrixSheet(
  rawMatrix: unknown[][],
  stockRateMap?: globalThis.Map<string, { stockRef: string; unit: string; rate: number }>
): { items: FoodCostItem[]; stockEntriesFound: number } {
  if (!rawMatrix || rawMatrix.length < 2) return { items: [], stockEntriesFound: 0 };

  let headerIdx = -1;
  for (let r = 0; r < Math.min(18, rawMatrix.length); r++) {
    const norm = rawMatrix[r].map(normalizeHeader);
    const hasName =
      findColumnIndex(norm, [
        'menu item',
        'item name',
        'dish name',
        'dish',
        'product name',
        'item',
        'product',
        'particulars',
        'stock item',
        'raw material',
        'ingredient',
        'material',
        'recipe',
        'sku name',
        'name',
      ]) !== -1;
    const hasNumeric =
      findColumnIndex(norm, [
        'selling price',
        'menu price',
        'sale price',
        'mrp',
        'food cost',
        'recipe cost',
        'making cost',
        'cost price',
        'unit cost',
        'cost',
        'rate',
        'price',
        'food cost pct',
        'cost pct',
      ]) !== -1;
    if (hasName && hasNumeric) {
      headerIdx = r;
      break;
    }
  }

  if (headerIdx === -1) return { items: [], stockEntriesFound: 0 };

  const rawHeaders = rawMatrix[headerIdx].map((h) => String(h ?? '').trim());
  const headersNorm = rawHeaders.map(normalizeHeader);

  const itemCol = findColumnIndex(headersNorm, [
    'menu item',
    'item name',
    'dish name',
    'dish',
    'product name',
    'item',
    'product',
    'particulars',
    'recipe',
    'stock item',
    'raw material',
    'ingredient',
    'material',
    'sku name',
    'name',
  ]);
  const catCol = findColumnIndex(headersNorm, [
    'category',
    'menu category',
    'group',
    'department',
    'section',
    'type',
  ]);
  const sellCol = findColumnIndex(headersNorm, [
    'selling price',
    'menu price',
    'sale price',
    'dine in price',
    'mrp',
    'sp',
  ]);
  const costCol = findColumnIndex(headersNorm, [
    'food cost',
    'recipe cost',
    'making cost',
    'item cost',
    'cogs',
    'cost price',
    'unit cost',
    'landing cost',
    'purchase rate',
    'cost',
    'cp',
  ]);
  const genericPriceCol =
    sellCol === -1 && costCol === -1
      ? findColumnIndex(headersNorm, ['price', 'rate'])
      : -1;
  const pctCol = headersNorm.findIndex(
    (h, idx) =>
      idx !== costCol &&
      idx !== sellCol &&
      (h.includes('food cost') || h.includes('fc') || h.includes('cost pct') || h.includes('cost %') || rawHeaders[idx].includes('%')) &&
      !h.includes('margin')
  );
  const packCol = findColumnIndex(headersNorm, [
    'packaging',
    'packing cost',
    'pack cost',
    'box cost',
    'container',
  ]);
  const stockCol = findColumnIndex(headersNorm, [
    'stock item',
    'stock ref',
    'ingredient',
    'raw material',
    'base stock',
    'material',
    'sku',
    'pack size',
  ]);
  const unitCol = findColumnIndex(headersNorm, ['uom', 'unit', 'portion', 'serving', 'pack']);
  const stockRateCol = findColumnIndex(headersNorm, [
    'stock rate',
    'stock price',
    'purchase price',
    'vendor rate',
    'kg rate',
    'pack rate',
    'unit rate',
    'rate',
  ]);

  if (itemCol === -1) return { items: [], stockEntriesFound: 0 };

  const items: FoodCostItem[] = [];
  let stockEntriesFound = 0;

  for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
    const row = rawMatrix[r];
    const itemName = String(row[itemCol] ?? '').trim();
    if (!itemName) continue;
    const lowerName = itemName.toLowerCase();
    if (
      lowerName === 'total' ||
      lowerName.includes('grand total') ||
      lowerName.includes('sub total') ||
      lowerName.includes('average')
    ) {
      continue;
    }

    const category =
      catCol !== -1 ? String(row[catCol] ?? 'Menu').trim() || 'Menu' : 'Menu';
    let sellingPrice = sellCol !== -1 ? Math.max(0, toNumber(row[sellCol])) : 0;
    let foodCost = costCol !== -1 ? Math.max(0, toNumber(row[costCol])) : 0;
    const packagingCost = packCol !== -1 ? Math.max(0, toNumber(row[packCol])) : 0;

    if (sellingPrice === 0 && foodCost === 0 && genericPriceCol !== -1) {
      const val = Math.max(0, toNumber(row[genericPriceCol]));
      if (rawHeaders[genericPriceCol].toLowerCase().includes('rate')) {
        foodCost = val;
      } else {
        sellingPrice = val;
      }
    }

    let rawPct = 0;
    if (pctCol !== -1) {
      const rawStr = String(row[pctCol] ?? '').trim();
      const cleanedPct = toNumber(rawStr.replace('%', ''));
      if (cleanedPct > 0 && cleanedPct <= 1 && !rawStr.includes('%')) {
        rawPct = cleanedPct * 100;
      } else {
        rawPct = cleanedPct;
      }
    }

    const stockRefRaw =
      stockCol !== -1 && stockCol !== itemCol ? String(row[stockCol] ?? '').trim() : '';
    const unitRaw = unitCol !== -1 ? String(row[unitCol] ?? '').trim() : '';
    let stockRate =
      stockRateCol !== -1 && stockRateCol !== sellCol
        ? Math.max(0, toNumber(row[stockRateCol]))
        : 0;

    // Cross-reference stock lookup map if available
    const lookupKey = (stockRefRaw || itemName).toLowerCase();
    const mappedStock = stockRateMap?.get(lookupKey);
    if (mappedStock && stockRate === 0) {
      stockRate = mappedStock.rate;
    }

    // If this row looks like a Stock-only entry (has rate/cost but no selling price), record into stockRateMap
    if (sellingPrice === 0 && (foodCost > 0 || stockRate > 0)) {
      const effectiveStockRate = stockRate > 0 ? stockRate : foodCost;
      if (foodCost === 0) foodCost = effectiveStockRate;
      if (stockRate === 0) stockRate = effectiveStockRate;
      if (stockRateMap) {
        stockRateMap.set(itemName.toLowerCase(), {
          stockRef: itemName.slice(0, 120),
          unit: (unitRaw || 'unit').slice(0, 24),
          rate: effectiveStockRate,
        });
        stockEntriesFound++;
      }
    }

    if (foodCost === 0 && sellingPrice > 0 && rawPct > 0) {
      foodCost = (sellingPrice * rawPct) / 100;
    }
    if (sellingPrice === 0 && foodCost === 0 && stockRate === 0) continue;

    const computedPct =
      sellingPrice > 0 && foodCost > 0
        ? (foodCost / sellingPrice) * 100
        : rawPct > 0
          ? rawPct
          : 0;
    const dineInMargin =
      sellingPrice > 0 ? sellingPrice - foodCost - packagingCost : 0;

    items.push({
      itemName: itemName.slice(0, 100),
      category: category.slice(0, 48),
      sellingPrice: Math.round(sellingPrice * 100) / 100,
      foodCost: Math.round(foodCost * 100) / 100,
      foodCostPct: Math.round(computedPct * 10) / 10,
      packagingCost: Math.round(packagingCost * 100) / 100,
      dineInMargin: Math.round(dineInMargin * 100) / 100,
      stockItemRef: (stockRefRaw || (sellingPrice === 0 ? 'Stock Item' : '')).slice(0, 120),
      unit: (unitRaw || (sellingPrice === 0 ? 'unit' : 'portion')).slice(0, 24),
      stockRate: Math.round(stockRate * 100) / 100,
    });
  }

  return { items, stockEntriesFound };
}

export function normalizeFoodCostMatrix(
  rowsMatrix: string[][],
  label: string,
  sourceType: 'excel' | 'sheets' = 'sheets',
  spreadsheetId = '',
  sheetTab = ''
): Omit<FoodCostCatalog, 'id' | 'ownerUid'> | null {
  const { items } = parseFoodCostMatrixSheet(rowsMatrix);
  if (items.length === 0) return null;

  const bounded = items.slice(0, 200);
  const pricedItems = bounded.filter((i) => i.sellingPrice > 0 && i.foodCostPct > 0);
  const avgFoodCostPct =
    pricedItems.length > 0
      ? Math.round(
          (pricedItems.reduce((s, i) => s + i.foodCostPct, 0) / pricedItems.length) * 10
        ) / 10
      : 0;

  return {
    label: label.slice(0, 160),
    sourceType,
    spreadsheetId: spreadsheetId.slice(0, 160),
    sheetTab: sheetTab.slice(0, 80),
    itemCount: bounded.length,
    avgFoodCostPct,
    items: bounded,
  };
}

export function parseFoodCostWorkbook(
  buffer: Buffer,
  fileName: string
): {
  catalog: Omit<FoodCostCatalog, 'id' | 'ownerUid'> | null;
  rawCsvText: string;
  sheetNames: string[];
} {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const rawCsvText = workbookToCsvText(buffer);
  const sheetNames = workbook.SheetNames;

  const stockRateMap = new globalThis.Map<
    string,
    { stockRef: string; unit: string; rate: number }
  >();
  const sheetParsed: Array<{ sheetName: string; items: FoodCostItem[]; hasPricedMenu: boolean }> = [];

  for (const sheetName of sheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    const { items } = parseFoodCostMatrixSheet(rawMatrix, stockRateMap);
    if (items.length > 0) {
      const hasPricedMenu = items.some((i) => i.sellingPrice > 0);
      sheetParsed.push({ sheetName, items, hasPricedMenu });
    }
  }

  // Re-enrich menu items with any stock rates learned from subsequent stock tabs
  const mergedItems: FoodCostItem[] = [];
  const seenKeys = new globalThis.Set<string>();

  // Prioritize sheets that have priced menu items first, then stock-only sheets
  const ordered = [
    ...sheetParsed.filter((s) => s.hasPricedMenu),
    ...sheetParsed.filter((s) => !s.hasPricedMenu),
  ];

  for (const s of ordered) {
    for (const item of s.items) {
      const enriched = { ...item };
      const stockKey = (enriched.stockItemRef || enriched.itemName).toLowerCase();
      const stockMatch = stockRateMap.get(stockKey);
      if (stockMatch && enriched.stockRate === 0) {
        enriched.stockRate = Math.round(stockMatch.rate * 100) / 100;
      }
      const dedupeKey = `${enriched.itemName.toLowerCase()}::${enriched.sellingPrice > 0 ? 'menu' : 'stock'}`;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        mergedItems.push(enriched);
      }
    }
  }

  if (mergedItems.length === 0) {
    return { catalog: null, rawCsvText, sheetNames };
  }

  const bounded = mergedItems.slice(0, 200);
  const pricedItems = bounded.filter((i) => i.sellingPrice > 0 && i.foodCostPct > 0);
  const avgFoodCostPct =
    pricedItems.length > 0
      ? Math.round(
          (pricedItems.reduce((s, i) => s + i.foodCostPct, 0) / pricedItems.length) * 10
        ) / 10
      : 0;

  return {
    catalog: {
      label: fileName.slice(0, 160),
      sourceType: 'excel',
      spreadsheetId: '',
      sheetTab: sheetNames[0] ? sheetNames[0].slice(0, 80) : '',
      itemCount: bounded.length,
      avgFoodCostPct,
      items: bounded,
    },
    rawCsvText,
    sheetNames,
  };
}

export function parseStockBalanceWorkbook(
  buffer: Buffer,
  fileName: string
): {
  snapshot: Omit<StockBalanceSnapshot, 'id' | 'ownerUid' | 'createdAtMs'> | null;
  rawCsvText: string;
  sheetNames: string[];
} {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const rawCsvText = workbookToCsvText(buffer);
  const sheetNames = workbook.SheetNames;

  let snapshotDate = '';
  const items: StockBalanceItem[] = [];
  const seenKeys = new globalThis.Set<string>();

  for (const sheetName of sheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (rawMatrix.length < 2) continue;

    for (let r = 0; r < Math.min(10, rawMatrix.length); r++) {
      const rowStr = rawMatrix[r].map((c) => String(c ?? '').trim()).join(' ');
      if (!snapshotDate) {
        const dtMatch = rowStr.match(/(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/);
        if (dtMatch) snapshotDate = formatExcelDate(dtMatch[1]);
      }
    }

    let headerIdx = -1;
    for (let r = 0; r < Math.min(20, rawMatrix.length); r++) {
      const norm = rawMatrix[r].map(normalizeHeader);
      const hasRaw =
        findColumnIndex(norm, ['raw material', 'stock item', 'item name', 'material', 'item']) !== -1;
      const hasStockCol =
        findColumnIndex(norm, [
          'closing stock',
          'closing',
          'update stock for purchase unit',
          'purchase unit',
          'current stock',
          'stock',
        ]) !== -1;
      if (hasRaw && hasStockCol) {
        headerIdx = r;
        break;
      }
    }

    if (headerIdx === -1) continue;

    const headersNorm = rawMatrix[headerIdx].map(normalizeHeader);
    const catCol = findColumnIndex(headersNorm, ['category', 'group', 'department']);
    const rawCol = findColumnIndex(headersNorm, ['raw material', 'stock item', 'item name', 'material', 'item']);
    const closingCol = findColumnIndex(headersNorm, ['closing stock', 'closing', 'current stock', 'balance']);
    const purQtyCol = findColumnIndex(headersNorm, ['update stock for purchase unit', 'purchase qty', 'pur qty']);
    const purUnitCol = findColumnIndex(headersNorm, ['purchase unit', 'pur unit']);
    const consQtyCol = findColumnIndex(headersNorm, ['update stock for consumption unit', 'consumption qty', 'cons qty']);
    const consUnitCol = findColumnIndex(headersNorm, ['consumption unit', 'cons unit']);
    const skuCol = findColumnIndex(headersNorm, ['barcode sku id', 'barcode', 'sku id', 'sku']);

    for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
      const row = rawMatrix[r];
      const rawMaterial = String(row[rawCol] ?? '').trim();
      if (!rawMaterial || rawMaterial.toLowerCase() === 'test' || rawMaterial.toLowerCase() === 'total') {
        continue;
      }
      const category = catCol !== -1 ? String(row[catCol] ?? '').trim() || 'Commissary' : 'Commissary';
      const closingText = closingCol !== -1 ? String(row[closingCol] ?? '').trim() : '';
      const purchaseQty = purQtyCol !== -1 ? toNumber(row[purQtyCol]) : 0;
      const purchaseUnit = purUnitCol !== -1 ? String(row[purUnitCol] ?? '').trim() : '';
      const consumptionQty = consQtyCol !== -1 ? toNumber(row[consQtyCol]) : 0;
      const consumptionUnit = consUnitCol !== -1 ? String(row[consUnitCol] ?? '').trim() : '';
      const skuCode = skuCol !== -1 ? String(row[skuCol] ?? '').trim() : '';

      const canonicalKey = canonicalizeRawMaterialKey(rawMaterial);
      const packSpec = parsePackSpecFromSkuName(rawMaterial, purchaseUnit, consumptionUnit);
      const { totalBaseUnits, isNegative } = parseClosingStockText(
        closingText,
        purchaseUnit,
        purchaseQty,
        consumptionUnit,
        consumptionQty,
        packSpec
      );

      const known = KNOWN_SKU_RATES_INR[canonicalKey];
      const unitCostInr = known ? Math.round((known.packRate / known.factor) * 100) / 100 : 0;

      const dedupeKey = `${canonicalKey}::${skuCode || rawMaterial.toLowerCase()}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      items.push({
        category: category.slice(0, 60),
        rawMaterial: rawMaterial.slice(0, 140),
        canonicalKey,
        skuCode: skuCode.slice(0, 48),
        closingText: closingText.slice(0, 64),
        purchaseQty,
        purchaseUnit: (purchaseUnit || packSpec.purchaseUnitHint).slice(0, 20),
        consumptionQty,
        consumptionUnit: (consumptionUnit || packSpec.baseUnit).slice(0, 20),
        packConversionFactor: packSpec.baseUnitsPerPurchaseUnit,
        totalBaseUnits,
        baseUnit: packSpec.baseUnit,
        unitCostInr,
        estimatedValueInr: Math.round(totalBaseUnits * unitCostInr * 100) / 100,
        isNegative,
      });
    }
  }

  if (items.length === 0) {
    return { snapshot: null, rawCsvText, sheetNames };
  }

  const bounded = items.slice(0, 180);
  return {
    snapshot: {
      label: fileName.replace(/\.[^.]+$/, '').slice(0, 140),
      snapshotDate: snapshotDate || new Date().toISOString().slice(0, 10),
      sourceType: 'excel',
      itemCount: bounded.length,
      negativeStockCount: bounded.filter((i) => i.isNegative).length,
      zeroStockCount: bounded.filter((i) => i.totalBaseUnits === 0).length,
      totalEstimatedValue:
        Math.round(bounded.reduce((s, i) => s + Math.max(0, i.estimatedValueInr), 0) * 100) / 100,
      items: bounded,
    },
    rawCsvText,
    sheetNames,
  };
}

export function parseMenuRecipesWorkbook(
  buffer: Buffer,
  _fileName: string
): {
  recipes: MenuRecipeItem[];
  rawCsvText: string;
  sheetNames: string[];
} {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const rawCsvText = workbookToCsvText(buffer);
  const sheetNames = workbook.SheetNames;

  const recipes: MenuRecipeItem[] = [];
  const seen = new globalThis.Set<string>();

  for (const sheetName of sheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (rawMatrix.length < 2) continue;

    let headerIdx = -1;
    for (let r = 0; r < Math.min(20, rawMatrix.length); r++) {
      const norm = rawMatrix[r].map(normalizeHeader);
      const hasMenu =
        findColumnIndex(norm, ['menu item', 'item name', 'dish name', 'dish', 'product name', 'item']) !== -1;
      const hasRecipeOrPrice =
        findColumnIndex(norm, ['recipe', 'ingredients', 'key ingredients', 'selling price', 'po cost', 'food cost']) !== -1;
      if (hasMenu && hasRecipeOrPrice) {
        headerIdx = r;
        break;
      }
    }

    if (headerIdx === -1) continue;

    const headersNorm = rawMatrix[headerIdx].map(normalizeHeader);
    const catCol = findColumnIndex(headersNorm, ['category', 'menu category', 'section', 'group']);
    const itemCol = findColumnIndex(headersNorm, ['menu item', 'item name', 'dish name', 'dish', 'product name', 'item']);
    const typeCol = findColumnIndex(headersNorm, ['type', 'veg non veg', 'food type']);
    const sellCol = findColumnIndex(headersNorm, ['selling price', 'menu price', 'sale price', 'price']);
    const recipeCol = findColumnIndex(headersNorm, ['recipe', 'ingredients', 'key ingredients', 'bom', 'preparation']);
    const poCostCol = findColumnIndex(headersNorm, ['po ingredient cost', 'po cost', 'food cost', 'recipe cost']);
    const nonPoCol = findColumnIndex(headersNorm, ['non po', 'non po est', 'non po stock']);

    for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
      const row = rawMatrix[r];
      const menuItem = String(row[itemCol] ?? '').trim();
      if (!menuItem || menuItem.length < 2) continue;
      if (seen.has(menuItem.toLowerCase())) continue;
      seen.add(menuItem.toLowerCase());

      const category = catCol !== -1 ? String(row[catCol] ?? 'Menu').trim() || 'Menu' : 'Menu';
      const typeRaw = typeCol !== -1 ? String(row[typeCol] ?? '').toLowerCase() : '';
      const itemType: MenuRecipeItem['itemType'] =
        typeRaw.includes('bev') || category.toLowerCase().includes('drink') || category.toLowerCase().includes('shake')
          ? 'Beverage'
          : typeRaw.includes('veg') && !typeRaw.includes('non')
            ? 'Veg'
            : 'Non-Veg';
      const sellingPrice = sellCol !== -1 ? Math.max(0, toNumber(row[sellCol])) : 0;
      const recipeText = recipeCol !== -1 ? String(row[recipeCol] ?? '').trim() : '';
      const poIngredientCost = poCostCol !== -1 ? Math.max(0, toNumber(row[poCostCol])) : 0;
      const nonPoStockEstimate = nonPoCol !== -1 ? Math.max(0, toNumber(row[nonPoCol])) : 0;

      recipes.push({
        id: `rec_${recipes.length + 1}_${menuItem.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
        menuItem: menuItem.slice(0, 100),
        category: category.slice(0, 48),
        itemType,
        sellingPrice: Math.round(sellingPrice * 100) / 100,
        recipeText: recipeText.slice(0, 260),
        poIngredientCost: Math.round(poIngredientCost * 100) / 100,
        nonPoStockEstimate: Math.round(nonPoStockEstimate * 100) / 100,
        ingredients: extractRecipeIngredientsFromText(`${menuItem} ${recipeText}`),
      });
    }
  }

  return { recipes: recipes.slice(0, 160), rawCsvText, sheetNames };
}
