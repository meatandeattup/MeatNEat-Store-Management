import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  FoodCostCatalog,
  FreshStockCategory,
  FreshStockEntry,
  MenuRecipeItem,
  MonthlyReport,
  PurchaseOrder,
  SalesBatch,
  SoldItemQuantity,
  StockBalanceSnapshot,
  StockReconciliationReport,
} from '../types/arivu';
import {
  cleanSkuBaseName,
  computeStockReconciliation,
  DEFAULT_MNE_BURGER_RECIPES,
  extractFreshEntriesFromReports,
  parseFreshNotesText,
  parsePackSpecFromSkuName,
  buildRecipesFromFoodCostCatalog,
} from '../lib/stockReconciliation';

interface StockWastageViewProps {
  monthlyReports: MonthlyReport[];
  purchaseOrders: PurchaseOrder[];
  foodCostCatalogs: FoodCostCatalog[];
  salesBatches: SalesBatch[];
  stockSnapshots: StockBalanceSnapshot[];
  stockReconciliations: StockReconciliationReport[];
  busyConnector: string | null;
  connectorError: string | null;
  onUploadPurchaseOrderFile: (file: File) => Promise<void>;
  onIngestPurchaseOrderText: (rawText: string, sourceLabel: string) => Promise<void>;
  onUploadStockBalanceFile: (file: File) => Promise<StockBalanceSnapshot | null>;
  onIngestStockBalanceText: (rawText: string, label: string, snapshotDate: string) => Promise<StockBalanceSnapshot | null>;
  onDeleteStockSnapshot: (snapshotId: string) => Promise<void>;
  onSaveReconciliation: (
    audit: Omit<StockReconciliationReport, 'id' | 'ownerUid' | 'createdAtMs' | 'updatedAtMs'> & {
      id?: string;
    }
  ) => Promise<StockReconciliationReport>;
  onAskArivuAboutStock: (prompt: string) => void;
}

const formatInr = (val: number) => {
  const rounded = Math.round(val);
  const abs = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `-₹${abs}` : `₹${abs}`;
};

const formatNum = (val: number) =>
  Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '');

function defaultDateWindow() {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 7);
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
    monthKey: end.toISOString().slice(0, 7),
  };
}

const FRESH_CATEGORY_META: Record<
  FreshStockCategory,
  { label: string; itemName: string; baseUnit: FreshStockEntry['baseUnit']; defaultPerBox: number }
> = {
  bun_regular: { label: 'Regular Buns', itemName: 'Regular Burger Buns', baseUnit: 'pcs', defaultPerBox: 24 },
  bun_small: { label: 'Small / Kiddy Buns', itemName: 'Small / Kiddy Buns', baseUnit: 'pcs', defaultPerBox: 24 },
  lettuce: { label: 'Lettuce', itemName: 'Fresh Lettuce', baseUnit: 'kgs', defaultPerBox: 1 },
  cooking_oil: { label: 'Cooking Oil', itemName: 'Cooking Oil', baseUnit: 'liters', defaultPerBox: 15 },
  commercial_gas: { label: 'Commercial Gas', itemName: 'Commercial Gas (19kg)', baseUnit: 'cylinders', defaultPerBox: 1 },
  other_fresh: { label: 'Other Fresh Item', itemName: 'Other Fresh Supply', baseUnit: 'pcs', defaultPerBox: 1 },
};

export const StockWastageView: React.FC<StockWastageViewProps> = ({
  monthlyReports,
  purchaseOrders,
  foodCostCatalogs,
  salesBatches,
  stockSnapshots,
  stockReconciliations,
  busyConnector,
  connectorError,
  onUploadPurchaseOrderFile,
  onIngestPurchaseOrderText,
  onUploadStockBalanceFile,
  onIngestStockBalanceText,
  onDeleteStockSnapshot,
  onSaveReconciliation,
  onAskArivuAboutStock,
}) => {
  const poFileRef = useRef<HTMLInputElement>(null);
  const stockFileRef = useRef<HTMLInputElement>(null);
  const menuFileRef = useRef<HTMLInputElement>(null);

  const initialWindow = useMemo(() => defaultDateWindow(), []);
  const [selectedAuditId, setSelectedAuditId] = useState<string>('');
  const [periodLabel, setPeriodLabel] = useState<string>('Weekly Kitchen Audit');
  const [monthKey, setMonthKey] = useState<string>(initialWindow.monthKey);
  const [startDate, setStartDate] = useState<string>(initialWindow.startDate);
  const [endDate, setEndDate] = useState<string>(initialWindow.endDate);
  const [openingSnapshotId, setOpeningSnapshotId] = useState<string>('');
  const [closingSnapshotId, setClosingSnapshotId] = useState<string>('');
  const [freshEntries, setFreshEntries] = useState<FreshStockEntry[]>([]);
  const [menuRecipes, setMenuRecipes] = useState<MenuRecipeItem[]>(DEFAULT_MNE_BURGER_RECIPES);
  const [soldItems, setSoldItems] = useState<SoldItemQuantity[]>(() =>
    DEFAULT_MNE_BURGER_RECIPES.map((r) => ({ menuItem: r.menuItem, category: r.category, qtySold: 0 }))
  );
  const [notes, setNotes] = useState<string>('');

  // Inline drawer states for paste tools
  const [showFreshNotesBox, setShowFreshNotesBox] = useState(false);
  const [freshNotesText, setFreshNotesText] = useState('');
  const [showPoPasteBox, setShowPoPasteBox] = useState(false);
  const [poPasteText, setPoPasteText] = useState('');
  const [poPasteLabel, setPoPasteLabel] = useState('Puvi Foodz Weekly Indent');
  const [showStockPasteBox, setShowStockPasteBox] = useState(false);
  const [stockPasteText, setStockPasteText] = useState('');
  const [stockPasteLabel, setStockPasteLabel] = useState('Petpooja Closing Stock');
  const [stockPasteDate, setStockPasteDate] = useState(initialWindow.endDate);
  const [showMenuPasteBox, setShowMenuPasteBox] = useState(false);
  const [menuPasteText, setMenuPasteText] = useState('');

  // Table filter & UX feedback
  const [skuSearch, setSkuSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'high_wastage' | 'negative_stock' | 'stockout_risk' | 'unlogged_supply'>('all');
  const [isSavingAudit, setIsSavingAudit] = useState(false);
  const [isUploadingMenu, setIsUploadingMenu] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [showAllPos, setShowAllPos] = useState(true);

  // Sync default snapshot selection when snapshots arrive
  useEffect(() => {
    if (!closingSnapshotId && stockSnapshots.length > 0) {
      setClosingSnapshotId(stockSnapshots[0].id);
    }
    if (!openingSnapshotId && stockSnapshots.length > 1) {
      setOpeningSnapshotId(stockSnapshots[1].id);
    }
  }, [stockSnapshots, closingSnapshotId, openingSnapshotId]);

  // Hydrate initial saved audit if present
  useEffect(() => {
    if (!selectedAuditId && stockReconciliations.length > 0) {
      const latest = stockReconciliations[0];
      setSelectedAuditId(latest.id);
      setPeriodLabel(latest.periodLabel);
      setMonthKey(latest.monthKey);
      setStartDate(latest.startDate);
      setEndDate(latest.endDate);
      setOpeningSnapshotId(latest.openingSnapshotId || '');
      setClosingSnapshotId(latest.closingSnapshotId || '');
      setFreshEntries(latest.freshEntries || []);
      if (latest.menuRecipes && latest.menuRecipes.length > 0) {
        setMenuRecipes(latest.menuRecipes);
      }
      if (latest.soldItems && latest.soldItems.length > 0) {
        setSoldItems(latest.soldItems);
      }
      setNotes(latest.notes || '');
    }
  }, [stockReconciliations, selectedAuditId]);

  const loadSavedAudit = (auditId: string) => {
    if (!auditId) {
      const win = defaultDateWindow();
      setSelectedAuditId('');
      setPeriodLabel('New Weekly Audit');
      setMonthKey(win.monthKey);
      setStartDate(win.startDate);
      setEndDate(win.endDate);
      setFreshEntries([]);
      setNotes('');
      return;
    }
    const found = stockReconciliations.find((r) => r.id === auditId);
    if (!found) return;
    setSelectedAuditId(found.id);
    setPeriodLabel(found.periodLabel);
    setMonthKey(found.monthKey);
    setStartDate(found.startDate);
    setEndDate(found.endDate);
    setOpeningSnapshotId(found.openingSnapshotId || '');
    setClosingSnapshotId(found.closingSnapshotId || '');
    setFreshEntries(found.freshEntries || []);
    setMenuRecipes(found.menuRecipes && found.menuRecipes.length > 0 ? found.menuRecipes : DEFAULT_MNE_BURGER_RECIPES);
    setSoldItems(found.soldItems || []);
    setNotes(found.notes || '');
  };

  const openingSnapshot = useMemo(
    () => stockSnapshots.find((s) => s.id === openingSnapshotId) || null,
    [stockSnapshots, openingSnapshotId]
  );

  const closingSnapshot = useMemo(
    () => stockSnapshots.find((s) => s.id === closingSnapshotId) || null,
    [stockSnapshots, closingSnapshotId]
  );

  const rkAgencyEntriesInPeriod = useMemo(() => {
    return monthlyReports.flatMap((r) =>
      (r.rkAgencyEntries || []).map((e) => ({
        date: e.date,
        itemDescription: e.itemDescription,
        amount: e.amount,
      }))
    );
  }, [monthlyReports]);

  const activePos = useMemo(() => {
    if (showAllPos) return purchaseOrders;
    return purchaseOrders.filter((po) => {
      const dt = po.deliveryDate || po.orderDate;
      if (!dt) return true;
      if (startDate && dt < startDate) return false;
      if (endDate && dt > endDate) return false;
      return true;
    });
  }, [purchaseOrders, showAllPos, startDate, endDate]);

  const reconciliation = useMemo(() => {
    return computeStockReconciliation({
      openingSnapshot,
      closingSnapshot,
      purchaseOrders: activePos,
      freshEntries,
      rkAgencyEntries: rkAgencyEntriesInPeriod,
      menuRecipes,
      soldItems,
      startDate: showAllPos ? '' : startDate,
      endDate: showAllPos ? '' : endDate,
    });
  }, [
    openingSnapshot,
    closingSnapshot,
    activePos,
    freshEntries,
    rkAgencyEntriesInPeriod,
    menuRecipes,
    soldItems,
    startDate,
    endDate,
    showAllPos,
  ]);

  const filteredRows = useMemo(() => {
    const q = skuSearch.trim().toLowerCase();
    return reconciliation.rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (q && !row.rawMaterial.toLowerCase().includes(q) && !row.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [reconciliation.rows, skuSearch, statusFilter]);

  const soldByItemMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of soldItems) {
      m.set(s.menuItem.toLowerCase().trim(), s.qtySold);
    }
    return m;
  }, [soldItems]);

  const updateSoldQty = (menuItem: string, category: string, qty: number) => {
    const cleanQty = Math.max(0, Math.round(qty));
    setSoldItems((prev) => {
      const key = menuItem.toLowerCase().trim();
      const idx = prev.findIndex((x) => x.menuItem.toLowerCase().trim() === key);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qtySold: cleanQty };
        return next;
      }
      return [...prev, { menuItem, category, qtySold: cleanQty }];
    });
  };

  // Fresh stock handlers
  const handlePullFromOwnerReport = () => {
    const pulled = extractFreshEntriesFromReports(monthlyReports, startDate, endDate);
    if (pulled.length === 0) {
      const allDates = extractFreshEntriesFromReports(monthlyReports, '', '');
      if (allDates.length === 0) {
        setStatusBanner({
          kind: 'error',
          text: 'No Buns, Lettuce, Oil, or Gas purchases logged in Owner’s Report yet.',
        });
        return;
      }
      // Offer all logged Owner Report perishables if current date window had none
      setFreshEntries((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const merged = [...prev];
        for (const item of allDates) {
          if (!existingIds.has(item.id)) merged.push(item);
        }
        return merged.sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
      });
      setStatusBanner({
        kind: 'success',
        text: `Pulled ${allDates.length} Buns/Lettuce/Oil/Gas purchases across your saved Owner's Reports (adjust Boxes × Pieces per Box as needed).`,
      });
      return;
    }

    setFreshEntries((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const merged = [...prev];
      for (const item of pulled) {
        if (!existingIds.has(item.id)) merged.push(item);
      }
      return merged.sort((a, b) => a.purchaseDate.localeCompare(b.purchaseDate));
    });
    setStatusBanner({
      kind: 'success',
      text: `Synced ${pulled.length} Owner's Report purchases between ${startDate} and ${endDate}.`,
    });
  };

  const handleAddFreshRow = (cat: FreshStockCategory = 'bun_regular') => {
    const meta = FRESH_CATEGORY_META[cat];
    const row: FreshStockEntry = {
      id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      purchaseDate: endDate || new Date().toISOString().slice(0, 10),
      category: cat,
      itemName: meta.itemName,
      boxesCount: 1,
      unitsPerBox: meta.defaultPerBox,
      totalBaseUnits: meta.defaultPerBox,
      baseUnit: meta.baseUnit,
      amount: 0,
      source: 'manual',
      notes: '',
    };
    setFreshEntries((prev) => [row, ...prev]);
  };

  const handleUpdateFreshRow = (id: string, patch: Partial<FreshStockEntry>) => {
    setFreshEntries((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next: FreshStockEntry = { ...row, ...patch };
        if (patch.category && patch.category !== row.category) {
          const meta = FRESH_CATEGORY_META[patch.category];
          next.itemName = meta.itemName;
          next.baseUnit = meta.baseUnit;
        }
        if (patch.boxesCount !== undefined || patch.unitsPerBox !== undefined) {
          next.totalBaseUnits = Math.round((next.boxesCount * next.unitsPerBox) * 100) / 100;
        }
        return next;
      })
    );
  };

  const handleParseFreshNotes = () => {
    const parsed = parseFreshNotesText(freshNotesText, endDate || new Date().toISOString().slice(0, 10));
    if (parsed.length === 0) {
      setStatusBanner({
        kind: 'error',
        text: 'Could not detect boxes, pieces, kgs, or amounts from those notes. Example: "2 boxes x 24 regular buns ₹288".',
      });
      return;
    }
    setFreshEntries((prev) => [...parsed, ...prev]);
    setFreshNotesText('');
    setShowFreshNotesBox(false);
    setStatusBanner({
      kind: 'success',
      text: `Added ${parsed.length} items from fresh purchase notes.`,
    });
  };

  const handleSubmitPoPaste = async () => {
    if (!poPasteText.trim()) return;
    setStatusBanner(null);
    try {
      await onIngestPurchaseOrderText(poPasteText, poPasteLabel || 'Pasted Franchise PO');
      setPoPasteText('');
      setShowPoPasteBox(false);
      setStatusBanner({
        kind: 'success',
        text: 'Franchise Purchase Order parsed and saved to workspace.',
      });
    } catch (err: unknown) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to parse pasted PO.',
      });
    }
  };

  const handleStockFileUpload = async (file: File) => {
    setStatusBanner(null);
    const snap = await onUploadStockBalanceFile(file);
    if (snap) {
      setClosingSnapshotId(snap.id);
      setStatusBanner({
        kind: 'success',
        text: `Imported ${snap.itemCount} closing stock SKUs (${snap.negativeStockCount} negative alerts).`,
      });
    }
  };

  const handleSubmitStockPaste = async () => {
    if (!stockPasteText.trim()) return;
    setStatusBanner(null);
    const snap = await onIngestStockBalanceText(
      stockPasteText,
      stockPasteLabel || 'Petpooja Closing Stock',
      stockPasteDate || endDate
    );
    if (snap) {
      setClosingSnapshotId(snap.id);
      setStockPasteText('');
      setShowStockPasteBox(false);
      setStatusBanner({
        kind: 'success',
        text: `Saved ${snap.itemCount} SKUs into "${snap.label}" (${snap.negativeStockCount} negative alerts).`,
      });
    }
  };

  const handleMenuFileUpload = async (file: File) => {
    setIsUploadingMenu(true);
    setStatusBanner(null);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const str = String(reader.result || '');
          const idx = str.indexOf(',');
          resolve(idx >= 0 ? str.slice(idx + 1) : str);
        };
        reader.onerror = () => reject(new Error('Could not read Menu Excel file.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/ingest/menu-recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Menu recipe upload failed.');
      const recipes = (json.recipes || []) as MenuRecipeItem[];
      setMenuRecipes(recipes);
      setSoldItems((prev) => {
        const map = new Map(prev.map((s) => [s.menuItem.toLowerCase().trim(), s.qtySold]));
        return recipes.map((r) => ({
          menuItem: r.menuItem,
          category: r.category,
          qtySold: map.get(r.menuItem.toLowerCase().trim()) || 0,
        }));
      });
      setStatusBanner({
        kind: 'success',
        text: `Loaded ${recipes.length} menu recipes & BOM ingredients from "${file.name}".`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Menu upload failed.',
      });
    } finally {
      setIsUploadingMenu(false);
    }
  };

  const handleMenuTextPaste = async () => {
    if (!menuPasteText.trim()) return;
    setIsUploadingMenu(true);
    setStatusBanner(null);
    try {
      const resp = await fetch('/api/ingest/menu-recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: menuPasteText }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Could not parse menu recipe table.');
      const recipes = (json.recipes || []) as MenuRecipeItem[];
      setMenuRecipes(recipes);
      setSoldItems((prev) => {
        const map = new Map(prev.map((s) => [s.menuItem.toLowerCase().trim(), s.qtySold]));
        return recipes.map((r) => ({
          menuItem: r.menuItem,
          category: r.category,
          qtySold: map.get(r.menuItem.toLowerCase().trim()) || 0,
        }));
      });
      setMenuPasteText('');
      setShowMenuPasteBox(false);
      setStatusBanner({
        kind: 'success',
        text: `Parsed ${recipes.length} menu recipes with ingredient BOMs.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to parse pasted menu table.',
      });
    } finally {
      setIsUploadingMenu(false);
    }
  };

  const handleSyncRecipesFromFoodCost = () => {
    if (foodCostCatalogs.length === 0) {
      setStatusBanner({
        kind: 'error',
        text: 'No Food Cost catalog loaded yet. Upload your Food Cost Excel in the Food Cost tab first.',
      });
      return;
    }
    const built = buildRecipesFromFoodCostCatalog(foodCostCatalogs[0]);
    if (built.length === 0) {
      setStatusBanner({
        kind: 'error',
        text: 'Food Cost catalog had no priced menu items.',
      });
      return;
    }
    setMenuRecipes(built);
    setSoldItems((prev) => {
      const map = new Map(prev.map((s) => [s.menuItem.toLowerCase().trim(), s.qtySold]));
      return built.map((r) => ({
        menuItem: r.menuItem,
        category: r.category,
        qtySold: map.get(r.menuItem.toLowerCase().trim()) || 0,
      }));
    });
    setStatusBanner({
      kind: 'success',
      text: `Loaded ${built.length} menu items from "${foodCostCatalogs[0].label}".`,
    });
  };

  const handleAutoFillSoldFromPos = () => {
    if (salesBatches.length === 0) {
      setStatusBanner({
        kind: 'error',
        text: 'No Petpooja or Sales Excel batches synced yet to auto-fill item quantities.',
      });
      return;
    }
    const latestBatch = salesBatches[0];
    const itemMap = new Map<string, number>();
    for (const t of latestBatch.topItems || []) {
      itemMap.set(t.name.toLowerCase().trim(), t.qty);
    }
    let matchedCount = 0;
    setSoldItems(
      menuRecipes.map((rec) => {
        const exact = itemMap.get(rec.menuItem.toLowerCase().trim());
        let qty = exact ?? 0;
        if (!exact) {
          for (const [k, v] of itemMap.entries()) {
            if (k.includes(rec.menuItem.toLowerCase()) || rec.menuItem.toLowerCase().includes(k)) {
              qty = v;
              break;
            }
          }
        }
        if (qty > 0) matchedCount++;
        return { menuItem: rec.menuItem, category: rec.category, qtySold: Math.round(qty) };
      })
    );
    setStatusBanner({
      kind: matchedCount > 0 ? 'success' : 'error',
      text:
        matchedCount > 0
          ? `Matched ${matchedCount} menu items from "${latestBatch.label}". Review weekly quantities below.`
          : `No matching menu item names found in "${latestBatch.label}". Enter weekly sold quantities inline.`,
    });
  };

  const handleSaveAudit = async () => {
    setIsSavingAudit(true);
    setStatusBanner(null);
    try {
      const saved = await onSaveReconciliation({
        id: selectedAuditId || undefined,
        periodLabel,
        monthKey,
        startDate,
        endDate,
        openingSnapshotId,
        closingSnapshotId,
        freshEntries,
        menuRecipes,
        soldItems,
        totalWastageValueInr: reconciliation.totalWastageValueInr,
        bunVariancePcs: reconciliation.regularBunsVariance,
        thighFilletVariancePcs: reconciliation.thighFilletVariancePcs,
        notes,
      });
      setSelectedAuditId(saved.id);
      setStatusBanner({
        kind: 'success',
        text: `Saved Stock & Wastage audit "${saved.periodLabel}" to Firestore.`,
      });
    } catch (err: unknown) {
      setStatusBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save Stock & Wastage audit.',
      });
    } finally {
      setIsSavingAudit(false);
    }
  };

  const handleExportWorkbook = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Kitchen Summary
    const summaryRows = [
      ['Metric', 'Value', 'Notes'],
      ['Period Label', periodLabel, `${startDate} to ${endDate}`],
      ['Total Wastage Value (INR)', reconciliation.totalWastageValueInr, 'Positive variance x unit cost'],
      ['Total Purchase Spend (INR)', reconciliation.totalPurchaseCostInr, 'PO + Fresh + RK'],
      ['Regular Buns Bought (pcs)', reconciliation.regularBunsBought, 'From Fresh & Owner Report'],
      ['Regular Buns Sold (Theoretical pcs)', reconciliation.regularBunsTheoretical, 'From Menu BOM x Qty Sold'],
      ['Regular Buns Actual Used (pcs)', reconciliation.regularBunsActualUsed, 'Opening + Bought - Closing'],
      ['Regular Buns Variance (pcs)', reconciliation.regularBunsVariance, '+ = wasted/unaccounted'],
      ['Small Buns Bought (pcs)', reconciliation.smallBunsBought, ''],
      ['Small Buns Sold (Theoretical pcs)', reconciliation.smallBunsTheoretical, ''],
      ['Thigh Fillets Bought (pcs)', reconciliation.thighFilletBoughtPcs, '1 Bag = 120 pcs'],
      ['Thigh Fillets Sold (Theoretical pcs)', reconciliation.thighFilletTheoreticalPcs, ''],
      ['Thigh Fillets Actual Used (pcs)', reconciliation.thighFilletActualUsedPcs, ''],
      ['Thigh Fillets Variance (pcs)', reconciliation.thighFilletVariancePcs, ''],
      ['Chicken Burger Patties Bought (pcs)', reconciliation.chickenPattyBoughtPcs, '1 Pac = 16 pcs'],
      ['Chicken Burger Patties Sold (pcs)', reconciliation.chickenPattyTheoreticalPcs, ''],
      ['Cooking Oil Bought (Liters)', reconciliation.oilBoughtLiters, ''],
      ['Fresh Lettuce Bought (kgs)', reconciliation.lettuceBoughtKgs, ''],
      ['Lettuce Theoretical Used (kgs)', reconciliation.lettuceTheoreticalKgs, ''],
      ['Commercial Gas Cylinders Bought', reconciliation.gasCylindersBought, '19kg Cylinders'],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), '1. Kitchen Summary');

    // Sheet 2: SKU Variance Audit
    const skuRows = [
      [
        'Raw Material',
        'Category',
        'Unit',
        'Opening',
        'PO Bought',
        'RK / Fresh',
        'Available',
        'Closing',
        'Actual Used',
        'Theoretical Sold',
        'Variance Units',
        'Variance %',
        'Unit Cost (INR)',
        'Wastage Value (INR)',
        'Status',
      ],
      ...reconciliation.rows.map((r) => [
        r.rawMaterial,
        r.category,
        r.baseUnit,
        r.openingUnits,
        r.purchasedPoUnits,
        r.purchasedRkOrFreshUnits,
        r.totalAvailableUnits,
        r.closingUnits,
        r.actualUsedUnits,
        r.theoreticalUsedUnits,
        r.varianceUnits,
        r.variancePct,
        r.unitCostInr,
        r.wastageCostInr,
        r.status,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(skuRows), '2. SKU Variance Audit');

    // Sheet 3: Fresh & Boxes Log
    const freshRows = [
      ['Date', 'Category', 'Item Name', 'Boxes/Packs', 'Units Per Box', 'Total Base Units', 'Unit', 'Amount (INR)', 'Source', 'Notes'],
      ...freshEntries.map((f) => [
        f.purchaseDate,
        f.category,
        f.itemName,
        f.boxesCount,
        f.unitsPerBox,
        f.totalBaseUnits,
        f.baseUnit,
        f.amount,
        f.source,
        f.notes,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(freshRows), '3. Fresh & Boxes');

    // Sheet 4: Closing Stock Alerts
    const alertRows = [
      ['Alert Type', 'Raw Material', 'Raw Closing Text', 'Base Units', 'Unit', 'SKU Code'],
      ...reconciliation.negativeStockAlerts.map((n) => [
        'NEGATIVE STOCK',
        n.rawMaterial,
        n.closingText,
        n.totalBaseUnits,
        n.baseUnit,
        n.skuCode,
      ]),
      ...reconciliation.zeroStockMenuRisks.map((z) => [
        'ZERO STOCK / MENU RISK',
        z.rawMaterial,
        z.closingText,
        z.totalBaseUnits,
        z.baseUnit,
        z.skuCode,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(alertRows), '4. Stock Alerts');

    // Sheet 5: Menu BOM & Weekly Sold
    const menuRows = [
      ['Menu Item', 'Category', 'Type', 'Selling Price', 'Qty Sold', 'Recipe BOM'],
      ...menuRecipes.map((r) => [
        r.menuItem,
        r.category,
        r.itemType,
        r.sellingPrice,
        soldByItemMap.get(r.menuItem.toLowerCase().trim()) || 0,
        r.recipeText,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(menuRows), '5. Menu BOM & Sold');

    XLSX.writeFile(wb, `MNE_Tirupur_Stock_Wastage_${startDate || 'Audit'}.xlsx`);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Header Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">
                Stock Reconciliation &amp; Wastage Audit
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Cross-check PO bags converted to pieces, Owner&apos;s Report buns/oil/lettuce/gas (Boxes × Pieces), Petpooja closing stock, and Menu BOM sales.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExportWorkbook}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download Excel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAudit()}
                disabled={isSavingAudit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                {isSavingAudit ? 'Saving...' : 'Save Weekly Audit'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onAskArivuAboutStock(
                    `Audit our Stock & Wastage for ${periodLabel} (${startDate} to ${endDate}). Compare buns bought vs burgers sold, thigh fillets bought vs used, check any negative Petpooja closing stocks (-7 PCS etc.), and rank our highest rupee wastage items.`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Audit with Arivu
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
            <label className="block text-xs font-medium text-slate-700">
              Saved Audits
              <select
                value={selectedAuditId}
                onChange={(e) => loadSavedAudit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              >
                <option value="">+ New Weekly Audit</option>
                {stockReconciliations.map((rec) => (
                  <option key={rec.id} value={rec.id}>
                    {rec.periodLabel} ({rec.startDate})
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Audit Label
              <input
                type="text"
                value={periodLabel}
                onChange={(e) => setPeriodLabel(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Start Date
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (e.target.value) setMonthKey(e.target.value.slice(0, 7));
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              End Date
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Owner&apos;s Month Key
              <input
                type="month"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              />
            </label>
          </div>

          {(statusBanner || connectorError) && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                statusBanner?.kind === 'success' && !connectorError
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {statusBanner?.kind === 'success' && !connectorError ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-700" />
              )}
              <span>{connectorError || statusBanner?.text}</span>
            </div>
          )}
        </div>

        {/* 4-Column Hero KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Buns Bought vs Burgers Sold</div>
            <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900">
                {formatNum(reconciliation.regularBunsBought + reconciliation.smallBunsBought)}
              </span>
              <span className="text-xs text-slate-500">
                bought · {formatNum(reconciliation.regularBunsTheoretical + reconciliation.smallBunsTheoretical)} sold
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600 tabular-nums">
              Regular gap: <span className={reconciliation.regularBunsVariance > 0 ? 'font-semibold text-red-700' : 'font-semibold text-slate-800'}>
                {reconciliation.regularBunsVariance > 0 ? '+' : ''}{formatNum(reconciliation.regularBunsVariance)} pcs
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Thigh Fillet &amp; Patty Audit</div>
            <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-2xl font-bold text-slate-900">
                {formatNum(reconciliation.thighFilletBoughtPcs)} pcs
              </span>
              <span className="text-xs text-slate-500">
                fillets · {formatNum(reconciliation.thighFilletTheoreticalPcs)} sold
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600 tabular-nums">
              Patty bought: {formatNum(reconciliation.chickenPattyBoughtPcs)} · Sold: {formatNum(reconciliation.chickenPattyTheoreticalPcs)} pcs
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Estimated Wastage / Leakage</div>
            <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
              <span className={`text-2xl font-bold ${reconciliation.totalWastageValueInr > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                {formatInr(reconciliation.totalWastageValueInr)}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600 tabular-nums">
              Tracked supply spend: {formatInr(reconciliation.totalPurchaseCostInr)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Negative &amp; Zero Stock Alerts</div>
            <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
              <span className={`text-2xl font-bold ${reconciliation.negativeStockAlerts.length > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                {reconciliation.negativeStockAlerts.length} negative
              </span>
              <span className="text-xs text-slate-500">
                · {reconciliation.zeroStockMenuRisks.length} zero-stock
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600 truncate">
              {closingSnapshot ? `Closing: ${closingSnapshot.label}` : 'Upload Petpooja Closing Stock'}
            </div>
          </div>
        </div>

        {/* 3 Spotlight Cross-Check Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Buns Reconciliation</h2>
              <span className="text-xs text-slate-500">Bakery vs Burgers</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
              <div className="bg-slate-50 rounded-lg p-2.5">
                <div className="text-slate-500">Regular Buns</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatNum(reconciliation.regularBunsBought)} bought / {formatNum(reconciliation.regularBunsTheoretical)} sold
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2.5">
                <div className="text-slate-500">Small / Kiddy Buns</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatNum(reconciliation.smallBunsBought)} bought / {formatNum(reconciliation.smallBunsTheoretical)} sold
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Chicken Fillet &amp; Patty Check</h2>
              <span className="text-xs text-slate-500">PO Bags → Pieces</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
              <div className="bg-slate-50 rounded-lg p-2.5">
                <div className="text-slate-500">Thigh Fillet (120/Bag)</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  Used {formatNum(reconciliation.thighFilletActualUsedPcs)} vs {formatNum(reconciliation.thighFilletTheoreticalPcs)} sold
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2.5">
                <div className="text-slate-500">Thigh Fillet Gap</div>
                <div className={`font-semibold tabular-nums mt-0.5 ${reconciliation.thighFilletVariancePcs > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                  {reconciliation.thighFilletVariancePcs > 0 ? '+' : ''}{formatNum(reconciliation.thighFilletVariancePcs)} pcs
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Oil, Lettuce &amp; Gas</h2>
              <span className="text-xs text-slate-500">Owner&apos;s Report Sync</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs pt-1">
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="text-slate-500">Oil</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatNum(reconciliation.oilBoughtLiters)} L
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="text-slate-500">Lettuce</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatNum(reconciliation.lettuceBoughtKgs)} kg
                </div>
              </div>
              <div className="bg-slate-50 rounded-lg p-2">
                <div className="text-slate-500">Gas</div>
                <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                  {formatNum(reconciliation.gasCylindersBought)} cyl
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 1: Fresh Items, Oil, Lettuce & Gas (Boxes × Pieces) */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                1. Fresh Items, Buns, Lettuce, Oil &amp; Gas (Boxes × Pieces)
              </h2>
              <p className="text-xs text-slate-600">
                Pull purchase dates from Owner&apos;s Report or parse notes, then verify exact Boxes × Pieces/Box received.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePullFromOwnerReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Pull from Owner&apos;s Report
              </button>
              <button
                type="button"
                onClick={() => setShowFreshNotesBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Parse Fresh Notes
              </button>
              <button
                type="button"
                onClick={() => handleAddFreshRow('bun_regular')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Fresh Buy
              </button>
            </div>
          </div>

          {showFreshNotesBox && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
              <div className="text-xs font-medium text-slate-700">
                Paste daily fresh purchase notes (one item per line, e.g. <code>2 boxes x 24 regular buns ₹288</code>, <code>1 tin x 15 liters oil ₹2100</code>, <code>3 kg lettuce ₹360</code>):
              </div>
              <textarea
                rows={4}
                value={freshNotesText}
                onChange={(e) => setFreshNotesText(e.target.value)}
                placeholder="2 boxes x 24 regular buns ₹288&#10;3 boxes x 24 small buns ₹310&#10;2.5 kg lettuce ₹275&#10;15 liters oil ₹2050"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFreshNotesBox(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleParseFreshNotes}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg"
                >
                  Extract Fresh Items
                </button>
              </div>
            </div>
          )}

          {freshEntries.length === 0 ? (
            <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
              No fresh box/piece entries loaded for this audit yet. Click &ldquo;Pull from Owner&apos;s Report&rdquo; or &ldquo;Add Fresh Buy&rdquo;.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3">Boxes / Packs</th>
                    <th className="py-2 pr-3">Units / Box</th>
                    <th className="py-2 pr-3">Total Units</th>
                    <th className="py-2 pr-3">Amount (₹)</th>
                    <th className="py-2 pr-3">Notes / Bill</th>
                    <th className="py-2 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {freshEntries.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2 pr-3">
                        <input
                          type="date"
                          value={row.purchaseDate}
                          onChange={(e) => handleUpdateFreshRow(row.id, { purchaseDate: e.target.value })}
                          className="rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <select
                          value={row.category}
                          onChange={(e) =>
                            handleUpdateFreshRow(row.id, {
                              category: e.target.value as FreshStockCategory,
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          {Object.entries(FRESH_CATEGORY_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={row.boxesCount}
                          onChange={(e) =>
                            handleUpdateFreshRow(row.id, { boxesCount: Number(e.target.value) || 0 })
                          }
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={row.unitsPerBox}
                          onChange={(e) =>
                            handleUpdateFreshRow(row.id, { unitsPerBox: Number(e.target.value) || 0 })
                          }
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 pr-3 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatNum(row.totalBaseUnits)} {row.baseUnit}
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={0}
                          value={row.amount}
                          onChange={(e) =>
                            handleUpdateFreshRow(row.id, { amount: Number(e.target.value) || 0 })
                          }
                          className="w-24 rounded border border-slate-300 px-2 py-1 text-xs tabular-nums"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="text"
                          value={row.notes}
                          onChange={(e) => handleUpdateFreshRow(row.id, { notes: e.target.value })}
                          placeholder="Bill # / vendor"
                          className="w-40 rounded border border-slate-300 px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setFreshEntries((prev) => prev.filter((x) => x.id !== row.id))}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Delete row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Section 2 & Section 3 Side by Side: Weekly Franchise POs & Petpooja Closing Stock */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Section 2: Weekly Purchase Orders */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  2. Weekly Franchise Purchase Orders
                </h2>
                <p className="text-xs text-slate-600">
                  Upload Puvi Foodz indent Excels/PDFs or paste weekly PO text to convert bags/packs into pieces.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={poFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.pdf,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onUploadPurchaseOrderFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPoPasteBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste PO Text
                </button>
                <button
                  type="button"
                  disabled={busyConnector === 'po_upload'}
                  onClick={() => poFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busyConnector === 'po_upload' ? 'Uploading...' : 'Upload PO File'}
                </button>
              </div>
            </div>

            {showPoPasteBox && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                <input
                  type="text"
                  value={poPasteLabel}
                  onChange={(e) => setPoPasteLabel(e.target.value)}
                  placeholder="PO Label (e.g. Puvi Foodz 14 Nov PO)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <textarea
                  rows={5}
                  value={poPasteText}
                  onChange={(e) => setPoPasteText(e.target.value)}
                  placeholder="Paste full Puvi Foodz Purchase Order or Tax Invoice text here..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPoPasteBox(false)}
                    className="px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyConnector === 'po_upload'}
                    onClick={() => void handleSubmitPoPaste()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                  >
                    {busyConnector === 'po_upload' ? 'Parsing...' : 'Parse & Save PO'}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>{activePos.length} Purchase Order(s) included in calculation</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllPos}
                  onChange={(e) => setShowAllPos(e.target.checked)}
                />
                Include all synced POs
              </label>
            </div>

            {activePos.length === 0 ? (
              <div className="text-xs text-slate-500 py-5 text-center border border-dashed border-slate-200 rounded-lg">
                No Franchise Purchase Orders found for this period.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {activePos.map((po) => {
                  const totalBasePcs = (po.items || []).reduce((sum, it) => {
                    const spec = parsePackSpecFromSkuName(it.itemName, it.unit, '');
                    return sum + (spec.baseUnit === 'pcs' ? it.orderedQty * spec.baseUnitsPerPurchaseUnit : 0);
                  }, 0);
                  return (
                    <div
                      key={po.id}
                      className="border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {po.poNumber} · {po.vendorName}
                        </div>
                        <div className="text-slate-500 mt-0.5 tabular-nums">
                          Date: {po.orderDate} · {po.itemCount} SKUs · ~{Math.round(totalBasePcs)} base pcs
                        </div>
                      </div>
                      <div className="font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatInr(po.totalAmount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 3: Opening & Closing Stock Balance (Petpooja) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  3. Petpooja Opening &amp; Closing Stock Balance
                </h2>
                <p className="text-xs text-slate-600">
                  Upload weekly Petpooja Stock Balance Excel/CSV or paste raw table rows to detect negative stock &amp; actual burn.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={stockFileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleStockFileUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowStockPasteBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste Stock Table
                </button>
                <button
                  type="button"
                  disabled={busyConnector === 'stock_upload'}
                  onClick={() => stockFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busyConnector === 'stock_upload' ? 'Uploading...' : 'Upload Stock Excel'}
                </button>
              </div>
            </div>

            {showStockPasteBox && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={stockPasteLabel}
                    onChange={(e) => setStockPasteLabel(e.target.value)}
                    placeholder="Snapshot Label (e.g. Week Ending Closing Stock)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="date"
                    value={stockPasteDate}
                    onChange={(e) => setStockPasteDate(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <textarea
                  rows={5}
                  value={stockPasteText}
                  onChange={(e) => setStockPasteText(e.target.value)}
                  placeholder="Paste tab-separated Petpooja Closing Stock rows (Category, Raw Material, Closing Stock, Purchase Unit Qty, Purchase Unit, Consumption Unit Qty, Consumption Unit, Comments, Barcode)..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowStockPasteBox(false)}
                    className="px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyConnector === 'stock_upload'}
                    onClick={() => void handleSubmitStockPaste()}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                  >
                    {busyConnector === 'stock_upload' ? 'Saving...' : 'Save Stock Snapshot'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Opening Stock Snapshot (Start)
                <select
                  value={openingSnapshotId}
                  onChange={(e) => setOpeningSnapshotId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">None / Zero Opening</option>
                  {stockSnapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.snapshotDate} · {s.itemCount} SKUs)
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-medium text-slate-700">
                Closing Stock Snapshot (End)
                <div className="mt-1 flex gap-1.5">
                  <select
                    value={closingSnapshotId}
                    onChange={(e) => setClosingSnapshotId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                  >
                    <option value="">Select Closing Snapshot</option>
                    {stockSnapshots.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({s.snapshotDate} · {s.negativeStockCount} neg)
                      </option>
                    ))}
                  </select>
                  {closingSnapshotId && (
                    <button
                      type="button"
                      onClick={() => void onDeleteStockSnapshot(closingSnapshotId)}
                      title="Delete selected closing snapshot"
                      className="p-1.5 text-slate-400 hover:text-red-700 border border-slate-300 rounded-lg shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </label>
            </div>

            {(reconciliation.negativeStockAlerts.length > 0 || reconciliation.zeroStockMenuRisks.length > 0) && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-1.5 text-xs">
                <div className="font-semibold text-red-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-red-700" />
                  Petpooja Closing Stock Anomalies ({reconciliation.negativeStockAlerts.length} Negative · {reconciliation.zeroStockMenuRisks.length} Zero-Stock Menu Items)
                </div>
                <div className="text-red-800 space-y-0.5 max-h-28 overflow-y-auto">
                  {reconciliation.negativeStockAlerts.map((n) => (
                    <div key={n.rawMaterial} className="tabular-nums">
                      <strong>Negative:</strong> {cleanSkuBaseName(n.rawMaterial)} ({n.closingText || `${n.totalBaseUnits} ${n.baseUnit}`}) — missing PO/RK entry or POS modifier mismatch
                    </div>
                  ))}
                  {reconciliation.zeroStockMenuRisks.slice(0, 6).map((z) => (
                    <div key={z.rawMaterial}>
                      <strong>Zero Stock:</strong> {cleanSkuBaseName(z.rawMaterial)} — verify fryer stockout vs POS count
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Section 4: Menu Recipes (BOM) & Weekly Sold Quantities */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                4. Menu Recipes (BOM) &amp; Weekly Sold Quantities ({menuRecipes.length} items)
              </h2>
              <p className="text-xs text-slate-600">
                Maps each menu item (Thigh Fillet, Chicken Patty, Regular/Small Bun, Lettuce) to weekly units sold for Theoretical vs Actual check.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={menuFileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleMenuFileUpload(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={handleAutoFillSoldFromPos}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                <Package className="w-3.5 h-3.5" />
                Auto-Fill Qty Sold from POS
              </button>
              <button
                type="button"
                onClick={handleSyncRecipesFromFoodCost}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Sync Food Cost Catalog
              </button>
              <button
                type="button"
                onClick={() => setShowMenuPasteBox((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Paste Menu Table
              </button>
              <button
                type="button"
                disabled={isUploadingMenu}
                onClick={() => menuFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                {isUploadingMenu ? 'Uploading...' : 'Upload Menu Excel'}
              </button>
            </div>
          </div>

          {showMenuPasteBox && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
              <div className="text-xs font-medium text-slate-700">
                Paste Menu Food Cost &amp; Recipe rows (<code>S.No | Category | Menu Item | Type | Price | Recipe</code>):
              </div>
              <textarea
                rows={4}
                value={menuPasteText}
                onChange={(e) => setMenuPasteText(e.target.value)}
                placeholder="1&#9;Burgers&#9;Korean Hot &amp; Spicy Burger&#9;Non-Veg&#9;₹155&#9;1 Thigh Fillet + 25g Maida + 25g Mayo | Non-PO: Bun, Lettuce"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-red-700 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowMenuPasteBox(false)}
                  className="px-3 py-1.5 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isUploadingMenu}
                  onClick={() => void handleMenuTextPaste()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
                >
                  Parse Menu Recipes
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3">Menu Item</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Detected Key Ingredients</th>
                  <th className="py-2 px-3 text-right">Weekly Qty Sold</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {menuRecipes.map((rec) => {
                  const qtySold = soldByItemMap.get(rec.menuItem.toLowerCase().trim()) || 0;
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-medium text-slate-900">{rec.menuItem}</td>
                      <td className="py-2 px-3 text-slate-600">{rec.category}</td>
                      <td className="py-2 px-3 text-slate-600">
                        {rec.ingredients.length > 0
                          ? rec.ingredients.map((i) => `${i.qtyPerServing} ${i.unit} ${i.displayLabel}`).join(' · ')
                          : rec.recipeText || 'No BOM detected'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          min={0}
                          value={qtySold}
                          onChange={(e) =>
                            updateSoldQty(rec.menuItem, rec.category, Number(e.target.value) || 0)
                          }
                          className="w-24 text-right rounded border border-slate-300 px-2 py-1 text-xs tabular-nums focus:border-red-700 focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Section 5: Master Three-Way Reconciliation & Wastage Table */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                5. Full SKU Three-Way Reconciliation &amp; Wastage Audit ({filteredRows.length} SKUs)
              </h2>
              <p className="text-xs text-slate-600">
                Formula: <strong>Opening + PO + RK/Fresh − Closing = Actual Used</strong> compared against <strong>Menu BOM × Sold = Theoretical Used</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={skuSearch}
                  onChange={(e) => setSkuSearch(e.target.value)}
                  placeholder="Search SKU or ingredient..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:border-red-700 focus:outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800"
              >
                <option value="all">All Statuses</option>
                <option value="high_wastage">High Wastage</option>
                <option value="negative_stock">Negative Stock</option>
                <option value="stockout_risk">Stockout Risk</option>
                <option value="unlogged_supply">Unlogged Supply</option>
              </select>
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
              Upload a Purchase Order, pull Fresh items from Owner&apos;s Report, or paste a Petpooja Closing Stock table to compute wastage rows.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2.5 pr-3">Raw Material</th>
                    <th className="py-2.5 px-2 text-right">Opening</th>
                    <th className="py-2.5 px-2 text-right">PO Bought</th>
                    <th className="py-2.5 px-2 text-right">RK / Fresh</th>
                    <th className="py-2.5 px-2 text-right">Closing</th>
                    <th className="py-2.5 px-2 text-right">Actual Used</th>
                    <th className="py-2.5 px-2 text-right">Theoretical</th>
                    <th className="py-2.5 px-2 text-right">Variance</th>
                    <th className="py-2.5 px-2 text-right">Wastage ₹</th>
                    <th className="py-2.5 pl-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => (
                    <tr key={row.canonicalKey} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-slate-900">{row.rawMaterial}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.category} · {row.baseUnit}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                        {formatNum(row.openingUnits)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                        {formatNum(row.purchasedPoUnits)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                        {formatNum(row.purchasedRkOrFreshUnits)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right tabular-nums font-medium ${
                          row.closingUnits < 0 ? 'text-red-700' : 'text-slate-900'
                        }`}
                      >
                        {row.hasClosingCount ? formatNum(row.closingUnits) : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums font-medium text-slate-900">
                        {formatNum(row.actualUsedUnits)}
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-700">
                        {formatNum(row.theoreticalUsedUnits)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right tabular-nums font-semibold ${
                          row.varianceUnits > 0
                            ? 'text-red-700'
                            : row.varianceUnits < 0
                              ? 'text-amber-700'
                              : 'text-slate-700'
                        }`}
                      >
                        {row.varianceUnits > 0 ? '+' : ''}
                        {formatNum(row.varianceUnits)}
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right tabular-nums font-semibold ${
                          row.wastageCostInr > 0 ? 'text-red-700' : 'text-slate-700'
                        }`}
                      >
                        {formatInr(row.wastageCostInr)}
                      </td>
                      <td className="py-2.5 pl-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-semibold ${
                            row.status === 'high_wastage' || row.status === 'negative_stock'
                              ? 'text-red-700'
                              : row.status === 'stockout_risk' || row.status === 'unlogged_supply'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {row.status === 'high_wastage'
                            ? 'High Wastage'
                            : row.status === 'negative_stock'
                              ? 'Negative Stock'
                              : row.status === 'stockout_risk'
                                ? 'Stockout Risk'
                                : row.status === 'unlogged_supply'
                                  ? 'Unlogged Supply'
                                  : 'Balanced'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100">
            <label className="block text-xs font-medium text-slate-700">
              Kitchen Audit Notes &amp; Root Cause Observations
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note broken/expired stocks, oil change dates, staff meal deductions, or RK emergency buys missing bills..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-red-700 focus:outline-none"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
