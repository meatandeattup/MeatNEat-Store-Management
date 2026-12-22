import { FunctionDeclaration, Type } from '@google/genai';
import type { ArivuContextSnapshot, IndentLine } from '../src/types/arivu.ts';
import {
  computeStockReconciliation,
  DEFAULT_MNE_BURGER_RECIPES,
  extractFreshEntriesFromReports,
} from '../src/lib/stockReconciliation.ts';

export const arivuFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'analyze_sales_and_channels',
    description:
      'Analyze synced 6-month Excel, Petpooja live POS webhook orders, and Google Sheets sales to return gross/net revenue, Dine-In vs Swiggy vs Zomato vs Takeaway percentages, and top-selling items.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusChannel: {
          type: Type.STRING,
          description: 'Optional channel filter: all, dine_in, swiggy, zomato, takeaway',
        },
      },
    },
  },
  {
    name: 'audit_aggregator_commissions',
    description:
      'Audit Swiggy and Zomato payout statements from Gmail or Excel to calculate effective commission %, GST/tax deductions, discount/ad burn, net payout, and monthly profit gained by shifting aggregator orders to dine-in or direct.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        shiftPctToDineIn: {
          type: Type.NUMBER,
          description: 'Percentage of current Swiggy/Zomato revenue to simulate shifting to dine-in/direct (e.g., 10 or 15). Defaults to 15.',
        },
      },
    },
  },
  {
    name: 'calculate_saturday_indent',
    description:
      'Calculate recommended Saturday franchise indent order quantities for Sunday morning delivery based on trailing item velocity, safety buffer percentage, and any synced Google Sheets closing stock.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        safetyBufferPct: {
          type: Type.NUMBER,
          description: 'Extra safety stock buffer percentage (e.g. 15 for 15%). Defaults to 15.',
        },
        weeksOfHistory: {
          type: Type.NUMBER,
          description: 'Approximate number of weeks represented in synced batches. Defaults to 24 for 6 months or auto-estimated.',
        },
      },
    },
  },
  {
    name: 'analyze_tirupur_competitors',
    description:
      'Inspect live Google Maps Places scan results for Meat N Eat outlets in Tirupur, Tirupur KFC branches, and nearby QSR competitors, returning exact names, addresses, ratings, and Google Maps links.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        brandFilter: {
          type: Type.STRING,
          description: 'Optional filter: all, meat_n_eat, kfc, local_qsr',
        },
      },
    },
  },
  {
    name: 'draft_indent_sheet_payload',
    description:
      'Prepare a structured Saturday indent draft payload with item lines and estimated cost so the user can review and confirm writing it to Google Sheets.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderDate: {
          type: Type.STRING,
          description: 'Saturday order date YYYY-MM-DD.',
        },
        deliveryDate: {
          type: Type.STRING,
          description: 'Sunday morning delivery date YYYY-MM-DD.',
        },
        safetyBufferPct: {
          type: Type.NUMBER,
          description: 'Safety buffer percentage (default 15).',
        },
      },
    },
  },
  {
    name: 'analyze_purchase_orders',
    description:
      'Analyze synced weekly Franchise Purchase Orders (uploaded PDF/Excel/CSV or pulled from Gmail) to show PO spend trends, top ordered stock SKUs, unit cost changes, and PO spend vs sales revenue ratio.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        poNumberFilter: {
          type: Type.STRING,
          description: 'Optional PO number or substring filter.',
        },
      },
    },
  },
  {
    name: 'analyze_food_cost',
    description:
      'Analyze synced Food Cost & Stock Items catalogs (from Excel upload or Google Sheets) to compute average food cost %, highest food-cost items, dine-in margins, and estimated Swiggy/Zomato net margins after ~28% aggregator deductions.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        categoryFilter: {
          type: Type.STRING,
          description: 'Optional menu category substring filter.',
        },
        maxFoodCostPct: {
          type: Type.NUMBER,
          description: 'Threshold percentage to flag high food-cost items (defaults to 38).',
        },
      },
    },
  },
  {
    name: 'analyze_monthly_owner_report',
    description:
      'Analyze saved month-wise Owner Reports (rent, bi-monthly EB bill, gas, weekly Franchise POs vs RK Agency emergency frozen purchases, lettuce/bun/bread, staff salaries & allowances, electrics/repairs/cleaning/bike petrol, marketing posters & Instagram ads, and net monthly profit).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        monthKey: {
          type: Type.STRING,
          description: 'Optional YYYY-MM month key (e.g. 2026-12). If omitted, summarizes all saved months with latest month detail.',
        },
      },
    },
  },
  {
    name: 'analyze_marketing_roi',
    description:
      'Analyze marketing spend across tracked campaigns, Owner Report marketing rows (Instagram Ads, Posters, Flyers), and Swiggy/Zomato ad burn to compute Gross ROAS, Net Contribution-Margin ROI after food cost and aggregator commissions, Cost Per Order (CPO), and channel recommendations for Tirupur.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        channelFilter: {
          type: Type.STRING,
          description: 'Optional marketing channel filter (e.g. Instagram Ads, Posters & Print, Swiggy/Zomato Ads, WhatsApp / QR Direct).',
        },
      },
    },
  },
  {
    name: 'analyze_stock_and_wastage',
    description:
      'Audit weekly kitchen stock balance snapshots, negative Petpooja stock anomalies (e.g. -7 PCS Nuggets, -3 PCS Chorizo), stockouts, buns bought vs burgers sold, chicken pieces/thigh fillets bought vs used, oil/lettuce/gas usage, and SKU wastage value in INR.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusSku: {
          type: Type.STRING,
          description: 'Optional SKU or category substring filter (e.g. thigh fillet, bun, nuggets, oil).',
        },
      },
    },
  },
];

export interface ExecutedToolResult {
  result: Record<string, unknown>;
  draftIndent?: {
    orderDate: string;
    deliveryDate: string;
    totalEstimatedCost: number;
    itemLines: IndentLine[];
  } | null;
}

function getNextSaturdayAndSunday(): { orderDate: string; deliveryDate: string } {
  const now = new Date();
  const day = now.getDay(); // 0=Sun..6=Sat
  const daysUntilSat = (6 - day + 7) % 7;
  const sat = new Date(now);
  sat.setDate(now.getDate() + daysUntilSat);
  const sun = new Date(sat);
  sun.setDate(sat.getDate() + 1);
  return {
    orderDate: sat.toISOString().slice(0, 10),
    deliveryDate: sun.toISOString().slice(0, 10),
  };
}

export function executeArivuTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ArivuContextSnapshot
): ExecutedToolResult {
  if (name === 'analyze_sales_and_channels') {
    const batches = ctx.salesBatches || [];
    const liveOrders = ctx.petpoojaLiveOrders || [];

    let totalGross = 0;
    let totalNet = 0;
    let dineIn = 0;
    let swiggy = 0;
    let zomato = 0;
    let takeaway = 0;
    let totalRows = 0;

    const itemAgg = new globalThis.Map<string, { name: string; category: string; qty: number; revenue: number }>();

    for (const b of batches) {
      totalGross += b.totalGross || 0;
      totalNet += b.totalNet || 0;
      dineIn += b.dineInSales || 0;
      swiggy += b.swiggySales || 0;
      zomato += b.zomatoSales || 0;
      takeaway += b.takeawaySales || 0;
      totalRows += b.rowCount || 0;
      for (const item of b.topItems || []) {
        const key = item.name.toLowerCase();
        const prev = itemAgg.get(key);
        if (prev) {
          prev.qty += item.qty;
          prev.revenue += item.revenue;
        } else {
          itemAgg.set(key, {
            name: item.name,
            category: item.category,
            qty: item.qty,
            revenue: item.revenue,
          });
        }
      }
    }

    for (const o of liveOrders) {
      totalGross += o.grossTotal || 0;
      totalNet += o.netTotal || 0;
      totalRows += 1;
      if (o.channel === 'swiggy') swiggy += o.grossTotal;
      else if (o.channel === 'zomato') zomato += o.grossTotal;
      else if (o.channel === 'takeaway') takeaway += o.grossTotal;
      else dineIn += o.grossTotal;

      for (const item of o.items || []) {
        const key = item.name.toLowerCase();
        const prev = itemAgg.get(key);
        if (prev) {
          prev.qty += item.qty;
          prev.revenue += item.price * item.qty;
        } else {
          itemAgg.set(key, {
            name: item.name,
            category: 'POS Live',
            qty: item.qty,
            revenue: item.price * item.qty,
          });
        }
      }
    }

    const channelSum = dineIn + swiggy + zomato + takeaway;
    const pct = (v: number) => (channelSum > 0 ? Math.round((v / channelSum) * 1000) / 10 : 0);

    const topItems = Array.from(itemAgg.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 15);

    if (batches.length === 0 && liveOrders.length === 0) {
      return {
        result: {
          hasData: false,
          message:
            'No sales batches or Petpooja orders are synced yet. Ask the user to upload their 6-month Excel export, scan Gmail POS digests, select a Google Sheet, or send a test Petpooja webhook.',
          baselineAssumptions: {
            takeoverDate: ctx.outlet?.takeoverDate || '2026-06-23',
            reportedChannelMix: '30% Dine-In / 70% Swiggy & Zomato',
          },
        },
      };
    }

    return {
      result: {
        hasData: true,
        focusChannel: args.focusChannel || 'all',
        batchesCount: batches.length,
        livePetpoojaOrdersCount: liveOrders.length,
        totalRowsProcessed: totalRows,
        totalGrossINR: Math.round(totalGross * 100) / 100,
        totalNetINR: Math.round(totalNet * 100) / 100,
        channelBreakdown: {
          dineInINR: Math.round(dineIn),
          dineInPct: pct(dineIn),
          swiggyINR: Math.round(swiggy),
          swiggyPct: pct(swiggy),
          zomatoINR: Math.round(zomato),
          zomatoPct: pct(zomato),
          takeawayINR: Math.round(takeaway),
          takeawayPct: pct(takeaway),
          combinedAggregatorPct: Math.round((pct(swiggy) + pct(zomato)) * 10) / 10,
        },
        topItems,
      },
    };
  }

  if (name === 'audit_aggregator_commissions') {
    const audits = ctx.commissionAudits || [];
    const shiftPct = typeof args.shiftPctToDineIn === 'number' && args.shiftPctToDineIn > 0
      ? Math.min(50, args.shiftPctToDineIn)
      : 15;

    if (audits.length === 0) {
      return {
        result: {
          hasAuditData: false,
          message:
            'No Swiggy or Zomato settlement statements have been synced yet. Suggest scanning Gmail for Swiggy/Zomato payout emails or uploading a settlement Excel.',
          channelContext: 'User reported 70% of monthly turnover comes from Swiggy & Zomato.',
        },
      };
    }

    const summarize = (platform: 'swiggy' | 'zomato') => {
      const list = audits.filter((a) => a.platform === platform);
      const gross = list.reduce((s, a) => s + a.grossSales, 0);
      const comm = list.reduce((s, a) => s + a.commissionFee, 0);
      const gst = list.reduce((s, a) => s + a.gstAndTaxes, 0);
      const disc = list.reduce((s, a) => s + a.discountsAndAds, 0);
      const net = list.reduce((s, a) => s + a.netPayout, 0);
      const effPct = gross > 0 ? Math.round(((gross - net) / gross) * 1000) / 10 : 0;
      return {
        statementsCount: list.length,
        grossSalesINR: Math.round(gross),
        commissionFeeINR: Math.round(comm),
        gstAndTaxesINR: Math.round(gst),
        discountsAndAdsINR: Math.round(disc),
        netPayoutINR: Math.round(net),
        effectiveDeductionPct: effPct,
      };
    };

    const sw = summarize('swiggy');
    const zo = summarize('zomato');
    const totalGross = sw.grossSalesINR + zo.grossSalesINR;
    const totalNet = sw.netPayoutINR + zo.netPayoutINR;
    const combinedEffPct = totalGross > 0 ? Math.round(((totalGross - totalNet) / totalGross) * 1000) / 10 : 0;
    const shiftedVolume = totalGross * (shiftPct / 100);
    const estimatedSavings = Math.round(shiftedVolume * (combinedEffPct / 100));

    return {
      result: {
        hasAuditData: true,
        swiggy: sw,
        zomato: zo,
        combinedGrossINR: totalGross,
        combinedNetPayoutINR: totalNet,
        totalRetainedByAggregatorsINR: totalGross - totalNet,
        combinedEffectiveDeductionPct: combinedEffPct,
        simulation: {
          shiftPctToDineInOrDirect: shiftPct,
          shiftedSalesINR: Math.round(shiftedVolume),
          estimatedMarginRecoveredINR: estimatedSavings,
        },
      },
    };
  }

  if (name === 'calculate_saturday_indent' || name === 'draft_indent_sheet_payload') {
    const bufferPct = typeof args.safetyBufferPct === 'number' ? Math.max(0, Math.min(50, args.safetyBufferPct)) : 15;
    const batches = ctx.salesBatches || [];
    const sheet = ctx.activeSheet;

    // Estimate weeks from periodStart/periodEnd if available
    let weeks = typeof args.weeksOfHistory === 'number' && args.weeksOfHistory > 0 ? args.weeksOfHistory : 0;
    if (!weeks) {
      let minD = '';
      let maxD = '';
      for (const b of batches) {
        if (b.periodStart && (!minD || b.periodStart < minD)) minD = b.periodStart;
        if (b.periodEnd && (!maxD || b.periodEnd > maxD)) maxD = b.periodEnd;
      }
      if (minD && maxD) {
        const diffDays = Math.max(7, Math.round((new Date(maxD).getTime() - new Date(minD).getTime()) / 86400000));
        weeks = Math.max(1, Math.round(diffDays / 7));
      } else {
        weeks = 4;
      }
    }

    const itemMap = new globalThis.Map<string, { name: string; category: string; qty: number; revenue: number }>();
    for (const b of batches) {
      for (const item of b.topItems || []) {
        const key = item.name.toLowerCase();
        const prev = itemAggGet(itemMap, key);
        if (prev) {
          prev.qty += item.qty;
          prev.revenue += item.revenue;
        } else {
          itemMap.set(key, { name: item.name, category: item.category, qty: item.qty, revenue: item.revenue });
        }
      }
    }

    // Check if activeSheet has closing stock column
    const closingStockMap = new globalThis.Map<string, number>();
    if (sheet && sheet.headers.length > 0) {
      const hNorm = sheet.headers.map((h) => h.toLowerCase());
      const nameCol = hNorm.findIndex((h) => h.includes('item') || h.includes('product') || h.includes('sku'));
      const stockCol = hNorm.findIndex((h) => h.includes('stock') || h.includes('closing') || h.includes('balance'));
      if (nameCol !== -1 && stockCol !== -1) {
        for (const r of sheet.rows) {
          const itemKey = String(r[nameCol] ?? '').trim().toLowerCase();
          const stockVal = Number(String(r[stockCol] ?? '0').replace(/[^0-9.-]/g, ''));
          if (itemKey && Number.isFinite(stockVal)) {
            closingStockMap.set(itemKey, Math.max(0, stockVal));
          }
        }
      }
    }

    const sortedItems = Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 25);
    const { orderDate, deliveryDate } = getNextSaturdayAndSunday();
    const resolvedOrderDate = typeof args.orderDate === 'string' && args.orderDate ? args.orderDate : orderDate;
    const resolvedDeliveryDate = typeof args.deliveryDate === 'string' && args.deliveryDate ? args.deliveryDate : deliveryDate;

    // Cross-reference historical franchise PO prices & quantities if synced
    const poPriceMap = new globalThis.Map<string, { unitPrice: number; lastOrderedQty: number; unit: string }>();
    for (const po of ctx.purchaseOrders || []) {
      for (const line of po.items || []) {
        const key = line.itemName.toLowerCase();
        if (!poPriceMap.has(key) && line.unitPrice > 0) {
          poPriceMap.set(key, {
            unitPrice: line.unitPrice,
            lastOrderedQty: line.orderedQty,
            unit: line.unit || 'units',
          });
        }
      }
    }

    const lines: IndentLine[] = sortedItems.map((item) => {
      const weeklyAvg = Math.max(1, Math.round(item.qty / weeks));
      const closing = closingStockMap.get(item.name.toLowerCase()) ?? 0;
      const targetNeed = Math.ceil(weeklyAvg * (1 + bufferPct / 100));
      const orderQty = Math.max(0, targetNeed - closing);
      const avgMenuPrice = item.qty > 0 ? item.revenue / item.qty : 120;
      const poMatch = poPriceMap.get(item.name.toLowerCase());
      const estCost = poMatch ? Math.round(poMatch.unitPrice) : Math.round(avgMenuPrice * 0.38);
      return {
        itemName: item.name,
        category: item.category || 'Menu',
        weeklyAvgQty: weeklyAvg,
        closingStock: closing,
        recommendedOrderQty: orderQty,
        unit: poMatch ? poMatch.unit : 'portions/packs',
        estimatedUnitCost: estCost,
        lineCost: orderQty * estCost,
        rationale: `${weeklyAvg}/wk avg + ${bufferPct}% buffer${closing > 0 ? ` − ${closing} closing stock` : ''}${poMatch ? ' (PO rate)' : ''}`,
      };
    });

    const totalEstimatedCost = lines.reduce((s, l) => s + l.lineCost, 0);

    if (lines.length === 0) {
      return {
        result: {
          hasIndentData: false,
          orderDate: resolvedOrderDate,
          deliveryDate: resolvedDeliveryDate,
          message:
            'No item-level sales velocity synced yet. Upload the 6-month Petpooja item-wise sales Excel or link a Google Sheet so Saturday indent quantities can be calculated from real demand.',
        },
      };
    }

    const draftPayload =
      name === 'draft_indent_sheet_payload'
        ? {
            orderDate: resolvedOrderDate,
            deliveryDate: resolvedDeliveryDate,
            totalEstimatedCost,
            itemLines: lines,
          }
        : null;

    return {
      result: {
        hasIndentData: true,
        orderDate: resolvedOrderDate,
        deliveryDate: resolvedDeliveryDate,
        estimatedWeeksAnalyzed: weeks,
        safetyBufferPct: bufferPct,
        closingStockMatchedFromSheet: closingStockMap.size,
        totalEstimatedCostINR: totalEstimatedCost,
        itemLines: lines,
      },
      draftIndent: draftPayload,
    };
  }

  if (name === 'analyze_tirupur_competitors') {
    const places = ctx.competitorPlaces || [];
    const filter = String(args.brandFilter || 'all');
    const filtered = filter === 'all' ? places : places.filter((p) => p.brandGroup === filter);

    if (places.length === 0) {
      return {
        result: {
          hasMapsData: false,
          message:
            'Live Tirupur Google Maps scan has not been run in this session yet. Ask the user to click "Scan Tirupur Map" in the Connections panel to fetch real-time Meat N Eat, KFC, and QSR places.',
        },
      };
    }

    return {
      result: {
        hasMapsData: true,
        totalPlacesFound: places.length,
        meatNEatCount: places.filter((p) => p.brandGroup === 'meat_n_eat').length,
        kfcCount: places.filter((p) => p.brandGroup === 'kfc').length,
        localQsrCount: places.filter((p) => p.brandGroup === 'local_qsr').length,
        places: filtered.map((p) => ({
          name: p.name,
          brandGroup: p.brandGroup,
          address: p.formattedAddress,
          rating: p.rating ?? null,
          reviewCount: p.userRatingCount ?? null,
          googleMapsUri: p.googleMapsUri ?? null,
        })),
      },
    };
  }

  if (name === 'analyze_purchase_orders') {
    const pos = ctx.purchaseOrders || [];
    const poFilter = String(args.poNumberFilter || '').trim().toLowerCase();
    const filtered = poFilter
      ? pos.filter(
          (p) =>
            p.poNumber.toLowerCase().includes(poFilter) ||
            p.sourceLabel.toLowerCase().includes(poFilter)
        )
      : pos;

    if (pos.length === 0) {
      return {
        result: {
          hasPurchaseOrderData: false,
          message:
            'No weekly Franchise Purchase Orders are synced yet. Ask the user to upload a PO file (Excel/CSV/PDF) or click "Pull POs from Gmail" in the left Connections panel.',
        },
      };
    }

    const totalPoSpend = filtered.reduce((s, p) => s + (p.totalAmount || 0), 0);
    const totalPoTax = filtered.reduce((s, p) => s + (p.taxTotal || 0), 0);
    const totalSalesGross = (ctx.salesBatches || []).reduce((s, b) => s + (b.totalGross || 0), 0);

    const skuAgg = new globalThis.Map<
      string,
      { itemName: string; totalQty: number; unit: string; totalSpend: number; lastUnitPrice: number }
    >();

    for (const po of filtered) {
      for (const it of po.items || []) {
        const key = it.itemName.toLowerCase();
        const prev = skuAgg.get(key);
        if (prev) {
          prev.totalQty += it.orderedQty || 0;
          prev.totalSpend += it.lineTotal || 0;
          if (it.unitPrice > 0) prev.lastUnitPrice = it.unitPrice;
        } else {
          skuAgg.set(key, {
            itemName: it.itemName,
            totalQty: it.orderedQty || 0,
            unit: it.unit || 'units',
            totalSpend: it.lineTotal || 0,
            lastUnitPrice: it.unitPrice || 0,
          });
        }
      }
    }

    const topPurchasedItems = Array.from(skuAgg.values())
      .sort((a, b) => b.totalSpend - a.totalSpend)
      .slice(0, 20)
      .map((x) => ({
        ...x,
        totalQty: Math.round(x.totalQty * 100) / 100,
        totalSpend: Math.round(x.totalSpend * 100) / 100,
      }));

    return {
      result: {
        hasPurchaseOrderData: true,
        purchaseOrdersCount: filtered.length,
        totalPurchaseSpendINR: Math.round(totalPoSpend * 100) / 100,
        totalTaxINR: Math.round(totalPoTax * 100) / 100,
        avgWeeklyPoSpendINR: filtered.length > 0 ? Math.round(totalPoSpend / filtered.length) : 0,
        syncedSalesGrossINR: Math.round(totalSalesGross),
        poToSalesRatioPct:
          totalSalesGross > 0 ? Math.round((totalPoSpend / totalSalesGross) * 1000) / 10 : null,
        recentOrders: filtered.slice(0, 10).map((p) => ({
          poNumber: p.poNumber,
          orderDate: p.orderDate,
          deliveryDate: p.deliveryDate,
          vendorName: p.vendorName,
          sourceType: p.sourceType,
          itemCount: p.itemCount,
          totalAmountINR: p.totalAmount,
        })),
        topPurchasedItems,
      },
    };
  }

  if (name === 'analyze_food_cost') {
    const catalogs = ctx.foodCostCatalogs || [];
    if (catalogs.length === 0) {
      return {
        result: {
          hasFoodCostData: false,
          message:
            'No Food Cost & Stock Items catalog is synced yet. Direct the user to open the "Food Cost" tab in the top navigation bar to upload their Food Cost Excel or load a Google Sheet.',
        },
      };
    }

    const latest = catalogs[0];
    const catFilter = String(args.categoryFilter || '').trim().toLowerCase();
    const threshold =
      typeof args.maxFoodCostPct === 'number' && args.maxFoodCostPct > 0
        ? args.maxFoodCostPct
        : 38;

    const allItems = latest.items || [];
    const filtered = catFilter
      ? allItems.filter((it) => it.category.toLowerCase().includes(catFilter))
      : allItems;

    const menuItems = filtered.filter((it) => it.sellingPrice > 0);
    const stockItems = filtered.filter((it) => it.sellingPrice <= 0);
    const avgFoodCostPct =
      menuItems.length > 0
        ? Math.round(
            (menuItems.reduce((s, i) => s + i.foodCostPct, 0) / menuItems.length) * 10
          ) / 10
        : latest.avgFoodCostPct;

    const highCostAlerts = menuItems
      .filter((i) => i.foodCostPct >= threshold)
      .sort((a, b) => b.foodCostPct - a.foodCostPct)
      .slice(0, 15)
      .map((i) => ({
        itemName: i.itemName,
        category: i.category,
        sellingPriceINR: i.sellingPrice,
        foodCostINR: i.foodCost,
        foodCostPct: i.foodCostPct,
        dineInMarginINR: i.dineInMargin,
        estAggregatorNetMarginINR: Math.round((i.sellingPrice * 0.72 - i.foodCost - i.packagingCost) * 100) / 100,
      }));

    const bestMarginItems = [...menuItems]
      .sort((a, b) => b.dineInMargin - a.dineInMargin)
      .slice(0, 10)
      .map((i) => ({
        itemName: i.itemName,
        category: i.category,
        sellingPriceINR: i.sellingPrice,
        foodCostINR: i.foodCost,
        foodCostPct: i.foodCostPct,
        dineInMarginINR: i.dineInMargin,
      }));

    return {
      result: {
        hasFoodCostData: true,
        catalogLabel: latest.label,
        sourceType: latest.sourceType,
        totalItemsCount: filtered.length,
        menuItemsCount: menuItems.length,
        stockOnlyItemsCount: stockItems.length,
        avgFoodCostPct,
        alertThresholdPct: threshold,
        highFoodCostItems: highCostAlerts,
        bestMarginItems,
      },
    };
  }

  if (name === 'analyze_monthly_owner_report') {
    const reports = ctx.monthlyReports || [];
    if (reports.length === 0) {
      return {
        result: {
          hasMonthlyReports: false,
          message:
            'No month-wise Owner Reports are saved yet. Direct the user to open the "Owner\'s Report" tab in the top navigation bar, choose a month, fill in revenue/expenses, and click "Save Month Report".',
        },
      };
    }

    const filterKey = String(args.monthKey || '').trim();
    const target = filterKey
      ? reports.find((r) => r.monthKey === filterKey) || reports[0]
      : reports[0];

    const poTotal = (target.weeklyPoEntries || []).reduce((s, p) => s + (p.amount || 0), 0);
    const rkTotal = (target.rkAgencyEntries || []).reduce((s, r) => s + (r.amount || 0), 0);
    const salaryTotal = (target.salaryEntries || []).reduce((s, x) => s + (x.netSalary || 0), 0);
    const salaryBaseTotal = (target.salaryEntries || []).reduce((s, x) => s + (x.baseSalary || 0), 0);
    const salaryCalculatedTotal = (target.salaryEntries || []).reduce(
      (s, x) => s + (x.calculatedSalary ?? x.baseSalary ?? 0),
      0
    );
    const salaryBenefitsTotal =
      (target.salaryEntries || []).reduce((s, x) => s + (x.allowancesAndBenefits || 0), 0) +
      (target.staffWelfareCost || 0);
    const salaryIncentivesTotal = (target.salaryEntries || []).reduce(
      (s, x) => s + (x.incentives || 0),
      0
    );
    const salaryAdvancesTotal = (target.salaryEntries || []).reduce(
      (s, x) => s + (x.advances || []).reduce((aSum, a) => aSum + (a.amount || 0), 0),
      0
    );
    const marketingTotal = (target.marketingEntries || []).reduce((s, m) => s + (m.amount || 0), 0);
    const miscTotal = (target.miscEntries || []).reduce((s, m) => s + (m.amount || 0), 0);

    const miscByTopic: Record<string, number> = {};
    for (const m of target.miscEntries || []) {
      const topic = (m.topic || 'General').trim() || 'General';
      miscByTopic[topic] = (miscByTopic[topic] || 0) + (m.amount || 0);
    }

    const opsByCat: Record<string, number> = {
      electrics: 0,
      repair_service: 0,
      cleaning_vim: 0,
      bike_petrol: 0,
      packaging_local: 0,
      other: 0,
    };
    for (const e of target.expenseEntries || []) {
      opsByCat[e.category] = (opsByCat[e.category] || 0) + (e.amount || 0);
    }
    const opsTotal = Object.values(opsByCat).reduce((s, v) => s + v, 0);

    const lettuceSpend =
      (target.lettuceEntries || []).length > 0
        ? (target.lettuceEntries || []).reduce((s, p) => s + (p.amount || 0), 0)
        : target.lettuceCost || 0;
    const bunBreadSpend =
      (target.bunBreadEntries || []).length > 0
        ? (target.bunBreadEntries || []).reduce((s, p) => s + (p.amount || 0), 0)
        : target.bunBreadCost || 0;
    const oilSpend =
      (target.oilEntries || []).length > 0
        ? (target.oilEntries || []).reduce((s, p) => s + (p.amount || 0), 0)
        : target.oilCost || 0;
    const perishablesTotal =
      lettuceSpend + bunBreadSpend + oilSpend + (target.otherLocalVeggiesCost || 0);

    const gasSpend =
      (target.gasEntries || []).length > 0
        ? (target.gasEntries || []).reduce((s, g) => s + (g.amount || 0), 0)
        : target.gasCost || 0;
    const gasCylinders =
      (target.gasEntries || []).length > 0
        ? (target.gasEntries || []).reduce((s, g) => s + (g.cylindersCount || 0), 0)
        : target.gasCylindersCount || 0;

    // Calculate average days lasted between sorted gas purchase dates
    const sortedGasDates = (target.gasEntries || [])
      .map((g) => g.boughtDate)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    const gasIntervalsDays: number[] = [];
    for (let i = 1; i < sortedGasDates.length; i++) {
      const prevMs = Date.parse(sortedGasDates[i - 1]);
      const currMs = Date.parse(sortedGasDates[i]);
      if (!Number.isNaN(prevMs) && !Number.isNaN(currMs)) {
        gasIntervalsDays.push(Math.max(0, Math.round((currMs - prevMs) / 86400000)));
      }
    }
    const avgGasDaysBetweenBuys =
      gasIntervalsDays.length > 0
        ? Math.round((gasIntervalsDays.reduce((a, b) => a + b, 0) / gasIntervalsDays.length) * 10) / 10
        : null;

    const normalizedEbCost =
      target.currentBillMode === 'bi_monthly_paid'
        ? Math.round((target.currentBillAmount || 0) / 2)
        : target.currentBillAmount || 0;
    const utilitiesAndRentTotal =
      (target.rentCost || 0) +
      (target.currentBillAmount || 0) +
      gasSpend +
      (target.waterAndInternetCost || 0) +
      (target.posAndSoftwareCost || 0);

    const grossSalesComponentSum =
      (target.dineInSales || 0) +
      (target.swiggyGrossSales || 0) +
      (target.zomatoGrossSales || 0) +
      (target.takeawaySales || 0);
    const grossTotalSales =
      (target.grossTotalSales || 0) > 0 ? target.grossTotalSales : grossSalesComponentSum;

    const actualReceivedTotal =
      (target.upiCreditedAmount || 0) > 0 || (target.counterCashReceived || 0) > 0
        ? (target.swiggyNetSales || 0) +
          (target.zomatoNetSales || 0) +
          (target.upiCreditedAmount || 0) +
          (target.counterCashReceived || 0) +
          (target.otherIncome || 0)
        : target.totalRevenue || 0;

    const grossVsActualGap = Math.max(0, grossTotalSales - actualReceivedTotal);
    const netCashProfit = actualReceivedTotal - (target.totalExpenses || 0);
    const totalStockSpend = poTotal + rkTotal + perishablesTotal;
    const rkShareOfStockPct =
      totalStockSpend > 0 ? Math.round((rkTotal / totalStockSpend) * 1000) / 10 : 0;

    return {
      result: {
        hasMonthlyReports: true,
        savedMonthsCount: reports.length,
        availableMonths: reports.map((r) => ({
          monthKey: r.monthKey,
          totalRevenueINR: r.totalRevenue,
          totalExpensesINR: r.totalExpenses,
          netProfitINR: Math.round((r.totalRevenue - r.totalExpenses) * 100) / 100,
        })),
        selectedMonth: {
          monthKey: target.monthKey,
          monthLabel: target.monthLabel,
          grossPosTotalSalesINR: Math.round(grossTotalSales),
          actualIncomeReceivedINR: Math.round(actualReceivedTotal),
          grossVsActualLeakageGapINR: Math.round(grossVsActualGap),
          incomeBreakdownINR: {
            dineInSales: target.dineInSales || 0,
            swiggyGrossSales: target.swiggyGrossSales || 0,
            zomatoGrossSales: target.zomatoGrossSales || 0,
            deliveryTakeawaySales: target.takeawaySales || 0,
            swiggyPayoutCredited: target.swiggyNetSales || 0,
            zomatoPayoutCredited: target.zomatoNetSales || 0,
            upiAndCardCredited: target.upiCreditedAmount || 0,
            counterCashReceived: target.counterCashReceived || 0,
            counterPettyCashSpentRef: target.counterPettyCashSpent || 0,
            counterCashVarianceRef: target.counterCashVariance || 0,
            otherIncome: target.otherIncome || 0,
          },
          totalExpensesINR: target.totalExpenses,
          netCashProfitINR: Math.round(netCashProfit * 100) / 100,
          netProfitMarginPct:
            actualReceivedTotal > 0
              ? Math.round((netCashProfit / actualReceivedTotal) * 1000) / 10
              : 0,
          breakdownINR: {
            weeklyFranchisePOs: Math.round(poTotal),
            rkAgencyEmergencyFrozen: Math.round(rkTotal),
            rkAgencyShareOfStockPct: rkShareOfStockPct,
            lettuceSpend: Math.round(lettuceSpend),
            bunBreadSpend: Math.round(bunBreadSpend),
            oilSpend: Math.round(oilSpend),
            otherFreshVeggies: target.otherLocalVeggiesCost || 0,
            rentCost: target.rentCost,
            rentPaidDate: target.rentPaidDate || '',
            currentBillPaid: target.currentBillAmount,
            currentBillPaidDate: target.currentBillPaidDate || '',
            currentBillMode: target.currentBillMode,
            normalizedMonthlyEbCost: normalizedEbCost,
            gasCost: Math.round(gasSpend),
            gasCylindersCount: gasCylinders,
            gasBuysLogged: (target.gasEntries || []).length,
            avgGasDaysBetweenBuys,
            waterAndInternetCost: target.waterAndInternetCost || 0,
            internetMobilePaidDate: target.internetMobilePaidDate || '',
            posAndSoftwareCost: target.posAndSoftwareCost || 0,
            utilitiesAndRentTotal: Math.round(utilitiesAndRentTotal),
            staffCount: (target.salaryEntries || []).length,
            staffBaseSalaries: Math.round(salaryBaseTotal),
            staffCalculatedAfterLeavesOT: Math.round(salaryCalculatedTotal),
            employeeBenefitsAndWelfare: Math.round(salaryBenefitsTotal),
            employeeIncentives: Math.round(salaryIncentivesTotal),
            employeeAdvancesDeducted: Math.round(salaryAdvancesTotal),
            totalPayrollAndWelfare: Math.round(salaryTotal + (target.staffWelfareCost || 0)),
            storeOpsBreakdown: opsByCat,
            storeOpsTotal: Math.round(opsTotal),
            marketingTotal: Math.round(marketingTotal),
            miscExpensesTotal: Math.round(miscTotal),
            miscByTopic,
          },
          notes: target.notes,
        },
      },
    };
  }

  if (name === 'analyze_marketing_roi') {
    const campaigns = ctx.marketingCampaigns || [];
    const reports = ctx.monthlyReports || [];
    const audits = ctx.commissionAudits || [];
    const catalogs = ctx.foodCostCatalogs || [];
    const batches = ctx.salesBatches || [];

    const channelFilter = String(args.channelFilter || '').trim().toLowerCase();
    const defaultFoodCostPct =
      catalogs.length > 0 && catalogs[0].avgFoodCostPct > 0
        ? catalogs[0].avgFoodCostPct
        : 38;

    const totalRevenueLogged = reports.reduce((s, r) => s + (r.totalRevenue || 0), 0) ||
      batches.reduce((s, b) => s + (b.totalGross || 0), 0);

    const ownerReportMktEntries = reports.flatMap((r) =>
      (r.marketingEntries || []).map((e) => ({
        monthKey: r.monthKey,
        channel: e.channel,
        campaign: e.campaign,
        amount: e.amount || 0,
      }))
    );

    const filteredCampaigns = channelFilter
      ? campaigns.filter((c) => c.channel.toLowerCase().includes(channelFilter))
      : campaigns;

    const campaignSpend = filteredCampaigns.reduce((s, c) => s + (c.spendAmount || 0), 0);
    const campaignRevenue = filteredCampaigns.reduce((s, c) => s + (c.attributedRevenue || 0), 0);
    const campaignRedemptions = filteredCampaigns.reduce((s, c) => s + (c.redemptions || 0), 0);

    let netContributionGain = 0;
    for (const c of filteredCampaigns) {
      const fc = (c.foodCostPct ?? defaultFoodCostPct) / 100;
      const comm = (c.channelCommissionPct ?? 0) / 100;
      const marginRate = Math.max(0, 1 - fc - comm);
      netContributionGain += (c.attributedRevenue || 0) * marginRate - (c.spendAmount || 0);
    }

    const ownerReportSpend = ownerReportMktEntries
      .filter((e) => !channelFilter || e.channel.toLowerCase().includes(channelFilter))
      .reduce((s, e) => s + e.amount, 0);

    const aggregatorAdBurn = audits.reduce((s, a) => s + (a.discountsAndAds || 0), 0);

    const channelMap = new globalThis.Map<string, { spend: number; revenue: number; orders: number }>();
    for (const c of filteredCampaigns) {
      const prev = channelMap.get(c.channel) || { spend: 0, revenue: 0, orders: 0 };
      prev.spend += c.spendAmount || 0;
      prev.revenue += c.attributedRevenue || 0;
      prev.orders += c.redemptions || 0;
      channelMap.set(c.channel, prev);
    }

    return {
      result: {
        hasTrackedCampaigns: campaigns.length > 0,
        trackedCampaignsCount: filteredCampaigns.length,
        baselineOutletFoodCostPct: defaultFoodCostPct,
        totalOutletRevenueSampleINR: Math.round(totalRevenueLogged),
        trackedCampaignSpendINR: Math.round(campaignSpend),
        trackedAttributedRevenueINR: Math.round(campaignRevenue),
        trackedRedemptionsCount: campaignRedemptions,
        grossRoasX:
          campaignSpend > 0 ? Math.round((campaignRevenue / campaignSpend) * 100) / 100 : 0,
        netContributionProfitAfterAdINR: Math.round(netContributionGain),
        netContributionRoiPct:
          campaignSpend > 0 ? Math.round((netContributionGain / campaignSpend) * 1000) / 10 : 0,
        avgCostPerOrderINR:
          campaignRedemptions > 0 ? Math.round(campaignSpend / campaignRedemptions) : 0,
        ownerReportMarketingSpendINR: Math.round(ownerReportSpend),
        aggregatorDiscountsAndAdsBurnINR: Math.round(aggregatorAdBurn),
        channelBreakdown: Array.from(channelMap.entries()).map(([channel, stats]) => ({
          channel,
          spendINR: Math.round(stats.spend),
          attributedRevenueINR: Math.round(stats.revenue),
          orders: stats.orders,
          grossRoasX:
            stats.spend > 0 ? Math.round((stats.revenue / stats.spend) * 100) / 100 : 0,
        })),
        indiaAndRedditBenchmarks: {
          swiggyZomatoCpoINR: '40-65 for QSR burgers/chicken; 4x-6x dashboard ROAS before 25-30% commission',
          instagramLocalGeoCpmINR: '80-180 within 3-5 km radius; boost winning organic Reels with a trackable coupon/QR',
          flyersRealityCheck: 'Avoid generic mailbox drops (<0.5% conversion); hand menus/samples to factory gates, gyms, and salons',
        },
        campaigns: filteredCampaigns.slice(0, 15).map((c) => ({
          campaignName: c.campaignName,
          channel: c.channel,
          status: c.status,
          monthKey: c.monthKey,
          promoCode: c.promoCode,
          spendINR: c.spendAmount,
          redemptions: c.redemptions,
          attributedRevenueINR: c.attributedRevenue,
          foodCostPct: c.foodCostPct,
          channelCommissionPct: c.channelCommissionPct,
        })),
      },
    };
  }

  if (name === 'analyze_stock_and_wastage') {
    const snapshots = ctx.stockSnapshots || [];
    const reconciliations = ctx.stockReconciliations || [];
    const pos = ctx.purchaseOrders || [];
    const reports = ctx.monthlyReports || [];
    const focusSku = String(args.focusSku || '').trim().toLowerCase();

    const latestSnap = snapshots[0] || null;
    const prevSnap = snapshots.length > 1 ? snapshots[1] : null;
    const latestRec = reconciliations[0] || null;

    if (!latestSnap && !latestRec && pos.length === 0) {
      return {
        result: {
          hasStockData: false,
          message:
            'No Petpooja Closing Stock snapshots or Stock & Wastage audits are saved yet. Ask Anbu to open the Stock & Wastage tab and upload or paste their Petpooja Closing Stock table + Purchase Order.',
        },
      };
    }

    const startDate = latestRec?.startDate || '';
    const endDate = latestRec?.endDate || '';
    const freshEntries =
      latestRec?.freshEntries && latestRec.freshEntries.length > 0
        ? latestRec.freshEntries
        : extractFreshEntriesFromReports(reports, startDate, endDate);
    const rkEntries = reports.flatMap((r) => r.rkAgencyEntries || []);
    const openingSnap =
      latestRec?.openingSnapshotId
        ? snapshots.find((s) => s.id === latestRec.openingSnapshotId) || prevSnap
        : prevSnap;
    const closingSnap =
      latestRec?.closingSnapshotId
        ? snapshots.find((s) => s.id === latestRec.closingSnapshotId) || latestSnap
        : latestSnap;

    const computed = computeStockReconciliation({
      openingSnapshot: openingSnap,
      closingSnapshot: closingSnap,
      purchaseOrders: pos,
      freshEntries,
      rkAgencyEntries: rkEntries,
      menuRecipes:
        latestRec?.menuRecipes && latestRec.menuRecipes.length > 0
          ? latestRec.menuRecipes
          : DEFAULT_MNE_BURGER_RECIPES,
      soldItems: latestRec?.soldItems || [],
      startDate,
      endDate,
    });

    const filteredRows = focusSku
      ? computed.rows.filter(
          (r) =>
            r.rawMaterial.toLowerCase().includes(focusSku) ||
            r.category.toLowerCase().includes(focusSku)
        )
      : computed.rows;

    return {
      result: {
        hasStockData: true,
        snapshotsCount: snapshots.length,
        savedAuditsCount: reconciliations.length,
        latestSnapshot: latestSnap
          ? {
              label: latestSnap.label,
              snapshotDate: latestSnap.snapshotDate,
              itemCount: latestSnap.itemCount,
              negativeStockCount: latestSnap.negativeStockCount,
              zeroStockCount: latestSnap.zeroStockCount,
              totalEstimatedValueINR: latestSnap.totalEstimatedValue,
            }
          : null,
        negativeStockAlerts: computed.negativeStockAlerts.map((n) => ({
          rawMaterial: n.rawMaterial,
          closingText: n.closingText,
          totalBaseUnits: n.totalBaseUnits,
          baseUnit: n.baseUnit,
        })),
        zeroStockMenuRisks: computed.zeroStockMenuRisks.slice(0, 12).map((z) => ({
          rawMaterial: z.rawMaterial,
          category: z.category,
        })),
        reconciliationSummary: {
          periodLabel: latestRec?.periodLabel || 'Live Combined Period',
          totalWastageValueINR: computed.totalWastageValueInr,
          totalPurchaseCostINR: computed.totalPurchaseCostInr,
          bunsCheck: {
            regularBunsBought: computed.regularBunsBought,
            regularBunsTheoreticalSold: computed.regularBunsTheoretical,
            regularBunsActualUsed: computed.regularBunsActualUsed,
            regularBunsVariancePcs: computed.regularBunsVariance,
            smallBunsBought: computed.smallBunsBought,
            smallBunsTheoreticalSold: computed.smallBunsTheoretical,
          },
          chickenCheck: {
            thighFilletBoughtPcs: computed.thighFilletBoughtPcs,
            thighFilletTheoreticalSoldPcs: computed.thighFilletTheoreticalPcs,
            thighFilletActualUsedPcs: computed.thighFilletActualUsedPcs,
            thighFilletVariancePcs: computed.thighFilletVariancePcs,
            chickenPattyBoughtPcs: computed.chickenPattyBoughtPcs,
            chickenPattyTheoreticalSoldPcs: computed.chickenPattyTheoreticalPcs,
          },
          freshUtilitiesCheck: {
            oilBoughtLiters: computed.oilBoughtLiters,
            lettuceBoughtKgs: computed.lettuceBoughtKgs,
            lettuceTheoreticalKgs: computed.lettuceTheoreticalKgs,
            gasCylindersBought: computed.gasCylindersBought,
          },
        },
        topVarianceSkus: filteredRows.slice(0, 18).map((r) => ({
          rawMaterial: r.rawMaterial,
          baseUnit: r.baseUnit,
          openingUnits: r.openingUnits,
          purchasedPoUnits: r.purchasedPoUnits,
          purchasedRkOrFreshUnits: r.purchasedRkOrFreshUnits,
          closingUnits: r.closingUnits,
          actualUsedUnits: r.actualUsedUnits,
          theoreticalUsedUnits: r.theoreticalUsedUnits,
          varianceUnits: r.varianceUnits,
          wastageCostINR: r.wastageCostInr,
          status: r.status,
        })),
      },
    };
  }

  return { result: { error: `Unknown tool ${name}` } };
}

function itemAggGet<T>(map: globalThis.Map<string, T>, key: string): T | undefined {
  return map.get(key);
}
