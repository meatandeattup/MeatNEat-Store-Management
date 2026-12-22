import express from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type, Content } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  parseSalesWorkbook,
  parsePurchaseOrderWorkbook,
  parseFoodCostWorkbook,
  parseStockBalanceWorkbook,
  parseMenuRecipesWorkbook,
  normalizeRowsMatrix,
  normalizeFoodCostMatrix,
} from './server/excelParser.ts';
import {
  parseMenuRecipesText,
  parsePurchaseOrderText,
  parseStockBalanceText,
} from './src/lib/stockReconciliation.ts';
import { arivuFunctionDeclarations, executeArivuTool } from './server/arivuTools.ts';
import type {
  ArivuContextSnapshot,
  CommissionAudit,
  FoodCostCatalog,
  FoodCostItem,
  GroundingSource,
  PetpoojaOrder,
  PurchaseOrder,
} from './src/types/arivu.ts';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), '.arivu_data');
const PETPOOJA_STORE_FILE = path.join(DATA_DIR, 'petpooja_orders.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readPetpoojaOrders(): PetpoojaOrder[] {
  try {
    if (!fs.existsSync(PETPOOJA_STORE_FILE)) return [];
    const raw = fs.readFileSync(PETPOOJA_STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writePetpoojaOrders(orders: PetpoojaOrder[]) {
  ensureDataDir();
  fs.writeFileSync(PETPOOJA_STORE_FILE, JSON.stringify(orders.slice(-250), null, 2), 'utf-8');
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf-8');
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEmailBodyText(payload: any): string {
  if (!payload) return '';
  if (payload.body?.data && (!payload.mimeType || payload.mimeType === 'text/plain')) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.body?.data && payload.mimeType === 'text/html') {
    return stripHtml(decodeBase64Url(payload.body.data));
  }
  if (Array.isArray(payload.parts)) {
    const plainParts = payload.parts
      .filter((p: any) => p.mimeType === 'text/plain' && p.body?.data)
      .map((p: any) => decodeBase64Url(p.body.data));
    if (plainParts.length > 0) return plainParts.join('\n');

    const htmlParts = payload.parts
      .filter((p: any) => p.mimeType === 'text/html' && p.body?.data)
      .map((p: any) => stripHtml(decodeBase64Url(p.body.data)));
    if (htmlParts.length > 0) return htmlParts.join('\n');

    const nested = payload.parts.map((p: any) => extractEmailBodyText(p)).filter(Boolean);
    return nested.join('\n');
  }
  return '';
}

function extractAttachmentsMeta(
  payload: any
): Array<{ filename: string; mimeType: string; attachmentId: string }> {
  const results: Array<{ filename: string; mimeType: string; attachmentId: string }> = [];
  const walk = (part: any) => {
    if (!part) return;
    if (part.filename && part.body?.attachmentId) {
      results.push({
        filename: String(part.filename),
        mimeType: String(part.mimeType || 'application/octet-stream'),
        attachmentId: String(part.body.attachmentId),
      });
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);
  return results;
}

async function extractPurchaseOrderWithGemini(params: {
  sourceLabel: string;
  sourceType: 'upload' | 'gmail';
  textContent?: string;
  inlineFile?: { mimeType: string; base64Data: string };
}): Promise<Omit<PurchaseOrder, 'id' | 'ownerUid'> | null> {
  const ai = getAiClient();
  const parts: any[] = [];
  if (params.inlineFile) {
    parts.push({
      inlineData: {
        mimeType: params.inlineFile.mimeType,
        data: params.inlineFile.base64Data,
      },
    });
  }
  const instructions = [
    `Extract the weekly Meat N Eat Franchise Purchase Order / Stock Supply Invoice from "${params.sourceLabel}".`,
    'Return ONLY real values visible in the document or email. If this document is NOT a purchase order / supply invoice / stock indent with items, return hasPurchaseOrder: false and empty items.',
    params.textContent ? `Document / Email Content:\n${params.textContent.slice(0, 14000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
  parts.push({ text: instructions });

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction:
        'You are a strict financial and inventory parser for Meat N Eat Tirupur. Extract exact Purchase Order numbers, dates, vendor names, and line items without inventing numbers.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          hasPurchaseOrder: { type: Type.BOOLEAN },
          poNumber: { type: Type.STRING },
          orderDate: { type: Type.STRING, description: 'YYYY-MM-DD if known, else empty' },
          deliveryDate: { type: Type.STRING, description: 'YYYY-MM-DD if known, else empty' },
          vendorName: { type: Type.STRING },
          totalAmount: { type: Type.NUMBER },
          taxTotal: { type: Type.NUMBER },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                itemName: { type: Type.STRING },
                sku: { type: Type.STRING },
                category: { type: Type.STRING },
                orderedQty: { type: Type.NUMBER },
                unit: { type: Type.STRING },
                unitPrice: { type: Type.NUMBER },
                taxAmount: { type: Type.NUMBER },
                lineTotal: { type: Type.NUMBER },
              },
              required: ['itemName', 'orderedQty', 'unit', 'unitPrice', 'taxAmount', 'lineTotal'],
            },
          },
        },
        required: ['hasPurchaseOrder', 'poNumber', 'vendorName', 'totalAmount', 'taxTotal', 'items'],
      },
    },
  });

  const parsed = JSON.parse((resp.text ?? '{"hasPurchaseOrder":false}').trim()) as {
    hasPurchaseOrder?: boolean;
    poNumber?: string;
    orderDate?: string;
    deliveryDate?: string;
    vendorName?: string;
    totalAmount?: number;
    taxTotal?: number;
    items?: Array<{
      itemName: string;
      sku?: string;
      category?: string;
      orderedQty: number;
      unit: string;
      unitPrice: number;
      taxAmount: number;
      lineTotal: number;
    }>;
  };

  if (!parsed.hasPurchaseOrder || !Array.isArray(parsed.items) || parsed.items.length === 0) {
    return null;
  }

  const cleanItems = parsed.items.slice(0, 80).map((it) => {
    const qty = Math.max(0, Number(it.orderedQty) || 0);
    const rate = Math.max(0, Number(it.unitPrice) || 0);
    const tax = Math.max(0, Number(it.taxAmount) || 0);
    const line = Math.max(0, Number(it.lineTotal) || qty * rate + tax);
    return {
      itemName: String(it.itemName || 'Stock Item').slice(0, 100),
      sku: String(it.sku || '').slice(0, 40),
      category: String(it.category || 'Supply').slice(0, 40),
      orderedQty: Math.round(qty * 100) / 100,
      unit: String(it.unit || 'units').slice(0, 24),
      unitPrice: Math.round(rate * 100) / 100,
      taxAmount: Math.round(tax * 100) / 100,
      lineTotal: Math.round(line * 100) / 100,
    };
  });

  const computedTotal = cleanItems.reduce((s, i) => s + i.lineTotal, 0);
  const computedTax = cleanItems.reduce((s, i) => s + i.taxAmount, 0);

  return {
    poNumber: String(parsed.poNumber || params.sourceLabel).slice(0, 80),
    orderDate: String(parsed.orderDate || new Date().toISOString().slice(0, 10)).slice(0, 32),
    deliveryDate: String(parsed.deliveryDate || '').slice(0, 32),
    vendorName: String(parsed.vendorName || 'Meat N Eat Franchise').slice(0, 120),
    sourceType: params.sourceType,
    sourceLabel: params.sourceLabel.slice(0, 200),
    totalAmount: Math.round((Number(parsed.totalAmount) > 0 ? Number(parsed.totalAmount) : computedTotal) * 100) / 100,
    taxTotal: Math.round((Number(parsed.taxTotal) > 0 ? Number(parsed.taxTotal) : computedTax) * 100) / 100,
    itemCount: cleanItems.length,
    items: cleanItems,
  };
}

async function extractFoodCostWithGemini(params: {
  label: string;
  sourceType: 'excel' | 'sheets';
  spreadsheetId?: string;
  sheetTab?: string;
  csvContent: string;
}): Promise<Omit<FoodCostCatalog, 'id' | 'ownerUid'> | null> {
  const ai = getAiClient();
  const prompt = [
    `Extract menu-item food cost and/or stock item rate rows from "${params.label}".`,
    'Return ONLY real values present in the spreadsheet text. If no menu or stock costing items exist, return hasItems: false and empty items.',
    `Spreadsheet Text:\n${params.csvContent.slice(0, 14000)}`,
  ].join('\n\n');

  const resp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: {
      systemInstruction:
        'You are a strict restaurant menu costing and inventory parser for Meat N Eat Tirupur. Extract menu items, selling prices, recipe/food costs, packaging costs, stock item references, units, and stock rates without inventing numbers.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          hasItems: { type: Type.BOOLEAN },
          items: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                itemName: { type: Type.STRING },
                category: { type: Type.STRING },
                sellingPrice: { type: Type.NUMBER },
                foodCost: { type: Type.NUMBER },
                packagingCost: { type: Type.NUMBER },
                stockItemRef: { type: Type.STRING },
                unit: { type: Type.STRING },
                stockRate: { type: Type.NUMBER },
              },
              required: ['itemName', 'sellingPrice', 'foodCost'],
            },
          },
        },
        required: ['hasItems', 'items'],
      },
    },
  });

  const parsed = JSON.parse((resp.text ?? '{"hasItems":false,"items":[]}').trim()) as {
    hasItems?: boolean;
    items?: Array<{
      itemName: string;
      category?: string;
      sellingPrice: number;
      foodCost: number;
      packagingCost?: number;
      stockItemRef?: string;
      unit?: string;
      stockRate?: number;
    }>;
  };

  if (!parsed.hasItems || !Array.isArray(parsed.items) || parsed.items.length === 0) {
    return null;
  }

  const cleanItems: FoodCostItem[] = parsed.items.slice(0, 200).map((it) => {
    const sellingPrice = Math.max(0, Number(it.sellingPrice) || 0);
    const foodCost = Math.max(0, Number(it.foodCost) || 0);
    const packagingCost = Math.max(0, Number(it.packagingCost) || 0);
    const pct = sellingPrice > 0 && foodCost > 0 ? (foodCost / sellingPrice) * 100 : 0;
    const dineInMargin = sellingPrice > 0 ? sellingPrice - foodCost - packagingCost : 0;
    return {
      itemName: String(it.itemName || 'Menu Item').slice(0, 100),
      category: String(it.category || 'Menu').slice(0, 48),
      sellingPrice: Math.round(sellingPrice * 100) / 100,
      foodCost: Math.round(foodCost * 100) / 100,
      foodCostPct: Math.round(pct * 10) / 10,
      packagingCost: Math.round(packagingCost * 100) / 100,
      dineInMargin: Math.round(dineInMargin * 100) / 100,
      stockItemRef: String(it.stockItemRef || '').slice(0, 120),
      unit: String(it.unit || 'portion').slice(0, 24),
      stockRate: Math.round(Math.max(0, Number(it.stockRate) || 0) * 100) / 100,
    };
  });

  const priced = cleanItems.filter((i) => i.sellingPrice > 0 && i.foodCostPct > 0);
  const avgFoodCostPct =
    priced.length > 0
      ? Math.round((priced.reduce((s, i) => s + i.foodCostPct, 0) / priced.length) * 10) / 10
      : 0;

  return {
    label: params.label.slice(0, 160),
    sourceType: params.sourceType,
    spreadsheetId: String(params.spreadsheetId || '').slice(0, 160),
    sheetTab: String(params.sheetTab || '').slice(0, 80),
    itemCount: cleanItems.length,
    avgFoodCostPct,
    items: cleanItems,
  };
}

function normalizePetpoojaPayload(body: any): PetpoojaOrder {
  // Supports both Petpooja's standard { properties: { Order, OrderItem, Restaurant } } and flat JSON
  const orderObj = body?.properties?.Order || body?.Order || body;
  const itemsRaw = body?.properties?.OrderItem || body?.OrderItem || body?.order_items || body?.items || [];
  const restObj = body?.properties?.Restaurant || body?.Restaurant || body;

  const sourceStr = String(
    orderObj?.order_from || orderObj?.order_type || orderObj?.source || orderObj?.channel || 'Dine In'
  ).toLowerCase();

  let channel: PetpoojaOrder['channel'] = 'dine_in';
  if (sourceStr.includes('swiggy')) channel = 'swiggy';
  else if (sourceStr.includes('zomato')) channel = 'zomato';
  else if (sourceStr.includes('take') || sourceStr.includes('pick') || sourceStr.includes('parcel')) {
    channel = 'takeaway';
  }

  const total = Number(orderObj?.total ?? orderObj?.net_total ?? orderObj?.amount ?? 0) || 0;
  const discount = Number(orderObj?.discount_total ?? orderObj?.discount ?? 0) || 0;
  const tax = Number(orderObj?.tax_total ?? orderObj?.tax ?? 0) || 0;
  const gross = Number(orderObj?.sub_total ?? orderObj?.gross_total ?? total + discount) || total;

  const items = Array.isArray(itemsRaw)
    ? itemsRaw.slice(0, 40).map((it: any) => ({
        name: String(it?.name || it?.item_name || it?.itemName || 'Menu Item').slice(0, 80),
        qty: Math.max(1, Number(it?.quantity ?? it?.qty ?? 1) || 1),
        price: Number(it?.price ?? it?.final_price ?? it?.amount ?? 0) || 0,
      }))
    : [];

  return {
    id: `pp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    restID: String(restObj?.restID || orderObj?.restID || body?.restID || 'tirupur_mne'),
    orderID: String(orderObj?.orderID || orderObj?.order_id || body?.orderID || Date.now()),
    channel,
    grossTotal: Math.round(gross * 100) / 100,
    discountTotal: Math.round(discount * 100) / 100,
    taxTotal: Math.round(tax * 100) / 100,
    netTotal: Math.round(total * 100) / 100,
    createdOn: String(orderObj?.created_on || orderObj?.createdOn || new Date().toISOString()),
    items,
    receivedAt: new Date().toISOString(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // 1. Petpooja Live Webhook Receiver
  app.post('/api/webhooks/petpooja', (req, res) => {
    try {
      const order = normalizePetpoojaPayload(req.body || {});
      const orders = readPetpoojaOrders();
      orders.push(order);
      writePetpoojaOrders(orders);
      res.status(200).json({ success: '1', message: 'Order ingested by Anbu\'s Arivu', order });
    } catch (err: any) {
      res.status(400).json({ success: '0', error: err?.message || 'Invalid Petpooja payload' });
    }
  });

  app.get('/api/webhooks/petpooja/orders', (_req, res) => {
    const orders = readPetpoojaOrders();
    const baseUrl = process.env.APP_URL || '';
    res.json({
      webhookUrl: baseUrl ? `${baseUrl.replace(/\/$/, '')}/api/webhooks/petpooja` : '/api/webhooks/petpooja',
      orders,
    });
  });

  app.delete('/api/webhooks/petpooja/orders', (_req, res) => {
    writePetpoojaOrders([]);
    res.json({ cleared: true });
  });

  // 2. 6-Month Excel / CSV Parser
  app.post('/api/ingest/excel', (req, res) => {
    try {
      const { fileName, base64Data } = req.body || {};
      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data are required.' });
        return;
      }
      const buffer = Buffer.from(String(base64Data), 'base64');
      const parsed = parseSalesWorkbook(buffer, String(fileName), 'excel');
      res.json(parsed);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to parse Excel workbook.' });
    }
  });

  // 2b. Weekly Franchise Purchase Order Uploader (Excel, CSV, PDF, Image, or Pasted Text)
  app.post('/api/ingest/purchase-order', async (req, res) => {
    try {
      const { fileName, mimeType, base64Data, rawText, sourceLabel } = req.body || {};
      if (typeof rawText === 'string' && rawText.trim().length > 10) {
        const label = String(sourceLabel || 'Pasted Franchise PO').trim();
        const directPo = parsePurchaseOrderText(rawText, label);
        if (directPo) {
          res.json({ purchaseOrder: directPo });
          return;
        }
        const aiPo = await extractPurchaseOrderWithGemini({
          sourceLabel: label,
          sourceType: 'upload',
          textContent: rawText,
        });
        if (!aiPo) {
          res.status(422).json({ error: 'Could not extract Purchase Order lines from the pasted text.' });
          return;
        }
        res.json({ purchaseOrder: aiPo });
        return;
      }

      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data (or rawText) are required.' });
        return;
      }
      const lowerName = String(fileName).toLowerCase();
      const resolvedMime = String(mimeType || '').toLowerCase();
      const isSpreadsheet =
        lowerName.endsWith('.xlsx') ||
        lowerName.endsWith('.xls') ||
        lowerName.endsWith('.csv') ||
        resolvedMime.includes('spreadsheet') ||
        resolvedMime.includes('excel') ||
        resolvedMime.includes('csv');

      if (isSpreadsheet) {
        const buffer = Buffer.from(String(base64Data), 'base64');
        const { po, rawCsvText } = parsePurchaseOrderWorkbook(buffer, String(fileName), 'upload');
        if (po) {
          res.json({ purchaseOrder: po });
          return;
        }
        const aiPo = await extractPurchaseOrderWithGemini({
          sourceLabel: String(fileName),
          sourceType: 'upload',
          textContent: rawCsvText,
        });
        if (!aiPo) {
          res.status(422).json({ error: `Could not detect Purchase Order line items inside "${fileName}".` });
          return;
        }
        res.json({ purchaseOrder: aiPo });
        return;
      }

      const allowedMime =
        lowerName.endsWith('.pdf') || resolvedMime === 'application/pdf'
          ? 'application/pdf'
          : lowerName.endsWith('.png') || resolvedMime === 'image/png'
            ? 'image/png'
            : lowerName.endsWith('.webp') || resolvedMime === 'image/webp'
              ? 'image/webp'
              : 'image/jpeg';

      const aiPo = await extractPurchaseOrderWithGemini({
        sourceLabel: String(fileName),
        sourceType: 'upload',
        inlineFile: { mimeType: allowedMime, base64Data: String(base64Data) },
      });

      if (!aiPo) {
        res.status(422).json({ error: `No Purchase Order items were found in "${fileName}".` });
        return;
      }
      res.json({ purchaseOrder: aiPo });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to ingest Franchise Purchase Order.' });
    }
  });

  // 2c. Food Cost & Stock Items Workbook Uploader (Excel / CSV)
  app.post('/api/ingest/food-cost', async (req, res) => {
    try {
      const { fileName, base64Data } = req.body || {};
      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data are required.' });
        return;
      }
      const buffer = Buffer.from(String(base64Data), 'base64');
      const { catalog, rawCsvText, sheetNames } = parseFoodCostWorkbook(buffer, String(fileName));
      if (catalog && catalog.items.length > 0) {
        res.json({ catalog, sheetNames });
        return;
      }

      if (rawCsvText.trim().length > 20) {
        const aiCatalog = await extractFoodCostWithGemini({
          label: String(fileName),
          sourceType: 'excel',
          sheetTab: sheetNames[0] || '',
          csvContent: rawCsvText,
        });
        if (aiCatalog && aiCatalog.items.length > 0) {
          res.json({ catalog: aiCatalog, sheetNames });
          return;
        }
      }

      res.status(422).json({
        error: `Could not detect Food Cost or Stock Items columns inside "${fileName}". Ensure columns include item name and cost or selling price.`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to parse Food Cost workbook.' });
    }
  });

  // 2d. Weekly Petpooja Closing Stock Balance Ingest (Excel / CSV / Pasted Table)
  app.post('/api/ingest/stock-balance', async (req, res) => {
    try {
      const { fileName, base64Data, rawText, label } = req.body || {};
      if (typeof rawText === 'string' && rawText.trim().length > 10) {
        const snapshot = parseStockBalanceText(rawText, String(label || 'Pasted Closing Stock'));
        if (!snapshot) {
          res.status(422).json({ error: 'Could not detect Raw Material & Closing Stock columns in pasted text.' });
          return;
        }
        res.json({ snapshot, sheetNames: [] });
        return;
      }

      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data (or rawText) are required.' });
        return;
      }

      const buffer = Buffer.from(String(base64Data), 'base64');
      const { snapshot, rawCsvText, sheetNames } = parseStockBalanceWorkbook(buffer, String(fileName));
      if (snapshot) {
        res.json({ snapshot, sheetNames });
        return;
      }

      if (rawCsvText.trim().length > 15) {
        const fallbackSnapshot = parseStockBalanceText(
          rawCsvText,
          String(fileName).replace(/\.[^.]+$/, '')
        );
        if (fallbackSnapshot) {
          res.json({ snapshot: { ...fallbackSnapshot, sourceType: 'excel' }, sheetNames });
          return;
        }
      }

      res.status(422).json({
        error: `Could not detect Petpooja Raw Material & Closing Stock columns inside "${fileName}".`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to parse Stock Balance file.' });
    }
  });

  // 2e. Menu & Recipe BOM Ingest (Excel / CSV / Pasted Table)
  app.post('/api/ingest/menu-recipes', async (req, res) => {
    try {
      const { fileName, base64Data, rawText } = req.body || {};
      if (typeof rawText === 'string' && rawText.trim().length > 10) {
        const recipes = parseMenuRecipesText(rawText);
        if (recipes.length === 0) {
          res.status(422).json({ error: 'No menu recipes detected in pasted table.' });
          return;
        }
        res.json({ recipes, sheetNames: [] });
        return;
      }

      if (!fileName || !base64Data) {
        res.status(400).json({ error: 'fileName and base64Data (or rawText) are required.' });
        return;
      }

      const buffer = Buffer.from(String(base64Data), 'base64');
      const { recipes, rawCsvText, sheetNames } = parseMenuRecipesWorkbook(buffer, String(fileName));
      if (recipes.length > 0) {
        res.json({ recipes, sheetNames });
        return;
      }

      if (rawCsvText.trim().length > 15) {
        const parsed = parseMenuRecipesText(rawCsvText);
        if (parsed.length > 0) {
          res.json({ recipes: parsed, sheetNames });
          return;
        }
      }

      res.status(422).json({
        error: `Could not detect Menu Item & Recipe columns inside "${fileName}".`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to parse Menu & Recipe workbook.' });
    }
  });

  // 3. Gmail Scanner for Swiggy, Zomato, and Petpooja Reports
  app.post('/api/workspace/gmail-scan', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const customQuery = typeof req.body?.query === 'string' && req.body.query.trim()
        ? req.body.query.trim()
        : '(swiggy OR zomato OR petpooja) (payout OR settlement OR commission OR invoice OR statement OR sales OR report)';

      const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(customQuery)}&maxResults=15`;
      const listResp = await fetch(listUrl, {
        headers: { Authorization: authHeader },
      });

      if (listResp.status === 401) {
        res.status(401).json({ error: 'Google session expired. Please reconnect with Google.' });
        return;
      }
      if (!listResp.ok) {
        const errBody = await listResp.text();
        res.status(listResp.status).json({ error: `Gmail API error: ${errBody}` });
        return;
      }

      const listJson = await listResp.json() as { messages?: Array<{ id: string }> };
      const messageRefs = listJson.messages || [];
      if (messageRefs.length === 0) {
        res.json({
          emailsScanned: 0,
          queryUsed: customQuery,
          audits: [],
          emails: [],
        });
        return;
      }

      const emailExcerpts: Array<{ id: string; subject: string; from: string; date: string; snippet: string; bodyExcerpt: string }> = [];

      for (const ref of messageRefs.slice(0, 12)) {
        const msgResp = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`,
          { headers: { Authorization: authHeader } }
        );
        if (!msgResp.ok) continue;
        const msg = await msgResp.json() as any;
        const headers: Array<{ name: string; value: string }> = msg.payload?.headers || [];
        const getHeader = (n: string) => headers.find((h) => h.name.toLowerCase() === n)?.value || '';
        const bodyText = extractEmailBodyText(msg.payload).slice(0, 3000);
        emailExcerpts.push({
          id: ref.id,
          subject: getHeader('subject'),
          from: getHeader('from'),
          date: getHeader('date'),
          snippet: msg.snippet || '',
          bodyExcerpt: bodyText || msg.snippet || '',
        });
      }

      // Extract structured commission/payout data AND Petpooja daily sales reports using Gemini 4 Hydrogen
      const ai = getAiClient();
      const extractionPrompt = [
        'Extract ONLY real financial settlement/commission or Petpooja POS sales numbers explicitly present in these emails.',
        'Do NOT invent or estimate figures that are not stated. If an email has no Swiggy/Zomato payout or Petpooja sales figures, skip it.',
        'Emails JSON:',
        JSON.stringify(emailExcerpts),
      ].join('\n\n');

      const aiResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: extractionPrompt,
        config: {
          systemInstruction:
            'You are a strict financial parser for Meat N Eat Tirupur. Extract Swiggy/Zomato payout statements into audits, and Petpooja day-end/sales summary emails into petpoojaSummaries strictly from the provided emails.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              audits: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    platform: { type: Type.STRING, description: 'swiggy or zomato' },
                    periodLabel: { type: Type.STRING },
                    grossSales: { type: Type.NUMBER },
                    commissionFee: { type: Type.NUMBER },
                    gstAndTaxes: { type: Type.NUMBER },
                    discountsAndAds: { type: Type.NUMBER },
                    netPayout: { type: Type.NUMBER },
                    sourceSubject: { type: Type.STRING },
                  },
                  required: ['platform', 'periodLabel', 'grossSales', 'commissionFee', 'gstAndTaxes', 'discountsAndAds', 'netPayout', 'sourceSubject'],
                },
              },
              petpoojaSummaries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    periodDate: { type: Type.STRING },
                    totalGross: { type: Type.NUMBER },
                    totalNet: { type: Type.NUMBER },
                    dineInSales: { type: Type.NUMBER },
                    swiggySales: { type: Type.NUMBER },
                    zomatoSales: { type: Type.NUMBER },
                    takeawaySales: { type: Type.NUMBER },
                  },
                  required: ['label', 'periodDate', 'totalGross', 'totalNet', 'dineInSales', 'swiggySales', 'zomatoSales', 'takeawaySales'],
                },
              },
            },
            required: ['audits', 'petpoojaSummaries'],
          },
        },
      });

      const parsedJson = JSON.parse((aiResp.text ?? '{"audits":[],"petpoojaSummaries":[]}').trim()) as {
        audits?: Array<Omit<CommissionAudit, 'id' | 'ownerUid' | 'effectiveDeductionPct'>>;
        petpoojaSummaries?: Array<{
          label: string;
          periodDate: string;
          totalGross: number;
          totalNet: number;
          dineInSales: number;
          swiggySales: number;
          zomatoSales: number;
          takeawaySales: number;
        }>;
      };

      const audits = (parsedJson.audits || [])
        .filter((a) => a.grossSales > 0 || a.netPayout > 0)
        .map((a) => {
          const plat: 'swiggy' | 'zomato' = String(a.platform).toLowerCase().includes('zomato') ? 'zomato' : 'swiggy';
          const eff = a.grossSales > 0 ? Math.min(100, Math.max(0, ((a.grossSales - a.netPayout) / a.grossSales) * 100)) : 0;
          return {
            platform: plat,
            periodLabel: String(a.periodLabel || 'Gmail Statement').slice(0, 110),
            grossSales: Math.max(0, Number(a.grossSales) || 0),
            commissionFee: Math.max(0, Number(a.commissionFee) || 0),
            gstAndTaxes: Math.max(0, Number(a.gstAndTaxes) || 0),
            discountsAndAds: Math.max(0, Number(a.discountsAndAds) || 0),
            netPayout: Number(a.netPayout) || 0,
            effectiveDeductionPct: Math.round(eff * 10) / 10,
            sourceSubject: String(a.sourceSubject || '').slice(0, 220),
          };
        });

      const petpoojaBatches = (parsedJson.petpoojaSummaries || [])
        .filter((p) => p.totalGross > 0 || p.totalNet > 0)
        .map((p) => ({
          sourceType: 'gmail' as const,
          label: String(p.label || 'Petpooja Gmail Report').slice(0, 150),
          periodStart: String(p.periodDate || '').slice(0, 32),
          periodEnd: String(p.periodDate || '').slice(0, 32),
          totalGross: Math.max(0, Number(p.totalGross) || 0),
          totalNet: Math.max(0, Number(p.totalNet) || 0),
          dineInSales: Math.max(0, Number(p.dineInSales) || 0),
          swiggySales: Math.max(0, Number(p.swiggySales) || 0),
          zomatoSales: Math.max(0, Number(p.zomatoSales) || 0),
          takeawaySales: Math.max(0, Number(p.takeawaySales) || 0),
          rowCount: 1,
          topItems: [],
        }));

      res.json({
        emailsScanned: emailExcerpts.length,
        queryUsed: customQuery,
        audits,
        petpoojaBatches,
        emails: emailExcerpts.map((e) => ({
          id: e.id,
          subject: e.subject,
          from: e.from,
          date: e.date,
          snippet: e.snippet,
        })),
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to scan Gmail reports.' });
    }
  });

  // 3a-2. Gmail Scanner for Weekly Franchise Purchase Orders (Attachments + Email Body)
  app.post('/api/workspace/gmail-po-scan', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const customQuery =
        typeof req.body?.query === 'string' && req.body.query.trim()
          ? req.body.query.trim()
          : '("purchase order" OR "PO" OR indent OR dispatch OR invoice) (meat OR franchise OR stock OR supply)';

      const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(customQuery)}&maxResults=10`;
      const listResp = await fetch(listUrl, {
        headers: { Authorization: authHeader },
      });

      if (listResp.status === 401) {
        res.status(401).json({ error: 'Google session expired. Please reconnect with Google.' });
        return;
      }
      if (!listResp.ok) {
        const errBody = await listResp.text();
        res.status(listResp.status).json({ error: `Gmail API error: ${errBody}` });
        return;
      }

      const listJson = (await listResp.json()) as { messages?: Array<{ id: string }> };
      const messageRefs = listJson.messages || [];
      if (messageRefs.length === 0) {
        res.json({ emailsScanned: 0, attachmentsParsed: 0, queryUsed: customQuery, purchaseOrders: [] });
        return;
      }

      const purchaseOrders: Array<Omit<PurchaseOrder, 'id' | 'ownerUid'>> = [];
      let emailsScanned = 0;
      let attachmentsParsed = 0;

      for (const ref of messageRefs.slice(0, 8)) {
        const msgResp = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=full`,
          { headers: { Authorization: authHeader } }
        );
        if (!msgResp.ok) continue;
        emailsScanned++;
        const msg = (await msgResp.json()) as any;
        const headers: Array<{ name: string; value: string }> = msg.payload?.headers || [];
        const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value || 'Franchise PO Email';
        const attachments = extractAttachmentsMeta(msg.payload);
        let parsedAttachmentForMsg = false;

        for (const att of attachments.slice(0, 2)) {
          const lowerFile = att.filename.toLowerCase();
          const isSpreadsheet =
            lowerFile.endsWith('.xlsx') || lowerFile.endsWith('.xls') || lowerFile.endsWith('.csv');
          const isPdf = lowerFile.endsWith('.pdf') || att.mimeType === 'application/pdf';
          if (!isSpreadsheet && !isPdf) continue;

          const attResp = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}/attachments/${att.attachmentId}`,
            { headers: { Authorization: authHeader } }
          );
          if (!attResp.ok) continue;
          const attJson = (await attResp.json()) as { data?: string };
          if (!attJson.data) continue;

          // Gmail returns base64url; convert to standard base64
          const stdBase64 = attJson.data.replace(/-/g, '+').replace(/_/g, '/');
          attachmentsParsed++;

          if (isSpreadsheet) {
            const buffer = Buffer.from(stdBase64, 'base64');
            const { po, rawCsvText } = parsePurchaseOrderWorkbook(buffer, att.filename, 'gmail');
            if (po) {
              purchaseOrders.push(po);
              parsedAttachmentForMsg = true;
            } else if (rawCsvText) {
              const aiPo = await extractPurchaseOrderWithGemini({
                sourceLabel: `${subject} — ${att.filename}`,
                sourceType: 'gmail',
                textContent: rawCsvText,
              });
              if (aiPo) {
                purchaseOrders.push(aiPo);
                parsedAttachmentForMsg = true;
              }
            }
          } else if (isPdf) {
            const aiPo = await extractPurchaseOrderWithGemini({
              sourceLabel: `${subject} — ${att.filename}`,
              sourceType: 'gmail',
              inlineFile: { mimeType: 'application/pdf', base64Data: stdBase64 },
            });
            if (aiPo) {
              purchaseOrders.push(aiPo);
              parsedAttachmentForMsg = true;
            }
          }
        }

        if (!parsedAttachmentForMsg) {
          const bodyText = extractEmailBodyText(msg.payload) || msg.snippet || '';
          if (bodyText.trim().length > 40) {
            const bodyPo = await extractPurchaseOrderWithGemini({
              sourceLabel: subject,
              sourceType: 'gmail',
              textContent: bodyText,
            });
            if (bodyPo) {
              purchaseOrders.push(bodyPo);
            }
          }
        }
      }

      res.json({
        emailsScanned,
        attachmentsParsed,
        queryUsed: customQuery,
        purchaseOrders,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to scan Gmail for Purchase Orders.' });
    }
  });

  // 3b. Petpooja Partner Reporting API Connector (if user receives partner endpoint credentials from Petpooja Support)
  app.post('/api/petpooja/partner-pull', async (req, res) => {
    try {
      const { endpointUrl, appKey, appSecret, accessToken, restID, fromDate, toDate } = req.body || {};
      if (!endpointUrl || !appKey || !appSecret || !restID) {
        res.status(400).json({ error: 'endpointUrl, appKey, appSecret, and restID are required.' });
        return;
      }
      const parsedUrl = new URL(String(endpointUrl));
      if (!['https:', 'http:'].includes(parsedUrl.protocol)) {
        res.status(400).json({ error: 'Invalid Petpooja endpoint URL.' });
        return;
      }
      const ppResp = await fetch(parsedUrl.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'app-key': String(appKey),
          'app-secret': String(appSecret),
          ...(accessToken ? { 'access-token': String(accessToken) } : {}),
        },
        body: JSON.stringify({
          app_key: String(appKey),
          app_secret: String(appSecret),
          access_token: String(accessToken || ''),
          restID: String(restID),
          from_date: String(fromDate || ''),
          to_date: String(toDate || ''),
        }),
      });
      const text = await ppResp.text();
      if (!ppResp.ok) {
        res.status(ppResp.status).json({ error: `Petpooja API returned ${ppResp.status}: ${text.slice(0, 400)}` });
        return;
      }
      let json: unknown = text;
      try {
        json = JSON.parse(text);
      } catch {
        // leave as raw text if non-JSON
      }
      res.json({ success: true, data: json });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to connect to Petpooja Partner API.' });
    }
  });

  // 4. Google Drive Spreadsheets Discovery & Sheets Read/Write
  app.get('/api/workspace/sheets/list', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const q = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
      const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime,webViewLink)&orderBy=modifiedTime%20desc&pageSize=30`;
      const driveResp = await fetch(url, { headers: { Authorization: authHeader } });
      if (driveResp.status === 401) {
        res.status(401).json({ error: 'Google session expired. Please reconnect with Google.' });
        return;
      }
      if (!driveResp.ok) {
        const text = await driveResp.text();
        res.status(driveResp.status).json({ error: `Drive API error: ${text}` });
        return;
      }
      const data = await driveResp.json();
      res.json({ files: data.files || [] });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to list Google Sheets.' });
    }
  });

  app.post('/api/workspace/sheets/read', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const { spreadsheetId, sheetTitle } = req.body || {};
      if (!spreadsheetId) {
        res.status(400).json({ error: 'spreadsheetId is required.' });
        return;
      }

      // Always inspect metadata first to avoid hardcoding "Sheet1"
      const metaResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties`,
        { headers: { Authorization: authHeader } }
      );
      if (metaResp.status === 401) {
        res.status(401).json({ error: 'Google session expired. Please reconnect.' });
        return;
      }
      if (!metaResp.ok) {
        const errText = await metaResp.text();
        res.status(metaResp.status).json({ error: `Sheets metadata error: ${errText}` });
        return;
      }

      const meta = await metaResp.json() as any;
      const sheetsList = (meta.sheets || []).map((s: any) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || 'Sheet',
        rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      }));

      if (sheetsList.length === 0) {
        res.status(404).json({ error: 'No tabs found in spreadsheet.' });
        return;
      }

      const targetTab = sheetTitle && sheetsList.some((s: any) => s.title === sheetTitle)
        ? sheetTitle
        : sheetsList[0].title;

      const safeRange = `'${String(targetTab).replace(/'/g, "''")}'!A1:Z250`;
      const valResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}`,
        { headers: { Authorization: authHeader } }
      );
      if (!valResp.ok) {
        const errText = await valResp.text();
        res.status(valResp.status).json({ error: `Sheets read error: ${errText}` });
        return;
      }

      const valJson = await valResp.json() as { values?: string[][] };
      const matrix = valJson.values || [];
      const headers = matrix[0] || [];
      const rows = matrix.slice(1, 101);
      const detectedSummary = normalizeRowsMatrix(matrix, `${meta.properties?.title || 'Google Sheet'} (${targetTab})`, 'sheets');

      res.json({
        spreadsheetId,
        title: meta.properties?.title || 'Untitled Spreadsheet',
        sheets: sheetsList,
        activeSheetTitle: targetTab,
        headers,
        rows,
        detectedSummary,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to read Google Sheet.' });
    }
  });

  app.post('/api/workspace/sheets/write-indent', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const { spreadsheetId, sheetTitle, orderDate, deliveryDate, itemLines } = req.body || {};
      if (!spreadsheetId || !Array.isArray(itemLines) || itemLines.length === 0) {
        res.status(400).json({ error: 'spreadsheetId and non-empty itemLines are required.' });
        return;
      }

      const metaResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties`,
        { headers: { Authorization: authHeader } }
      );
      if (!metaResp.ok) {
        res.status(metaResp.status).json({ error: 'Could not read spreadsheet metadata.' });
        return;
      }
      const meta = await metaResp.json() as any;
      const availableTabs: string[] = (meta.sheets || []).map((s: any) => s.properties?.title).filter(Boolean);
      const targetTab = sheetTitle && availableTabs.includes(sheetTitle) ? sheetTitle : availableTabs[0];

      const valuesToAppend = [
        [`Saturday Indent (${orderDate}) -> Sunday Delivery (${deliveryDate})`, '', '', '', '', '', ''],
        ['Item Name', 'Category', 'Weekly Avg', 'Closing Stock', 'Order Qty', 'Est Unit Cost (INR)', 'Line Cost (INR)'],
        ...itemLines.map((l: any) => [
          String(l.itemName || ''),
          String(l.category || ''),
          Number(l.weeklyAvgQty || 0),
          Number(l.closingStock || 0),
          Number(l.recommendedOrderQty || 0),
          Number(l.estimatedUnitCost || 0),
          Number(l.lineCost || 0),
        ]),
      ];

      const appendRange = `'${String(targetTab).replace(/'/g, "''")}'!A1`;
      const appendResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(appendRange)}:append?valueInputOption=USER_ENTERED`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ values: valuesToAppend }),
        }
      );

      if (!appendResp.ok) {
        const errText = await appendResp.text();
        res.status(appendResp.status).json({ error: `Failed to append indent to Google Sheet: ${errText}` });
        return;
      }

      const appendData = await appendResp.json();
      res.json({ success: true, sheetTitle: targetTab, updates: appendData.updates });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to write Saturday indent.' });
    }
  });

  // 4b. Read Food Cost Matrix from Google Sheets
  app.post('/api/workspace/sheets/read-food-cost', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const { spreadsheetId, sheetTitle } = req.body || {};
      if (!spreadsheetId) {
        res.status(400).json({ error: 'spreadsheetId is required.' });
        return;
      }

      const metaResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties`,
        { headers: { Authorization: authHeader } }
      );
      if (metaResp.status === 401) {
        res.status(401).json({ error: 'Google session expired. Please reconnect.' });
        return;
      }
      if (!metaResp.ok) {
        const errText = await metaResp.text();
        res.status(metaResp.status).json({ error: `Sheets metadata error: ${errText}` });
        return;
      }

      const meta = (await metaResp.json()) as any;
      const sheetsList = (meta.sheets || []).map((s: any) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || 'Sheet',
        rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      }));
      if (sheetsList.length === 0) {
        res.status(404).json({ error: 'No tabs found in spreadsheet.' });
        return;
      }

      const targetTab =
        sheetTitle && sheetsList.some((s: any) => s.title === sheetTitle)
          ? sheetTitle
          : sheetsList[0].title;

      const safeRange = `'${String(targetTab).replace(/'/g, "''")}'!A1:Z300`;
      const valResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}`,
        { headers: { Authorization: authHeader } }
      );
      if (!valResp.ok) {
        const errText = await valResp.text();
        res.status(valResp.status).json({ error: `Sheets read error: ${errText}` });
        return;
      }

      const valJson = (await valResp.json()) as { values?: string[][] };
      const matrix = valJson.values || [];
      const docTitle = meta.properties?.title || 'Food Cost Google Sheet';

      let catalog = normalizeFoodCostMatrix(
        matrix,
        `${docTitle} (${targetTab})`,
        'sheets',
        String(spreadsheetId),
        String(targetTab)
      );

      if (!catalog && matrix.length >= 2) {
        const csvText = matrix.map((r) => r.join(',')).join('\n');
        catalog = await extractFoodCostWithGemini({
          label: `${docTitle} (${targetTab})`,
          sourceType: 'sheets',
          spreadsheetId: String(spreadsheetId),
          sheetTab: String(targetTab),
          csvContent: csvText,
        });
      }

      if (!catalog || catalog.items.length === 0) {
        res.status(422).json({
          error: `No Food Cost or Stock rows detected in "${docTitle}" (${targetTab}). Try selecting another tab or uploading your Food Cost Excel.`,
          sheets: sheetsList,
          activeSheetTitle: targetTab,
          title: docTitle,
        });
        return;
      }

      res.json({
        spreadsheetId,
        title: docTitle,
        sheets: sheetsList,
        activeSheetTitle: targetTab,
        catalog,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to read Food Cost Google Sheet.' });
    }
  });

  // 4c. Create or Update a Food Cost Google Sheet (Confirmation-Gated)
  app.post('/api/workspace/sheets/write-food-cost', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing Google Workspace access token.' });
        return;
      }
      const { mode, spreadsheetId, spreadsheetTitle, sheetTitle, items } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Non-empty items array is required.' });
        return;
      }

      let targetSpreadsheetId = String(spreadsheetId || '');
      let targetSpreadsheetTitle = String(
        spreadsheetTitle || 'Meat N Eat Tirupur — Food Cost Master'
      ).slice(0, 120);
      let targetTab = String(sheetTitle || 'Food Cost').slice(0, 60);
      let spreadsheetUrl = '';

      if (mode === 'create' || !targetSpreadsheetId) {
        const createResp = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            properties: { title: targetSpreadsheetTitle },
            sheets: [{ properties: { title: targetTab } }],
          }),
        });
        if (createResp.status === 401) {
          res.status(401).json({ error: 'Google session expired. Please sign in again.' });
          return;
        }
        if (!createResp.ok) {
          const errText = await createResp.text();
          res.status(createResp.status).json({ error: `Failed to create Google Sheet: ${errText}` });
          return;
        }
        const created = (await createResp.json()) as any;
        targetSpreadsheetId = String(created.spreadsheetId || '');
        targetSpreadsheetTitle = String(created.properties?.title || targetSpreadsheetTitle);
        spreadsheetUrl = String(created.spreadsheetUrl || '');
      } else {
        const metaResp = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}?fields=properties.title,spreadsheetUrl,sheets.properties`,
          { headers: { Authorization: authHeader } }
        );
        if (metaResp.status === 401) {
          res.status(401).json({ error: 'Google session expired. Please sign in again.' });
          return;
        }
        if (!metaResp.ok) {
          const errText = await metaResp.text();
          res.status(metaResp.status).json({ error: `Could not inspect target Google Sheet: ${errText}` });
          return;
        }
        const meta = (await metaResp.json()) as any;
        targetSpreadsheetTitle = String(meta.properties?.title || targetSpreadsheetTitle);
        spreadsheetUrl = String(meta.spreadsheetUrl || '');
        const existingTabs: string[] = (meta.sheets || [])
          .map((s: any) => s.properties?.title)
          .filter(Boolean);

        if (!existingTabs.includes(targetTab)) {
          const addTabResp = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}:batchUpdate`,
            {
              method: 'POST',
              headers: {
                Authorization: authHeader,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                requests: [{ addSheet: { properties: { title: targetTab } } }],
              }),
            }
          );
          if (!addTabResp.ok) {
            targetTab = existingTabs[0] || 'Sheet1';
          }
        }
      }

      const headerRow = [
        'Item Name',
        'Category',
        'Stock / Ingredient Ref',
        'Unit',
        'Stock Rate (INR)',
        'Selling Price (INR)',
        'Food Cost (INR)',
        'Packaging (INR)',
        'Food Cost %',
        'Dine-In Margin (INR)',
        'Est. Swiggy/Zomato Net @28% (INR)',
      ];

      const bodyRows = (items as FoodCostItem[]).slice(0, 200).map((it) => {
        const sell = Number(it.sellingPrice || 0);
        const fc = Number(it.foodCost || 0);
        const pack = Number(it.packagingCost || 0);
        const dineInMargin = sell > 0 ? Math.round((sell - fc - pack) * 100) / 100 : 0;
        const aggNetMargin = sell > 0 ? Math.round((sell * 0.72 - fc - pack) * 100) / 100 : 0;
        return [
          String(it.itemName || ''),
          String(it.category || 'Menu'),
          String(it.stockItemRef || ''),
          String(it.unit || 'portion'),
          Number(it.stockRate || 0),
          sell,
          fc,
          pack,
          Number(it.foodCostPct || 0),
          dineInMargin,
          aggNetMargin,
        ];
      });

      const writeRange = `'${targetTab.replace(/'/g, "''")}'!A1:K${bodyRows.length + 1}`;
      const clearRange = `'${targetTab.replace(/'/g, "''")}'!A1:K250`;

      await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
        {
          method: 'POST',
          headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
        }
      );

      const updateResp = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(targetSpreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            range: writeRange,
            majorDimension: 'ROWS',
            values: [headerRow, ...bodyRows],
          }),
        }
      );

      if (!updateResp.ok) {
        const errText = await updateResp.text();
        res.status(updateResp.status).json({ error: `Failed to write Food Cost rows: ${errText}` });
        return;
      }

      res.json({
        success: true,
        spreadsheetId: targetSpreadsheetId,
        spreadsheetTitle: targetSpreadsheetTitle,
        spreadsheetUrl:
          spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${targetSpreadsheetId}/edit`,
        sheetTitle: targetTab,
        rowsWritten: bodyRows.length,
      });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to sync Food Cost to Google Sheets.' });
    }
  });

  // 5. Anbu's Arivu Conversational Agent (Gemini 4 Hydrogen + Function Calling + Google Search Grounding)
  app.post('/api/arivu/chat', async (req, res) => {
    try {
      const { message, history, context } = req.body as {
        message: string;
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
        context?: ArivuContextSnapshot;
      };

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const ai = getAiClient();
      const ctx: ArivuContextSnapshot = context || {
        outlet: null,
        salesBatches: [],
        commissionAudits: [],
        indentPlans: [],
        purchaseOrders: [],
        foodCostCatalogs: [],
        monthlyReports: [],
        marketingCampaigns: [],
        stockSnapshots: [],
        stockReconciliations: [],
        competitorPlaces: [],
        petpoojaLiveOrders: [],
        activeSheet: null,
      };

      const systemInstruction = [
        "You are Anbu's Arivu ('Arivu' means knowledge in Tamil), the dedicated AI operations and growth advisor for Anbu's Meat N Eat franchise in Tirupur, Tamil Nadu (taken over on June 23, 2026 from a 5-year operator).",
        'Always prioritize real, verified numbers from the connected tools (6-month Excel, Petpooja POS webhook orders, weekly Franchise Purchase Orders, Food Cost & Stock Items catalogs, Stock Balance Snapshots & Wastage Reconciliations, month-wise Owner P&L Reports, Marketing ROI campaigns, Gmail Swiggy/Zomato payout statements, Google Sheets, and Tirupur Google Maps Places data).',
        'Key operational realities to factor into advice:',
        '- Franchise supply cadence: Indent order placed every Saturday -> Franchise delivers stock Sunday morning; weekly Purchase Orders reflect actual billed franchise stock & unit costs. Urgent frozen stock gaps are sometimes bought locally from RK Agency.',
        '- Kitchen reconciliation: Convert PO bags/packets into consumption pieces (e.g., Thigh Fillet 1 Bag = 10 pkts = 120 pcs; Regular/Small Buns in boxes x pieces; Lettuce & Oil in kgs/liters) and check Opening + PO + RK + Fresh - Closing = Actual Used vs Menu BOM Theoretical Used.',
        '- Store overheads: Rent, bi-monthly TNEB current bill (once every 2 months), commercial gas cylinders, local lettuce/bun/bread, staff salaries & allowances, electrics/equipment repairs/Vim gel cleaning, bike & petrol costs, and Instagram ads / posters.',
        '- Channel mix problem: ~30% Dine-In vs ~70% Swiggy/Zomato delivery, creating heavy aggregator commission and discount overhead. Marketing ROI must account for Food Cost % AND Aggregator Commission % (not vanity Gross ROAS alone).',
        '- Local competition: Other Meat N Eat outlets in Tirupur, multiple KFC outlets in Tirupur, and local Tirupur eateries serving knitwear/garment factory employees and families.',
        'Workflow:',
        '1. When answering questions about sales, commissions, weekly Franchise Purchase Orders, stock wastage, negative Petpooja stock, buns vs burgers sold, chicken fillet/patty variance, menu Food Cost / item margins, monthly Owner P&L / expenses / RK Agency / salaries / marketing spend & ROI, Saturday indents, or Tirupur competitors, ALWAYS call the matching function tool(s) first rather than guessing.',
        '2. When asked about Tirupur market trends, garment/hosiery worker shift patterns, Instagram/poster campaigns, or Meat N Eat brand footprint, combine your tool outputs with Google Search grounding.',
        '3. Present clear, concise, actionable recommendations with Markdown tables (with ₹ INR figures) and concrete next steps. Never fabricate data that has not been synced—if a source is empty, tell Anbu exactly which source in the Connections panel, Food Cost tab, Owner\'s Report tab, Stock & Wastage tab, or Marketing tab to fill or sync.',
      ].join('\n');

      const conversationContents: Content[] = [];
      for (const h of (history || []).slice(-8)) {
        conversationContents.push({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.content }],
        });
      }
      conversationContents.push({
        role: 'user',
        parts: [{ text: message.trim() }],
      });

      const tools = [
        { googleSearch: {} },
        { functionDeclarations: arivuFunctionDeclarations },
      ];
      const toolConfig = { includeServerSideToolInvocations: true };

      const toolsUsed: string[] = [];
      let draftIndent: {
        orderDate: string;
        deliveryDate: string;
        totalEstimatedCost: number;
        itemLines: any[];
      } | null = null;
      const groundingSources: GroundingSource[] = [];

      let currentResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: conversationContents,
        config: {
          systemInstruction,
          tools,
          toolConfig,
        },
      });

      const collectGroundings = (resp: any) => {
        const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks;
        if (Array.isArray(chunks)) {
          for (const ch of chunks) {
            if (ch?.web?.uri && ch?.web?.title) {
              if (!groundingSources.some((g) => g.uri === ch.web.uri)) {
                groundingSources.push({ title: ch.web.title, uri: ch.web.uri });
              }
            }
          }
        }
      };

      collectGroundings(currentResponse);

      // Multi-step function calling loop (max 4 iterations)
      let loops = 0;
      while (currentResponse.functionCalls && currentResponse.functionCalls.length > 0 && loops < 4) {
        loops++;
        const prevContent = currentResponse.candidates?.[0]?.content;
        if (!prevContent) break;

        conversationContents.push(prevContent);

        const responseParts = [];
        for (const call of currentResponse.functionCalls) {
          const fnName = call.name || '';
          if (fnName && !toolsUsed.includes(fnName)) {
            toolsUsed.push(fnName);
          }
          const exec = executeArivuTool(fnName, (call.args as Record<string, unknown>) || {}, ctx);
          if (exec.draftIndent) {
            draftIndent = exec.draftIndent;
          }
          responseParts.push({
            functionResponse: {
              id: call.id,
              name: fnName,
              response: exec.result,
            },
          });
        }

        conversationContents.push({
          role: 'user',
          parts: responseParts,
        });

        currentResponse = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: conversationContents,
          config: {
            systemInstruction,
            tools,
            toolConfig,
          },
        });
        collectGroundings(currentResponse);
      }

      const replyText = (currentResponse.text || '').trim() || 'I checked your connected sources, but could not generate a response. Please verify your synced sources and try again.';

      res.json({
        reply: replyText,
        toolsUsed,
        groundingSources,
        draftIndent,
      });
    } catch (err: any) {
      console.error('Arivu agent error:', err);
      res.status(500).json({ error: err?.message || 'Anbu\'s Arivu encountered an error processing your request.' });
    }
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Anbu's Arivu server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
