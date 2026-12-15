import React, { useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  Mail,
  MapPin,
  PackageCheck,
  RefreshCw,
  Upload,
  Webhook,
} from 'lucide-react';
import type {
  CommissionAudit,
  CompetitorPlace,
  PetpoojaOrder,
  PurchaseOrder,
  SalesBatch,
  SheetFile,
  SheetPreview,
} from '../types/arivu';

interface ConnectionsSidebarProps {
  salesBatches: SalesBatch[];
  commissionAudits: CommissionAudit[];
  competitorPlaces: CompetitorPlace[];
  petpoojaOrders: PetpoojaOrder[];
  purchaseOrders: PurchaseOrder[];
  webhookUrl: string;
  sheetFiles: SheetFile[];
  selectedSheet: SheetFile | null;
  activeSheetPreview: SheetPreview | null;
  busyConnector: string | null;
  connectorError: string | null;
  onUploadExcel: (file: File) => void;
  onUploadPurchaseOrder: (file: File) => void;
  onScanGmail: (customQuery: string) => void;
  onScanGmailPurchaseOrders: (customQuery: string) => void;
  onListSheets: () => void;
  onSelectSheet: (sheet: SheetFile, tabTitle?: string) => void;
  onSaveSheetSummary: () => void;
  onSyncPetpoojaToHistory: () => void;
  onConnectPetpoojaPartnerApi: (creds: {
    endpointUrl: string;
    appKey: string;
    appSecret: string;
    accessToken: string;
    restID: string;
    fromDate: string;
    toDate: string;
  }) => void;
  onScanTirupurMap: () => void;
  onOpenTirupurMap: () => void;
}

export const ConnectionsSidebar: React.FC<ConnectionsSidebarProps> = ({
  salesBatches,
  commissionAudits,
  competitorPlaces,
  petpoojaOrders,
  purchaseOrders,
  webhookUrl,
  sheetFiles,
  selectedSheet,
  activeSheetPreview,
  busyConnector,
  connectorError,
  onUploadExcel,
  onUploadPurchaseOrder,
  onScanGmail,
  onScanGmailPurchaseOrders,
  onListSheets,
  onSelectSheet,
  onSaveSheetSummary,
  onSyncPetpoojaToHistory,
  onConnectPetpoojaPartnerApi,
  onScanTirupurMap,
  onOpenTirupurMap,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const poFileInputRef = useRef<HTMLInputElement>(null);
  const [gmailQuery, setGmailQuery] = useState(
    '(swiggy OR zomato OR petpooja) (payout OR settlement OR commission OR sales OR report)'
  );
  const [poGmailQuery, setPoGmailQuery] = useState(
    '("purchase order" OR "PO" OR indent OR dispatch OR invoice) (meat OR franchise OR stock OR supply)'
  );
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showPetpoojaApiForm, setShowPetpoojaApiForm] = useState(false);
  const [ppForm, setPpForm] = useState({
    endpointUrl: '',
    appKey: '',
    appSecret: '',
    accessToken: '',
    restID: '',
    fromDate: '2026-06-23',
    toDate: new Date().toISOString().slice(0, 10),
  });

  const handleCopyWebhook = async () => {
    const fullUrl = webhookUrl.startsWith('http')
      ? webhookUrl
      : `${window.location.origin}${webhookUrl}`;
    await navigator.clipboard.writeText(fullUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const excelCount = salesBatches.filter((b) => b.sourceType === 'excel').length;
  const gmailSalesCount = salesBatches.filter((b) => b.sourceType === 'gmail').length;
  const sheetsCount = salesBatches.filter((b) => b.sourceType === 'sheets').length;

  return (
    <aside className="w-full lg:w-[320px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
      <div className="px-5 py-4 border-b border-slate-200">
        <h2 className="font-display text-sm font-semibold text-slate-900">
          Live Data Connections
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Connect your store sources first so Arivu answers from real numbers.
        </p>
      </div>

      {connectorError && (
        <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 break-words">
          {connectorError}
        </div>
      )}

      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        {/* 1. Petpooja POS Connector */}
        <section className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Webhook className="w-4 h-4 text-red-700 shrink-0" />
              <span className="font-display text-xs font-semibold text-slate-900">
                Petpooja POS
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-600">
              {petpoojaOrders.length} live bills
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Register this webhook URL in Petpooja Support / Integrations for real-time bill push,
            or enable daily email reports to Gmail.
          </p>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              readOnly
              value={
                webhookUrl.startsWith('http')
                  ? webhookUrl
                  : `${typeof window !== 'undefined' ? window.location.origin : ''}${webhookUrl}`
              }
              aria-label="Petpooja webhook URL"
              className="w-full text-[11px] font-mono bg-slate-50 border border-slate-200 rounded px-2 py-1.5 text-slate-700 truncate"
            />
            <button
              type="button"
              onClick={handleCopyWebhook}
              title="Copy Petpooja Webhook URL"
              className="p-1.5 border border-slate-200 rounded hover:bg-slate-50 text-slate-600 shrink-0"
            >
              {copiedWebhook ? <Check className="w-3.5 h-3.5 text-green-600" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>

          {petpoojaOrders.length > 0 && (
            <button
              type="button"
              onClick={onSyncPetpoojaToHistory}
              disabled={busyConnector === 'petpooja'}
              className="w-full py-1.5 px-3 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 disabled:opacity-50 whitespace-nowrap"
            >
              {busyConnector === 'petpooja'
                ? 'Saving Bills...'
                : `Commit ${petpoojaOrders.length} Live Bills to History`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPetpoojaApiForm((v) => !v)}
            className="w-full flex items-center justify-between text-[11px] font-medium text-slate-600 hover:text-slate-900 pt-1"
          >
            <span>Have Petpooja Partner API credentials?</span>
            {showPetpoojaApiForm ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          {showPetpoojaApiForm && (
            <div className="pt-2 space-y-2 border-t border-slate-100">
              <input
                type="url"
                placeholder="Reporting Endpoint URL"
                value={ppForm.endpointUrl}
                onChange={(e) => setPpForm({ ...ppForm, endpointUrl: e.target.value })}
                className="w-full text-xs border border-slate-200 rounded px-2 py-1.5"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  placeholder="restID"
                  value={ppForm.restID}
                  onChange={(e) => setPpForm({ ...ppForm, restID: e.target.value })}
                  className="text-xs border border-slate-200 rounded px-2 py-1.5"
                />
                <input
                  type="text"
                  placeholder="app-key"
                  value={ppForm.appKey}
                  onChange={(e) => setPpForm({ ...ppForm, appKey: e.target.value })}
                  className="text-xs border border-slate-200 rounded px-2 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="password"
                  placeholder="app-secret"
                  value={ppForm.appSecret}
                  onChange={(e) => setPpForm({ ...ppForm, appSecret: e.target.value })}
                  className="text-xs border border-slate-200 rounded px-2 py-1.5"
                />
                <input
                  type="password"
                  placeholder="access-token"
                  value={ppForm.accessToken}
                  onChange={(e) => setPpForm({ ...ppForm, accessToken: e.target.value })}
                  className="text-xs border border-slate-200 rounded px-2 py-1.5"
                />
              </div>
              <button
                type="button"
                onClick={() => onConnectPetpoojaPartnerApi(ppForm)}
                disabled={busyConnector === 'petpooja_api'}
                className="w-full py-1.5 px-3 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 disabled:opacity-50"
              >
                {busyConnector === 'petpooja_api' ? 'Connecting...' : 'Pull from Petpooja API'}
              </button>
            </div>
          )}
        </section>

        {/* 2. 6-Month Excel / CSV Upload */}
        <section className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-red-700 shrink-0" />
              <span className="font-display text-xs font-semibold text-slate-900">
                6-Month Sales Excel
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-600">
              {excelCount} files
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Upload `.xlsx`, `.xls`, or `.csv` exports from Petpooja, Swiggy, or Zomato.
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadExcel(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busyConnector === 'excel'}
            className="w-full py-2 px-3 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/70 disabled:opacity-50 whitespace-nowrap"
          >
            {busyConnector === 'excel' ? 'Parsing Workbook...' : 'Upload Excel / CSV File'}
          </button>
        </section>

        {/* 2b. Weekly Franchise Purchase Orders */}
        <section className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-red-700 shrink-0" />
              <span className="font-display text-xs font-semibold text-slate-900">
                Franchise Purchase Orders
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-600">
              {purchaseOrders.length} POs
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Upload weekly franchise POs (Excel, CSV, PDF, or photo) or pull them from Gmail.
          </p>
          <input
            ref={poFileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadPurchaseOrder(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => poFileInputRef.current?.click()}
            disabled={busyConnector === 'po_upload'}
            className="w-full py-2 px-3 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800 disabled:opacity-50 whitespace-nowrap"
          >
            {busyConnector === 'po_upload' ? 'Extracting Purchase Order...' : 'Upload Weekly PO File'}
          </button>

          <input
            type="text"
            value={poGmailQuery}
            onChange={(e) => setPoGmailQuery(e.target.value)}
            aria-label="Gmail Purchase Order search query"
            className="w-full text-[11px] bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700"
          />
          <button
            type="button"
            onClick={() => onScanGmailPurchaseOrders(poGmailQuery)}
            disabled={busyConnector === 'po_gmail'}
            className="w-full py-1.5 px-3 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/70 disabled:opacity-50 whitespace-nowrap"
          >
            {busyConnector === 'po_gmail' ? 'Scanning PO Emails...' : 'Pull POs from Gmail'}
          </button>

          {purchaseOrders.length > 0 && (
            <div className="text-[11px] text-slate-600 font-mono tabular-nums pt-0.5 truncate">
              Latest: {purchaseOrders[0].poNumber} · ₹
              {Math.round(purchaseOrders[0].totalAmount).toLocaleString('en-IN')}
            </div>
          )}
        </section>

        {/* 3. Gmail Reports */}
        <section className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-red-700 shrink-0" />
              <span className="font-display text-xs font-semibold text-slate-900">
                Gmail Statements
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-600">
              {commissionAudits.length + gmailSalesCount} synced
            </span>
          </div>
          <input
            type="text"
            value={gmailQuery}
            onChange={(e) => setGmailQuery(e.target.value)}
            aria-label="Gmail search query"
            className="w-full text-[11px] bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 text-slate-700"
          />
          <button
            type="button"
            onClick={() => onScanGmail(gmailQuery)}
            disabled={busyConnector === 'gmail'}
            className="w-full py-2 px-3 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            {busyConnector === 'gmail' ? 'Scanning Gmail...' : 'Scan Swiggy, Zomato & Petpooja'}
          </button>
        </section>

        {/* 4. Google Sheets */}
        <section className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-red-700 shrink-0" />
              <span className="font-display text-xs font-semibold text-slate-900">
                Google Sheets
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-600">
              {sheetsCount} synced
            </span>
          </div>

          <button
            type="button"
            onClick={onListSheets}
            disabled={busyConnector === 'sheets_list'}
            className="w-full py-1.5 px-3 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/70 disabled:opacity-50 whitespace-nowrap"
          >
            {busyConnector === 'sheets_list' ? 'Loading Drive Sheets...' : 'Browse My Google Sheets'}
          </button>

          {sheetFiles.length > 0 && (
            <select
              aria-label="Select a Google Spreadsheet"
              value={selectedSheet?.id || ''}
              onChange={(e) => {
                const found = sheetFiles.find((f) => f.id === e.target.value);
                if (found) onSelectSheet(found);
              }}
              className="w-full text-xs border border-slate-200 rounded px-2 py-1.5 bg-white text-slate-800"
            >
              <option value="">Choose a spreadsheet ({sheetFiles.length})...</option>
              {sheetFiles.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}

          {activeSheetPreview && (
            <div className="space-y-2 pt-1">
              <select
                aria-label="Select sheet tab"
                value={activeSheetPreview.activeSheetTitle}
                onChange={(e) => {
                  if (selectedSheet) onSelectSheet(selectedSheet, e.target.value);
                }}
                className="w-full text-xs border border-slate-200 rounded px-2 py-1.5 bg-slate-50 text-slate-800"
              >
                {activeSheetPreview.sheets.map((tab) => (
                  <option key={tab.sheetId} value={tab.title}>
                    Tab: {tab.title}
                  </option>
                ))}
              </select>

              <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                {activeSheetPreview.rows.length} rows · {activeSheetPreview.headers.length} columns
              </div>

              {activeSheetPreview.detectedSummary && (
                <button
                  type="button"
                  onClick={onSaveSheetSummary}
                  disabled={busyConnector === 'sheets_save'}
                  className="w-full py-1.5 px-3 text-xs font-medium bg-red-700 text-white rounded-md hover:bg-red-800 disabled:opacity-50"
                >
                  {busyConnector === 'sheets_save' ? 'Saving...' : 'Sync Sheet Metrics to Arivu'}
                </button>
              )}
            </div>
          )}
        </section>

        {/* 5. Tirupur Maps Intelligence */}
        <section className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-red-700 shrink-0" />
              <span className="font-display text-xs font-semibold text-slate-900">
                Tirupur Maps Radar
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-slate-600">
              {competitorPlaces.length} places
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Scan live Google Maps for Tirupur Meat N Eat branches, KFCs, and nearby QSRs.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onScanTirupurMap}
              disabled={busyConnector === 'maps'}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 ${busyConnector === 'maps' ? 'animate-spin' : ''}`} />
              {busyConnector === 'maps' ? 'Scanning...' : 'Scan Places'}
            </button>
            <button
              type="button"
              onClick={onOpenTirupurMap}
              className="py-1.5 px-2.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200/70 whitespace-nowrap"
            >
              View Map
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
};
