import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowUpRight,
  CheckCircle2,
  FileSpreadsheet,
  FolderOpen,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { FoodCostCatalog, FoodCostItem, SheetFile } from '../types/arivu';

interface FoodCostViewProps {
  catalogs: FoodCostCatalog[];
  sheetFiles: SheetFile[];
  busyConnector: string | null;
  connectorError: string | null;
  onUploadFoodCostExcel: (file: File) => Promise<void>;
  onListSheets: () => Promise<void>;
  onLoadFoodCostFromSheet: (
    spreadsheetId: string,
    sheetTitle?: string
  ) => Promise<{ sheets?: Array<{ sheetId: number; title: string; rowCount: number }>; activeSheetTitle?: string } | null>;
  onSyncFoodCostToSheet: (params: {
    mode: 'create' | 'update';
    spreadsheetId?: string;
    spreadsheetTitle?: string;
    sheetTitle?: string;
    items: FoodCostItem[];
  }) => Promise<{
    spreadsheetId?: string;
    spreadsheetTitle?: string;
    spreadsheetUrl?: string;
    sheetTitle?: string;
    rowsWritten?: number;
  } | null>;
  onAskArivuAboutFoodCost: (prompt: string) => void;
}

type SortField =
  | 'itemName'
  | 'sellingPrice'
  | 'foodCost'
  | 'foodCostPct'
  | 'dineInMargin'
  | 'aggNetMargin';

type FilterMode = 'all' | 'menu' | 'stock' | 'high_cost';

const formatInr = (val: number) => `₹${Math.round(val).toLocaleString('en-IN')}`;
const formatInrExact = (val: number) =>
  `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export const FoodCostView: React.FC<FoodCostViewProps> = ({
  catalogs,
  sheetFiles,
  busyConnector,
  connectorError,
  onUploadFoodCostExcel,
  onListSheets,
  onLoadFoodCostFromSheet,
  onSyncFoodCostToSheet,
  onAskArivuAboutFoodCost,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedCatalogIdx, setSelectedCatalogIdx] = useState(0);
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [sheetTabs, setSheetTabs] = useState<Array<{ sheetId: number; title: string }>>([]);
  const [selectedTabTitle, setSelectedTabTitle] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [sortField, setSortField] = useState<SortField>('foodCostPct');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Confirmation modal state for syncing/creating a Food Cost Google Sheet
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [syncMode, setSyncMode] = useState<'create' | 'update'>('create');
  const [newSheetTitle, setNewSheetTitle] = useState('Meat N Eat Tirupur — Food Cost Master');
  const [targetUpdateSheetId, setTargetUpdateSheetId] = useState('');
  const [targetUpdateTab, setTargetUpdateTab] = useState('Food Cost');
  const [syncResultBanner, setSyncResultBanner] = useState<{
    title: string;
    tab: string;
    url: string;
    rows: number;
  } | null>(null);

  useEffect(() => {
    setSelectedCatalogIdx(0);
  }, [catalogs.length]);

  useEffect(() => {
    if (!selectedSheetId && sheetFiles.length > 0) {
      setSelectedSheetId(sheetFiles[0].id);
      setTargetUpdateSheetId(sheetFiles[0].id);
    }
  }, [sheetFiles, selectedSheetId]);

  const activeCatalog = catalogs[selectedCatalogIdx] || null;

  const categories = useMemo(() => {
    if (!activeCatalog) return [];
    const set = new Set<string>();
    for (const it of activeCatalog.items) {
      if (it.category) set.add(it.category);
    }
    return Array.from(set).sort();
  }, [activeCatalog]);

  const metrics = useMemo(() => {
    const items = activeCatalog?.items || [];
    const menuItems = items.filter((i) => i.sellingPrice > 0);
    const stockItems = items.filter((i) => i.sellingPrice <= 0);
    const avgFcPct =
      menuItems.length > 0
        ? Math.round(
            (menuItems.reduce((s, i) => s + i.foodCostPct, 0) / menuItems.length) * 10
          ) / 10
        : activeCatalog?.avgFoodCostPct || 0;

    let highestItem: FoodCostItem | null = null;
    for (const it of menuItems) {
      if (!highestItem || it.foodCostPct > highestItem.foodCostPct) {
        highestItem = it;
      }
    }

    const lowMarginCount = menuItems.filter((it) => {
      const aggNet = it.sellingPrice * 0.72 - it.foodCost - it.packagingCost;
      return aggNet / it.sellingPrice < 0.25;
    }).length;

    return {
      menuCount: menuItems.length,
      stockCount: stockItems.length,
      avgFcPct,
      highestItem,
      lowMarginCount,
    };
  }, [activeCatalog]);

  const filteredItems = useMemo(() => {
    if (!activeCatalog) return [];
    const q = searchQuery.trim().toLowerCase();
    const rows = activeCatalog.items.filter((it) => {
      if (filterMode === 'menu' && it.sellingPrice <= 0) return false;
      if (filterMode === 'stock' && it.sellingPrice > 0) return false;
      if (filterMode === 'high_cost' && (it.sellingPrice <= 0 || it.foodCostPct < 38)) return false;
      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false;
      if (q) {
        const matchName = it.itemName.toLowerCase().includes(q);
        const matchCat = it.category.toLowerCase().includes(q);
        const matchRef = it.stockItemRef.toLowerCase().includes(q);
        if (!matchName && !matchCat && !matchRef) return false;
      }
      return true;
    });

    const sorted = [...rows].sort((a, b) => {
      const aggA = a.sellingPrice > 0 ? a.sellingPrice * 0.72 - a.foodCost - a.packagingCost : 0;
      const aggB = b.sellingPrice > 0 ? b.sellingPrice * 0.72 - b.foodCost - b.packagingCost : 0;
      let cmp = 0;
      if (sortField === 'itemName') {
        cmp = a.itemName.localeCompare(b.itemName);
      } else if (sortField === 'sellingPrice') {
        cmp = a.sellingPrice - b.sellingPrice;
      } else if (sortField === 'foodCost') {
        cmp = a.foodCost - b.foodCost;
      } else if (sortField === 'foodCostPct') {
        cmp = a.foodCostPct - b.foodCostPct;
      } else if (sortField === 'dineInMargin') {
        cmp = a.dineInMargin - b.dineInMargin;
      } else {
        cmp = aggA - aggB;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [activeCatalog, searchQuery, categoryFilter, filterMode, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'itemName' ? 'asc' : 'desc');
    }
  };

  const handleLoadSelectedSheet = async (tabOverride?: string) => {
    if (!selectedSheetId) return;
    const res = await onLoadFoodCostFromSheet(selectedSheetId, tabOverride);
    if (res?.sheets) {
      setSheetTabs(res.sheets);
    }
    if (res?.activeSheetTitle) {
      setSelectedTabTitle(res.activeSheetTitle);
    }
  };

  const handleOpenSyncModal = async () => {
    if (sheetFiles.length === 0) {
      void onListSheets();
    }
    setIsSyncModalOpen(true);
  };

  const handleConfirmSync = async () => {
    if (!activeCatalog || activeCatalog.items.length === 0) return;
    const res = await onSyncFoodCostToSheet({
      mode: syncMode,
      spreadsheetId: syncMode === 'update' ? targetUpdateSheetId : undefined,
      spreadsheetTitle: syncMode === 'create' ? newSheetTitle.trim() : undefined,
      sheetTitle: syncMode === 'update' ? targetUpdateTab.trim() || 'Food Cost' : 'Food Cost',
      items: activeCatalog.items,
    });
    if (res?.spreadsheetUrl) {
      setSyncResultBanner({
        title: res.spreadsheetTitle || newSheetTitle,
        tab: res.sheetTitle || 'Food Cost',
        url: res.spreadsheetUrl,
        rows: res.rowsWritten || activeCatalog.items.length,
      });
      setIsSyncModalOpen(false);
    }
  };

  const isBusyExcel = busyConnector === 'food_cost_excel';
  const isBusySheetRead = busyConnector === 'food_cost_sheet_read';
  const isBusySheetWrite = busyConnector === 'food_cost_sheet_write';
  const isBusySheetsList = busyConnector === 'sheets_list';

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 px-5 py-5 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onUploadFoodCostExcel(f);
          e.target.value = '';
        }}
      />

      {/* Workspace Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Menu Food Cost &amp; Stock Costing
            </h1>
            {catalogs.length > 1 && (
              <select
                aria-label="Select synced food cost catalog"
                value={selectedCatalogIdx}
                onChange={(e) => setSelectedCatalogIdx(Number(e.target.value))}
                className="text-xs border border-slate-300 rounded-md px-2.5 py-1 bg-white text-slate-800 max-w-[240px]"
              >
                {catalogs.map((cat, idx) => (
                  <option key={cat.id} value={idx}>
                    {cat.label} ({cat.itemCount} items)
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
            {activeCatalog ? (
              <>
                <span>{activeCatalog.label}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Source: {activeCatalog.sourceType === 'sheets' ? 'Google Sheets' : 'Excel / CSV'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{activeCatalog.itemCount} items</span>
              </>
            ) : (
              <span>
                Upload your Food Cost &amp; Stock Items Excel or load a Google Sheet to inspect item margins.
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isBusyExcel}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            {isBusyExcel ? 'Parsing Excel...' : 'Upload Food Cost Excel'}
          </button>

          {sheetFiles.length === 0 ? (
            <button
              type="button"
              disabled={isBusySheetsList}
              onClick={() => void onListSheets()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-emerald-700" />
              {isBusySheetsList ? 'Loading Drive...' : 'Connect Google Sheets'}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Choose Google Sheet to import food cost"
                value={selectedSheetId}
                onChange={(e) => {
                  setSelectedSheetId(e.target.value);
                  setSheetTabs([]);
                  setSelectedTabTitle('');
                }}
                className="text-xs border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-800 max-w-[180px]"
              >
                {sheetFiles.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {sheetTabs.length > 1 && (
                <select
                  aria-label="Choose Google Sheet tab"
                  value={selectedTabTitle}
                  onChange={(e) => {
                    const nextTab = e.target.value;
                    setSelectedTabTitle(nextTab);
                    void handleLoadSelectedSheet(nextTab);
                  }}
                  className="text-xs border border-slate-300 rounded-lg px-2 py-2 bg-white text-slate-800 max-w-[130px]"
                >
                  {sheetTabs.map((t) => (
                    <option key={t.sheetId} value={t.title}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                disabled={isBusySheetRead || !selectedSheetId}
                onClick={() => void handleLoadSelectedSheet(selectedTabTitle || undefined)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                {isBusySheetRead ? 'Reading...' : 'Import Sheet'}
              </button>
            </div>
          )}

          <button
            type="button"
            disabled={!activeCatalog || activeCatalog.items.length === 0 || isBusySheetWrite}
            onClick={() => void handleOpenSyncModal()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Sync to Google Sheets...
          </button>
        </div>
      </div>

      {connectorError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-xs text-red-800">
          {connectorError}
        </div>
      )}

      {syncResultBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Synced <strong>{syncResultBanner.rows} items</strong> to{' '}
              <strong>{syncResultBanner.title}</strong> ({syncResultBanner.tab}).
            </span>
          </div>
          <a
            href={syncResultBanner.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline whitespace-nowrap shrink-0"
          >
            Open Google Sheet
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {!activeCatalog ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto mt-6 space-y-4">
          <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-semibold text-slate-900">
              No Food Cost or Stock Items synced yet
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Upload your Meat N Eat menu food cost &amp; stock items Excel/CSV file, or import an
              existing Google Sheet from Drive. Once loaded, Arivu calculates Dine-In vs Swiggy/Zomato
              net margins and lets you maintain a live master Google Sheet.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-4 h-4" />
              Upload Food Cost Excel / CSV
            </button>
            <button
              type="button"
              onClick={() => void onListSheets()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-4 h-4 text-emerald-700" />
              Load Google Sheets
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 4-Column Summary Strip */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Catalog Items</div>
              <div className="font-mono text-lg font-semibold tabular-nums text-slate-900 mt-0.5">
                {activeCatalog.itemCount}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                {metrics.menuCount} menu · {metrics.stockCount} stock items
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Average Food Cost %</div>
              <div
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  metrics.avgFcPct > 38
                    ? 'text-red-700'
                    : metrics.avgFcPct > 33
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                }`}
              >
                {metrics.avgFcPct > 0 ? `${metrics.avgFcPct}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {metrics.avgFcPct > 38
                  ? 'Above 35% QSR target'
                  : metrics.avgFcPct > 33
                    ? 'Near upper 35% target'
                    : 'Within 28–35% QSR target'}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">Highest Food Cost Item</div>
              <div className="font-mono text-base font-semibold tabular-nums text-slate-900 mt-0.5 truncate">
                {metrics.highestItem
                  ? `${metrics.highestItem.foodCostPct}% · ${metrics.highestItem.itemName}`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                {metrics.highestItem
                  ? `Cost ${formatInrExact(metrics.highestItem.foodCost)} / Sell ${formatInrExact(metrics.highestItem.sellingPrice)}`
                  : 'No priced menu items'}
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500">
                Delivery Margin Alerts (&lt;25% net)
              </div>
              <div
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  metrics.lowMarginCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {metrics.lowMarginCount} items
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                After est. 28% Swiggy/Zomato deduction
              </div>
            </div>
          </div>

          {/* Search, Filter & Ask Arivu Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search menu or stock item..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-800"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', 'All'],
                    ['menu', 'Menu'],
                    ['stock', 'Stock'],
                    ['high_cost', 'High Cost >=38%'],
                  ] as Array<[FilterMode, string]>
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      filterMode === mode
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                onAskArivuAboutFoodCost(
                  `Analyze my synced Food Cost catalog (${activeCatalog.label}). Identify items with food cost above 38%, compare Dine-In margin vs Swiggy/Zomato net margin at 28% deduction, and recommend menu pricing or combo changes.`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask Arivu to Optimize Margins
            </button>
          </div>

          {/* High-Density Food Cost Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('itemName')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Item Name
                        <ArrowDownUp className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Category</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">
                      Unit / Stock Rate
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('sellingPrice')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Selling Price
                        <ArrowDownUp className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('foodCost')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Food Cost
                        <ArrowDownUp className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('foodCostPct')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Food Cost %
                        <ArrowDownUp className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('dineInMargin')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Dine-In Margin
                        <ArrowDownUp className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-4 font-medium text-right">
                      <button
                        type="button"
                        onClick={() => toggleSort('aggNetMargin')}
                        className="inline-flex items-center gap-1 hover:text-slate-900 whitespace-nowrap"
                      >
                        Est. Aggregator Net @28%
                        <ArrowDownUp className="w-3 h-3" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        No items match the current search or filter.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((it, idx) => {
                      const isMenu = it.sellingPrice > 0;
                      const aggNet = isMenu
                        ? Math.round((it.sellingPrice * 0.72 - it.foodCost - it.packagingCost) * 100) /
                          100
                        : 0;
                      const aggPct = isMenu ? (aggNet / it.sellingPrice) * 100 : 0;
                      const fcStatus =
                        !isMenu
                          ? { label: 'Stock', cls: 'text-slate-500' }
                          : it.foodCostPct >= 40
                            ? { label: 'High', cls: 'text-red-700 font-semibold' }
                            : it.foodCostPct >= 35
                              ? { label: 'Watch', cls: 'text-amber-700 font-medium' }
                              : { label: 'Target', cls: 'text-emerald-700 font-medium' };

                      return (
                        <tr key={`${it.itemName}-${idx}`} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{it.itemName}</div>
                            {it.stockItemRef && (
                              <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                                {it.stockItemRef}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{it.category}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {it.stockRate > 0
                              ? `${formatInrExact(it.stockRate)} / ${it.unit}`
                              : it.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {isMenu ? formatInrExact(it.sellingPrice) : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {formatInrExact(it.foodCost)}
                            {it.packagingCost > 0 && (
                              <span className="text-[10px] text-slate-400">
                                {' '}
                                (+{formatInr(it.packagingCost)} pkg)
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${fcStatus.cls}`}
                          >
                            {isMenu ? `${it.foodCostPct}% · ${fcStatus.label}` : fcStatus.label}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {isMenu ? formatInrExact(it.dineInMargin) : '—'}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                              !isMenu
                                ? 'text-slate-400'
                                : aggNet <= 0
                                  ? 'text-red-700 font-semibold'
                                  : aggPct < 25
                                    ? 'text-amber-700 font-medium'
                                    : 'text-slate-900'
                            }`}
                          >
                            {isMenu ? formatInrExact(aggNet) : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Confirmation Modal for Creating / Updating Food Cost Google Sheet */}
      {isSyncModalOpen && activeCatalog && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div>
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Confirm Food Cost Google Sheets Sync
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                Write {activeCatalog.items.length} menu and stock costing rows (with Dine-In &amp;
                Aggregator margins) to Google Sheets.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSyncMode('create')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  syncMode === 'create'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create New Google Sheet
              </button>
              <button
                type="button"
                onClick={() => setSyncMode('update')}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  syncMode === 'update'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Update Existing Sheet
              </button>
            </div>

            {syncMode === 'create' ? (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  New Spreadsheet Title
                </label>
                <input
                  type="text"
                  value={newSheetTitle}
                  onChange={(e) => setNewSheetTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                />
                <div className="text-[11px] text-slate-500">
                  Creates a new Google Sheet in your Drive with a <code>Food Cost</code> tab.
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Google Spreadsheet
                  </label>
                  <select
                    value={targetUpdateSheetId}
                    onChange={(e) => setTargetUpdateSheetId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    {sheetFiles.length === 0 ? (
                      <option value="">No spreadsheets loaded from Drive</option>
                    ) : (
                      sheetFiles.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tab Name (created if missing, replaced if present)
                  </label>
                  <input
                    type="text"
                    value={targetUpdateTab}
                    onChange={(e) => setTargetUpdateTab(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isBusySheetWrite}
                onClick={() => setIsSyncModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isBusySheetWrite ||
                  (syncMode === 'create' && !newSheetTitle.trim()) ||
                  (syncMode === 'update' && !targetUpdateSheetId)
                }
                onClick={() => void handleConfirmSync()}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {isBusySheetWrite ? 'Syncing to Google Sheets...' : 'Confirm & Sync Sheet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
