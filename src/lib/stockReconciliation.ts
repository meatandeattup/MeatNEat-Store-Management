import type {
  FoodCostCatalog,
  FreshStockCategory,
  FreshStockEntry,
  MenuRecipeIngredient,
  MenuRecipeItem,
  MonthlyReport,
  PurchaseOrder,
  SoldItemQuantity,
  StockBalanceItem,
  StockBalanceSnapshot,
} from '../types/arivu';

export interface PackSpecInfo {
  baseUnitsPerPurchaseUnit: number;
  baseUnit: 'pcs' | 'kgs';
  purchaseUnitHint: string;
  piecesPerPacket: number;
}

export function cleanSkuBaseName(rawName: string): string {
  return String(rawName || '')
    .replace(/\[category:[^\]]*\]/gi, '')
    .replace(/-\([^)]*\)/g, '')
    .replace(/\([^)]*(?:pcs|gms|gm|kg|kgs|pkt|pkts|bag|box|no|nos)\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalizeRawMaterialKey(rawName: string): string {
  const base = cleanSkuBaseName(rawName)
    .toLowerCase()
    .replace(/^me\s*-\s*/i, '')
    .replace(/^bg\s*-\s*/i, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return base || 'unknown_item';
}

export function parsePackSpecFromSkuName(
  rawName: string,
  purchaseUnitCol = '',
  consumptionUnitCol = ''
): PackSpecInfo {
  const lower = String(rawName || '').toLowerCase();
  const parenMatches = lower.match(/\(([^)]+)\)/g) || [];
  const specChunk = parenMatches.join(' ');

  const pcsMatches = [...specChunk.matchAll(/(\d+(?:\.\d+)?)\s*pcs?/gi)].map((m) =>
    Number(m[1])
  );
  const kgsMatches = [...specChunk.matchAll(/(\d+(?:\.\d+)?)\s*kgs?/gi)].map((m) =>
    Number(m[1])
  );
  const gmsMatches = [...specChunk.matchAll(/(\d+(?:\.\d+)?)\s*gms?/gi)].map((m) =>
    Number(m[1])
  );
  const pktMatches = [...specChunk.matchAll(/(\d+(?:\.\d+)?)\s*pkts?/gi)].map((m) =>
    Number(m[1])
  );
  const noMatch = specChunk.match(/(\d+(?:\.\d+)?)\s*nos?\b/i);

  const consLower = consumptionUnitCol.toLowerCase();
  const purLower = purchaseUnitCol.toLowerCase();

  let baseUnit: 'pcs' | 'kgs' = 'pcs';
  if (consLower.includes('kg')) {
    baseUnit = 'kgs';
  } else if (consLower.includes('pc')) {
    baseUnit = 'pcs';
  } else if (pcsMatches.length > 0 || noMatch) {
    baseUnit = 'pcs';
  } else if (kgsMatches.length > 0 || gmsMatches.length > 0 || purLower.includes('kg')) {
    baseUnit = 'kgs';
  }

  let factor = 1;
  if (baseUnit === 'pcs') {
    if (pcsMatches.length > 0) {
      factor = pcsMatches[pcsMatches.length - 1];
    } else if (noMatch) {
      factor = Number(noMatch[1]) || 1;
    }
  } else {
    if (kgsMatches.length > 0) {
      factor = kgsMatches[kgsMatches.length - 1];
    } else if (gmsMatches.length > 0) {
      factor = Math.round((gmsMatches[gmsMatches.length - 1] / 1000) * 1000) / 1000;
    }
  }

  const pkts = pktMatches.length > 0 ? pktMatches[0] : 1;
  const piecesPerPacket =
    pkts > 1 && baseUnit === 'pcs' && factor >= pkts
      ? Math.round((factor / pkts) * 100) / 100
      : factor;

  let purchaseUnitHint = purchaseUnitCol.trim();
  if (!purchaseUnitHint) {
    if (specChunk.includes('1bag')) purchaseUnitHint = 'Bag';
    else if (specChunk.includes('1box')) purchaseUnitHint = 'BOX';
    else if (specChunk.includes('1case')) purchaseUnitHint = 'BOX';
    else if (specChunk.includes('1pkt')) purchaseUnitHint = 'Pac';
    else if (specChunk.includes('1no')) purchaseUnitHint = 'NOS';
    else purchaseUnitHint = 'Pac';
  }

  return {
    baseUnitsPerPurchaseUnit: factor > 0 ? factor : 1,
    baseUnit,
    purchaseUnitHint,
    piecesPerPacket,
  };
}

// Known PO / Petpooja catalog unit costs (Ex-Tax) as reference defaults when no PO uploaded yet
export const KNOWN_SKU_RATES_INR: Record<
  string,
  { packRate: number; factor: number; baseUnit: 'pcs' | 'kgs'; category: string }
> = {
  marinated_thigh_fillet: { packRate: 4250, factor: 120, baseUnit: 'pcs', category: 'Chicken Cuts' },
  chicken_burger_patty: { packRate: 313, factor: 16, baseUnit: 'pcs', category: 'Burgers' },
  smash_minced_chicken: { packRate: 153.65, factor: 8, baseUnit: 'pcs', category: 'Burgers' },
  chorizo_chicken_cheese_patty: { packRate: 435, factor: 16, baseUnit: 'pcs', category: 'Burgers' },
  tandoori_chicken_patty: { packRate: 337, factor: 16, baseUnit: 'pcs', category: 'Burgers' },
  db_grill_chicken_fillet: { packRate: 440.7, factor: 16, baseUnit: 'pcs', category: 'Burgers' },
  aloo_tikki_patty: { packRate: 240.4, factor: 37, baseUnit: 'pcs', category: 'Veg Burgers' },
  marinated_9pcs_cut: { packRate: 2910, factor: 90, baseUnit: 'pcs', category: 'Chicken Cuts' },
  marinated_drumstick: { packRate: 324, factor: 10, baseUnit: 'pcs', category: 'Chicken Cuts' },
  grillicken_drumstick: { packRate: 399, factor: 12, baseUnit: 'pcs', category: 'Chicken Cuts' },
  marinated_strips: { packRate: 4290, factor: 300, baseUnit: 'pcs', category: 'Chicken Cuts' },
  marinated_hot_wings: { packRate: 362, factor: 30, baseUnit: 'pcs', category: 'Chicken Cuts' },
  marinated_spl_hotwings: { packRate: 2091, factor: 300, baseUnit: 'pcs', category: 'Chicken Cuts' },
  marinated_lollypop: { packRate: 362, factor: 30, baseUnit: 'pcs', category: 'Chicken Cuts' },
  chicken_nuggets: { packRate: 335, factor: 55, baseUnit: 'pcs', category: 'Chicken Cuts' },
  boneless_chicken_pops: { packRate: 1990, factor: 5, baseUnit: 'kgs', category: 'Chicken Cuts' },
  french_fries: { packRate: 342.5, factor: 2.5, baseUnit: 'kgs', category: 'Sides' },
  breading_salami_fries: { packRate: 310, factor: 1, baseUnit: 'kgs', category: 'Sides' },
  breading_maida: { packRate: 2000, factor: 25, baseUnit: 'kgs', category: 'Dry & Breading' },
  chicken_tikka_pizza: { packRate: 115, factor: 1, baseUnit: 'pcs', category: 'Pizza' },
  corn_and_paneer_pizza: { packRate: 132, factor: 1, baseUnit: 'pcs', category: 'Pizza' },
  fresh_regular_bun: { packRate: 6, factor: 1, baseUnit: 'pcs', category: 'Fresh Bakery' },
  fresh_small_bun: { packRate: 4.5, factor: 1, baseUnit: 'pcs', category: 'Fresh Bakery' },
  fresh_lettuce: { packRate: 120, factor: 1, baseUnit: 'kgs', category: 'Fresh Produce' },
  fresh_cooking_oil: { packRate: 135, factor: 1, baseUnit: 'kgs', category: 'Oil & Frying' },
};

export function parseClosingStockText(
  closingText: string,
  purchaseUnitCol: string,
  purchaseQtyCol: number,
  consumptionUnitCol: string,
  consumptionQtyCol: number,
  packSpec: PackSpecInfo
): { totalBaseUnits: number; isNegative: boolean } {
  // Primary calculation from explicit split columns if available
  const hasExplicitCols =
    purchaseQtyCol !== 0 || consumptionQtyCol !== 0 || Boolean(closingText.trim());
  if (!hasExplicitCols) return { totalBaseUnits: 0, isNegative: false };

  let pQty = purchaseQtyCol;
  let cQty = consumptionQtyCol;

  if (pQty === 0 && cQty === 0 && closingText.trim()) {
    // Parse combined text e.g. "6 Pac, 2 PCS", "-7 PCS", "9 Bag, 4.7 kgs", "1 BOX", "44 NOS"
    const parts = closingText.split(',').map((s) => s.trim());
    for (const part of parts) {
      const m = part.match(/^(-?\d+(?:\.\d+)?)\s*([a-zA-Z]+)?/);
      if (!m) continue;
      const num = Number(m[1]) || 0;
      const unit = (m[2] || '').toLowerCase();
      if (
        unit.includes('bag') ||
        unit.includes('pac') ||
        unit.includes('box') ||
        unit.includes('case')
      ) {
        pQty += num;
      } else if (unit.includes('nos') && packSpec.baseUnitsPerPurchaseUnit === 1) {
        cQty += num;
      } else if (unit.includes('kg') || unit.includes('pc') || unit.includes('no')) {
        cQty += num;
      }
    }
  }

  // Note: When purchaseQty is already measured in base unit (e.g. Purchase Unit = kgs or NOS when factor=1), factor is 1
  const purUnitLower = (purchaseUnitCol || packSpec.purchaseUnitHint).toLowerCase();
  const consUnitLower = (consumptionUnitCol || packSpec.baseUnit).toLowerCase();
  const effectiveFactor =
    purUnitLower === consUnitLower || (purUnitLower === 'kgs' && packSpec.baseUnit === 'kgs')
      ? 1
      : packSpec.baseUnitsPerPurchaseUnit;

  // Handle packet-vs-bag edge case (e.g., PO is 1bag/10pkt/90pcs, stock Purchase Unit is "Pac" while bag has 10 pkts):
  // Petpooja's Purchase Unit for many bags is "Bag", so pQty * factor works; if Purchase Unit says "Pac" on a multi-pkt bag,
  // convert via piecesPerPacket when piecesPerPacket differs from factor.
  let usedFactor = effectiveFactor;
  if (
    purUnitLower === 'pac' &&
    packSpec.piecesPerPacket > 0 &&
    packSpec.piecesPerPacket < effectiveFactor
  ) {
    usedFactor = packSpec.piecesPerPacket;
  }

  const totalBaseUnits = Math.round((pQty * usedFactor + cQty) * 100) / 100;
  return {
    totalBaseUnits,
    isNegative: totalBaseUnits < 0 || closingText.trim().startsWith('-'),
  };
}

export function parseStockBalanceText(
  rawText: string,
  label = 'Pasted Closing Stock'
): Omit<StockBalanceSnapshot, 'id' | 'ownerUid' | 'createdAtMs'> | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return null;

  const items: StockBalanceItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cols = line.includes('\t')
      ? line.split('\t').map((c) => c.trim())
      : line.split(',').map((c) => c.trim());

    if (cols.length < 2) continue;
    const joinedLower = cols.join(' ').toLowerCase();
    if (joinedLower.includes('raw material') && joinedLower.includes('closing stock')) {
      continue;
    }

    const category = cols[0] || 'Commissary';
    const rawMaterial = cols[1] || '';
    if (!rawMaterial || rawMaterial.toLowerCase() === 'test') continue;

    const closingText = cols[2] || '';
    const purchaseQty = Number(cols[3]) || 0;
    const purchaseUnit = cols[4] || '';
    const consumptionQty = Number(cols[5]) || 0;
    const consumptionUnit = cols[6] || '';
    const skuCode = cols[8] || cols[7] || '';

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

  if (items.length === 0) return null;

  return {
    label: label.slice(0, 140),
    snapshotDate: new Date().toISOString().slice(0, 10),
    sourceType: 'paste',
    itemCount: items.length,
    negativeStockCount: items.filter((it) => it.isNegative).length,
    zeroStockCount: items.filter((it) => it.totalBaseUnits === 0).length,
    totalEstimatedValue: Math.round(items.reduce((s, it) => s + Math.max(0, it.estimatedValueInr), 0) * 100) / 100,
    items: items.slice(0, 180),
  };
}

export function parsePurchaseOrderText(
  rawText: string,
  sourceLabel = 'Pasted Franchise PO'
): Omit<PurchaseOrder, 'id' | 'ownerUid'> | null {
  if (!rawText || rawText.trim().length < 15) return null;

  const poMatch = rawText.match(/(?:Purchase Order|Order No\.?)[:\s\n]*([A-Z]{1,4}\d{5,}|[A-Z0-9_-]{4,24})/i);
  const dateMatch = rawText.match(
    /(?:Created|Date)\s*[:\s]*(\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}\s+\d{4}|\d{1,2}[-/][A-Za-z]{3}[-/]\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})/i
  );

  let orderDate = new Date().toISOString().slice(0, 10);
  if (dateMatch) {
    const cleanedDate = dateMatch[1].replace(/(st|nd|rd|th)/gi, '');
    const parsedMs = Date.parse(cleanedDate);
    if (!Number.isNaN(parsedMs)) {
      orderDate = new Date(parsedMs).toISOString().slice(0, 10);
    }
  }

  const vendorMatch = rawText.match(/Vendor\s*[:\s]*([^\n]+)/i);
  const vendorName = vendorMatch ? vendorMatch[1].trim().slice(0, 100) : 'Puvi Foodz Pvt Ltd (M&E)';

  // Flatten multi-line PO tables cleanly and match numbered rows `1 Me - ...`
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const blocks: string[] = [];
  let current = '';

  for (const line of lines) {
    if (/^(Sr\s*No|Raw Material|Quantity|Price|Amount|CGST|SGST|IGST|Description|HSN|Page \d+)/i.test(line)) {
      continue;
    }
    if (/^\d{1,2}$/.test(line) || /^\d{1,2}\s+(?:Me|Bg|Chicken|Aloo|Lava|Corn|Fresh|Paneer)/i.test(line)) {
      if (current) blocks.push(current.trim());
      current = line;
    } else if (current) {
      current += ' ' + line;
    }
  }
  if (current) blocks.push(current.trim());

  const items: PurchaseOrder['items'] = [];

  for (const blk of blocks) {
    // Format A: `1 Me - Marinated 9pcs Cut-(1bag/10pkt/90pcs) 1 Bag 2910 2910 72.750 (2.5%) 72.750 (2.5%) 0`
    // Format B: `1 Me - Marinated Drumstick-(1pkt/10pcs) [Category: Commissary - Non.Veg] 16023200 Pac 4 324 340.2 1296 2.5 32.4 2.5 32.4 0 0`
    const fmtA = blk.match(
      /^\d+\s+(.+?)\s+(\d+(?:\.\d+)?)\s+(Bag|Pac|Pkt|Nos|No|Box|Kgs|Kg)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/i
    );
    const fmtB = blk.match(
      /^\d+\s+(.+?)(?:\s+\[Category:\s*([^\]]+)\])?\s+(?:\d{6,8}\s+)?(Bag|Pac|Pkt|Nos|No|Box|Kgs|Kg)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+\d+(?:\.\d+)?\s+(\d+(?:\.\d+)?)/i
    );

    if (fmtB) {
      const itemName = fmtB[1].trim().slice(0, 100);
      const category = (fmtB[2] || 'Commissary').trim().slice(0, 40);
      const unit = fmtB[3];
      const qty = Number(fmtB[4]) || 0;
      const rate = Number(fmtB[5]) || 0;
      const amt = Number(fmtB[6]) || qty * rate;
      const taxAmount = Math.round(amt * 0.05 * 100) / 100;
      items.push({
        itemName,
        sku: '',
        category,
        orderedQty: qty,
        unit,
        unitPrice: rate,
        taxAmount,
        lineTotal: Math.round((amt + taxAmount) * 100) / 100,
      });
    } else if (fmtA) {
      const itemName = fmtA[1].replace(/\[Category:[^\]]+\]/gi, '').trim().slice(0, 100);
      const qty = Number(fmtA[2]) || 0;
      const unit = fmtA[3];
      const rate = Number(fmtA[4]) || 0;
      const amt = Number(fmtA[5]) || qty * rate;
      const taxAmount = Math.round(amt * 0.05 * 100) / 100;
      items.push({
        itemName,
        sku: '',
        category: 'Commissary',
        orderedQty: qty,
        unit,
        unitPrice: rate,
        taxAmount,
        lineTotal: Math.round((amt + taxAmount) * 100) / 100,
      });
    }
  }

  if (items.length === 0) return null;

  const totalAmount = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  const taxTotal = Math.round(items.reduce((s, i) => s + i.taxAmount, 0) * 100) / 100;

  return {
    poNumber: (poMatch?.[1] || `PO-${orderDate}`).slice(0, 80),
    orderDate,
    deliveryDate: orderDate,
    vendorName,
    sourceType: 'upload',
    sourceLabel: sourceLabel.slice(0, 180),
    totalAmount,
    taxTotal,
    itemCount: items.length,
    items: items.slice(0, 80),
  };
}

export function extractRecipeIngredientsFromText(recipeText: string): MenuRecipeIngredient[] {
  const lower = String(recipeText || '').toLowerCase();
  if (!lower.trim()) return [];
  const ingredients: MenuRecipeIngredient[] = [];
  const add = (
    rawMaterialKey: string,
    displayLabel: string,
    qtyPerServing: number,
    unit: 'pcs' | 'kgs',
    isPoItem: boolean
  ) => {
    const existing = ingredients.find((i) => i.rawMaterialKey === rawMaterialKey);
    if (existing) {
      existing.qtyPerServing = Math.round((existing.qtyPerServing + qtyPerServing) * 1000) / 1000;
    } else {
      ingredients.push({ rawMaterialKey, displayLabel, qtyPerServing, unit, isPoItem });
    }
  };

  // PO Protein & Cut matching
  const qtyBefore = (pattern: RegExp, def = 1) => {
    const m = lower.match(pattern);
    return m ? Number(m[1]) || def : def;
  };

  if (lower.includes('thigh fillet')) {
    add('marinated_thigh_fillet', 'Thigh Fillet', qtyBefore(/(\d+(?:\.\d+)?)\s*thigh fillet/), 'pcs', true);
  }
  if (lower.includes('chicken burger patty')) {
    add('chicken_burger_patty', 'Chicken Burger Patty', qtyBefore(/(\d+(?:\.\d+)?)\s*chicken burger patty/), 'pcs', true);
  }
  if (lower.includes('smash minced chicken')) {
    add('smash_minced_chicken', 'Smash Minced Chicken', qtyBefore(/(\d+(?:\.\d+)?)\s*smash minced chicken/), 'pcs', true);
  }
  if (lower.includes('aloo tikki')) {
    add('aloo_tikki_patty', 'Aloo Tikki Patty', qtyBefore(/(\d+(?:\.\d+)?)\s*aloo tikki/), 'pcs', true);
  }
  if (lower.includes('chorizo')) {
    add('chorizo_chicken_cheese_patty', 'Chorizo Cheese Patty', qtyBefore(/(\d+(?:\.\d+)?)\s*chorizo/), 'pcs', true);
  }
  if (lower.includes('tandoori chicken patty')) {
    add('tandoori_chicken_patty', 'Tandoori Chicken Patty', qtyBefore(/(\d+(?:\.\d+)?)\s*tandoori chicken patty/), 'pcs', true);
  }
  if (lower.includes('db grill') || lower.includes('grill chicken fillet')) {
    add('db_grill_chicken_fillet', 'DB Grill Chicken Fillet', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:db\s*)?grill chicken fillet/), 'pcs', true);
  }
  if (lower.includes('tikka fillet')) {
    add('chicken_tikka_fillet', 'Chicken Tikka Fillet', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:chicken\s*)?tikka fillet/), 'pcs', false);
  }
  if (lower.includes('9pcs cut') || lower.includes('9 pcs cut') || lower.includes('fried chicken piece')) {
    add('marinated_9pcs_cut', 'Marinated 9pcs Cut', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:9\s*pcs|fried chicken)/), 'pcs', true);
  }
  if (lower.includes('grillicken drumstick')) {
    add('grillicken_drumstick', 'Grillicken Drumstick', qtyBefore(/(\d+(?:\.\d+)?)\s*grillicken drumstick/), 'pcs', true);
  } else if (lower.includes('drumstick')) {
    add('marinated_drumstick', 'Marinated Drumstick', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:marinated\s*)?drumstick/), 'pcs', true);
  }
  if (lower.includes('strip')) {
    add('marinated_strips', 'Marinated Strips', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:chicken\s*)?strips?/), 'pcs', true);
  }
  if (lower.includes('hot wing') || lower.includes('hotwing')) {
    add('marinated_hot_wings', 'Hot Wings', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:hot\s*wings?|wings?)/), 'pcs', true);
  }
  if (lower.includes('lollypop') || lower.includes('lollipop')) {
    add('marinated_lollypop', 'Chicken Lollypop', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:lollypop|lollipop)/), 'pcs', true);
  }
  if (lower.includes('nugget')) {
    add('chicken_nuggets', 'Chicken Nuggets', qtyBefore(/(\d+(?:\.\d+)?)\s*(?:chicken\s*)?nuggets?/), 'pcs', true);
  }

  // Weight-based items
  const maidaMatch = lower.match(/(\d+(?:\.\d+)?)\s*g\s*maida/);
  if (maidaMatch) {
    add('breading_maida', 'Breading Maida', (Number(maidaMatch[1]) || 25) / 1000, 'kgs', true);
  }
  const popsMatch = lower.match(/(\d+(?:\.\d+)?)\s*g\s*(?:chicken\s*)?pops/);
  if (popsMatch) {
    add('boneless_chicken_pops', 'Boneless Chicken Pops', (Number(popsMatch[1]) || 90) / 1000, 'kgs', true);
  }
  const friesMatch = lower.match(/(\d+(?:\.\d+)?)\s*g\s*(?:french\s*)?fries/);
  if (friesMatch) {
    add('french_fries', 'French Fries', (Number(friesMatch[1]) || 110) / 1000, 'kgs', true);
  }

  // Fresh Non-PO items: Small Bun vs Regular Bun & Lettuce
  if (lower.includes('small bun')) {
    add('fresh_small_bun', 'Small / Kiddy Bun', 1, 'pcs', false);
  } else if (/\bbun\b/.test(lower)) {
    add('fresh_regular_bun', 'Regular Burger Bun', 1, 'pcs', false);
  }

  if (lower.includes('lettuce')) {
    add('fresh_lettuce', 'Lettuce', 0.018, 'kgs', false);
  }

  return ingredients;
}

export function parseMenuRecipesText(rawText: string): MenuRecipeItem[] {
  const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const recipes: MenuRecipeItem[] = [];

  for (const line of lines) {
    const cols = line.includes('\t')
      ? line.split('\t').map((c) => c.trim())
      : line.split(',').map((c) => c.trim());

    if (cols.length < 4) continue;
    const joinedLower = cols.join(' ').toLowerCase();
    if (joinedLower.includes('menu item') && joinedLower.includes('selling price')) continue;
    if (joinedLower.startsWith('meat & eat') || joinedLower.startsWith('menu and prices')) continue;

    // Support both `[S.No, Category, Menu Item, Type, Selling Price, Recipe, PO Cost, Non-PO Est]`
    // and `[Category, Menu Item, Selling Price, Recipe]`
    const startsWithSno = /^\d+$/.test(cols[0]);
    const category = startsWithSno ? cols[1] || 'Menu' : cols[0] || 'Menu';
    const menuItem = startsWithSno ? cols[2] || '' : cols[1] || '';
    const itemTypeRaw = startsWithSno ? cols[3] || 'Non-Veg' : 'Non-Veg';
    const priceRaw = startsWithSno ? cols[4] || '0' : cols[2] || '0';
    const recipeText = startsWithSno ? cols[5] || '' : cols[3] || '';
    const poCostRaw = startsWithSno ? cols[6] || '0' : '0';
    const nonPoRaw = startsWithSno ? cols[7] || '0' : '0';

    if (!menuItem || menuItem.length < 2) continue;

    const toNum = (s: string) => Number(String(s).replace(/[^0-9.-]/g, '')) || 0;
    const itemType: MenuRecipeItem['itemType'] = itemTypeRaw.toLowerCase().includes('veg') && !itemTypeRaw.toLowerCase().includes('non')
      ? 'Veg'
      : 'Non-Veg';

    recipes.push({
      id: `rec_${recipes.length + 1}_${menuItem.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
      menuItem: menuItem.slice(0, 100),
      category: category.slice(0, 48),
      itemType,
      sellingPrice: toNum(priceRaw),
      recipeText: recipeText.slice(0, 240),
      poIngredientCost: toNum(poCostRaw),
      nonPoStockEstimate: toNum(nonPoRaw),
      ingredients: extractRecipeIngredientsFromText(recipeText),
    });
  }

  return recipes;
}

export function buildRecipesFromFoodCostCatalog(catalog: FoodCostCatalog | null): MenuRecipeItem[] {
  if (!catalog) return [];
  return catalog.items
    .filter((i) => i.sellingPrice > 0)
    .slice(0, 120)
    .map((i, idx) => {
      const recipeText = i.stockItemRef || '';
      return {
        id: `fc_${idx}_${i.itemName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}`,
        menuItem: i.itemName,
        category: i.category || 'Menu',
        itemType: i.itemName.toLowerCase().includes('veg') || i.itemName.toLowerCase().includes('paneer') ? 'Veg' : 'Non-Veg',
        sellingPrice: i.sellingPrice,
        recipeText,
        poIngredientCost: i.foodCost,
        nonPoStockEstimate: 0,
        ingredients: extractRecipeIngredientsFromText(`${i.itemName} ${recipeText}`),
      };
    });
}

// Default starter recipes from Anbu's Meat N Eat Burger menu when no recipe sheet has been uploaded yet
export const DEFAULT_MNE_BURGER_RECIPES: MenuRecipeItem[] = [
  {
    id: 'def_korean_hs',
    menuItem: 'Korean Hot & Spicy Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 155,
    recipeText: '1 Thigh Fillet + 25g Maida + 25g Mayo + Wrapper | Non-PO: Bun, Korean Glaze, Lettuce',
    poIngredientCost: 42,
    nonPoStockEstimate: 16,
    ingredients: extractRecipeIngredientsFromText(
      '1 Thigh Fillet + 25g Maida + 25g Mayo + Wrapper | Non-PO: Bun, Korean Glaze, Lettuce'
    ),
  },
  {
    id: 'def_me_fried',
    menuItem: 'ME Fried Chicken Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 145,
    recipeText: '1 Thigh Fillet + 30g Maida + 25g Mayo + Wrapper | Non-PO: Bun, Lettuce',
    poIngredientCost: 40,
    nonPoStockEstimate: 14,
    ingredients: extractRecipeIngredientsFromText(
      '1 Thigh Fillet + 30g Maida + 25g Mayo + Wrapper | Non-PO: Bun, Lettuce'
    ),
  },
  {
    id: 'def_tandoori_me_fried',
    menuItem: 'Tandoori Me Fried Chicken Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 145,
    recipeText: '1 Thigh Fillet + 30g Maida + 25g Tandoori Mayo | Non-PO: Bun, Lettuce',
    poIngredientCost: 41,
    nonPoStockEstimate: 14,
    ingredients: extractRecipeIngredientsFromText(
      '1 Thigh Fillet + 30g Maida + 25g Tandoori Mayo | Non-PO: Bun, Lettuce'
    ),
  },
  {
    id: 'def_classic_chicken',
    menuItem: 'Classic Chicken Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 109,
    recipeText: '1 Chicken Burger Patty + 25g Mayo + Wrapper | Non-PO: Bun, Lettuce',
    poIngredientCost: 24,
    nonPoStockEstimate: 14,
    ingredients: extractRecipeIngredientsFromText(
      '1 Chicken Burger Patty + 25g Mayo + Wrapper | Non-PO: Bun, Lettuce'
    ),
  },
  {
    id: 'def_chicken_cheese_burst',
    menuItem: 'Chicken Cheese Burst Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 139,
    recipeText: '1 Chicken Burger Patty + 25g Gouda Cheese Mayo + Wrapper | Non-PO: Bun, Cheese Slice, Veg',
    poIngredientCost: 27,
    nonPoStockEstimate: 18,
    ingredients: extractRecipeIngredientsFromText(
      '1 Chicken Burger Patty + 25g Gouda Cheese Mayo + Wrapper | Non-PO: Bun, Cheese Slice, Veg'
    ),
  },
  {
    id: 'def_tandoori_chicken',
    menuItem: 'Tandoori Chicken Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 119,
    recipeText: '1 Chicken Burger Patty + 25g Tandoori Mayo + Wrapper | Non-PO: Bun, Lettuce, Onion',
    poIngredientCost: 25,
    nonPoStockEstimate: 14,
    ingredients: extractRecipeIngredientsFromText(
      '1 Chicken Burger Patty + 25g Tandoori Mayo + Wrapper | Non-PO: Bun, Lettuce, Onion'
    ),
  },
  {
    id: 'def_little_dia',
    menuItem: 'Little Dia Chicken Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 69,
    recipeText: '1 Smash Minced Chicken + 20g Snack Dressing + Wrapper | Non-PO: Small Bun',
    poIngredientCost: 23,
    nonPoStockEstimate: 10,
    ingredients: extractRecipeIngredientsFromText(
      '1 Smash Minced Chicken + 20g Snack Dressing + Wrapper | Non-PO: Small Bun'
    ),
  },
  {
    id: 'def_classic_veg',
    menuItem: 'Classic Veg Burger',
    category: 'Burgers',
    itemType: 'Veg',
    sellingPrice: 85,
    recipeText: '1 Aloo Tikki Patty + 20g Mayo + Wrapper | Non-PO: Bun, Lettuce, Onion',
    poIngredientCost: 11,
    nonPoStockEstimate: 14,
    ingredients: extractRecipeIngredientsFromText(
      '1 Aloo Tikki Patty + 20g Mayo + Wrapper | Non-PO: Bun, Lettuce, Onion'
    ),
  },
  {
    id: 'def_kiddy_veg',
    menuItem: 'Kiddy Veg Burger',
    category: 'Burgers',
    itemType: 'Veg',
    sellingPrice: 29,
    recipeText: '1 Aloo Tikki Patty + 15g Snack Dressing + Wrapper | Non-PO: Small Bun',
    poIngredientCost: 9,
    nonPoStockEstimate: 9,
    ingredients: extractRecipeIngredientsFromText(
      '1 Aloo Tikki Patty + 15g Snack Dressing + Wrapper | Non-PO: Small Bun'
    ),
  },
  {
    id: 'def_chicken_tikka_burger',
    menuItem: 'Chicken Tikka Burger',
    category: 'Burgers',
    itemType: 'Non-Veg',
    sellingPrice: 129,
    recipeText: '25g Tandoori Mayo + Wrapper | Non-PO: Tikka Fillet, Bun, Lettuce, Onion',
    poIngredientCost: 6,
    nonPoStockEstimate: 42,
    ingredients: extractRecipeIngredientsFromText(
      '25g Tandoori Mayo + Wrapper | Non-PO: Tikka Fillet, Bun, Lettuce, Onion'
    ),
  },
  {
    id: 'def_paneer_makhani',
    menuItem: 'Paneer Makhani Burger',
    category: 'Burgers',
    itemType: 'Veg',
    sellingPrice: 159,
    recipeText: '25g Tandoori Mayo + Wrapper | Non-PO: Paneer Makhani Patty, Bun, Lettuce',
    poIngredientCost: 6,
    nonPoStockEstimate: 44,
    ingredients: extractRecipeIngredientsFromText(
      '25g Tandoori Mayo + Wrapper | Non-PO: Paneer Makhani Patty, Bun, Lettuce'
    ),
  },
];

function parseBoxAndPiecesFromLabel(
  label: string,
  defaultUnit: FreshStockEntry['baseUnit']
): { boxes: number; unitsPerBox: number; total: number } {
  const s = String(label || '').toLowerCase();
  const mulMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:box|boxes|pac|pack|packs|pkt|tin|tins)\s*[x×*]\s*(\d+(?:\.\d+)?)/i);
  if (mulMatch) {
    const b = Number(mulMatch[1]) || 1;
    const u = Number(mulMatch[2]) || 1;
    return { boxes: b, unitsPerBox: u, total: Math.round(b * u * 100) / 100 };
  }
  const boxMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:box|boxes|tin|tins|pac|pack|packs|pkt)/i);
  const qtyMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:pcs|pc|pieces|kg|kgs|l|ltr|liters|cyl|balls)/i);

  const boxes = boxMatch ? Number(boxMatch[1]) || 1 : 1;
  const total = qtyMatch
    ? Number(qtyMatch[1]) || 0
    : boxMatch
      ? boxes * (defaultUnit === 'liters' ? 15 : defaultUnit === 'pcs' ? 24 : 1)
      : Number(s.replace(/[^0-9.]/g, '')) || 0;

  return {
    boxes,
    unitsPerBox: boxes > 0 && total > 0 ? Math.round((total / boxes) * 100) / 100 : 1,
    total,
  };
}

export function extractFreshEntriesFromReports(
  reports: MonthlyReport[],
  startDate: string,
  endDate: string
): FreshStockEntry[] {
  const entries: FreshStockEntry[] = [];
  const inRange = (d: string) => {
    if (!d) return false;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  for (const r of reports) {
    for (const b of r.bunBreadEntries || []) {
      const dt = b.buyDate || b.paidDate;
      if (!inRange(dt)) continue;
      const isSmall = (b.quantityLabel || '').toLowerCase().includes('small') || (b.quantityLabel || '').toLowerCase().includes('kiddy');
      const parsed = parseBoxAndPiecesFromLabel(b.quantityLabel, 'pcs');
      entries.push({
        id: `own_bun_${r.monthKey}_${b.id}`,
        purchaseDate: dt,
        category: isSmall ? 'bun_small' : 'bun_regular',
        itemName: isSmall ? 'Small / Kiddy Buns' : 'Regular Burger Buns',
        boxesCount: parsed.boxes,
        unitsPerBox: parsed.unitsPerBox,
        totalBaseUnits: parsed.total,
        baseUnit: 'pcs',
        amount: b.amount || 0,
        source: 'owner_report',
        notes: `${b.quantityLabel}${b.billNumber ? ` · Bill #${b.billNumber}` : ''}`.trim(),
      });
    }

    for (const l of r.lettuceEntries || []) {
      const dt = l.buyDate || l.paidDate;
      if (!inRange(dt)) continue;
      const parsed = parseBoxAndPiecesFromLabel(l.quantityLabel, 'kgs');
      entries.push({
        id: `own_let_${r.monthKey}_${l.id}`,
        purchaseDate: dt,
        category: 'lettuce',
        itemName: 'Fresh Lettuce',
        boxesCount: parsed.boxes,
        unitsPerBox: parsed.unitsPerBox,
        totalBaseUnits: parsed.total,
        baseUnit: 'kgs',
        amount: l.amount || 0,
        source: 'owner_report',
        notes: `${l.quantityLabel}${l.billNumber ? ` · Bill #${l.billNumber}` : ''}`.trim(),
      });
    }

    for (const o of r.oilEntries || []) {
      const dt = o.buyDate || o.paidDate;
      if (!inRange(dt)) continue;
      const parsed = parseBoxAndPiecesFromLabel(o.quantityLabel, 'liters');
      entries.push({
        id: `own_oil_${r.monthKey}_${o.id}`,
        purchaseDate: dt,
        category: 'cooking_oil',
        itemName: 'Cooking Oil',
        boxesCount: parsed.boxes,
        unitsPerBox: parsed.unitsPerBox,
        totalBaseUnits: parsed.total,
        baseUnit: 'liters',
        amount: o.amount || 0,
        source: 'owner_report',
        notes: `${o.quantityLabel}${o.billNumber ? ` · Bill #${o.billNumber}` : ''}`.trim(),
      });
    }

    for (const g of r.gasEntries || []) {
      const dt = g.boughtDate || g.paidDate;
      if (!inRange(dt)) continue;
      entries.push({
        id: `own_gas_${r.monthKey}_${g.id}`,
        purchaseDate: dt,
        category: 'commercial_gas',
        itemName: 'Commercial Gas (19kg)',
        boxesCount: g.cylindersCount || 1,
        unitsPerBox: 1,
        totalBaseUnits: g.cylindersCount || 1,
        baseUnit: 'cylinders',
        amount: g.amount || 0,
        source: 'owner_report',
        notes: g.billNumber ? `Bill #${g.billNumber}` : '',
      });
    }
  }

  return entries.sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
}

export function parseFreshNotesText(rawNotes: string, defaultDate: string): FreshStockEntry[] {
  const lines = rawNotes.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const results: FreshStockEntry[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    let category: FreshStockCategory = 'other_fresh';
    let itemName = 'Fresh Kitchen Item';
    let baseUnit: FreshStockEntry['baseUnit'] = 'pcs';

    if (lower.includes('small bun') || lower.includes('kiddy bun')) {
      category = 'bun_small';
      itemName = 'Small / Kiddy Buns';
      baseUnit = 'pcs';
    } else if (lower.includes('bun') || lower.includes('bread')) {
      category = 'bun_regular';
      itemName = 'Regular Burger Buns';
      baseUnit = 'pcs';
    } else if (lower.includes('lettuce')) {
      category = 'lettuce';
      itemName = 'Fresh Lettuce';
      baseUnit = 'kgs';
    } else if (lower.includes('oil')) {
      category = 'cooking_oil';
      itemName = 'Cooking Oil';
      baseUnit = 'liters';
    } else if (lower.includes('gas') || lower.includes('cylinder')) {
      category = 'commercial_gas';
      itemName = 'Commercial Gas (19kg)';
      baseUnit = 'cylinders';
    }

    const amtMatch = line.match(/(?:₹|rs\.?)\s*(\d+(?:\.\d+)?)/i);
    const amount = amtMatch ? Number(amtMatch[1]) || 0 : 0;

    const parsed = parseBoxAndPiecesFromLabel(line, baseUnit);
    if (parsed.total === 0 && amount === 0) continue;

    results.push({
      id: `note_${Date.now()}_${i}`,
      purchaseDate: defaultDate,
      category,
      itemName,
      boxesCount: parsed.boxes,
      unitsPerBox: parsed.unitsPerBox,
      totalBaseUnits: parsed.total,
      baseUnit,
      amount,
      source: 'notes',
      notes: line.slice(0, 120),
    });
  }

  return results;
}

export interface ReconciliationSkuRow {
  canonicalKey: string;
  rawMaterial: string;
  category: string;
  baseUnit: 'pcs' | 'kgs' | 'liters' | 'cylinders';
  openingUnits: number;
  purchasedPoUnits: number;
  purchasedRkOrFreshUnits: number;
  totalAvailableUnits: number;
  closingUnits: number;
  hasClosingCount: boolean;
  actualUsedUnits: number;
  theoreticalUsedUnits: number;
  varianceUnits: number; // Positive = wastage/shrinkage, Negative = unlogged supply/BOM gap
  variancePct: number;
  unitCostInr: number;
  wastageCostInr: number;
  status: 'ok' | 'high_wastage' | 'negative_stock' | 'unlogged_supply' | 'stockout_risk';
}

export interface ReconciliationSummary {
  rows: ReconciliationSkuRow[];
  totalWastageValueInr: number;
  totalPurchaseCostInr: number;
  regularBunsBought: number;
  regularBunsTheoretical: number;
  regularBunsActualUsed: number;
  regularBunsVariance: number;
  smallBunsBought: number;
  smallBunsTheoretical: number;
  thighFilletBoughtPcs: number;
  thighFilletTheoreticalPcs: number;
  thighFilletActualUsedPcs: number;
  thighFilletVariancePcs: number;
  chickenPattyBoughtPcs: number;
  chickenPattyTheoreticalPcs: number;
  oilBoughtLiters: number;
  lettuceBoughtKgs: number;
  lettuceTheoreticalKgs: number;
  gasCylindersBought: number;
  negativeStockAlerts: StockBalanceItem[];
  zeroStockMenuRisks: StockBalanceItem[];
}

export function computeStockReconciliation(params: {
  openingSnapshot: StockBalanceSnapshot | null;
  closingSnapshot: StockBalanceSnapshot | null;
  purchaseOrders: PurchaseOrder[];
  freshEntries: FreshStockEntry[];
  rkAgencyEntries: Array<{ date: string; itemDescription: string; amount: number }>;
  menuRecipes: MenuRecipeItem[];
  soldItems: SoldItemQuantity[];
  startDate: string;
  endDate: string;
}): ReconciliationSummary {
  const {
    openingSnapshot,
    closingSnapshot,
    purchaseOrders,
    freshEntries,
    rkAgencyEntries,
    menuRecipes,
    soldItems,
    startDate,
    endDate,
  } = params;

  const skuMap = new Map<
    string,
    {
      rawMaterial: string;
      category: string;
      baseUnit: 'pcs' | 'kgs' | 'liters' | 'cylinders';
      openingUnits: number;
      purchasedPoUnits: number;
      purchasedRkOrFreshUnits: number;
      closingUnits: number;
      hasClosingCount: boolean;
      theoreticalUsedUnits: number;
      unitCostInr: number;
      purchaseSpendInr: number;
    }
  >();

  const ensureEntry = (
    key: string,
    label: string,
    category: string,
    baseUnit: 'pcs' | 'kgs' | 'liters' | 'cylinders',
    defaultRateInr = 0
  ) => {
    let cur = skuMap.get(key);
    if (!cur) {
      const known = KNOWN_SKU_RATES_INR[key];
      cur = {
        rawMaterial: label,
        category,
        baseUnit,
        openingUnits: 0,
        purchasedPoUnits: 0,
        purchasedRkOrFreshUnits: 0,
        closingUnits: 0,
        hasClosingCount: false,
        theoreticalUsedUnits: 0,
        unitCostInr:
          defaultRateInr > 0
            ? defaultRateInr
            : known
              ? Math.round((known.packRate / known.factor) * 100) / 100
              : 0,
        purchaseSpendInr: 0,
      };
      skuMap.set(key, cur);
    }
    return cur;
  };

  // 1. Opening Stock Snapshot
  if (openingSnapshot) {
    for (const it of openingSnapshot.items) {
      const cur = ensureEntry(
        it.canonicalKey,
        cleanSkuBaseName(it.rawMaterial),
        it.category || 'Commissary',
        it.baseUnit,
        it.unitCostInr
      );
      cur.openingUnits += it.totalBaseUnits;
    }
  }

  // 2. Weekly Purchase Orders within range
  const inPeriod = (d: string) => {
    if (!d) return true;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  for (const po of purchaseOrders) {
    const refDate = po.deliveryDate || po.orderDate;
    if (!inPeriod(refDate)) continue;
    for (const it of po.items || []) {
      const key = canonicalizeRawMaterialKey(it.itemName);
      const spec = parsePackSpecFromSkuName(it.itemName, it.unit, '');
      const unitLower = (it.unit || '').toLowerCase();
      let baseQty = it.orderedQty;
      if (unitLower.includes('bag') || unitLower.includes('box') || unitLower.includes('no')) {
        baseQty = it.orderedQty * spec.baseUnitsPerPurchaseUnit;
      } else if (unitLower.includes('pac') || unitLower.includes('pkt')) {
        baseQty = it.orderedQty * spec.piecesPerPacket;
      } else if (spec.baseUnitsPerPurchaseUnit > 1) {
        baseQty = it.orderedQty * spec.baseUnitsPerPurchaseUnit;
      }
      const lineTotal = it.lineTotal || it.orderedQty * it.unitPrice;
      const ratePerBase = baseQty > 0 && lineTotal > 0 ? lineTotal / baseQty : 0;
      const cur = ensureEntry(
        key,
        cleanSkuBaseName(it.itemName),
        it.category || 'Commissary',
        spec.baseUnit,
        ratePerBase
      );
      cur.purchasedPoUnits += Math.round(baseQty * 100) / 100;
      cur.purchaseSpendInr += lineTotal;
      if (ratePerBase > 0) cur.unitCostInr = Math.round(ratePerBase * 100) / 100;
    }
  }

  // 3. Fresh & Bakery / Oil / Gas entries (Boxes x Pieces)
  for (const f of freshEntries) {
    if (!inPeriod(f.purchaseDate)) continue;
    const key =
      f.category === 'bun_regular'
        ? 'fresh_regular_bun'
        : f.category === 'bun_small'
          ? 'fresh_small_bun'
          : f.category === 'lettuce'
            ? 'fresh_lettuce'
            : f.category === 'cooking_oil'
              ? 'fresh_cooking_oil'
              : f.category === 'commercial_gas'
                ? 'commercial_gas_19kg'
                : canonicalizeRawMaterialKey(f.itemName);
    const rate = f.totalBaseUnits > 0 && f.amount > 0 ? f.amount / f.totalBaseUnits : 0;
    const cur = ensureEntry(
      key,
      f.itemName,
      f.category.startsWith('bun')
        ? 'Fresh Bakery'
        : f.category === 'lettuce'
          ? 'Fresh Produce'
          : 'Kitchen Fuel & Oil',
      f.baseUnit,
      rate
    );
    cur.purchasedRkOrFreshUnits += f.totalBaseUnits;
    cur.purchaseSpendInr += f.amount || 0;
    if (rate > 0) cur.unitCostInr = Math.round(rate * 100) / 100;
  }

  // 4. RK Agency emergency frozen buys (matched heuristically by keyword)
  for (const rk of rkAgencyEntries) {
    if (!inPeriod(rk.date)) continue;
    const lower = (rk.itemDescription || '').toLowerCase();
    const qtyMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:pcs|pc|kg|kgs|pkt|pac)/i);
    const qty = qtyMatch ? Number(qtyMatch[1]) || 0 : 0;
    if (qty <= 0) continue;
    let key = canonicalizeRawMaterialKey(rk.itemDescription);
    let label = rk.itemDescription;
    let unit: 'pcs' | 'kgs' = lower.includes('kg') ? 'kgs' : 'pcs';
    if (lower.includes('thigh')) {
      key = 'marinated_thigh_fillet';
      label = 'Me - Marinated Thigh Fillet';
      unit = 'pcs';
    } else if (lower.includes('nugget')) {
      key = 'chicken_nuggets';
      label = 'Me - Chicken Nuggets';
      unit = 'pcs';
    } else if (lower.includes('fries')) {
      key = 'french_fries';
      label = 'Me - French Fries';
      unit = 'kgs';
    }
    const cur = ensureEntry(key, label, 'RK Agency Emergency', unit);
    cur.purchasedRkOrFreshUnits += qty;
    cur.purchaseSpendInr += rk.amount || 0;
  }

  // 5. Closing Stock Snapshot
  if (closingSnapshot) {
    for (const it of closingSnapshot.items) {
      const cur = ensureEntry(
        it.canonicalKey,
        cleanSkuBaseName(it.rawMaterial),
        it.category || 'Commissary',
        it.baseUnit,
        it.unitCostInr
      );
      cur.closingUnits += it.totalBaseUnits;
      cur.hasClosingCount = true;
    }
  }

  // 6. Theoretical Usage from Sold Items x Menu Recipe BOM
  const recipeByNormName = new Map<string, MenuRecipeItem>();
  for (const rec of menuRecipes) {
    recipeByNormName.set(rec.menuItem.toLowerCase().trim(), rec);
  }

  for (const sold of soldItems) {
    if (!sold.qtySold || sold.qtySold <= 0) continue;
    const normSold = sold.menuItem.toLowerCase().trim();
    let rec = recipeByNormName.get(normSold);
    if (!rec) {
      // Fuzzy substring fallback match
      rec = menuRecipes.find(
        (r) =>
          normSold.includes(r.menuItem.toLowerCase().trim()) ||
          r.menuItem.toLowerCase().trim().includes(normSold)
      );
    }
    if (!rec) continue;

    for (const ing of rec.ingredients) {
      const cur = ensureEntry(
        ing.rawMaterialKey,
        ing.displayLabel,
        ing.isPoItem ? 'Commissary' : 'Fresh / Non-PO',
        ing.unit
      );
      cur.theoreticalUsedUnits =
        Math.round((cur.theoreticalUsedUnits + sold.qtySold * ing.qtyPerServing) * 100) / 100;
    }
  }

  // Assemble rows
  const rows: ReconciliationSkuRow[] = [];
  let totalWastageValueInr = 0;

  for (const [key, data] of skuMap.entries()) {
    const totalAvailableUnits =
      Math.round((data.openingUnits + data.purchasedPoUnits + data.purchasedRkOrFreshUnits) * 100) / 100;

    // When a closing physical count exists: Actual Used = Opening + Purchased - Closing.
    // When no closing count is recorded yet for fresh items (e.g., buns/lettuce), assume 0 ending on perishables if theoretical exists.
    const effectiveClosing = data.hasClosingCount ? data.closingUnits : 0;
    const actualUsedUnits = data.hasClosingCount || totalAvailableUnits > 0
      ? Math.round((totalAvailableUnits - effectiveClosing) * 100) / 100
      : 0;

    const varianceUnits =
      data.theoreticalUsedUnits > 0 || data.hasClosingCount
        ? Math.round((actualUsedUnits - data.theoreticalUsedUnits) * 100) / 100
        : 0;

    const denom = Math.max(data.theoreticalUsedUnits, totalAvailableUnits, 1);
    const variancePct = Math.round((varianceUnits / denom) * 1000) / 10;
    const wastageCostInr = Math.round(varianceUnits * data.unitCostInr * 100) / 100;

    if (varianceUnits > 0 && data.unitCostInr > 0) {
      totalWastageValueInr += wastageCostInr;
    }

    let status: ReconciliationSkuRow['status'] = 'ok';
    if (data.closingUnits < 0) {
      status = 'negative_stock';
    } else if (data.hasClosingCount && data.closingUnits === 0 && data.theoreticalUsedUnits > 0) {
      status = 'stockout_risk';
    } else if (varianceUnits < -2 || variancePct < -8) {
      status = 'unlogged_supply';
    } else if (varianceUnits > 0 && variancePct > 4) {
      status = 'high_wastage';
    }

    rows.push({
      canonicalKey: key,
      rawMaterial: data.rawMaterial,
      category: data.category,
      baseUnit: data.baseUnit,
      openingUnits: Math.round(data.openingUnits * 100) / 100,
      purchasedPoUnits: Math.round(data.purchasedPoUnits * 100) / 100,
      purchasedRkOrFreshUnits: Math.round(data.purchasedRkOrFreshUnits * 100) / 100,
      totalAvailableUnits,
      closingUnits: Math.round(data.closingUnits * 100) / 100,
      hasClosingCount: data.hasClosingCount,
      actualUsedUnits,
      theoreticalUsedUnits: Math.round(data.theoreticalUsedUnits * 100) / 100,
      varianceUnits,
      variancePct,
      unitCostInr: data.unitCostInr,
      wastageCostInr,
      status,
    });
  }

  rows.sort((a, b) => Math.abs(b.wastageCostInr) - Math.abs(a.wastageCostInr) || Math.abs(b.varianceUnits) - Math.abs(a.varianceUnits));

  const findRow = (key: string) => rows.find((r) => r.canonicalKey === key);
  const regBun = findRow('fresh_regular_bun');
  const smallBun = findRow('fresh_small_bun');
  const thigh = findRow('marinated_thigh_fillet');
  const patty = findRow('chicken_burger_patty');
  const oil = findRow('fresh_cooking_oil');
  const lettuce = findRow('fresh_lettuce');
  const gas = findRow('commercial_gas_19kg');

  const negativeStockAlerts = (closingSnapshot?.items || []).filter((it) => it.isNegative);
  const zeroStockMenuRisks = (closingSnapshot?.items || []).filter(
    (it) =>
      it.totalBaseUnits === 0 &&
      (it.rawMaterial.toLowerCase().includes('tikka') ||
        it.rawMaterial.toLowerCase().includes('patty') ||
        it.rawMaterial.toLowerCase().includes('fillet') ||
        it.rawMaterial.toLowerCase().includes('roll'))
  );

  return {
    rows,
    totalWastageValueInr: Math.round(totalWastageValueInr * 100) / 100,
    totalPurchaseCostInr: Math.round(
      Array.from(skuMap.values()).reduce((s, d) => s + d.purchaseSpendInr, 0) * 100
    ) / 100,
    regularBunsBought: regBun?.purchasedRkOrFreshUnits || 0,
    regularBunsTheoretical: regBun?.theoreticalUsedUnits || 0,
    regularBunsActualUsed: regBun?.actualUsedUnits || 0,
    regularBunsVariance: regBun?.varianceUnits || 0,
    smallBunsBought: smallBun?.purchasedRkOrFreshUnits || 0,
    smallBunsTheoretical: smallBun?.theoreticalUsedUnits || 0,
    thighFilletBoughtPcs: (thigh?.purchasedPoUnits || 0) + (thigh?.purchasedRkOrFreshUnits || 0),
    thighFilletTheoreticalPcs: thigh?.theoreticalUsedUnits || 0,
    thighFilletActualUsedPcs: thigh?.actualUsedUnits || 0,
    thighFilletVariancePcs: thigh?.varianceUnits || 0,
    chickenPattyBoughtPcs: (patty?.purchasedPoUnits || 0) + (patty?.purchasedRkOrFreshUnits || 0),
    chickenPattyTheoreticalPcs: patty?.theoreticalUsedUnits || 0,
    oilBoughtLiters: oil?.purchasedRkOrFreshUnits || 0,
    lettuceBoughtKgs: lettuce?.purchasedRkOrFreshUnits || 0,
    lettuceTheoreticalKgs: lettuce?.theoreticalUsedUnits || 0,
    gasCylindersBought: gas?.purchasedRkOrFreshUnits || 0,
    negativeStockAlerts,
    zeroStockMenuRisks,
  };
}
