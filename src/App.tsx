import React, { useCallback, useEffect, useRef, useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  LogOut,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import {
  clearCachedToken,
  deleteMarketingCampaign,
  deleteStockBalanceSnapshot,
  ensureOutletProfile,
  getAccessToken,
  googleSignIn,
  initAuth,
  loadOutletWorkspaceData,
  logout,
  saveAgentMessage,
  saveCommissionAudits,
  saveFoodCostCatalog,
  saveIndentPlan,
  saveMarketingCampaign,
  saveMonthlyReport,
  savePurchaseOrders,
  saveSalesBatch,
  saveStockBalanceSnapshot,
  saveStockReconciliation,
} from './lib/firebase';
import { SignedOutConnect } from './components/SignedOutConnect';
import { ConnectionsSidebar } from './components/ConnectionsSidebar';
import { ArivuAgentWorkspace } from './components/ArivuAgentWorkspace';
import { FoodCostView } from './components/FoodCostView';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { MarketingDashboardView } from './components/MarketingDashboardView';
import { StockWastageView } from './components/StockWastageView';
import { TirupurMapModal } from './components/TirupurMapModal';
import { ConfirmSheetWriteModal } from './components/ConfirmSheetWriteModal';
import type {
  AgentMessage,
  CommissionAudit,
  CompetitorPlace,
  FoodCostCatalog,
  FoodCostItem,
  IndentPlan,
  MarketingCampaign,
  MonthlyReport,
  OutletProfile,
  PetpoojaOrder,
  PurchaseOrder,
  SalesBatch,
  SheetFile,
  SheetPreview,
  StockBalanceSnapshot,
  StockReconciliationReport,
} from './types/arivu';

const TIRUPUR_CENTER = { lat: 11.1085, lng: 77.3411 };
const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function classifyPlaceBrand(name: string): CompetitorPlace['brandGroup'] {
  const lower = name.toLowerCase();
  if (lower.includes('meat n eat') || lower.includes('meat and eat')) {
    return 'meat_n_eat';
  }
  if (lower.includes('kfc') || lower.includes('kentucky')) {
    return 'kfc';
  }
  return 'local_qsr';
}

function isQuotaErrorText(text: string): boolean {
  const u = text.toUpperCase();
  return (
    u.includes('RESOURCE_EXHAUSTED') ||
    u.includes('OVER_QUERY_LIMIT') ||
    u.includes('QUOTA') ||
    u.includes('429')
  );
}

interface WorkspaceShellProps {
  user: User;
  onSessionExpired: (message: string) => void;
  onSignOut: () => void;
}

const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  user,
  onSessionExpired,
  onSignOut,
}) => {
  const placesLib = useMapsLibrary('places');

  const [outlet, setOutlet] = useState<OutletProfile | null>(null);
  const [salesBatches, setSalesBatches] = useState<SalesBatch[]>([]);
  const [commissionAudits, setCommissionAudits] = useState<CommissionAudit[]>([]);
  const [indentPlans, setIndentPlans] = useState<IndentPlan[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [foodCostCatalogs, setFoodCostCatalogs] = useState<FoodCostCatalog[]>([]);
  const [monthlyReports, setMonthlyReports] = useState<MonthlyReport[]>([]);
  const [marketingCampaigns, setMarketingCampaigns] = useState<MarketingCampaign[]>([]);
  const [stockSnapshots, setStockSnapshots] = useState<StockBalanceSnapshot[]>([]);
  const [stockReconciliations, setStockReconciliations] = useState<StockReconciliationReport[]>([]);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [petpoojaOrders, setPetpoojaOrders] = useState<PetpoojaOrder[]>([]);
  const [webhookUrl, setWebhookUrl] = useState<string>('/api/webhooks/petpooja');
  const [competitorPlaces, setCompetitorPlaces] = useState<CompetitorPlace[]>([]);

  const [sheetFiles, setSheetFiles] = useState<SheetFile[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<SheetFile | null>(null);
  const [activeSheetPreview, setActiveSheetPreview] = useState<SheetPreview | null>(null);

  const [activeTab, setActiveTab] = useState<'agent' | 'food_cost' | 'owner_report' | 'stock_wastage' | 'marketing'>('agent');
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [busyConnector, setBusyConnector] = useState<string | null>(null);
  const [connectorError, setConnectorError] = useState<string | null>(null);
  const [mapsScanError, setMapsScanError] = useState<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);

  const [showSidebar, setShowSidebar] = useState(true);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [pendingDraftIndent, setPendingDraftIndent] =
    useState<NonNullable<AgentMessage['draftIndent']> | null>(null);
  const [isWritingSheet, setIsWritingSheet] = useState(false);

  const loadedUidRef = useRef<string | null>(null);

  const refreshPetpoojaBuffer = useCallback(async () => {
    try {
      const resp = await fetch('/api/webhooks/petpooja/orders');
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.webhookUrl) setWebhookUrl(String(data.webhookUrl));
      if (Array.isArray(data.orders)) setPetpoojaOrders(data.orders);
    } catch {
      // Non-fatal if webhook buffer is empty or unreachable
    }
  }, []);

  useEffect(() => {
    if (loadedUidRef.current === user.uid) return;
    loadedUidRef.current = user.uid;

    let cancelled = false;
    (async () => {
      setIsLoadingData(true);
      setConnectorError(null);
      try {
        const profile = await ensureOutletProfile(user);
        const workspace = await loadOutletWorkspaceData(profile.id, user.uid);
        if (cancelled) return;
        setOutlet(profile);
        setSalesBatches(workspace.salesBatches);
        setCommissionAudits(workspace.commissionAudits);
        setIndentPlans(workspace.indentPlans);
        setPurchaseOrders(workspace.purchaseOrders || []);
        setFoodCostCatalogs(workspace.foodCostCatalogs || []);
        setMonthlyReports(workspace.monthlyReports || []);
        setMarketingCampaigns(workspace.marketingCampaigns || []);
        setStockSnapshots(workspace.stockSnapshots || []);
        setStockReconciliations(workspace.stockReconciliations || []);
        setMessages(workspace.agentMessages);
        await refreshPetpoojaBuffer();
      } catch (err: unknown) {
        if (!cancelled) {
          setConnectorError(err instanceof Error ? err.message : 'Failed to load workspace data.');
        }
      } finally {
        if (!cancelled) setIsLoadingData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, refreshPetpoojaBuffer]);

  const requireWorkspaceToken = (): string | null => {
    const token = getAccessToken();
    if (!token) {
      onSessionExpired('Your Google Workspace token cleared on refresh. Sign in again to reconnect Gmail & Sheets.');
      return null;
    }
    return token;
  };

  const handleUploadExcel = async (file: File) => {
    if (!outlet) return;
    setBusyConnector('excel');
    setConnectorError(null);
    try {
      const base64Data = await fileToBase64(file);
      const resp = await fetch('/api/ingest/excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to parse workbook.');
      }
      const batchObj = json.batch || json;
      const savedBatch = await saveSalesBatch(outlet.id, user.uid, {
        sourceType: 'excel',
        label: String(batchObj.label || file.name),
        periodStart: String(batchObj.periodStart || ''),
        periodEnd: String(batchObj.periodEnd || ''),
        totalGross: Number(batchObj.totalGross || 0),
        totalNet: Number(batchObj.totalNet || 0),
        dineInSales: Number(batchObj.dineInSales || 0),
        swiggySales: Number(batchObj.swiggySales || 0),
        zomatoSales: Number(batchObj.zomatoSales || 0),
        takeawaySales: Number(batchObj.takeawaySales || 0),
        rowCount: Number(batchObj.rowCount || 0),
        topItems: Array.isArray(batchObj.topItems) ? batchObj.topItems : [],
      });
      setSalesBatches((prev) => [savedBatch, ...prev]);

      const auditsList = Array.isArray(json.detectedAudits)
        ? json.detectedAudits
        : Array.isArray(json.detectedCommissions)
          ? json.detectedCommissions
          : [];
      if (auditsList.length > 0) {
        const savedAudits = await saveCommissionAudits(outlet.id, user.uid, auditsList);
        setCommissionAudits((prev) => [...savedAudits, ...prev]);
      }
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Excel import failed.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleUploadPurchaseOrder = async (file: File) => {
    if (!outlet) return;
    setBusyConnector('po_upload');
    setConnectorError(null);
    try {
      const base64Data = await fileToBase64(file);
      const resp = await fetch('/api/ingest/purchase-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || '',
          base64Data,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to parse Franchise Purchase Order.');
      }
      if (!json.purchaseOrder) {
        throw new Error('No Purchase Order items found in uploaded file.');
      }

      const savedList = await savePurchaseOrders(outlet.id, user.uid, [json.purchaseOrder]);
      if (savedList.length > 0) {
        const po = savedList[0];
        setPurchaseOrders((prev) => [...savedList, ...prev]);
        const note = await saveAgentMessage(outlet.id, user.uid, {
          role: 'assistant',
          content: `Synced weekly Franchise Purchase Order **${po.poNumber}** from \`${po.sourceLabel}\` (${po.itemCount} items · Total **₹${Math.round(po.totalAmount).toLocaleString('en-IN')}** · Order date: ${po.orderDate || 'N/A'}). Ask me to analyze PO spend, check item unit costs, or compare against your sales and Saturday indent.`,
          toolsUsed: ['purchase_order_upload'],
        });
        setMessages((prev) => [...prev, note]);
      }
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Purchase Order upload failed.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleUploadFoodCostExcel = async (file: File) => {
    if (!outlet) return;
    setBusyConnector('food_cost_excel');
    setConnectorError(null);
    try {
      const base64Data = await fileToBase64(file);
      const resp = await fetch('/api/ingest/food-cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to parse Food Cost Excel.');
      }
      if (!json.catalog) {
        throw new Error('No Food Cost or Stock rows detected in file.');
      }
      const saved = await saveFoodCostCatalog(outlet.id, user.uid, json.catalog);
      setFoodCostCatalogs((prev) => [saved, ...prev]);
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Food Cost Excel upload failed.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleLoadFoodCostFromSheet = async (spreadsheetId: string, sheetTitle?: string) => {
    if (!outlet) return null;
    const token = requireWorkspaceToken();
    if (!token) return null;

    setBusyConnector('food_cost_sheet_read');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/workspace/sheets/read-food-cost', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ spreadsheetId, sheetTitle }),
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return null;
      }
      if (!resp.ok) {
        if (json.sheets) {
          setConnectorError(json.error || 'No Food Cost rows found in selected tab.');
          return {
            sheets: json.sheets,
            activeSheetTitle: json.activeSheetTitle,
          };
        }
        throw new Error(json.error || 'Failed to read Food Cost from Google Sheet.');
      }
      if (json.catalog) {
        const saved = await saveFoodCostCatalog(outlet.id, user.uid, json.catalog);
        setFoodCostCatalogs((prev) => [saved, ...prev]);
      }
      return {
        sheets: json.sheets,
        activeSheetTitle: json.activeSheetTitle,
      };
    } catch (err: unknown) {
      setConnectorError(
        err instanceof Error ? err.message : 'Failed to load Food Cost Google Sheet.'
      );
      return null;
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSyncFoodCostToSheet = async (params: {
    mode: 'create' | 'update';
    spreadsheetId?: string;
    spreadsheetTitle?: string;
    sheetTitle?: string;
    items: FoodCostItem[];
  }) => {
    const token = requireWorkspaceToken();
    if (!token) return null;

    setBusyConnector('food_cost_sheet_write');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/workspace/sheets/write-food-cost', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(params),
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return null;
      }
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to sync Food Cost to Google Sheets.');
      }
      void handleListSheets();
      return json as {
        spreadsheetId?: string;
        spreadsheetTitle?: string;
        spreadsheetUrl?: string;
        sheetTitle?: string;
        rowsWritten?: number;
      };
    } catch (err: unknown) {
      setConnectorError(
        err instanceof Error ? err.message : 'Failed to write Food Cost to Google Sheets.'
      );
      return null;
    } finally {
      setBusyConnector(null);
    }
  };

  const handleScanGmailPurchaseOrders = async (customQuery: string) => {
    if (!outlet) return;
    const token = requireWorkspaceToken();
    if (!token) return;

    setBusyConnector('po_gmail');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/workspace/gmail-po-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: customQuery }),
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        throw new Error(json.error || 'Gmail Purchase Order scan failed.');
      }

      const found: Array<Omit<PurchaseOrder, 'id' | 'ownerUid'>> = Array.isArray(json.purchaseOrders)
        ? json.purchaseOrders
        : [];
      if (found.length > 0) {
        const saved = await savePurchaseOrders(outlet.id, user.uid, found);
        setPurchaseOrders((prev) => [...saved, ...prev]);
        const totalAmt = saved.reduce((s, p) => s + p.totalAmount, 0);
        const note = await saveAgentMessage(outlet.id, user.uid, {
          role: 'assistant',
          content: `Pulled **${saved.length} Franchise Purchase Order(s)** from Gmail (${json.emailsScanned || 0} emails, ${json.attachmentsParsed || 0} attachments checked · Total **₹${Math.round(totalAmt).toLocaleString('en-IN')}**).`,
          toolsUsed: ['gmail_po_scan'],
        });
        setMessages((prev) => [...prev, note]);
      } else {
        setConnectorError(
          `Scanned ${json.emailsScanned || 0} Gmail messages and ${json.attachmentsParsed || 0} attachments, but found no Purchase Order line items.`
        );
      }
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Failed to scan Gmail for POs.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleScanGmail = async (customQuery: string) => {
    if (!outlet) return;
    const token = requireWorkspaceToken();
    if (!token) return;

    setBusyConnector('gmail');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/workspace/gmail-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query: customQuery }),
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        throw new Error(json.error || 'Gmail scan failed.');
      }

      if (Array.isArray(json.audits) && json.audits.length > 0) {
        const savedAudits = await saveCommissionAudits(outlet.id, user.uid, json.audits);
        setCommissionAudits((prev) => [...savedAudits, ...prev]);
      }
      if (Array.isArray(json.petpoojaBatches) && json.petpoojaBatches.length > 0) {
        const newlySaved: SalesBatch[] = [];
        for (const b of json.petpoojaBatches.slice(0, 10)) {
          const saved = await saveSalesBatch(outlet.id, user.uid, b);
          newlySaved.push(saved);
        }
        setSalesBatches((prev) => [...newlySaved, ...prev]);
      }

      if (
        (!json.audits || json.audits.length === 0) &&
        (!json.petpoojaBatches || json.petpoojaBatches.length === 0)
      ) {
        setConnectorError(
          `Scanned ${json.emailsScanned || 0} matching Gmail messages, but found no numeric Swiggy/Zomato settlement or Petpooja POS figures.`
        );
      }
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Failed to scan Gmail.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleListSheets = async () => {
    const token = requireWorkspaceToken();
    if (!token) return;

    setBusyConnector('sheets_list');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/workspace/sheets/list', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to list Google Sheets.');
      }
      const files: SheetFile[] = Array.isArray(json.files) ? json.files : [];
      setSheetFiles(files);
      if (files.length === 0) {
        setConnectorError('No Google Spreadsheets found in your Drive.');
      }
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Failed to list Google Sheets.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSelectSheet = async (sheet: SheetFile, tabTitle?: string) => {
    const token = requireWorkspaceToken();
    if (!token) return;

    setSelectedSheet(sheet);
    setBusyConnector('sheets_read');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/workspace/sheets/read', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ spreadsheetId: sheet.id, sheetTitle: tabTitle }),
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to read Google Sheet.');
      }
      setActiveSheetPreview(json as SheetPreview);
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Failed to read selected tab.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSaveSheetSummary = async () => {
    if (!outlet || !activeSheetPreview?.detectedSummary) return;
    setBusyConnector('sheets_save');
    setConnectorError(null);
    try {
      const saved = await saveSalesBatch(outlet.id, user.uid, activeSheetPreview.detectedSummary);
      setSalesBatches((prev) => [saved, ...prev]);
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Failed to sync sheet summary.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSyncPetpoojaToHistory = async () => {
    if (!outlet || petpoojaOrders.length === 0) return;
    setBusyConnector('petpooja');
    setConnectorError(null);
    try {
      let totalGross = 0;
      let totalNet = 0;
      let dineInSales = 0;
      let swiggySales = 0;
      let zomatoSales = 0;
      let takeawaySales = 0;

      const itemTotals: Record<string, { name: string; qty: number; revenue: number; channel: string }> = {};

      for (const o of petpoojaOrders) {
        totalGross += o.grossTotal || 0;
        totalNet += o.netTotal || 0;
        if (o.channel === 'swiggy') swiggySales += o.grossTotal;
        else if (o.channel === 'zomato') zomatoSales += o.grossTotal;
        else if (o.channel === 'takeaway') takeawaySales += o.grossTotal;
        else dineInSales += o.grossTotal;

        for (const it of o.items || []) {
          const k = it.name.toLowerCase();
          if (!itemTotals[k]) {
            itemTotals[k] = { name: it.name, qty: 0, revenue: 0, channel: o.channel };
          }
          itemTotals[k].qty += it.qty;
          itemTotals[k].revenue += it.qty * it.price;
        }
      }

      const dates = petpoojaOrders.map((o) => o.createdOn.slice(0, 10)).filter(Boolean).sort();
      const saved = await saveSalesBatch(outlet.id, user.uid, {
        sourceType: 'petpooja',
        label: `Petpooja Live Bills (${petpoojaOrders.length} orders)`,
        periodStart: dates[0] || new Date().toISOString().slice(0, 10),
        periodEnd: dates[dates.length - 1] || new Date().toISOString().slice(0, 10),
        totalGross: Math.round(totalGross * 100) / 100,
        totalNet: Math.round(totalNet * 100) / 100,
        dineInSales: Math.round(dineInSales * 100) / 100,
        swiggySales: Math.round(swiggySales * 100) / 100,
        zomatoSales: Math.round(zomatoSales * 100) / 100,
        takeawaySales: Math.round(takeawaySales * 100) / 100,
        rowCount: petpoojaOrders.length,
        topItems: Object.values(itemTotals)
          .sort((a, b) => b.revenue - a.revenue)
          .slice(0, 30)
          .map((t) => ({
            name: t.name,
            category: 'Petpooja Live',
            qty: t.qty,
            revenue: Math.round(t.revenue * 100) / 100,
            channel: t.channel,
          })),
      });

      await fetch('/api/webhooks/petpooja/orders', { method: 'DELETE' });
      setSalesBatches((prev) => [saved, ...prev]);
      setPetpoojaOrders([]);
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Failed to commit Petpooja bills.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleConnectPetpoojaPartnerApi = async (creds: {
    endpointUrl: string;
    appKey: string;
    appSecret: string;
    accessToken: string;
    restID: string;
    fromDate: string;
    toDate: string;
  }) => {
    setBusyConnector('petpooja_api');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/petpooja/partner-pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(creds),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Petpooja Partner API connection failed.');
      }

      if (outlet) {
        const summaryNote = await saveAgentMessage(outlet.id, user.uid, {
          role: 'assistant',
          content: `Connected to Petpooja Partner Reporting API for \`restID: ${creds.restID}\` (${creds.fromDate} to ${creds.toDate}). Received payload keys: \`${
            json.data && typeof json.data === 'object' ? Object.keys(json.data).join(', ') : 'text'
          }\`.`,
          toolsUsed: ['petpooja_partner_pull'],
        });
        setMessages((prev) => [...prev, summaryNote]);
      }
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Petpooja Partner API call failed.');
    } finally {
      setBusyConnector(null);
    }
  };

  const handleScanTirupurMap = async () => {
    if (!placesLib) {
      setMapsScanError('Google Maps Places library is still initializing. Please try again in a moment.');
      return;
    }

    setBusyConnector('maps');
    setMapsScanError(null);
    setConnectorError(null);

    try {
      const queries = [
        'Meat and Eat Tirupur',
        'KFC Tirupur',
        'Fried chicken fast food Tirupur',
      ];

      const collected: Record<string, CompetitorPlace> = {};

      for (const q of queries) {
        const { places } = await placesLib.Place.searchByText({
          textQuery: q,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'googleMapsURI',
          ],
          locationBias: {
            center: TIRUPUR_CENTER,
            radius: 10000,
          },
          maxResultCount: 15,
          language: 'en',
          region: 'IN',
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        });

        for (const p of places) {
          const lat = p.location?.lat();
          const lng = p.location?.lng();
          if (!p.id || lat === undefined || lng === undefined) continue;
          const name = p.displayName || 'Tirupur Outlet';
          collected[p.id] = {
            id: p.id,
            name,
            brandGroup: classifyPlaceBrand(name),
            formattedAddress: p.formattedAddress || 'Tirupur, Tamil Nadu',
            lat,
            lng,
            rating: p.rating ?? undefined,
            userRatingCount: p.userRatingCount ?? undefined,
            googleMapsUri: p.googleMapsURI ?? undefined,
          };
        }
      }

      const list = Object.values(collected);
      setCompetitorPlaces(list);
      if (list.length === 0) {
        setMapsScanError('No Tirupur places returned for the current query.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isQuotaErrorText(msg)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setMapsScanError(`Tirupur Google Maps scan failed: ${msg}`);
      setConnectorError(`Maps scan failed: ${msg}`);
    } finally {
      setBusyConnector(null);
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!outlet) return;
    setIsThinking(true);
    setConnectorError(null);

    const optimisticUserMsg: AgentMessage = {
      id: `local_u_${Date.now()}`,
      ownerUid: user.uid,
      role: 'user',
      content: text,
      toolsUsed: [],
      createdAtMs: Date.now(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const savedUser = await saveAgentMessage(outlet.id, user.uid, {
        role: 'user',
        content: text,
        toolsUsed: [],
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticUserMsg.id ? savedUser : m))
      );

      const historyPayload = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const resp = await fetch('/api/arivu/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: historyPayload,
          context: {
            outlet,
            salesBatches,
            commissionAudits,
            indentPlans,
            purchaseOrders,
            foodCostCatalogs,
            monthlyReports,
            marketingCampaigns,
            stockSnapshots,
            stockReconciliations,
            competitorPlaces,
            petpoojaLiveOrders: petpoojaOrders,
            activeSheet: activeSheetPreview,
          },
        }),
      });

      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Arivu could not complete your request.');
      }

      const savedAssistant = await saveAgentMessage(outlet.id, user.uid, {
        role: 'assistant',
        content: String(json.reply || ''),
        toolsUsed: Array.isArray(json.toolsUsed) ? json.toolsUsed : [],
      });

      const enrichedAssistant: AgentMessage = {
        ...savedAssistant,
        groundingSources: Array.isArray(json.groundingSources) ? json.groundingSources : [],
        draftIndent: json.draftIndent || null,
      };

      setMessages((prev) => [...prev, enrichedAssistant]);
    } catch (err: unknown) {
      const errText = err instanceof Error ? err.message : 'Agent request failed.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          ownerUid: user.uid,
          role: 'assistant',
          content: `Could not complete that request: ${errText}`,
          toolsUsed: [],
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleRequestWriteIndent = async (
    draft: NonNullable<AgentMessage['draftIndent']>
  ) => {
    setPendingDraftIndent(draft);
    if (!selectedSheet && sheetFiles.length === 0) {
      await handleListSheets();
    }
  };

  const handleConfirmWriteIndent = async () => {
    if (!outlet || !pendingDraftIndent || !selectedSheet) return;
    const token = requireWorkspaceToken();
    if (!token) return;

    setIsWritingSheet(true);
    setConnectorError(null);
    try {
      const targetTab = activeSheetPreview?.activeSheetTitle || '';
      const resp = await fetch('/api/workspace/sheets/write-indent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          spreadsheetId: selectedSheet.id,
          sheetTitle: targetTab,
          orderDate: pendingDraftIndent.orderDate,
          deliveryDate: pendingDraftIndent.deliveryDate,
          itemLines: pendingDraftIndent.itemLines,
        }),
      });
      const json = await resp.json();
      if (resp.status === 401) {
        clearCachedToken();
        setPendingDraftIndent(null);
        onSessionExpired('Google Workspace session expired. Please sign in again.');
        return;
      }
      if (!resp.ok) {
        throw new Error(json.error || 'Failed to write Saturday indent to Google Sheets.');
      }

      const savedPlan = await saveIndentPlan(outlet.id, user.uid, {
        orderDate: pendingDraftIndent.orderDate,
        deliveryDate: pendingDraftIndent.deliveryDate,
        status: 'confirmed',
        totalEstimatedCost: pendingDraftIndent.totalEstimatedCost,
        spreadsheetId: selectedSheet.id,
        notes: `Written to ${selectedSheet.name} (${json.sheetTitle || targetTab})`,
        itemLines: pendingDraftIndent.itemLines,
      });

      setIndentPlans((prev) => [savedPlan, ...prev]);

      const confirmMsg = await saveAgentMessage(outlet.id, user.uid, {
        role: 'assistant',
        content: `Confirmed and appended **${pendingDraftIndent.itemLines.length} Saturday indent rows** (₹${pendingDraftIndent.totalEstimatedCost.toLocaleString('en-IN')}) into **${selectedSheet.name}** (${json.sheetTitle || 'active tab'}).`,
        toolsUsed: ['sheets_write_indent'],
      });
      setMessages((prev) => [...prev, confirmMsg]);
      setPendingDraftIndent(null);
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Sheet write failed.');
    } finally {
      setIsWritingSheet(false);
    }
  };

  const handleAskArivuAboutFoodCost = (prompt: string) => {
    setActiveTab('agent');
    void handleSendMessage(prompt);
  };

  const handleSaveMonthlyReport = async (
    report: Omit<MonthlyReport, 'id' | 'ownerUid'>
  ): Promise<MonthlyReport> => {
    if (!outlet) {
      throw new Error('Workspace outlet profile is still loading.');
    }
    const saved = await saveMonthlyReport(outlet.id, user.uid, report);
    setMonthlyReports((prev) => {
      const next = prev.filter((r) => r.monthKey !== saved.monthKey);
      return [saved, ...next].sort((a, b) => b.monthKey.localeCompare(a.monthKey));
    });
    return saved;
  };

  const handleAskArivuAboutMonth = (prompt: string) => {
    setActiveTab('agent');
    void handleSendMessage(prompt);
  };

  const handleSaveMarketingCampaign = async (
    campaign: Omit<MarketingCampaign, 'id' | 'ownerUid'> & { id?: string }
  ): Promise<MarketingCampaign> => {
    if (!outlet) {
      throw new Error('Workspace outlet profile is still loading.');
    }
    const saved = await saveMarketingCampaign(outlet.id, user.uid, campaign);
    setMarketingCampaigns((prev) => {
      const next = prev.filter((c) => c.id !== saved.id);
      return [saved, ...next];
    });
    return saved;
  };

  const handleDeleteMarketingCampaign = async (campaignId: string): Promise<void> => {
    if (!outlet) return;
    await deleteMarketingCampaign(outlet.id, campaignId);
    setMarketingCampaigns((prev) => prev.filter((c) => c.id !== campaignId));
  };

  const handleAskArivuAboutMarketing = (prompt: string) => {
    setActiveTab('agent');
    void handleSendMessage(prompt);
  };

  const handleIngestPurchaseOrderText = async (rawText: string, sourceLabel: string) => {
    if (!outlet) return;
    setBusyConnector('po_upload');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/ingest/purchase-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText, sourceLabel }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.purchaseOrder) {
        throw new Error(json.error || 'Could not parse Purchase Order text.');
      }
      const savedList = await savePurchaseOrders(outlet.id, user.uid, [json.purchaseOrder]);
      if (savedList.length > 0) {
        setPurchaseOrders((prev) => [...savedList, ...prev]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Purchase Order paste failed.';
      setConnectorError(msg);
      throw err;
    } finally {
      setBusyConnector(null);
    }
  };

  const handleUploadStockBalanceFile = async (file: File): Promise<StockBalanceSnapshot | null> => {
    if (!outlet) return null;
    setBusyConnector('stock_upload');
    setConnectorError(null);
    try {
      const base64Data = await fileToBase64(file);
      const resp = await fetch('/api/ingest/stock-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, base64Data }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.snapshot) {
        throw new Error(json.error || 'Failed to parse Stock Balance file.');
      }
      const saved = await saveStockBalanceSnapshot(outlet.id, user.uid, json.snapshot);
      setStockSnapshots((prev) => [saved, ...prev]);
      return saved;
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Stock Balance upload failed.');
      return null;
    } finally {
      setBusyConnector(null);
    }
  };

  const handleIngestStockBalanceText = async (
    rawText: string,
    label: string,
    snapshotDate: string
  ): Promise<StockBalanceSnapshot | null> => {
    if (!outlet) return null;
    setBusyConnector('stock_upload');
    setConnectorError(null);
    try {
      const resp = await fetch('/api/ingest/stock-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText, label }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.snapshot) {
        throw new Error(json.error || 'Failed to parse pasted Closing Stock table.');
      }
      const saved = await saveStockBalanceSnapshot(outlet.id, user.uid, {
        ...json.snapshot,
        snapshotDate: snapshotDate || json.snapshot.snapshotDate,
      });
      setStockSnapshots((prev) => [saved, ...prev]);
      return saved;
    } catch (err: unknown) {
      setConnectorError(err instanceof Error ? err.message : 'Stock Balance paste failed.');
      return null;
    } finally {
      setBusyConnector(null);
    }
  };

  const handleDeleteStockSnapshot = async (snapshotId: string): Promise<void> => {
    if (!outlet) return;
    await deleteStockBalanceSnapshot(outlet.id, snapshotId);
    setStockSnapshots((prev) => prev.filter((s) => s.id !== snapshotId));
  };

  const handleSaveStockReconciliation = async (
    audit: Omit<StockReconciliationReport, 'id' | 'ownerUid' | 'createdAtMs' | 'updatedAtMs'> & {
      id?: string;
    }
  ): Promise<StockReconciliationReport> => {
    if (!outlet) {
      throw new Error('Workspace outlet profile is still loading.');
    }
    const saved = await saveStockReconciliation(outlet.id, user.uid, audit);
    setStockReconciliations((prev) => {
      const next = prev.filter((r) => r.id !== saved.id);
      return [saved, ...next];
    });
    return saved;
  };

  const handleAskArivuAboutStock = (prompt: string) => {
    setActiveTab('agent');
    void handleSendMessage(prompt);
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-slate-50">
      {/* Shared 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-8 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {activeTab === 'agent' && (
            <button
              type="button"
              onClick={() => setShowSidebar((v) => !v)}
              title={showSidebar ? 'Hide Connections panel' : 'Show Connections panel'}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors shrink-0"
            >
              {showSidebar ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Anbu&apos;s Arivu
          </span>
        </div>

        <nav className="flex items-center gap-6 text-sm font-medium shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('agent')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'agent'
                ? 'border-red-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Agent
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('food_cost')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'food_cost'
                ? 'border-red-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Food Cost
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('owner_report')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'owner_report'
                ? 'border-red-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Owner&apos;s Report
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('stock_wastage')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'stock_wastage'
                ? 'border-red-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Stock &amp; Wastage
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('marketing')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'marketing'
                ? 'border-red-700 text-slate-900 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Marketing
          </button>
          <button
            type="button"
            onClick={() => setIsMapOpen(true)}
            className="inline-flex items-center gap-1.5 py-1 border-b-2 border-transparent text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <MapPin className="w-3.5 h-3.5 text-red-700" />
            Tirupur Map
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden md:inline text-xs text-slate-500 truncate max-w-[190px]">
            {user.email || 'meatneattirupur@gmail.com'}
          </span>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
        {activeTab === 'agent' ? (
          <>
            {showSidebar && (
              <ConnectionsSidebar
                salesBatches={salesBatches}
                commissionAudits={commissionAudits}
                competitorPlaces={competitorPlaces}
                petpoojaOrders={petpoojaOrders}
                purchaseOrders={purchaseOrders}
                webhookUrl={webhookUrl}
                sheetFiles={sheetFiles}
                selectedSheet={selectedSheet}
                activeSheetPreview={activeSheetPreview}
                busyConnector={busyConnector}
                connectorError={connectorError}
                onUploadExcel={handleUploadExcel}
                onUploadPurchaseOrder={handleUploadPurchaseOrder}
                onScanGmail={handleScanGmail}
                onScanGmailPurchaseOrders={handleScanGmailPurchaseOrders}
                onListSheets={handleListSheets}
                onSelectSheet={handleSelectSheet}
                onSaveSheetSummary={handleSaveSheetSummary}
                onSyncPetpoojaToHistory={handleSyncPetpoojaToHistory}
                onConnectPetpoojaPartnerApi={handleConnectPetpoojaPartnerApi}
                onScanTirupurMap={handleScanTirupurMap}
                onOpenTirupurMap={() => setIsMapOpen(true)}
              />
            )}

            <ArivuAgentWorkspace
              outlet={outlet}
              salesBatches={salesBatches}
              commissionAudits={commissionAudits}
              competitorPlaces={competitorPlaces}
              petpoojaOrders={petpoojaOrders}
              purchaseOrders={purchaseOrders}
              selectedSheet={selectedSheet}
              messages={messages}
              isThinking={isThinking}
              isLoadingData={isLoadingData}
              onSendMessage={handleSendMessage}
              onRequestWriteIndent={handleRequestWriteIndent}
            />
          </>
        ) : activeTab === 'food_cost' ? (
          <FoodCostView
            catalogs={foodCostCatalogs}
            sheetFiles={sheetFiles}
            busyConnector={busyConnector}
            connectorError={connectorError}
            onUploadFoodCostExcel={handleUploadFoodCostExcel}
            onListSheets={handleListSheets}
            onLoadFoodCostFromSheet={handleLoadFoodCostFromSheet}
            onSyncFoodCostToSheet={handleSyncFoodCostToSheet}
            onAskArivuAboutFoodCost={handleAskArivuAboutFoodCost}
          />
        ) : activeTab === 'owner_report' ? (
          <OwnerDashboardView
            reports={monthlyReports}
            salesBatches={salesBatches}
            commissionAudits={commissionAudits}
            purchaseOrders={purchaseOrders}
            onSaveMonthlyReport={handleSaveMonthlyReport}
            onAskArivuAboutMonth={handleAskArivuAboutMonth}
          />
        ) : activeTab === 'stock_wastage' ? (
          <StockWastageView
            monthlyReports={monthlyReports}
            purchaseOrders={purchaseOrders}
            foodCostCatalogs={foodCostCatalogs}
            salesBatches={salesBatches}
            stockSnapshots={stockSnapshots}
            stockReconciliations={stockReconciliations}
            busyConnector={busyConnector}
            connectorError={connectorError}
            onUploadPurchaseOrderFile={handleUploadPurchaseOrder}
            onIngestPurchaseOrderText={handleIngestPurchaseOrderText}
            onUploadStockBalanceFile={handleUploadStockBalanceFile}
            onIngestStockBalanceText={handleIngestStockBalanceText}
            onDeleteStockSnapshot={handleDeleteStockSnapshot}
            onSaveReconciliation={handleSaveStockReconciliation}
            onAskArivuAboutStock={handleAskArivuAboutStock}
          />
        ) : (
          <MarketingDashboardView
            campaigns={marketingCampaigns}
            monthlyReports={monthlyReports}
            commissionAudits={commissionAudits}
            foodCostCatalogs={foodCostCatalogs}
            salesBatches={salesBatches}
            onSaveCampaign={handleSaveMarketingCampaign}
            onDeleteCampaign={handleDeleteMarketingCampaign}
            onAskArivuAboutMarketing={handleAskArivuAboutMarketing}
          />
        )}
      </div>

      <TirupurMapModal
        isOpen={isMapOpen}
        onClose={() => setIsMapOpen(false)}
        places={competitorPlaces}
        isScanning={busyConnector === 'maps'}
        scanError={mapsScanError}
        onRescan={handleScanTirupurMap}
      />

      <ConfirmSheetWriteModal
        isOpen={Boolean(pendingDraftIndent)}
        onCancel={() => setPendingDraftIndent(null)}
        onConfirm={handleConfirmWriteIndent}
        isWriting={isWritingSheet}
        targetSheet={selectedSheet}
        availableSheets={sheetFiles}
        onSelectSheet={(s) => void handleSelectSheet(s)}
        targetTab={activeSheetPreview?.activeSheetTitle || ''}
        orderDate={pendingDraftIndent?.orderDate || ''}
        deliveryDate={pendingDraftIndent?.deliveryDate || ''}
        itemLines={pendingDraftIndent?.itemLines || []}
        totalEstimatedCost={pendingDraftIndent?.totalEstimatedCost || 0}
      />
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const { user: signedUser } = await googleSignIn();
      setUser(signedUser);
      setNeedsAuth(false);
      setIsCheckingAuth(false);
    } catch (err: unknown) {
      setAuthNotice(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setAuthNotice(null);
  };

  const handleSessionExpired = (message: string) => {
    setAuthNotice(message);
    setNeedsAuth(true);
  };

  return (
    <>
      {quotaExceeded && (
        <div className="sticky top-0 z-50 bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs text-amber-950 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Google Maps Platform demo quota reached for this session.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline text-amber-900 hover:text-amber-800"
              >
                Use your own Google Cloud API key to continue without limits
              </a>
              .
            </span>
          </div>
          <button
            type="button"
            onClick={() => setQuotaExceeded(false)}
            aria-label="Dismiss Maps quota warning"
            className="p-1 text-amber-800 hover:text-amber-950 rounded shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isCheckingAuth ? (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="text-sm text-slate-600">Connecting Anbu&apos;s Arivu workspace...</div>
        </div>
      ) : needsAuth || !user ? (
        <SignedOutConnect
          onSignIn={handleSignIn}
          isSigningIn={isSigningIn}
          notice={authNotice}
        />
      ) : (
        <APIProvider apiKey={MAPS_API_KEY} language="en" region="IN">
          <WorkspaceShell
            user={user}
            onSessionExpired={handleSessionExpired}
            onSignOut={handleSignOut}
          />
        </APIProvider>
      )}
    </>
  );
}
