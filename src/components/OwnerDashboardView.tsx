import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Copy,
  Download,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  CommissionAudit,
  CurrentBillMode,
  GasPurchaseEntry,
  MarketingChannel,
  MonthlyExpenseEntry,
  MonthlyReport,
  PerishablePurchaseEntry,
  PurchaseOrder,
  SalesBatch,
  SalaryAdvanceEntry,
  SalaryEntry,
  StoreExpenseCategory,
  WeeklyPoEntry,
} from '../types/arivu';

interface OwnerDashboardViewProps {
  reports: MonthlyReport[];
  salesBatches: SalesBatch[];
  commissionAudits: CommissionAudit[];
  purchaseOrders: PurchaseOrder[];
  onSaveMonthlyReport: (report: Omit<MonthlyReport, 'id' | 'ownerUid'>) => Promise<MonthlyReport>;
  onAskArivuAboutMonth: (prompt: string) => void;
}

const EXPENSE_CATEGORIES: Array<{ value: StoreExpenseCategory; label: string }> = [
  { value: 'electrics', label: 'Electrics Purchases' },
  { value: 'repair_service', label: 'Equipment Repair & Service' },
  { value: 'cleaning_vim', label: 'Vim Gel & Cleaning' },
  { value: 'bike_petrol', label: 'Bike & Petrol Costs' },
  { value: 'packaging_local', label: 'Local Packaging & Disposables' },
  { value: 'other', label: 'Others (Specify)' },
];

const MARKETING_CHANNELS: MarketingChannel[] = [
  'Instagram Ads',
  'Posters & Print',
  'Flyers & Banners',
  'Swiggy/Zomato Ads',
  'Other Promo',
];

const MISC_TOPIC_SUGGESTIONS = [
  'License / Compliance',
  'Festival / Puja',
  'Pest Control / Hygiene',
  'Customer Refund / Goodwill',
  'Transport / Porter',
  'Petty Shortfall',
  'Emergency Hardware',
];

function getMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function getDefaultMonthKey(): string {
  return new Date().toISOString().slice(0, 7);
}

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function computeSalaryNet(s: SalaryEntry): number {
  const calc = Number(s.calculatedSalary) || 0;
  const allow = Number(s.allowancesAndBenefits) || 0;
  const inc = Number(s.incentives) || 0;
  const advSum = (s.advances || []).reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
  const ded = Number(s.deductions) || 0;
  return Math.max(0, Math.round((calc + allow + inc - advSum - ded) * 100) / 100);
}

function createEmptyDraft(monthKey: string): Omit<MonthlyReport, 'id' | 'ownerUid'> {
  return {
    monthKey,
    monthLabel: getMonthLabel(monthKey),
    grossTotalSales: 0,
    dineInSales: 0,
    swiggyGrossSales: 0,
    zomatoGrossSales: 0,
    takeawaySales: 0,
    swiggyNetSales: 0,
    zomatoNetSales: 0,
    upiCreditedAmount: 0,
    counterCashReceived: 0,
    counterPettyCashSpent: 0,
    counterCashVariance: 0,
    otherIncome: 0,
    rentCost: 0,
    rentPaidDate: '',
    currentBillAmount: 0,
    currentBillPaidDate: '',
    currentBillMode: 'bi_monthly_paid',
    gasCylindersCount: 0,
    gasCost: 0,
    gasEntries: [],
    waterAndInternetCost: 0,
    internetMobilePaidDate: '',
    posAndSoftwareCost: 0,
    lettuceCost: 0,
    bunBreadCost: 0,
    oilCost: 0,
    otherLocalVeggiesCost: 0,
    weeklyPoEntries: [
      { id: makeUid('po'), weekLabel: 'Week 1', poNumber: '', date: `${monthKey}-01`, amount: 0 },
    ],
    rkAgencyEntries: [],
    lettuceEntries: [],
    bunBreadEntries: [],
    oilEntries: [],
    staffWelfareCost: 0,
    salaryEntries: [],
    expenseEntries: [],
    marketingEntries: [],
    miscEntries: [],
    notes: '',
    totalRevenue: 0,
    totalExpenses: 0,
  };
}

const formatInr = (val: number) => {
  const rounded = Math.round(val);
  return rounded < 0
    ? `-₹${Math.abs(rounded).toLocaleString('en-IN')}`
    : `₹${rounded.toLocaleString('en-IN')}`;
};

interface PerishableLogSectionProps {
  title: string;
  subtitle: string;
  unitPlaceholder: string;
  unitColumnLabel: string;
  monthKey: string;
  entries: PerishablePurchaseEntry[];
  legacyFallbackCost: number;
  onChange: (next: PerishablePurchaseEntry[]) => void;
  onLegacyFallbackChange: (val: number) => void;
}

const PerishableLogSection: React.FC<PerishableLogSectionProps> = ({
  title,
  subtitle,
  unitPlaceholder,
  unitColumnLabel,
  monthKey,
  entries,
  legacyFallbackCost,
  onChange,
  onLegacyFallbackChange,
}) => {
  const entryTotal = entries.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const displayTotal = entries.length > 0 ? entryTotal : legacyFallbackCost;

  const handleAdd = () => {
    const defaultDate = `${monthKey}-01`;
    onChange([
      ...entries,
      {
        id: makeUid('per'),
        buyDate: defaultDate,
        paidDate: defaultDate,
        quantityLabel: '',
        billNumber: '',
        amount: 0,
      },
    ]);
  };

  const handleBuyDateChange = (idx: number, nextBuyDate: string) => {
    onChange(
      entries.map((row, i) => {
        if (i !== idx) return row;
        const shouldAutoSyncPaid = !row.paidDate || row.paidDate === row.buyDate;
        return {
          ...row,
          buyDate: nextBuyDate,
          paidDate: shouldAutoSyncPaid ? nextBuyDate : row.paidDate,
        };
      })
    );
  };

  return (
    <div className="pt-5 border-t border-slate-200 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
          <p className="text-[11px] text-slate-500">
            {subtitle}
            <span aria-hidden="true"> · </span>
            <span className="font-mono font-semibold text-slate-800 tabular-nums">
              {formatInr(displayTotal)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={handleAdd}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Buy
        </button>
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
          <span className="text-xs text-slate-500">
            No itemized {title.toLowerCase()} buys logged yet. Click &ldquo;Add Buy&rdquo; to track
            each delivery date &amp; paid date, or enter a quick lump sum:
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-500">Quick total (₹)</span>
            <input
              type="number"
              min={0}
              value={legacyFallbackCost || ''}
              placeholder="0"
              onChange={(e) => onLegacyFallbackChange(Math.max(0, Number(e.target.value) || 0))}
              className="w-28 text-xs font-mono tabular-nums text-right border border-slate-300 rounded px-2 py-1 bg-white"
            />
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                <th className="py-2 px-2.5 font-medium">Buy Date</th>
                <th className="py-2 px-2.5 font-medium">Paid Date (Auto)</th>
                <th className="py-2 px-2.5 font-medium">{unitColumnLabel}</th>
                <th className="py-2 px-2.5 font-medium">Bill # (Opt)</th>
                <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                <th className="py-2 px-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((row, idx) => (
                <tr key={row.id}>
                  <td className="py-1.5 px-2.5">
                    <input
                      type="date"
                      value={row.buyDate}
                      onChange={(e) => handleBuyDateChange(idx, e.target.value)}
                      className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                    />
                  </td>
                  <td className="py-1.5 px-2.5">
                    <input
                      type="date"
                      value={row.paidDate}
                      onChange={(e) =>
                        onChange(
                          entries.map((r, i) =>
                            i === idx ? { ...r, paidDate: e.target.value } : r
                          )
                        )
                      }
                      className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                    />
                  </td>
                  <td className="py-1.5 px-2.5">
                    <input
                      type="text"
                      value={row.quantityLabel}
                      placeholder={unitPlaceholder}
                      onChange={(e) =>
                        onChange(
                          entries.map((r, i) =>
                            i === idx ? { ...r, quantityLabel: e.target.value } : r
                          )
                        )
                      }
                      className="w-full min-w-[110px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                    />
                  </td>
                  <td className="py-1.5 px-2.5">
                    <input
                      type="text"
                      value={row.billNumber}
                      placeholder="Optional"
                      onChange={(e) =>
                        onChange(
                          entries.map((r, i) =>
                            i === idx ? { ...r, billNumber: e.target.value } : r
                          )
                        )
                      }
                      className="w-full min-w-[90px] text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                    />
                  </td>
                  <td className="py-1.5 px-2.5 text-right">
                    <input
                      type="number"
                      min={0}
                      value={row.amount || ''}
                      placeholder="0"
                      onChange={(e) =>
                        onChange(
                          entries.map((r, i) =>
                            i === idx
                              ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) }
                              : r
                          )
                        )
                      }
                      className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                    />
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    <button
                      type="button"
                      aria-label={`Remove ${title} row`}
                      onClick={() => onChange(entries.filter((_, i) => i !== idx))}
                      className="p-1 text-slate-400 hover:text-red-700"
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
  );
};

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  reports,
  salesBatches,
  commissionAudits,
  purchaseOrders,
  onSaveMonthlyReport,
  onAskArivuAboutMonth,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    reports[0]?.monthKey || getDefaultMonthKey()
  );
  const [draft, setDraft] = useState<Omit<MonthlyReport, 'id' | 'ownerUid'>>(() =>
    createEmptyDraft(reports[0]?.monthKey || getDefaultMonthKey())
  );
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const savedForSelected = useMemo(
    () => reports.find((r) => r.monthKey === selectedMonth) || null,
    [reports, selectedMonth]
  );

  useEffect(() => {
    setSaveNotice(null);
    setSaveError(null);
    if (savedForSelected) {
      const {
        id: _id,
        ownerUid: _uid,
        createdAtMs: _c,
        updatedAtMs: _u,
        ...rest
      } = savedForSelected;
      setDraft({
        ...createEmptyDraft(selectedMonth),
        ...rest,
      });
    } else {
      setDraft(createEmptyDraft(selectedMonth));
    }
    setIsDirty(false);
  }, [selectedMonth, savedForSelected]);

  const updateDraft = <K extends keyof Omit<MonthlyReport, 'id' | 'ownerUid'>>(
    key: K,
    val: Omit<MonthlyReport, 'id' | 'ownerUid'>[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: val }));
    setIsDirty(true);
    setSaveNotice(null);
  };

  // Compute days lasted between consecutive gas purchases sorted by boughtDate
  const gasDaysLastedById = useMemo(() => {
    const dated = draft.gasEntries
      .filter((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.boughtDate))
      .map((g) => ({ id: g.id, ms: Date.parse(g.boughtDate) }))
      .filter((g) => !Number.isNaN(g.ms))
      .sort((a, b) => a.ms - b.ms);

    const map: Record<string, number | null> = {};
    const intervals: number[] = [];
    for (let i = 0; i < dated.length; i++) {
      if (i === 0) {
        map[dated[i].id] = null;
      } else {
        const diff = Math.max(0, Math.round((dated[i].ms - dated[i - 1].ms) / 86400000));
        map[dated[i].id] = diff;
        intervals.push(diff);
      }
    }
    const avgDays =
      intervals.length > 0
        ? Math.round((intervals.reduce((a, b) => a + b, 0) / intervals.length) * 10) / 10
        : null;
    return { map, avgDays };
  }, [draft.gasEntries]);

  const totals = useMemo(() => {
    const channelSum =
      (Number(draft.dineInSales) || 0) +
      (Number(draft.swiggyGrossSales) || 0) +
      (Number(draft.zomatoGrossSales) || 0) +
      (Number(draft.takeawaySales) || 0);
    const grossTotalSales =
      (Number(draft.grossTotalSales) || 0) > 0 ? Number(draft.grossTotalSales) : channelSum;

    const actualBankAndCash =
      (Number(draft.swiggyNetSales) || 0) +
      (Number(draft.zomatoNetSales) || 0) +
      (Number(draft.upiCreditedAmount) || 0) +
      (Number(draft.counterCashReceived) || 0) +
      (Number(draft.otherIncome) || 0);

    const usesActualCashUpiLedger =
      (Number(draft.upiCreditedAmount) || 0) > 0 ||
      (Number(draft.counterCashReceived) || 0) > 0;

    const totalRevenue = usesActualCashUpiLedger
      ? actualBankAndCash
      : (Number(draft.dineInSales) || 0) +
        (Number(draft.takeawaySales) || 0) +
        (Number(draft.swiggyNetSales) || 0) +
        (Number(draft.zomatoNetSales) || 0) +
        (Number(draft.otherIncome) || 0);

    const grossVsActualGap = Math.max(0, grossTotalSales - totalRevenue);
    const recoveryPct =
      grossTotalSales > 0 ? Math.round((totalRevenue / grossTotalSales) * 1000) / 10 : 0;

    const gasTotal =
      draft.gasEntries.length > 0
        ? draft.gasEntries.reduce((s, g) => s + (Number(g.amount) || 0), 0)
        : Number(draft.gasCost) || 0;
    const gasCylindersTotal =
      draft.gasEntries.length > 0
        ? draft.gasEntries.reduce((s, g) => s + (Number(g.cylindersCount) || 0), 0)
        : Number(draft.gasCylindersCount) || 0;

    const poTotal = draft.weeklyPoEntries.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const rkTotal = draft.rkAgencyEntries.reduce((s, r) => s + (Number(r.amount) || 0), 0);

    const lettuceTotal =
      draft.lettuceEntries.length > 0
        ? draft.lettuceEntries.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : Number(draft.lettuceCost) || 0;
    const bunBreadTotal =
      draft.bunBreadEntries.length > 0
        ? draft.bunBreadEntries.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : Number(draft.bunBreadCost) || 0;
    const oilTotal =
      draft.oilEntries.length > 0
        ? draft.oilEntries.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : Number(draft.oilCost) || 0;

    const perishablesTotal =
      lettuceTotal +
      bunBreadTotal +
      oilTotal +
      (Number(draft.otherLocalVeggiesCost) || 0);
    const totalFoodCost = poTotal + rkTotal + perishablesTotal;
    const foodCostPctOfIncome =
      totalRevenue > 0 ? Math.round((totalFoodCost / totalRevenue) * 1000) / 10 : 0;
    const rkSharePct =
      totalFoodCost > 0 ? Math.round((rkTotal / totalFoodCost) * 1000) / 10 : 0;

    const salaryBaseTotal = draft.salaryEntries.reduce((s, x) => s + (Number(x.baseSalary) || 0), 0);
    const salaryCalculatedTotal = draft.salaryEntries.reduce(
      (s, x) => s + (Number(x.calculatedSalary) || 0),
      0
    );
    const salaryAllowancesTotal = draft.salaryEntries.reduce(
      (s, x) => s + (Number(x.allowancesAndBenefits) || 0),
      0
    );
    const salaryIncentivesTotal = draft.salaryEntries.reduce(
      (s, x) => s + (Number(x.incentives) || 0),
      0
    );
    const salaryAdvancesTotal = draft.salaryEntries.reduce(
      (s, x) => s + (x.advances || []).reduce((aSum, a) => aSum + (Number(a.amount) || 0), 0),
      0
    );
    const salaryDeductionsTotal = draft.salaryEntries.reduce(
      (s, x) => s + (Number(x.deductions) || 0),
      0
    );
    const salaryNetTotal = draft.salaryEntries.reduce((s, x) => s + computeSalaryNet(x), 0);
    const payrollAndWelfareTotal = salaryNetTotal + (Number(draft.staffWelfareCost) || 0);

    const opsByCat: Record<StoreExpenseCategory, number> = {
      electrics: 0,
      repair_service: 0,
      cleaning_vim: 0,
      bike_petrol: 0,
      packaging_local: 0,
      other: 0,
    };
    for (const e of draft.expenseEntries) {
      opsByCat[e.category] = (opsByCat[e.category] || 0) + (Number(e.amount) || 0);
    }
    const storeOpsTotal = Object.values(opsByCat).reduce((s, v) => s + v, 0);

    const marketingTotal = draft.marketingEntries.reduce((s, m) => s + (Number(m.amount) || 0), 0);
    const miscTotal = draft.miscEntries.reduce((s, m) => s + (Number(m.amount) || 0), 0);

    const miscByTopic: Array<{ topic: string; amount: number; count: number }> = [];
    const topicMap = new Map<string, { amount: number; count: number }>();
    for (const m of draft.miscEntries) {
      const label = (m.topic || '').trim() || 'Uncategorized';
      const cur = topicMap.get(label) || { amount: 0, count: 0 };
      cur.amount += Number(m.amount) || 0;
      cur.count += 1;
      topicMap.set(label, cur);
    }
    for (const [topic, info] of topicMap.entries()) {
      miscByTopic.push({ topic, amount: info.amount, count: info.count });
    }
    miscByTopic.sort((a, b) => b.amount - a.amount);

    const utilitiesAndRentTotal =
      (Number(draft.rentCost) || 0) +
      (Number(draft.currentBillAmount) || 0) +
      gasTotal +
      (Number(draft.waterAndInternetCost) || 0) +
      (Number(draft.posAndSoftwareCost) || 0);

    const totalExpenses =
      utilitiesAndRentTotal +
      totalFoodCost +
      payrollAndWelfareTotal +
      storeOpsTotal +
      marketingTotal +
      miscTotal;

    const normalizedEbCost =
      draft.currentBillMode === 'bi_monthly_paid'
        ? (Number(draft.currentBillAmount) || 0) / 2
        : Number(draft.currentBillAmount) || 0;

    const normalizedExpenses =
      totalExpenses - (Number(draft.currentBillAmount) || 0) + normalizedEbCost;

    const netCashProfit = totalRevenue - totalExpenses;
    const normalizedNetProfit = totalRevenue - normalizedExpenses;
    const netMarginPct =
      totalRevenue > 0 ? Math.round((netCashProfit / totalRevenue) * 1000) / 10 : 0;

    return {
      grossTotalSales,
      channelSum,
      totalRevenue,
      grossVsActualGap,
      recoveryPct,
      gasTotal,
      gasCylindersTotal,
      poTotal,
      rkTotal,
      lettuceTotal,
      bunBreadTotal,
      oilTotal,
      perishablesTotal,
      totalFoodCost,
      foodCostPctOfIncome,
      rkSharePct,
      salaryBaseTotal,
      salaryCalculatedTotal,
      salaryAllowancesTotal,
      salaryIncentivesTotal,
      salaryAdvancesTotal,
      salaryDeductionsTotal,
      salaryNetTotal,
      payrollAndWelfareTotal,
      opsByCat,
      storeOpsTotal,
      marketingTotal,
      miscTotal,
      miscByTopic,
      utilitiesAndRentTotal,
      normalizedEbCost,
      totalExpenses,
      netCashProfit,
      normalizedNetProfit,
      netMarginPct,
    };
  }, [draft]);

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const normalizedSalaries = draft.salaryEntries.map((s) => ({
        ...s,
        netSalary: computeSalaryNet(s),
      }));
      await onSaveMonthlyReport({
        ...draft,
        monthKey: selectedMonth,
        monthLabel: getMonthLabel(selectedMonth),
        gasCost: totals.gasTotal,
        gasCylindersCount: totals.gasCylindersTotal,
        lettuceCost: totals.lettuceTotal,
        bunBreadCost: totals.bunBreadTotal,
        oilCost: totals.oilTotal,
        salaryEntries: normalizedSalaries,
        totalRevenue: Math.round(totals.totalRevenue * 100) / 100,
        totalExpenses: Math.round(totals.totalExpenses * 100) / 100,
      });
      setIsDirty(false);
      setSaveNotice(`Saved ${getMonthLabel(selectedMonth)} Owner's Report.`);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save monthly report.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePullSyncedSalesAndPos = () => {
    const matchingPos = purchaseOrders.filter(
      (po) => po.orderDate?.startsWith(selectedMonth) || po.deliveryDate?.startsWith(selectedMonth)
    );
    const poSource = matchingPos.length > 0 ? matchingPos : purchaseOrders.slice(0, 5);

    const mappedPos: WeeklyPoEntry[] = poSource.map((po, idx) => ({
      id: makeUid(`po_${idx}`),
      weekLabel: `Week ${idx + 1}`,
      poNumber: po.poNumber,
      date: po.orderDate || `${selectedMonth}-01`,
      amount: Math.round(po.totalAmount * 100) / 100,
    }));

    const matchingBatches = salesBatches.filter(
      (b) => b.periodStart?.startsWith(selectedMonth) || b.periodEnd?.startsWith(selectedMonth)
    );

    const dineIn = matchingBatches.reduce((s, b) => s + (b.dineInSales || 0), 0);
    const takeaway = matchingBatches.reduce((s, b) => s + (b.takeawaySales || 0), 0);
    const swiggyGross = matchingBatches.reduce((s, b) => s + (b.swiggySales || 0), 0);
    const zomatoGross = matchingBatches.reduce((s, b) => s + (b.zomatoSales || 0), 0);

    const swiggyAuditNet = commissionAudits
      .filter((a) => a.platform === 'swiggy' && a.periodLabel.includes(selectedMonth))
      .reduce((s, a) => s + a.netPayout, 0);
    const zomatoAuditNet = commissionAudits
      .filter((a) => a.platform === 'zomato' && a.periodLabel.includes(selectedMonth))
      .reduce((s, a) => s + a.netPayout, 0);

    setDraft((prev) => ({
      ...prev,
      ...(matchingBatches.length > 0
        ? {
            grossTotalSales: Math.round(dineIn + swiggyGross + zomatoGross + takeaway),
            dineInSales: Math.round(dineIn),
            swiggyGrossSales: Math.round(swiggyGross),
            zomatoGrossSales: Math.round(zomatoGross),
            takeawaySales: Math.round(takeaway),
            swiggyNetSales: Math.round(swiggyAuditNet > 0 ? swiggyAuditNet : swiggyGross * 0.72),
            zomatoNetSales: Math.round(zomatoAuditNet > 0 ? zomatoAuditNet : zomatoGross * 0.72),
          }
        : {}),
      ...(mappedPos.length > 0 ? { weeklyPoEntries: mappedPos } : {}),
    }));
    setIsDirty(true);
    setSaveNotice(
      `Pulled ${mappedPos.length} Purchase Order(s)${matchingBatches.length > 0 ? ` and ${matchingBatches.length} sales batch(es)` : ''} into ${getMonthLabel(selectedMonth)}.`
    );
  };

  const handleCopyPreviousMonthDefaults = () => {
    const other = reports.find((r) => r.monthKey !== selectedMonth);
    if (!other) return;
    setDraft((prev) => ({
      ...prev,
      rentCost: other.rentCost,
      waterAndInternetCost: other.waterAndInternetCost,
      posAndSoftwareCost: other.posAndSoftwareCost,
      salaryEntries: other.salaryEntries.map((s, idx) => ({
        ...s,
        id: makeUid(`sal_${idx}`),
        paidDate: '',
        leavesDays: 0,
        overtimeInfo: '',
        calculatedSalary: s.baseSalary,
        incentives: 0,
        advances: [],
        deductions: 0,
        netSalary: s.baseSalary + (s.allowancesAndBenefits || 0),
      })),
    }));
    setIsDirty(true);
    setSaveNotice(`Copied rent, internet, POS fee, and base staff roster from ${other.monthLabel}.`);
  };

  const handleDownloadExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows: Array<Array<string | number>> = [
      ['Meat N Eat Tirupur — Monthly Owner P&L & Leakage Ledger', getMonthLabel(selectedMonth), selectedMonth],
      [],
      ['1A. GROSS POS SALES BILLED', 'Amount (INR)', 'Notes'],
      ['Total Sales for the Month (Gross POS)', totals.grossTotalSales, 'Petpooja monthly gross total'],
      ['Dine-In Sales', draft.dineInSales, 'Direct table / counter dining'],
      ['Swiggy Sales (Gross Billed)', draft.swiggyGrossSales, 'Before Swiggy deductions'],
      ['Zomato Sales (Gross Billed)', draft.zomatoGrossSales, 'Before Zomato deductions'],
      ['Delivery / Direct Takeaway Sales', draft.takeawaySales, 'Own delivery & counter parcel'],
      [],
      ['1B. ACTUAL INCOME RECEIVED (BANK + COUNTER CASH)', 'Amount (INR)', 'Notes'],
      ['Swiggy Payout Credited to Bank', draft.swiggyNetSales, ''],
      ['Zomato Payout Credited to Bank', draft.zomatoNetSales, ''],
      ['UPI Credited Amount (incl. Card & POS Online)', draft.upiCreditedAmount, 'Bank-credited UPI + Card'],
      ['Counter Cash Received for Bills', draft.counterCashReceived, 'Manual EOD cash tally after float & petty cash'],
      ['Counter Petty Cash Paid Out (Ref)', draft.counterPettyCashSpent, 'Tea, food, petty cash paid from drawer'],
      ['Counter EOD Cash Variance +/- (Ref)', draft.counterCashVariance, 'Shortage (-) or Excess (+) at drawer closing'],
      ['Other Income', draft.otherIncome, 'Catering / scrap / misc'],
      ['TOTAL ACTUAL INCOME RECEIVED', totals.totalRevenue, `${totals.recoveryPct}% of Gross POS Sales`],
      ['GROSS VS ACTUAL INCOME GAP (COMMISSIONS / DISCOUNTS / LEAKAGE)', totals.grossVsActualGap, ''],
      [],
      ['2. STORE RUNNING COSTS (APART FROM FOOD)', 'Amount (INR)', 'Paid Date / Notes'],
      ['Store Rent', draft.rentCost, draft.rentPaidDate || ''],
      [
        'Current Bill (TNEB)',
        draft.currentBillAmount,
        `${draft.currentBillPaidDate || 'No date'} · ${draft.currentBillMode} (Normalized = ₹${Math.round(totals.normalizedEbCost)})`,
      ],
      [
        'Commercial Gas',
        totals.gasTotal,
        `${totals.gasCylindersTotal} cylinders · ${draft.gasEntries.length} buys${gasDaysLastedById.avgDays !== null ? ` · Avg ${gasDaysLastedById.avgDays} days/buy` : ''}`,
      ],
      ['Internet, Mobile & Water Bill', draft.waterAndInternetCost, draft.internetMobilePaidDate || ''],
      ['Petpooja POS & Software', draft.posAndSoftwareCost, ''],
      [],
      ['3. FOOD COST', 'Amount (INR)', '% of Realized Income'],
      [
        'Weekly Franchise Indents',
        totals.poTotal,
        totals.totalRevenue > 0 ? `${Math.round((totals.poTotal / totals.totalRevenue) * 1000) / 10}%` : '0%',
      ],
      [
        'RK Agency (Local Emergency Frozen)',
        totals.rkTotal,
        `${totals.rkSharePct}% of total food spend`,
      ],
      ['Lettuce', totals.lettuceTotal, `${draft.lettuceEntries.length} itemized buys`],
      ['Buns & Bread', totals.bunBreadTotal, `${draft.bunBreadEntries.length} itemized buys`],
      ['Cooking Oil', totals.oilTotal, `${draft.oilEntries.length} itemized buys`],
      ['Other Local Veggies / Dairy / Ice', draft.otherLocalVeggiesCost, ''],
      ['TOTAL FOOD COST', totals.totalFoodCost, `${totals.foodCostPctOfIncome}%`],
      [],
      ['4. EMPLOYEE SALARIES & WELFARE', 'Amount (INR)', 'Notes'],
      ['Base Salaries Total', totals.salaryBaseTotal, `${draft.salaryEntries.length} employees`],
      ['Calculated Salaries (After Leaves & OT)', totals.salaryCalculatedTotal, ''],
      ['Benefits & Allowances', totals.salaryAllowancesTotal, ''],
      ['Incentives', totals.salaryIncentivesTotal, ''],
      ['Advances Deducted', -totals.salaryAdvancesTotal, ''],
      ['Other Deductions', -totals.salaryDeductionsTotal, ''],
      ['Net Staff Salaries Payable', totals.salaryNetTotal, ''],
      ['General Staff Welfare (Tea, Meals, Room)', draft.staffWelfareCost, ''],
      [],
      ['5-7. STORE EXPENSES, MARKETING & MISCELLANEOUS', 'Amount (INR)', 'Notes'],
      ['Store Expenses (Electrics, Repairs, Vim, Petrol, Others)', totals.storeOpsTotal, `${draft.expenseEntries.length} items`],
      ['Marketing Costs', totals.marketingTotal, `${draft.marketingEntries.length} entries`],
      ['Miscellaneous Expenses', totals.miscTotal, `${draft.miscEntries.length} entries`],
      [],
      ['TOTAL MONTHLY EXPENSES', totals.totalExpenses, ''],
      ['NET REALIZED PROFIT / (LOSS)', totals.netCashProfit, `${totals.netMarginPct}% margin`],
      [
        'EB-NORMALIZED PROFIT / (LOSS)',
        totals.normalizedNetProfit,
        totals.totalRevenue > 0
          ? `${Math.round((totals.normalizedNetProfit / totals.totalRevenue) * 1000) / 10}%`
          : '0%',
      ],
      [],
      ['Owner Notes', draft.notes || 'None', ''],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary P&L & Cash');

    const runningRows: Array<Array<string | number>> = [
      ['STORE RUNNING COSTS (APART FROM FOOD)'],
      ['Item', 'Paid Date', 'Mode / Details', 'Amount (INR)'],
      ['Store Rent', draft.rentPaidDate, '', draft.rentCost],
      ['Current Bill (TNEB)', draft.currentBillPaidDate, draft.currentBillMode, draft.currentBillAmount],
      ['Internet, Mobile & Water Bill', draft.internetMobilePaidDate, '', draft.waterAndInternetCost],
      ['Petpooja POS & Software', '', '', draft.posAndSoftwareCost],
      [],
      ['COMMERCIAL GAS BUY LOG'],
      ['Bought Date', 'Paid Date', 'Cylinders Qty', 'Bill #', 'Days Lasted (vs prev buy)', 'Amount (INR)'],
      ...draft.gasEntries.map((g) => [
        g.boughtDate,
        g.paidDate,
        g.cylindersCount,
        g.billNumber,
        gasDaysLastedById.map[g.id] !== undefined && gasDaysLastedById.map[g.id] !== null
          ? `${gasDaysLastedById.map[g.id]} days`
          : 'First / Base',
        g.amount,
      ]),
      ['TOTAL GAS SPEND', '', totals.gasCylindersTotal, '', gasDaysLastedById.avgDays !== null ? `Avg ${gasDaysLastedById.avgDays} days` : '', totals.gasTotal],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(runningRows), 'Running Costs & Gas Log');

    const foodRows: Array<Array<string | number>> = [
      ['WEEKLY FRANCHISE INDENTS'],
      ['Week', 'Date', 'Bill / PO #', 'Amount (INR)'],
      ...draft.weeklyPoEntries.map((p) => [p.weekLabel, p.date, p.poNumber, p.amount]),
      ['TOTAL WEEKLY INDENTS', '', '', totals.poTotal],
      [],
      ['RK AGENCY (LOCAL FROZEN PURCHASES)'],
      ['Date', 'Bill #', 'Item(s)', 'Amount (INR)'],
      ...draft.rkAgencyEntries.map((r) => [r.date, r.invoiceNo, r.itemDescription, r.amount]),
      ['TOTAL RK AGENCY', '', '', totals.rkTotal],
      [],
      ['LETTUCE PURCHASES'],
      ['Buy Date', 'Paid Date', 'Kilos / Balls', 'Bill #', 'Amount (INR)'],
      ...draft.lettuceEntries.map((p) => [p.buyDate, p.paidDate, p.quantityLabel, p.billNumber, p.amount]),
      ['TOTAL LETTUCE', '', '', '', totals.lettuceTotal],
      [],
      ['BUNS & BREAD PURCHASES'],
      ['Buy Date', 'Paid Date', 'Qty / Packs', 'Bill #', 'Amount (INR)'],
      ...draft.bunBreadEntries.map((p) => [p.buyDate, p.paidDate, p.quantityLabel, p.billNumber, p.amount]),
      ['TOTAL BUNS & BREAD', '', '', '', totals.bunBreadTotal],
      [],
      ['COOKING OIL PURCHASES'],
      ['Buy Date', 'Paid Date', 'Liters / Tins', 'Bill #', 'Amount (INR)'],
      ...draft.oilEntries.map((p) => [p.buyDate, p.paidDate, p.quantityLabel, p.billNumber, p.amount]),
      ['TOTAL OIL', '', '', '', totals.oilTotal],
      [],
      ['OTHER LOCAL VEGGIES / DAIRY / ICE', '', '', '', draft.otherLocalVeggiesCost],
      ['GRAND TOTAL FOOD COST', '', '', '', totals.totalFoodCost],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(foodRows), 'Food Cost Itemized');

    const advanceRows: Array<Array<string | number>> = [];
    for (const s of draft.salaryEntries) {
      for (const a of s.advances || []) {
        advanceRows.push([s.employeeName, s.role, a.paidDate, a.note, a.amount]);
      }
    }

    const salaryRows: Array<Array<string | number>> = [
      ['EMPLOYEE SALARIES'],
      [
        'Employee Name',
        'Role',
        'Paid Date',
        'Base Salary',
        'Leaves (Days)',
        'Overtime Info',
        'Calculated Salary',
        'Benefits / Allowances',
        'Incentives',
        'Advances Total',
        'Other Deductions',
        'Net Payable (INR)',
      ],
      ...draft.salaryEntries.map((s) => {
        const advSum = (s.advances || []).reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
        return [
          s.employeeName,
          s.role,
          s.paidDate,
          s.baseSalary,
          s.leavesDays,
          s.overtimeInfo,
          s.calculatedSalary,
          s.allowancesAndBenefits,
          s.incentives,
          advSum,
          s.deductions,
          computeSalaryNet(s),
        ];
      }),
      [
        'TOTAL PAYROLL',
        `${draft.salaryEntries.length} staff`,
        '',
        totals.salaryBaseTotal,
        '',
        '',
        totals.salaryCalculatedTotal,
        totals.salaryAllowancesTotal,
        totals.salaryIncentivesTotal,
        totals.salaryAdvancesTotal,
        totals.salaryDeductionsTotal,
        totals.salaryNetTotal,
      ],
      ['General Staff Welfare', '', '', '', '', '', '', '', '', '', '', draft.staffWelfareCost],
      [],
      ['SALARY ADVANCES ITEMIZED LOG'],
      ['Employee Name', 'Role', 'Advance Paid Date', 'Note', 'Amount (INR)'],
      ...(advanceRows.length > 0 ? advanceRows : [['No salary advances logged', '', '', '', 0]]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(salaryRows), 'Salaries & Advances');

    const opsRows: Array<Array<string | number>> = [
      ['STORE EXPENSES'],
      ['Date', 'Category', 'Others Label', 'Description', 'Vendor', 'Amount (INR)'],
      ...draft.expenseEntries.map((e) => [
        e.date,
        EXPENSE_CATEGORIES.find((c) => c.value === e.category)?.label || e.category,
        e.category === 'other' ? e.otherCategoryName : '',
        e.description,
        e.vendor,
        e.amount,
      ]),
      ['TOTAL STORE EXPENSES', '', '', '', '', totals.storeOpsTotal],
      [],
      ['MARKETING COSTS'],
      ['Date', 'Channel', 'Campaign / Ad Details', 'Amount (INR)'],
      ...draft.marketingEntries.map((m) => [m.date, m.channel, m.campaign, m.amount]),
      ['TOTAL MARKETING COSTS', '', '', totals.marketingTotal],
      [],
      ['MISCELLANEOUS EXPENSES'],
      ['Date', 'Bill #', 'Topic', 'Description / Reason', 'Amount (INR)'],
      ...draft.miscEntries.map((m) => [m.date, m.billNumber, m.topic, m.description, m.amount]),
      ['TOTAL MISCELLANEOUS EXPENSES', '', '', '', totals.miscTotal],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(opsRows), 'Expenses, Mkt & Misc');

    XLSX.writeFile(wb, `Meat_N_Eat_Tirupur_Owner_Report_${selectedMonth}.xlsx`);
  };

  // Row add/update helpers
  const addGasRow = () => {
    const defaultDate = `${selectedMonth}-01`;
    updateDraft('gasEntries', [
      ...draft.gasEntries,
      {
        id: makeUid('gas'),
        boughtDate: defaultDate,
        paidDate: defaultDate,
        cylindersCount: 1,
        billNumber: '',
        amount: 0,
      },
    ]);
  };

  const updateGasRow = (idx: number, patch: Partial<GasPurchaseEntry>) => {
    const next = draft.gasEntries.map((row, i) => {
      if (i !== idx) return row;
      const updated = { ...row, ...patch };
      if (patch.boughtDate !== undefined) {
        const shouldAutoSync = !row.paidDate || row.paidDate === row.boughtDate;
        if (shouldAutoSync) updated.paidDate = patch.boughtDate;
      }
      return updated;
    });
    updateDraft('gasEntries', next);
  };

  const addPoRow = () => {
    const nextIdx = draft.weeklyPoEntries.length + 1;
    updateDraft('weeklyPoEntries', [
      ...draft.weeklyPoEntries,
      {
        id: makeUid('po'),
        weekLabel: `Week ${nextIdx}`,
        poNumber: '',
        date: `${selectedMonth}-01`,
        amount: 0,
      },
    ]);
  };

  const addRkRow = () => {
    updateDraft('rkAgencyEntries', [
      ...draft.rkAgencyEntries,
      {
        id: makeUid('rk'),
        date: `${selectedMonth}-01`,
        itemDescription: '',
        invoiceNo: '',
        amount: 0,
      },
    ]);
  };

  const addSalaryRow = () => {
    updateDraft('salaryEntries', [
      ...draft.salaryEntries,
      {
        id: makeUid('sal'),
        employeeName: '',
        role: 'Kitchen / Counter',
        paidDate: `${selectedMonth}-01`,
        daysWorked: 30,
        leavesDays: 0,
        overtimeInfo: '',
        baseSalary: 0,
        calculatedSalary: 0,
        allowancesAndBenefits: 0,
        incentives: 0,
        advances: [],
        deductions: 0,
        netSalary: 0,
      },
    ]);
  };

  const updateSalaryRow = (idx: number, patch: Partial<SalaryEntry>) => {
    const next = draft.salaryEntries.map((row, i) => {
      if (i !== idx) return row;
      const updated: SalaryEntry = { ...row, ...patch };
      if (patch.baseSalary !== undefined && row.calculatedSalary === row.baseSalary) {
        updated.calculatedSalary = patch.baseSalary;
      }
      updated.netSalary = computeSalaryNet(updated);
      return updated;
    });
    updateDraft('salaryEntries', next);
  };

  const addAdvanceToEmployee = (empIdx: number) => {
    const row = draft.salaryEntries[empIdx];
    if (!row) return;
    const newAdv: SalaryAdvanceEntry = {
      id: makeUid('adv'),
      paidDate: `${selectedMonth}-15`,
      amount: 0,
      note: '',
    };
    updateSalaryRow(empIdx, { advances: [...(row.advances || []), newAdv] });
  };

  const updateAdvanceRow = (
    empIdx: number,
    advIdx: number,
    patch: Partial<SalaryAdvanceEntry>
  ) => {
    const row = draft.salaryEntries[empIdx];
    if (!row) return;
    const nextAdv = (row.advances || []).map((a, i) => (i === advIdx ? { ...a, ...patch } : a));
    updateSalaryRow(empIdx, { advances: nextAdv });
  };

  const removeAdvanceRow = (empIdx: number, advIdx: number) => {
    const row = draft.salaryEntries[empIdx];
    if (!row) return;
    updateSalaryRow(empIdx, {
      advances: (row.advances || []).filter((_, i) => i !== advIdx),
    });
  };

  const addExpenseRow = (defaultCat: StoreExpenseCategory = 'repair_service') => {
    updateDraft('expenseEntries', [
      ...draft.expenseEntries,
      {
        id: makeUid('exp'),
        date: `${selectedMonth}-01`,
        category: defaultCat,
        otherCategoryName: '',
        description: '',
        vendor: '',
        amount: 0,
      },
    ]);
  };

  const addMarketingRow = () => {
    updateDraft('marketingEntries', [
      ...draft.marketingEntries,
      {
        id: makeUid('mkt'),
        date: `${selectedMonth}-01`,
        channel: 'Instagram Ads',
        campaign: '',
        amount: 0,
      },
    ]);
  };

  const addMiscRow = () => {
    updateDraft('miscEntries', [
      ...draft.miscEntries,
      {
        id: makeUid('misc'),
        date: `${selectedMonth}-01`,
        billNumber: '',
        topic: '',
        description: '',
        amount: 0,
      },
    ]);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 px-5 py-5 space-y-5">
      {/* Top Month Selector & Actions Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <h1 className="font-display text-lg font-semibold text-slate-900">
              Owner&apos;s Monthly P&amp;L &amp; Leakage Ledger
            </h1>
            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
              <span>{getMonthLabel(selectedMonth)}</span>
              <span aria-hidden="true">·</span>
              <span>Manual Entry &amp; Bank Reconciliation</span>
              <span aria-hidden="true">·</span>
              <span>
                {isDirty
                  ? 'Unsaved edits'
                  : savedForSelected
                    ? 'Saved to Firestore'
                    : 'New month ledger'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="owner-month-picker" className="text-xs font-medium text-slate-600">
              Select Month
            </label>
            <input
              id="owner-month-picker"
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 focus:outline-none focus:border-red-700"
            />
            {reports.length > 0 && (
              <select
                aria-label="Jump to saved month"
                value={savedForSelected ? selectedMonth : ''}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                className="text-xs border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
              >
                <option value="">Saved Months ({reports.length})</option>
                {reports.map((r) => (
                  <option key={r.monthKey} value={r.monthKey}>
                    {r.monthLabel} ({formatInr(r.totalRevenue - r.totalExpenses)} net)
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {(salesBatches.length > 0 || purchaseOrders.length > 0) && (
            <button
              type="button"
              onClick={handlePullSyncedSalesAndPos}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 text-slate-600" />
              Auto-Fill Synced Sales &amp; POs
            </button>
          )}

          {!savedForSelected && reports.length > 0 && (
            <button
              type="button"
              onClick={handleCopyPreviousMonthDefaults}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5 text-slate-600" />
              Copy Roster &amp; Rent
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Excel (.xlsx)
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Saving...' : 'Save Month Report'}
          </button>
        </div>
      </div>

      {saveNotice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{saveNotice}</span>
        </div>
      )}

      {saveError && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-xs text-red-800">
          {saveError}
        </div>
      )}

      {/* 4-Column Financial KPI Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Actual Income Received</div>
          <div className="font-mono text-lg font-semibold tabular-nums text-slate-900 mt-0.5">
            {formatInr(totals.totalRevenue)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            Gross Billed {formatInr(totals.grossTotalSales)} · {totals.recoveryPct}% realized
          </div>
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Total Monthly Cash Spend</div>
          <div className="font-mono text-lg font-semibold tabular-nums text-slate-900 mt-0.5">
            {formatInr(totals.totalExpenses)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            Food {formatInr(totals.totalFoodCost)} ({totals.foodCostPctOfIncome}%) · Staff{' '}
            {formatInr(totals.payrollAndWelfareTotal)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-medium text-slate-500">Net Realized Profit / Loss</div>
          <div
            className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
              totals.netCashProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatInr(totals.netCashProfit)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            {totals.netMarginPct}% margin · EB-norm {formatInr(totals.normalizedNetProfit)}
          </div>
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-medium text-slate-500">
            Gross-to-Actual Gap &amp; Cash Tally
          </div>
          <div
            className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
              totals.grossVsActualGap > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatInr(totals.grossVsActualGap)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            Drawer Var {draft.counterCashVariance >= 0 ? '+' : ''}
            {formatInr(draft.counterCashVariance)} · Misc {formatInr(totals.miscTotal)}
          </div>
        </div>
      </div>

      {/* 01. Income: Gross POS Sales Billed vs Actual Income Received */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              01. Income — Gross POS Billed vs Actual Received
            </h2>
            <p className="text-xs text-slate-500">
              Compare Petpooja billed totals against real bank credits &amp; counted counter cash to
              spot commission, discount, or drawer leakage
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-700">
            Realized: <span className="font-semibold text-slate-900">{formatInr(totals.totalRevenue)}</span>
            <span aria-hidden="true"> · </span>
            Gap:{' '}
            <span className="font-semibold text-amber-700">
              {formatInr(totals.grossVsActualGap)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* 1A: Gross POS Sales Billed */}
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800">
                1A. Gross Sales Billed (Petpooja Report)
              </h3>
              <button
                type="button"
                onClick={() => updateDraft('grossTotalSales', Math.round(totals.channelSum))}
                className="text-[11px] font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0"
              >
                Sum Channels ({formatInr(totals.channelSum)})
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Total Sales for the Month (Gross POS ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.grossTotalSales || ''}
                  placeholder={String(totals.channelSum || 0)}
                  onChange={(e) =>
                    updateDraft('grossTotalSales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-sm font-semibold font-mono tabular-nums border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Dine-In Sales (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.dineInSales || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('dineInSales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Delivery / Direct Sales (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.takeawaySales || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('takeawaySales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Swiggy Sales — Gross (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.swiggyGrossSales || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('swiggyGrossSales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Zomato Sales — Gross (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.zomatoGrossSales || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('zomatoGrossSales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>
            </div>
          </div>

          {/* 1B: Actual Income Received */}
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800">
                1B. Actual Income Received (Bank Credits &amp; Cash)
              </h3>
              <span className="text-[11px] text-slate-500">Drives Net P&amp;L</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Swiggy Payout Credited to Bank (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.swiggyNetSales || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('swiggyNetSales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Zomato Payout Credited to Bank (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.zomatoNetSales || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('zomatoNetSales', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  UPI Credited Amount (incl. Card &amp; POS Online ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.upiCreditedAmount || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('upiCreditedAmount', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Cash Received at Counters for Bills (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.counterCashReceived || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('counterCashReceived', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Counter Petty Cash Paid Out (Tea/Food/Gas Ref ₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.counterPettyCashSpent || ''}
                  placeholder="0"
                  onChange={(e) =>
                    updateDraft('counterPettyCashSpent', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full text-xs font-mono tabular-nums border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-800 focus:outline-none focus:border-red-700"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    EOD Cash Var (+/- ₹)
                  </label>
                  <input
                    type="number"
                    value={draft.counterCashVariance || ''}
                    placeholder="0"
                    onChange={(e) => updateDraft('counterCashVariance', Number(e.target.value) || 0)}
                    className="w-full text-xs font-mono tabular-nums border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-800 focus:outline-none focus:border-red-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Other Income (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.otherIncome || ''}
                    placeholder="0"
                    onChange={(e) =>
                      updateDraft('otherIncome', Math.max(0, Number(e.target.value) || 0))
                    }
                    className="w-full text-xs font-mono tabular-nums border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-800 focus:outline-none focus:border-red-700"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 02. Store Running Costs (Apart From Food) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              02. Store Running Costs (Apart From Food)
            </h2>
            <p className="text-xs text-slate-500">
              Store rent with paid date, bi-monthly TNEB current bill, commercial gas cylinder log
              with days lasted, and internet/mobile bill
            </p>
          </div>
          <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {formatInr(totals.utilitiesAndRentTotal)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Store Rent + Paid Date */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <label className="block text-xs font-semibold text-slate-800">Store Rent (₹)</label>
            <input
              type="number"
              min={0}
              value={draft.rentCost || ''}
              placeholder="0"
              onChange={(e) => updateDraft('rentCost', Math.max(0, Number(e.target.value) || 0))}
              className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900"
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Paid Date</label>
              <input
                type="date"
                value={draft.rentPaidDate}
                onChange={(e) => updateDraft('rentPaidDate', e.target.value)}
                className="w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
              />
            </div>
          </div>

          {/* Current Bill (Bi-Monthly) + Paid Date */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="flex items-center justify-between gap-1">
              <label className="block text-xs font-semibold text-slate-800">Current Bill (₹)</label>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                Norm: {formatInr(totals.normalizedEbCost)}/mo
              </span>
            </div>
            <input
              type="number"
              min={0}
              value={draft.currentBillAmount || ''}
              placeholder="0"
              onChange={(e) =>
                updateDraft('currentBillAmount', Math.max(0, Number(e.target.value) || 0))
              }
              className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900"
            />
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Paid Date</label>
                <input
                  type="date"
                  value={draft.currentBillPaidDate}
                  onChange={(e) => updateDraft('currentBillPaidDate', e.target.value)}
                  className="w-full text-[11px] font-mono border border-slate-300 rounded-lg px-2 py-1.5 bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-0.5">Cycle Mode</label>
                <select
                  value={draft.currentBillMode}
                  onChange={(e) =>
                    updateDraft('currentBillMode', e.target.value as CurrentBillMode)
                  }
                  className="w-full text-[11px] border border-slate-300 rounded-lg px-1.5 py-1.5 bg-white text-slate-800"
                >
                  <option value="bi_monthly_paid">Bi-Monthly</option>
                  <option value="monthly_accrual">1-Mo Est</option>
                  <option value="no_bill_this_month">No Bill</option>
                </select>
              </div>
            </div>
          </div>

          {/* Internet & Mobile Bill + Paid Date */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <label className="block text-xs font-semibold text-slate-800">
              Internet, Mobile &amp; Water (₹)
            </label>
            <input
              type="number"
              min={0}
              value={draft.waterAndInternetCost || ''}
              placeholder="0"
              onChange={(e) =>
                updateDraft('waterAndInternetCost', Math.max(0, Number(e.target.value) || 0))
              }
              className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900"
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Paid Date</label>
              <input
                type="date"
                value={draft.internetMobilePaidDate}
                onChange={(e) => updateDraft('internetMobilePaidDate', e.target.value)}
                className="w-full text-xs font-mono border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
              />
            </div>
          </div>

          {/* POS & Software */}
          <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
            <label className="block text-xs font-semibold text-slate-800">
              POS &amp; Software Fee (₹)
            </label>
            <input
              type="number"
              min={0}
              value={draft.posAndSoftwareCost || ''}
              placeholder="0"
              onChange={(e) =>
                updateDraft('posAndSoftwareCost', Math.max(0, Number(e.target.value) || 0))
              }
              className="w-full text-xs font-mono tabular-nums border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900"
            />
            <p className="text-[11px] text-slate-500 pt-1">
              Petpooja monthly / annual amortized fee or printer maintenance.
            </p>
          </div>
        </div>

        {/* Itemized Commercial Gas Purchases */}
        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">
                Commercial Gas Purchases (Tracks Cylinder Duration)
              </h3>
              <p className="text-[11px] text-slate-500">
                {totals.gasCylindersTotal} cylinders · Total{' '}
                <span className="font-mono font-semibold text-slate-800 tabular-nums">
                  {formatInr(totals.gasTotal)}
                </span>
                {gasDaysLastedById.avgDays !== null && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>Avg {gasDaysLastedById.avgDays} days between buys</span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={addGasRow}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Gas Buy
            </button>
          </div>

          {draft.gasEntries.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
              <span className="text-xs text-slate-500">
                No itemized gas buys yet. Click &ldquo;Add Gas Buy&rdquo; to log each bought date and
                automatically measure how many days each cylinder lasted, or enter a quick total:
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  aria-label="Gas cylinders count"
                  value={draft.gasCylindersCount || ''}
                  placeholder="Cyls"
                  onChange={(e) =>
                    updateDraft('gasCylindersCount', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-16 text-xs font-mono tabular-nums text-right border border-slate-300 rounded px-2 py-1 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  aria-label="Gas cost"
                  value={draft.gasCost || ''}
                  placeholder="₹ Amount"
                  onChange={(e) =>
                    updateDraft('gasCost', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-28 text-xs font-mono tabular-nums text-right border border-slate-300 rounded px-2 py-1 bg-white"
                />
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                    <th className="py-2 px-2.5 font-medium">Bought Date</th>
                    <th className="py-2 px-2.5 font-medium">Paid Date (Auto)</th>
                    <th className="py-2 px-2.5 font-medium text-right">Cylinders</th>
                    <th className="py-2 px-2.5 font-medium">Bill # (Opt)</th>
                    <th className="py-2 px-2.5 font-medium">Lasted vs Prev Buy</th>
                    <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                    <th className="py-2 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.gasEntries.map((row, idx) => {
                    const daysLasted = gasDaysLastedById.map[row.id];
                    return (
                      <tr key={row.id}>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="date"
                            value={row.boughtDate}
                            onChange={(e) => updateGasRow(idx, { boughtDate: e.target.value })}
                            className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="date"
                            value={row.paidDate}
                            onChange={(e) => updateGasRow(idx, { paidDate: e.target.value })}
                            className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={row.cylindersCount || ''}
                            placeholder="1"
                            onChange={(e) =>
                              updateGasRow(idx, {
                                cylindersCount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={row.billNumber}
                            placeholder="Optional"
                            onChange={(e) => updateGasRow(idx, { billNumber: e.target.value })}
                            className="w-full min-w-[90px] text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5 font-mono tabular-nums text-slate-600">
                          {daysLasted === null || daysLasted === undefined
                            ? 'First buy'
                            : `${daysLasted} day${daysLasted === 1 ? '' : 's'}`}
                        </td>
                        <td className="py-1.5 px-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={row.amount || ''}
                            placeholder="0"
                            onChange={(e) =>
                              updateGasRow(idx, {
                                amount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            aria-label="Remove gas purchase"
                            onClick={() =>
                              updateDraft(
                                'gasEntries',
                                draft.gasEntries.filter((_, i) => i !== idx)
                              )
                            }
                            className="p-1 text-slate-400 hover:text-red-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* 03. Food Cost: Weekly Franchise Indents, RK Agency, Lettuce, Buns & Bread, Oil */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              03. Food Cost (Franchise POs, RK Agency &amp; Itemized Fresh Buys)
            </h2>
            <p className="text-xs text-slate-500">
              Weekly franchise indents, urgent local RK Agency frozen buys, and dated purchases for
              lettuce, buns &amp; bread, and cooking oil
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-700">
            Total Food:{' '}
            <span className="font-semibold text-slate-900">{formatInr(totals.totalFoodCost)}</span>
            <span aria-hidden="true"> · </span>
            <span>{totals.foodCostPctOfIncome}% of income</span>
          </div>
        </div>

        {/* 3A & 3B: Weekly Franchise Indent & RK Agency */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Weekly Franchise Indent */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-800">Weekly Franchise Indents</h3>
                <p className="text-[11px] text-slate-500">
                  Total:{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatInr(totals.poTotal)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={addPoRow}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Week PO
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                    <th className="py-2 px-2.5 font-medium">Week</th>
                    <th className="py-2 px-2.5 font-medium">Date</th>
                    <th className="py-2 px-2.5 font-medium">Bill #</th>
                    <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                    <th className="py-2 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.weeklyPoEntries.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          value={row.weekLabel}
                          onChange={(e) =>
                            updateDraft(
                              'weeklyPoEntries',
                              draft.weeklyPoEntries.map((r, i) =>
                                i === idx ? { ...r, weekLabel: e.target.value } : r
                              )
                            )
                          }
                          className="w-20 text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) =>
                            updateDraft(
                              'weeklyPoEntries',
                              draft.weeklyPoEntries.map((r, i) =>
                                i === idx ? { ...r, date: e.target.value } : r
                              )
                            )
                          }
                          className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          value={row.poNumber}
                          placeholder="Bill / PO #"
                          onChange={(e) =>
                            updateDraft(
                              'weeklyPoEntries',
                              draft.weeklyPoEntries.map((r, i) =>
                                i === idx ? { ...r, poNumber: e.target.value } : r
                              )
                            )
                          }
                          className="w-full min-w-[90px] text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          value={row.amount || ''}
                          placeholder="0"
                          onChange={(e) =>
                            updateDraft(
                              'weeklyPoEntries',
                              draft.weeklyPoEntries.map((r, i) =>
                                i === idx
                                  ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) }
                                  : r
                              )
                            )
                          }
                          className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          aria-label="Remove PO row"
                          onClick={() =>
                            updateDraft(
                              'weeklyPoEntries',
                              draft.weeklyPoEntries.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* RK Agency Urgent Frozen Buys */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-800">
                  RK Agency (Local Emergency Frozen)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Total:{' '}
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatInr(totals.rkTotal)}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{totals.rkSharePct}% of food stock</span>
                </p>
              </div>
              <button
                type="button"
                onClick={addRkRow}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add RK Buy
              </button>
            </div>

            {draft.rkAgencyEntries.length === 0 ? (
              <div className="border border-slate-200 rounded-lg bg-slate-50 p-4 text-xs text-slate-500 flex items-center justify-between gap-3">
                <span>No urgent RK Agency purchases logged this month.</span>
                <button
                  type="button"
                  onClick={addRkRow}
                  className="text-xs font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0"
                >
                  Log First Entry
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                      <th className="py-2 px-2.5 font-medium">Date</th>
                      <th className="py-2 px-2.5 font-medium">Bill # (Opt)</th>
                      <th className="py-2 px-2.5 font-medium">Item(s)</th>
                      <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                      <th className="py-2 px-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.rkAgencyEntries.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) =>
                              updateDraft(
                                'rkAgencyEntries',
                                draft.rkAgencyEntries.map((r, i) =>
                                  i === idx ? { ...r, date: e.target.value } : r
                                )
                              )
                            }
                            className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={row.invoiceNo}
                            placeholder="Optional"
                            onChange={(e) =>
                              updateDraft(
                                'rkAgencyEntries',
                                draft.rkAgencyEntries.map((r, i) =>
                                  i === idx ? { ...r, invoiceNo: e.target.value } : r
                                )
                              )
                            }
                            className="w-24 text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5">
                          <input
                            type="text"
                            value={row.itemDescription}
                            placeholder="Wings, nuggets, fries..."
                            onChange={(e) =>
                              updateDraft(
                                'rkAgencyEntries',
                                draft.rkAgencyEntries.map((r, i) =>
                                  i === idx ? { ...r, itemDescription: e.target.value } : r
                                )
                              )
                            }
                            className="w-full min-w-[120px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={row.amount || ''}
                            placeholder="0"
                            onChange={(e) =>
                              updateDraft(
                                'rkAgencyEntries',
                                draft.rkAgencyEntries.map((r, i) =>
                                  i === idx
                                    ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) }
                                    : r
                                )
                              )
                            }
                            className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            aria-label="Remove RK Agency row"
                            onClick={() =>
                              updateDraft(
                                'rkAgencyEntries',
                                draft.rkAgencyEntries.filter((_, i) => i !== idx)
                              )
                            }
                            className="p-1 text-slate-400 hover:text-red-700"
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
        </div>

        {/* Itemized Lettuce, Buns & Bread, Oil */}
        <PerishableLogSection
          title="Lettuce Purchases"
          subtitle="Bought 3–4 times a month · Paid date auto-defaults to buy date"
          unitColumnLabel="Kilos / Balls"
          unitPlaceholder="e.g. 6 kg / 12 balls"
          monthKey={selectedMonth}
          entries={draft.lettuceEntries}
          legacyFallbackCost={draft.lettuceCost}
          onChange={(next) => updateDraft('lettuceEntries', next)}
          onLegacyFallbackChange={(val) => updateDraft('lettuceCost', val)}
        />

        <PerishableLogSection
          title="Buns & Bread Purchases"
          subtitle="Local bakery supply · Paid date auto-defaults to buy date"
          unitColumnLabel="Qty / Packs"
          unitPlaceholder="e.g. 40 packs"
          monthKey={selectedMonth}
          entries={draft.bunBreadEntries}
          legacyFallbackCost={draft.bunBreadCost}
          onChange={(next) => updateDraft('bunBreadEntries', next)}
          onLegacyFallbackChange={(val) => updateDraft('bunBreadCost', val)}
        />

        <PerishableLogSection
          title="Cooking Oil Purchases"
          subtitle="Fryer oil tins/pouches · Paid date auto-defaults to buy date"
          unitColumnLabel="Liters / Tins"
          unitPlaceholder="e.g. 2 tins (30L)"
          monthKey={selectedMonth}
          entries={draft.oilEntries}
          legacyFallbackCost={draft.oilCost}
          onChange={(next) => updateDraft('oilEntries', next)}
          onLegacyFallbackChange={(val) => updateDraft('oilCost', val)}
        />

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-800">
              Other Fresh Veggies, Dairy, Onion, Tomato &amp; Ice
            </h3>
            <p className="text-[11px] text-slate-500">
              Monthly total for miscellaneous daily local kitchen produce
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Amount (₹)</span>
            <input
              type="number"
              min={0}
              value={draft.otherLocalVeggiesCost || ''}
              placeholder="0"
              onChange={(e) =>
                updateDraft('otherLocalVeggiesCost', Math.max(0, Number(e.target.value) || 0))
              }
              className="w-32 text-xs font-mono tabular-nums text-right border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
            />
          </div>
        </div>
      </section>

      {/* 04. Employee Salaries, Leaves/OT, Incentives & Advances */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              04. Employee Salaries, Incentives &amp; Advances
            </h2>
            <p className="text-xs text-slate-500">
              Enter base salary, leaves/overtime notes, manual calculated salary, benefits,
              incentives, and itemized mid-month advances per employee
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              Total: {formatInr(totals.payrollAndWelfareTotal)}
            </span>
            <button
              type="button"
              onClick={addSalaryRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Employee
            </button>
          </div>
        </div>

        {draft.salaryEntries.length === 0 ? (
          <div className="border border-slate-200 rounded-lg bg-slate-50 p-5 text-center space-y-2">
            <p className="text-xs text-slate-600">
              No employees added for {getMonthLabel(selectedMonth)} yet.
            </p>
            <button
              type="button"
              onClick={addSalaryRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-100"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Employee
            </button>
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
            {draft.salaryEntries.map((emp, idx) => {
              const empAdvancesSum = (emp.advances || []).reduce(
                (s, a) => s + (Number(a.amount) || 0),
                0
              );
              const empNet = computeSalaryNet(emp);
              return (
                <div key={emp.id} className="p-4 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">
                        Employee #{idx + 1}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Net Payable:{' '}
                        <strong className="text-slate-900">{formatInr(empNet)}</strong>
                      </span>
                      {empAdvancesSum > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-amber-700">
                            Advances -{formatInr(empAdvancesSum)}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => addAdvanceToEmployee(idx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        Add Advance
                      </button>
                      <button
                        type="button"
                        aria-label="Remove employee"
                        onClick={() =>
                          updateDraft(
                            'salaryEntries',
                            draft.salaryEntries.filter((_, i) => i !== idx)
                          )
                        }
                        className="p-1 text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Name</label>
                      <input
                        type="text"
                        value={emp.employeeName}
                        placeholder="Employee name"
                        onChange={(e) => updateSalaryRow(idx, { employeeName: e.target.value })}
                        className="w-full text-xs border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Role</label>
                      <input
                        type="text"
                        value={emp.role}
                        placeholder="Kitchen / Billing"
                        onChange={(e) => updateSalaryRow(idx, { role: e.target.value })}
                        className="w-full text-xs border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Salary Paid Date
                      </label>
                      <input
                        type="date"
                        value={emp.paidDate}
                        onChange={(e) => updateSalaryRow(idx, { paidDate: e.target.value })}
                        className="w-full text-xs font-mono border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Base Salary (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={emp.baseSalary || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateSalaryRow(idx, {
                            baseSalary: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Leaves (Days)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={31}
                        value={emp.leavesDays || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateSalaryRow(idx, {
                            leavesDays: Math.max(0, Math.min(31, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Overtime Info
                      </label>
                      <input
                        type="text"
                        value={emp.overtimeInfo}
                        placeholder="e.g. +8 hrs / 2 shifts"
                        onChange={(e) => updateSalaryRow(idx, { overtimeInfo: e.target.value })}
                        className="w-full text-xs border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                        Calculated Salary (Manual ₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={emp.calculatedSalary || ''}
                        placeholder="After leaves & OT"
                        onChange={(e) =>
                          updateSalaryRow(idx, {
                            calculatedSalary: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono font-semibold tabular-nums text-right border border-slate-300 rounded px-2 py-1.5 bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Benefits / Allowances (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={emp.allowancesAndBenefits || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateSalaryRow(idx, {
                            allowancesAndBenefits: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Incentives (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={emp.incentives || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateSalaryRow(idx, {
                            incentives: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">
                        Other Deductions (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={emp.deductions || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateSalaryRow(idx, {
                            deductions: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1.5 bg-white"
                      />
                    </div>
                    <div className="flex flex-col justify-end pb-1 text-right">
                      <span className="text-[11px] text-slate-500">Net Payable</span>
                      <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                        {formatInr(empNet)}
                      </span>
                    </div>
                  </div>

                  {/* Nested Salary Advances List */}
                  {(emp.advances || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-100 space-y-1.5">
                      <div className="text-[11px] font-medium text-slate-600">
                        Advances Given ({emp.advances.length})
                      </div>
                      <div className="space-y-1.5">
                        {emp.advances.map((adv, advIdx) => (
                          <div
                            key={adv.id}
                            className="flex flex-wrap items-center gap-2 bg-slate-50 px-2.5 py-1.5 rounded-md"
                          >
                            <input
                              type="date"
                              aria-label="Advance paid date"
                              value={adv.paidDate}
                              onChange={(e) =>
                                updateAdvanceRow(idx, advIdx, { paidDate: e.target.value })
                              }
                              className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                            />
                            <input
                              type="text"
                              aria-label="Advance note"
                              value={adv.note}
                              placeholder="Reason / note (e.g. mid-month cash)"
                              onChange={(e) =>
                                updateAdvanceRow(idx, advIdx, { note: e.target.value })
                              }
                              className="flex-1 min-w-[140px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                            />
                            <input
                              type="number"
                              min={0}
                              aria-label="Advance amount"
                              value={adv.amount || ''}
                              placeholder="₹ Amount"
                              onChange={(e) =>
                                updateAdvanceRow(idx, advIdx, {
                                  amount: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                            />
                            <button
                              type="button"
                              aria-label="Remove advance"
                              onClick={() => removeAdvanceRow(idx, advIdx)}
                              className="p-1 text-slate-400 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Staff Welfare &amp; General Allowances (Tea, Staff Meals, Room Rent, Uniforms):
          </div>
          <div className="flex items-center gap-3">
            <input
              type="number"
              min={0}
              aria-label="Staff welfare cost"
              value={draft.staffWelfareCost || ''}
              placeholder="0"
              onChange={(e) =>
                updateDraft('staffWelfareCost', Math.max(0, Number(e.target.value) || 0))
              }
              className="w-32 text-xs font-mono tabular-nums text-right border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
            />
          </div>
        </div>
      </section>

      {/* 05. Store Expenses */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              05. Store Expenses (Electrics, Repairs, Cleaning, Bike/Petrol &amp; Others)
            </h2>
            <p className="text-xs text-slate-500">
              Select &ldquo;Others (Specify)&rdquo; in Category to type a custom expense label
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {formatInr(totals.storeOpsTotal)}
            </span>
            <button
              type="button"
              onClick={() => addExpenseRow('repair_service')}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Expense
            </button>
          </div>
        </div>

        {draft.expenseEntries.length === 0 ? (
          <div className="border border-slate-200 rounded-lg bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              No store expenses logged this month.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => addExpenseRow('electrics')}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100"
              >
                + Electrics
              </button>
              <button
                type="button"
                onClick={() => addExpenseRow('cleaning_vim')}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100"
              >
                + Vim / Cleaning
              </button>
              <button
                type="button"
                onClick={() => addExpenseRow('bike_petrol')}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100"
              >
                + Bike &amp; Petrol
              </button>
              <button
                type="button"
                onClick={() => addExpenseRow('other')}
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100"
              >
                + Others
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                  <th className="py-2 px-2.5 font-medium">Date</th>
                  <th className="py-2 px-2.5 font-medium">Category</th>
                  <th className="py-2 px-2.5 font-medium">Others Label</th>
                  <th className="py-2 px-2.5 font-medium">Description</th>
                  <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                  <th className="py-2 px-2 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draft.expenseEntries.map((row, idx) => (
                  <tr key={row.id}>
                    <td className="py-1.5 px-2.5">
                      <input
                        type="date"
                        value={row.date}
                        onChange={(e) =>
                          updateDraft(
                            'expenseEntries',
                            draft.expenseEntries.map((r, i) =>
                              i === idx ? { ...r, date: e.target.value } : r
                            )
                          )
                        }
                        className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2.5">
                      <select
                        value={row.category}
                        onChange={(e) =>
                          updateDraft(
                            'expenseEntries',
                            draft.expenseEntries.map((r, i) =>
                              i === idx
                                ? { ...r, category: e.target.value as StoreExpenseCategory }
                                : r
                            )
                          )
                        }
                        className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                      >
                        {EXPENSE_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 px-2.5">
                      <input
                        type="text"
                        disabled={row.category !== 'other'}
                        value={row.category === 'other' ? row.otherCategoryName : ''}
                        placeholder={row.category === 'other' ? 'Type category...' : '—'}
                        onChange={(e) =>
                          updateDraft(
                            'expenseEntries',
                            draft.expenseEntries.map((r, i) =>
                              i === idx ? { ...r, otherCategoryName: e.target.value } : r
                            )
                          )
                        }
                        className="w-full min-w-[120px] text-xs border border-slate-200 rounded px-2 py-1 bg-white disabled:bg-slate-50 disabled:text-slate-400"
                      />
                    </td>
                    <td className="py-1.5 px-2.5">
                      <input
                        type="text"
                        value={row.description}
                        placeholder="Details / vendor"
                        onChange={(e) =>
                          updateDraft(
                            'expenseEntries',
                            draft.expenseEntries.map((r, i) =>
                              i === idx ? { ...r, description: e.target.value } : r
                            )
                          )
                        }
                        className="w-full min-w-[160px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        value={row.amount || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateDraft(
                            'expenseEntries',
                            draft.expenseEntries.map((r, i) =>
                              i === idx
                                ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) }
                                : r
                            )
                          )
                        }
                        className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <button
                        type="button"
                        aria-label="Remove expense row"
                        onClick={() =>
                          updateDraft(
                            'expenseEntries',
                            draft.expenseEntries.filter((_, i) => i !== idx)
                          )
                        }
                        className="p-1 text-slate-400 hover:text-red-700"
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
      </section>

      {/* 06. Marketing Costs */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              06. Marketing Costs (Instagram Ads, Posters, Flyers &amp; Promos)
            </h2>
            <p className="text-xs text-slate-500">
              Monthly ad spend &amp; creative print costs (also visible in the Marketing ROI tab)
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {formatInr(totals.marketingTotal)}
            </span>
            <button
              type="button"
              onClick={addMarketingRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Marketing Entry
            </button>
          </div>
        </div>

        {draft.marketingEntries.length === 0 ? (
          <div className="border border-slate-200 rounded-lg bg-slate-50 p-4 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              No marketing entries logged for {getMonthLabel(selectedMonth)}.
            </span>
            <button
              type="button"
              onClick={addMarketingRow}
              className="text-xs font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0"
            >
              Log First Entry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                  <th className="py-2 px-2.5 font-medium">Date</th>
                  <th className="py-2 px-2.5 font-medium">Channel</th>
                  <th className="py-2 px-2.5 font-medium">Campaign / Poster / Ad Details</th>
                  <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                  <th className="py-2 px-2 w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {draft.marketingEntries.map((row, idx) => (
                  <tr key={row.id}>
                    <td className="py-1.5 px-2.5">
                      <input
                        type="date"
                        value={row.date}
                        onChange={(e) =>
                          updateDraft(
                            'marketingEntries',
                            draft.marketingEntries.map((r, i) =>
                              i === idx ? { ...r, date: e.target.value } : r
                            )
                          )
                        }
                        className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2.5">
                      <select
                        value={row.channel}
                        onChange={(e) =>
                          updateDraft(
                            'marketingEntries',
                            draft.marketingEntries.map((r, i) =>
                              i === idx
                                ? { ...r, channel: e.target.value as MarketingChannel }
                                : r
                            )
                          )
                        }
                        className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                      >
                        {MARKETING_CHANNELS.map((ch) => (
                          <option key={ch} value={ch}>
                            {ch}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-1.5 px-2.5">
                      <input
                        type="text"
                        value={row.campaign}
                        placeholder="e.g. Weekend combo Reel boost / Flex banner"
                        onChange={(e) =>
                          updateDraft(
                            'marketingEntries',
                            draft.marketingEntries.map((r, i) =>
                              i === idx ? { ...r, campaign: e.target.value } : r
                            )
                          )
                        }
                        className="w-full min-w-[200px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        value={row.amount || ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateDraft(
                            'marketingEntries',
                            draft.marketingEntries.map((r, i) =>
                              i === idx
                                ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) }
                                : r
                            )
                          )
                        }
                        className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                      />
                    </td>
                    <td className="py-1.5 px-2 text-center">
                      <button
                        type="button"
                        aria-label="Remove marketing row"
                        onClick={() =>
                          updateDraft(
                            'marketingEntries',
                            draft.marketingEntries.filter((_, i) => i !== idx)
                          )
                        }
                        className="p-1 text-slate-400 hover:text-red-700"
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
      </section>

      {/* 07. Miscellaneous Expenses with Topic Insights */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              07. Miscellaneous Expenses (Topic &amp; Reason Audit)
            </h2>
            <p className="text-xs text-slate-500">
              Capture every out-of-pattern spend with Bill #, Topic, and Reason to uncover hidden
              monthly cash leaks
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {formatInr(totals.miscTotal)}
            </span>
            <button
              type="button"
              onClick={addMiscRow}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Misc Expense
            </button>
          </div>
        </div>

        <datalist id="misc-topic-suggestions">
          {MISC_TOPIC_SUGGESTIONS.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>

        {draft.miscEntries.length === 0 ? (
          <div className="border border-slate-200 rounded-lg bg-slate-50 p-4 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              No miscellaneous expenses logged yet.
            </span>
            <button
              type="button"
              onClick={addMiscRow}
              className="text-xs font-medium text-red-700 hover:text-red-800 whitespace-nowrap shrink-0"
            >
              Log First Entry
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                    <th className="py-2 px-2.5 font-medium">Date</th>
                    <th className="py-2 px-2.5 font-medium">Bill # (Opt)</th>
                    <th className="py-2 px-2.5 font-medium">Topic</th>
                    <th className="py-2 px-2.5 font-medium">Description / Reason</th>
                    <th className="py-2 px-2.5 font-medium text-right">Amount (₹)</th>
                    <th className="py-2 px-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {draft.miscEntries.map((row, idx) => (
                    <tr key={row.id}>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) =>
                            updateDraft(
                              'miscEntries',
                              draft.miscEntries.map((r, i) =>
                                i === idx ? { ...r, date: e.target.value } : r
                              )
                            )
                          }
                          className="text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          value={row.billNumber}
                          placeholder="Bill #"
                          onChange={(e) =>
                            updateDraft(
                              'miscEntries',
                              draft.miscEntries.map((r, i) =>
                                i === idx ? { ...r, billNumber: e.target.value } : r
                              )
                            )
                          }
                          className="w-24 text-xs font-mono border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          list="misc-topic-suggestions"
                          value={row.topic}
                          placeholder="e.g. Pest Control"
                          onChange={(e) =>
                            updateDraft(
                              'miscEntries',
                              draft.miscEntries.map((r, i) =>
                                i === idx ? { ...r, topic: e.target.value } : r
                              )
                            )
                          }
                          className="w-full min-w-[130px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5">
                        <input
                          type="text"
                          value={row.description}
                          placeholder="Why this expense happened..."
                          onChange={(e) =>
                            updateDraft(
                              'miscEntries',
                              draft.miscEntries.map((r, i) =>
                                i === idx ? { ...r, description: e.target.value } : r
                              )
                            )
                          }
                          className="w-full min-w-[180px] text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          value={row.amount || ''}
                          placeholder="0"
                          onChange={(e) =>
                            updateDraft(
                              'miscEntries',
                              draft.miscEntries.map((r, i) =>
                                i === idx
                                  ? { ...r, amount: Math.max(0, Number(e.target.value) || 0) }
                                  : r
                              )
                            )
                          }
                          className="w-24 text-xs font-mono tabular-nums text-right border border-slate-200 rounded px-2 py-1 bg-white"
                        />
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          aria-label="Remove misc row"
                          onClick={() =>
                            updateDraft(
                              'miscEntries',
                              draft.miscEntries.filter((_, i) => i !== idx)
                            )
                          }
                          className="p-1 text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totals.miscByTopic.length > 0 && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                <span className="font-medium text-slate-800">Topic Breakdown:</span>
                {totals.miscByTopic.map((item) => (
                  <span key={item.topic} className="font-mono tabular-nums">
                    {item.topic}: <strong className="text-slate-900">{formatInr(item.amount)}</strong>{' '}
                    ({item.count})
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* 08. Owner Notes & Ask Arivu CTA */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex-1 space-y-1.5">
          <label htmlFor="owner-month-notes" className="block text-xs font-semibold text-slate-800">
            08. Owner Closing Notes &amp; Leakage Observations ({getMonthLabel(selectedMonth)})
          </label>
          <textarea
            id="owner-month-notes"
            rows={2}
            value={draft.notes}
            placeholder="Record drawer differences, pending bills, stock waste, or items to investigate next month..."
            onChange={(e) => updateDraft('notes', e.target.value)}
            className="w-full text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-900 focus:outline-none focus:border-red-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onAskArivuAboutMonth(
                `Audit my ${getMonthLabel(selectedMonth)} (${selectedMonth}) Owner Report. Check the gap between Gross POS Sales (${formatInr(totals.grossTotalSales)}) vs Actual Income Received (${formatInr(totals.totalRevenue)}), Counter Cash variance (${formatInr(draft.counterCashVariance)}), Gas cylinder days lasted, RK Agency emergency frozen share (${totals.rkSharePct}%), Employee advances/incentives, and Miscellaneous expenses (${formatInr(totals.miscTotal)}) to tell me exactly where money leaked and how to fix it.`
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Audit {getMonthLabel(selectedMonth)} Leaks with Arivu
          </button>
        </div>
      </section>
    </div>
  );
};
