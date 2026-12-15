import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Download,
  Edit3,
  Import,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CommissionAudit,
  FoodCostCatalog,
  MarketingCampaign,
  MarketingCampaignChannel,
  MarketingCampaignStatus,
  MonthlyReport,
  SalesBatch,
} from '../types/arivu';

interface MarketingDashboardViewProps {
  campaigns: MarketingCampaign[];
  monthlyReports: MonthlyReport[];
  commissionAudits: CommissionAudit[];
  foodCostCatalogs: FoodCostCatalog[];
  salesBatches: SalesBatch[];
  onSaveCampaign: (
    campaign: Omit<MarketingCampaign, 'id' | 'ownerUid'> & { id?: string }
  ) => Promise<MarketingCampaign>;
  onDeleteCampaign: (campaignId: string) => Promise<void>;
  onAskArivuAboutMarketing: (prompt: string) => void;
}

const CHANNELS: MarketingCampaignChannel[] = [
  'Instagram Ads',
  'Posters & Print',
  'Flyers & Banners',
  'Swiggy/Zomato Ads',
  'WhatsApp / QR Direct',
  'Factory & Local Outreach',
  'Other Promo',
];

const STATUS_LABELS: Record<MarketingCampaignStatus, string> = {
  active: 'Active',
  completed: 'Completed',
  planned: 'Planned',
};

const formatInr = (val: number) => `₹${Math.round(val).toLocaleString('en-IN')}`;
const formatInt = (val: number) => Math.round(val).toLocaleString('en-IN');

function getDefaultCommissionForChannel(ch: MarketingCampaignChannel): number {
  return ch === 'Swiggy/Zomato Ads' ? 28 : 0;
}

function createEmptyCampaignForm(
  defaultFoodCostPct: number,
  defaultMonthKey: string
): Omit<MarketingCampaign, 'id' | 'ownerUid'> & { id?: string } {
  return {
    campaignName: '',
    channel: 'Instagram Ads',
    status: 'active',
    monthKey: defaultMonthKey,
    startDate: `${defaultMonthKey}-01`,
    endDate: '',
    spendAmount: 0,
    promoCode: '',
    impressions: 0,
    clicks: 0,
    redemptions: 0,
    attributedRevenue: 0,
    foodCostPct: defaultFoodCostPct,
    channelCommissionPct: 0,
    geoRadiusKm: 3,
    targetAudience: 'Tirupur 3km families & factory staff',
    notes: '',
  };
}

function calcCampaignMetrics(c: MarketingCampaign) {
  const spend = Number(c.spendAmount) || 0;
  const rev = Number(c.attributedRevenue) || 0;
  const orders = Number(c.redemptions) || 0;
  const foodCostPct = Math.max(0, Math.min(100, Number(c.foodCostPct) || 0));
  const commPct = Math.max(0, Math.min(100, Number(c.channelCommissionPct) || 0));
  const contributionMarginRate = Math.max(0, 1 - foodCostPct / 100 - commPct / 100);
  const grossContribution = rev * contributionMarginRate;
  const netProfitAfterAd = grossContribution - spend;
  const grossRoas = spend > 0 ? rev / spend : 0;
  const netRoiPct = spend > 0 ? (netProfitAfterAd / spend) * 100 : 0;
  const cpo = orders > 0 ? spend / orders : 0;
  const ctrPct = c.impressions > 0 ? (c.clicks / c.impressions) * 100 : 0;
  return {
    spend,
    rev,
    orders,
    contributionMarginRate,
    grossContribution,
    netProfitAfterAd,
    grossRoas,
    netRoiPct,
    cpo,
    ctrPct,
  };
}

interface SimulatorBenchmark {
  id: string;
  label: string;
  subtitle: string;
  estimatedCpoInr: number;
  commissionPct: number;
  benchmarkNote: string;
}

const INDIA_QSR_BENCHMARKS: SimulatorBenchmark[] = [
  {
    id: 'ig_geo',
    label: 'Instagram 3–5 km Geo Reels',
    subtitle: 'Meta CPM ₹80–₹180 · Boosted organic Reel + Petpooja coupon',
    estimatedCpoInr: 72,
    commissionPct: 0,
    benchmarkNote: 'Reddit consensus: push to WhatsApp/counter pickup to avoid aggregator tax.',
  },
  {
    id: 'swiggy_zomato',
    label: 'Swiggy / Zomato Boost Ads',
    subtitle: 'India QSR CPO ₹40–₹65 · High buyer intent, ~28% commission deduction',
    estimatedCpoInr: 55,
    commissionPct: 28,
    benchmarkNote: 'Platform shows 4x–6x gross ROAS, but net margin shrinks fast after 28% fees.',
  },
  {
    id: 'posters_factory',
    label: 'Posters & Factory / Gym Drops',
    subtitle: 'Hyper-local "People Magnet" flyers + QR combo at garment units',
    estimatedCpoInr: 85,
    commissionPct: 0,
    benchmarkNote: 'Skip random residential mailboxes (<0.5% conv.); target shift gates & salons.',
  },
  {
    id: 'whatsapp_qr',
    label: 'Owned WhatsApp & Counter QR',
    subtitle: 'Repeat pickup blasts ("Free fries / rainy day combo") · Near-zero ad cost',
    estimatedCpoInr: 22,
    commissionPct: 0,
    benchmarkNote: 'Highest long-term QSR ROI: converts 1x aggregator diners into direct regulars.',
  },
];

interface PlaybookCard {
  index: string;
  title: string;
  sourceNote: string;
  headlineRule: string;
  bullets: string[];
  arivuPrompt: string;
}

const REDDIT_AND_QSR_PLAYBOOK: PlaybookCard[] = [
  {
    index: '01',
    title: 'Fix Attribution Before Spending: The Trackable Hook Rule',
    sourceNote: 'r/restaurantowners · r/marketing consensus',
    headlineRule:
      'Customers often see an Instagram Reel on Tuesday and walk in on Friday. Without a unique Petpooja coupon code or QR voucher, your ad spend looks like zero ROI.',
    bullets: [
      'Never boost static Canva posters of burgers—organic aesthetic posts yield near-zero new footfall.',
      'Film a 12-second sizzling kitchen/crunch assembly Reel; only put ad money behind Reels that already got high organic shares/saves.',
      'Attach a zero-ambiguity offer ("Show code MNE-IG for free crispy strips/dip with any ₹249+ dine-in combo") so counter staff tag it on Petpooja.',
    ],
    arivuPrompt:
      'Using our Marketing ROI and Food Cost data, draft 3 high-converting 15-second Instagram Reel scripts (in crisp English + Tirupur Tamil hooks) with trackable Petpooja coupon codes that stay profitable after food cost.',
  },
  {
    index: '02',
    title: 'Swiggy & Zomato Ads vs. Instagram 3–5 km Geo-Targeting',
    sourceNote: 'India QSR ad benchmarks · Tirupur aggregator audit',
    headlineRule:
      'Aggregator ads deliver the cheapest immediate Cost Per Order (₹40–₹65), yet platform "5x ROAS" hides 18–28% commission + GST + packaging cost.',
    bullets: [
      'Use Swiggy/Zomato Boost selectively for top-margin buckets & combos or slower weekday lunches (12:30–3 PM) rather than burning budget during peak organic dinner hours.',
      'Run Meta geo-fenced ads strictly in a 3–5 km pin around your Tirupur outlet—QSR diners rarely drive 12 km for routine fried chicken.',
      'Drop a physical "20% Off Direct Pickup / Free Fries" QR card inside every Swiggy & Zomato bag to convert rented aggregator buyers into commission-free regulars.',
    ],
    arivuPrompt:
      'Analyze our Swiggy/Zomato discount & ad burn alongside our tracked marketing campaigns and suggest an exact ₹ monthly split between Swiggy/Zomato Boost and 3km Instagram geo-ads.',
  },
  {
    index: '03',
    title: 'Hyper-Local Print & Tirupur "People Magnet" Distribution',
    sourceNote: 'Restaurateur field testing · Tirupur market fit',
    headlineRule:
      'Blanket residential flyer drops usually return under 0.5% and lose money on print + boy labor. Put printed offers where people talk daily.',
    bullets: [
      'Target Tirupur knitwear/export factory shift gates (lunch & 6 PM evening snack breaks), nearby colleges, gyms, and salons within 2 km.',
      'Spend ₹400 on hot tasting boxes for staff at 5 busy nearby shops/salons instead of printing 3,000 random house-to-house leaflets.',
      'Print QR codes on posters linking straight to your Google Maps directions + Dine-In WhatsApp pre-order combo menu.',
    ],
    arivuPrompt:
      'Design a Tirupur hyper-local poster & factory-gate QR campaign for our Meat N Eat outlet targeting garment staff lunch/evening shifts with profitable ₹99–₹199 combo pricing.',
  },
  {
    index: '04',
    title: 'Owned Audience & Google Maps Ratings Multiply Every Rupee',
    sourceNote: 'r/restaurant veterans · Local QSR survival rule',
    headlineRule:
      'Marketing accelerates a good kitchen and exposes a slow one. Fresh Google Maps reviews + a counter WhatsApp list outperform paid ads on ROI.',
    bullets: [
      'Put a clean table/counter QR: "Rate us / join WhatsApp VIP list for a free peri-peri dip or cold drink on your next direct visit."',
      'Send 1 crisp WhatsApp broadcast per week (e.g., Friday evening bucket deal or rainy-day takeaway BOGO)—typical repeat ROI beats paid ads by 3x–5x.',
      'Track Tirupur Google Maps competitor ratings (KFC & other Meat N Eat outlets) so paid traffic never lands on an outdated menu or stale photos.',
    ],
    arivuPrompt:
      'Check our Tirupur competitor ratings and channel mix, and create a WhatsApp counter-QR repeat-customer script plus a weekly broadcast calendar to grow Dine-In share above 45%.',
  },
];

export const MarketingDashboardView: React.FC<MarketingDashboardViewProps> = ({
  campaigns,
  monthlyReports,
  commissionAudits,
  foodCostCatalogs,
  salesBatches,
  onSaveCampaign,
  onDeleteCampaign,
  onAskArivuAboutMarketing,
}) => {
  const defaultFoodCostPct = useMemo(() => {
    const firstValid = foodCostCatalogs.find((c) => c.avgFoodCostPct > 0);
    return firstValid ? Math.round(firstValid.avgFoodCostPct * 10) / 10 : 38;
  }, [foodCostCatalogs]);

  const derivedAvgTicket = useMemo(() => {
    const valid = salesBatches.find((b) => b.totalGross > 0 && b.rowCount > 0);
    if (valid) {
      const aov = Math.round(valid.totalGross / valid.rowCount);
      if (aov >= 120 && aov <= 1500) return aov;
    }
    return 290;
  }, [salesBatches]);

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const c of campaigns) if (c.monthKey) set.add(c.monthKey);
    for (const r of monthlyReports) if (r.monthKey) set.add(r.monthKey);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [campaigns, monthlyReports]);

  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MarketingCampaignStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formState, setFormState] = useState(() =>
    createEmptyCampaignForm(defaultFoodCostPct, currentMonthKey)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Potential ROI Simulator state
  const [simBudget, setSimBudget] = useState<number>(6000);
  const [simAov, setSimAov] = useState<number>(derivedAvgTicket);
  const [simFoodCostPct, setSimFoodCostPct] = useState<number>(defaultFoodCostPct);
  const [simRepeatMultiplier, setSimRepeatMultiplier] = useState<number>(2.5);

  // Pull Owner's Report marketing rows matching filter
  const ownerReportRows = useMemo(() => {
    const list: Array<{
      monthKey: string;
      entryId: string;
      date: string;
      channel: MarketingCampaignChannel;
      campaign: string;
      amount: number;
    }> = [];
    for (const r of monthlyReports) {
      if (monthFilter !== 'all' && r.monthKey !== monthFilter) continue;
      for (const m of r.marketingEntries || []) {
        list.push({
          monthKey: r.monthKey,
          entryId: m.id,
          date: m.date,
          channel: m.channel,
          campaign: m.campaign || `${m.channel} Spend`,
          amount: Number(m.amount) || 0,
        });
      }
    }
    return list;
  }, [monthlyReports, monthFilter]);

  const filteredCampaigns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (monthFilter !== 'all' && c.monthKey !== monthFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.campaignName.toLowerCase().includes(q) ||
        c.channel.toLowerCase().includes(q) ||
        c.promoCode.toLowerCase().includes(q) ||
        c.targetAudience.toLowerCase().includes(q)
      );
    });
  }, [campaigns, monthFilter, statusFilter, searchTerm]);

  const summary = useMemo(() => {
    let trackedSpend = 0;
    let attributedRevenue = 0;
    let totalRedemptions = 0;
    let netContributionGain = 0;

    for (const c of filteredCampaigns) {
      const m = calcCampaignMetrics(c);
      trackedSpend += m.spend;
      attributedRevenue += m.rev;
      totalRedemptions += m.orders;
      netContributionGain += m.netProfitAfterAd;
    }

    const ownerReportSpend = ownerReportRows.reduce((s, r) => s + r.amount, 0);
    const aggregatorAdBurn = commissionAudits.reduce(
      (s, a) => s + (Number(a.discountsAndAds) || 0),
      0
    );

    // Avoid double-counting if user imported Owner Report rows; show clearly
    const totalCombinedSpend =
      trackedSpend > 0 ? trackedSpend : ownerReportSpend;
    const grossRoas = trackedSpend > 0 ? attributedRevenue / trackedSpend : 0;
    const trueNetRoiPct =
      trackedSpend > 0 ? (netContributionGain / trackedSpend) * 100 : 0;
    const avgCpo = totalRedemptions > 0 ? trackedSpend / totalRedemptions : 0;

    // Channel totals from tracked campaigns
    const byChannel = new Map<
      MarketingCampaignChannel,
      { spend: number; revenue: number; orders: number; netGain: number }
    >();
    for (const c of filteredCampaigns) {
      const m = calcCampaignMetrics(c);
      const prev = byChannel.get(c.channel) || {
        spend: 0,
        revenue: 0,
        orders: 0,
        netGain: 0,
      };
      prev.spend += m.spend;
      prev.revenue += m.rev;
      prev.orders += m.orders;
      prev.netGain += m.netProfitAfterAd;
      byChannel.set(c.channel, prev);
    }

    // Break-even orders needed on tracked spend at outlet food cost %
    const estMarginPerOrder = simAov * Math.max(0.1, 1 - defaultFoodCostPct / 100);
    const breakEvenOrders =
      trackedSpend > 0 && estMarginPerOrder > 0
        ? Math.ceil(trackedSpend / estMarginPerOrder)
        : 0;

    return {
      trackedSpend,
      ownerReportSpend,
      aggregatorAdBurn,
      totalCombinedSpend,
      attributedRevenue,
      totalRedemptions,
      netContributionGain,
      grossRoas,
      trueNetRoiPct,
      avgCpo,
      breakEvenOrders,
      channelBreakdown: Array.from(byChannel.entries())
        .map(([channel, stats]) => ({
          channel,
          ...stats,
          roas: stats.spend > 0 ? stats.revenue / stats.spend : 0,
          netRoiPct: stats.spend > 0 ? (stats.netGain / stats.spend) * 100 : 0,
        }))
        .sort((a, b) => b.spend - a.spend),
    };
  }, [
    filteredCampaigns,
    ownerReportRows,
    commissionAudits,
    simAov,
    defaultFoodCostPct,
  ]);

  const simulatorRows = useMemo(() => {
    const budget = Math.max(0, simBudget);
    const aov = Math.max(80, simAov);
    const foodPct = Math.max(10, Math.min(80, simFoodCostPct));

    return INDIA_QSR_BENCHMARKS.map((b) => {
      const estOrders = budget > 0 ? Math.round(budget / b.estimatedCpoInr) : 0;
      const month1GrossRev = estOrders * aov;
      const contribRate = Math.max(0, 1 - foodPct / 100 - b.commissionPct / 100);
      const month1Contrib = month1GrossRev * contribRate;
      const month1NetProfit = month1Contrib - budget;
      const month1NetRoiPct = budget > 0 ? (month1NetProfit / budget) * 100 : 0;

      // Repeat visits tend to shift toward direct/organic (0% extra ad spend, 0% comm for direct channels)
      const repeatDirectRate = Math.max(0, 1 - foodPct / 100 - (b.commissionPct > 0 ? b.commissionPct * 0.5 : 0) / 100);
      const ltvGrossRev = month1GrossRev * simRepeatMultiplier;
      const ltvContrib =
        month1Contrib + (ltvGrossRev - month1GrossRev) * repeatDirectRate;
      const ltvNetProfit = ltvContrib - budget;
      const ltvRoiPct = budget > 0 ? (ltvNetProfit / budget) * 100 : 0;

      const breakEvenOrders =
        aov * contribRate > 0 ? Math.ceil(budget / (aov * contribRate)) : 0;

      return {
        ...b,
        estOrders,
        month1GrossRev,
        month1NetProfit,
        month1NetRoiPct,
        ltvGrossRev,
        ltvNetProfit,
        ltvRoiPct,
        breakEvenOrders,
        contribRatePct: Math.round(contribRate * 1000) / 10,
      };
    });
  }, [simBudget, simAov, simFoodCostPct, simRepeatMultiplier]);

  const maxSimLtvProfit = useMemo(
    () => Math.max(1, ...simulatorRows.map((r) => Math.max(0, r.ltvNetProfit))),
    [simulatorRows]
  );

  const openNewCampaignForm = () => {
    setErrorMsg(null);
    setNotice(null);
    setFormState(
      createEmptyCampaignForm(
        defaultFoodCostPct,
        monthFilter !== 'all' ? monthFilter : currentMonthKey
      )
    );
    setIsFormOpen(true);
  };

  const openEditCampaignForm = (c: MarketingCampaign) => {
    setErrorMsg(null);
    setNotice(null);
    const { ownerUid: _u, createdAtMs: _c, updatedAtMs: _up, ...rest } = c;
    setFormState(rest);
    setIsFormOpen(true);
  };

  const handleChannelChange = (ch: MarketingCampaignChannel) => {
    setFormState((prev) => ({
      ...prev,
      channel: ch,
      channelCommissionPct:
        prev.id !== undefined
          ? prev.channelCommissionPct
          : getDefaultCommissionForChannel(ch),
      geoRadiusKm: ch === 'Instagram Ads' || ch === 'Posters & Print' || ch === 'Flyers & Banners' ? 3 : 0,
    }));
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.campaignName.trim()) {
      setErrorMsg('Enter a campaign name (e.g., Tirupur Chicken Combo Reel).');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const saved = await onSaveCampaign(formState);
      setIsFormOpen(false);
      setNotice(`Saved "${saved.campaignName}" (${saved.monthKey}).`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save campaign.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (c: MarketingCampaign) => {
    setDeletingId(c.id);
    setErrorMsg(null);
    setNotice(null);
    try {
      await onDeleteCampaign(c.id);
      setNotice(`Deleted "${c.campaignName}".`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete campaign.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleImportOwnerReportRows = async () => {
    if (ownerReportRows.length === 0) return;
    setIsSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      let importedCount = 0;
      const existingNames = new Set(
        campaigns.map((c) => `${c.monthKey}::${c.campaignName.toLowerCase()}`)
      );

      for (const row of ownerReportRows) {
        const key = `${row.monthKey}::${row.campaign.toLowerCase()}`;
        if (existingNames.has(key)) continue;
        await onSaveCampaign({
          campaignName: row.campaign,
          channel: row.channel,
          status: 'completed',
          monthKey: row.monthKey,
          startDate: row.date || `${row.monthKey}-01`,
          endDate: '',
          spendAmount: row.amount,
          promoCode: '',
          impressions: 0,
          clicks: 0,
          redemptions: 0,
          attributedRevenue: 0,
          foodCostPct: defaultFoodCostPct,
          channelCommissionPct: getDefaultCommissionForChannel(row.channel),
          geoRadiusKm: 3,
          targetAudience: 'Imported from Owner Report',
          notes: 'Imported from Monthly Owner Report ledger. Add tracked orders & revenue to compute ROI.',
        });
        importedCount++;
      }

      setNotice(
        importedCount > 0
          ? `Imported ${importedCount} marketing spend line(s) from your Owner's Report. Click Edit on each row to add promo redemptions & attributed revenue.`
          : 'All Owner Report marketing lines are already tracked in your campaign ledger.'
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import Owner Report marketing rows.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const campaignRows = filteredCampaigns.map((c) => {
      const m = calcCampaignMetrics(c);
      return {
        Month: c.monthKey,
        Campaign: c.campaignName,
        Channel: c.channel,
        Status: STATUS_LABELS[c.status],
        'Promo / QR Hook': c.promoCode || '-',
        'Geo Radius (km)': c.geoRadiusKm,
        'Spend (INR)': m.spend,
        Impressions: c.impressions,
        Clicks: c.clicks,
        'CTR %': Math.round(m.ctrPct * 100) / 100,
        'Tracked Orders': m.orders,
        'Cost Per Order (INR)': Math.round(m.cpo),
        'Attributed Revenue (INR)': m.rev,
        'Gross ROAS (x)': Math.round(m.grossRoas * 100) / 100,
        'Food Cost %': c.foodCostPct,
        'Channel Commission %': c.channelCommissionPct,
        'Contribution Margin (INR)': Math.round(m.grossContribution),
        'Net Profit After Ad (INR)': Math.round(m.netProfitAfterAd),
        'True Net ROI %': Math.round(m.netRoiPct * 10) / 10,
      };
    });

    const ws1 = XLSX.utils.json_to_sheet(
      campaignRows.length > 0
        ? campaignRows
        : [{ Note: 'No campaigns match the active filter.' }]
    );
    XLSX.utils.book_append_sheet(wb, ws1, 'Campaign ROI Ledger');

    const simExport = simulatorRows.map((r) => ({
      Channel: r.label,
      'Monthly Budget (INR)': simBudget,
      'Est. CPO (INR)': r.estimatedCpoInr,
      'Est. Orders': r.estOrders,
      'Break-Even Orders': r.breakEvenOrders,
      'Month-1 Gross Rev (INR)': Math.round(r.month1GrossRev),
      'Contribution Margin %': r.contribRatePct,
      'Month-1 Net Profit (INR)': Math.round(r.month1NetProfit),
      'Month-1 Net ROI %': Math.round(r.month1NetRoiPct * 10) / 10,
      [`${simRepeatMultiplier}x Repeat LTV Net Profit (INR)`]: Math.round(r.ltvNetProfit),
      [`${simRepeatMultiplier}x Repeat LTV ROI %`]: Math.round(r.ltvRoiPct * 10) / 10,
    }));
    const ws2 = XLSX.utils.json_to_sheet(simExport);
    XLSX.utils.book_append_sheet(wb, ws2, 'ROI Simulator');

    XLSX.writeFile(wb, `MeatNEat_Tirupur_Marketing_ROI_${monthFilter}.xlsx`);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-7xl mx-auto px-5 py-6 space-y-6">
        {/* Top Action & Filter Bar */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
              Marketing Spend &amp; True ROI Command
            </h1>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              Track Instagram geo-ads, posters, flyers, and Swiggy/Zomato ad burn against real
              post-food-cost contribution margin — grounded in QSR operator benchmarks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              aria-label="Filter campaigns by month"
              className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-red-700"
            >
              <option value="all">All Months</option>
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {mk}
                </option>
              ))}
            </select>

            {ownerReportRows.length > 0 && (
              <button
                type="button"
                onClick={handleImportOwnerReportRows}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Import className="w-3.5 h-3.5" />
                Import Owner&apos;s Report ({ownerReportRows.length})
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>

            <button
              type="button"
              onClick={() =>
                onAskArivuAboutMarketing(
                  'Audit our Marketing ROI across tracked campaigns, Owner Report ad rows, and Swiggy/Zomato discounts & ads. Which channel is generating real net profit after our Food Cost %, and what should our next ₹5,000 Tirupur campaign be?'
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-red-700" />
              Audit with Arivu
            </button>

            <button
              type="button"
              onClick={openNewCampaignForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Campaign
            </button>
          </div>
        </section>

        {(notice || errorMsg) && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              errorMsg
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {!errorMsg && <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />}
              <span>{errorMsg || notice}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setErrorMsg(null);
              }}
              className="p-1 rounded hover:bg-black/5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 4-Column KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Tracked Marketing Spend</div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {formatInr(summary.trackedSpend)}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
              Owner&apos;s Report: {formatInr(summary.ownerReportSpend)} · Aggregator Ad Burn:{' '}
              {formatInr(summary.aggregatorAdBurn)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Attributed Revenue &amp; Gross ROAS</div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {formatInr(summary.attributedRevenue)}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
              Gross ROAS: <strong className="text-slate-800">{summary.grossRoas.toFixed(2)}x</strong> ·{' '}
              {formatInt(summary.totalRedemptions)} orders tracked
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">True Net Contribution Profit</div>
            <div
              className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                summary.netContributionGain >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {summary.netContributionGain >= 0 ? '+' : '-'}
              {formatInr(Math.abs(summary.netContributionGain))}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
              True Net ROI:{' '}
              <strong
                className={
                  summary.trueNetRoiPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                }
              >
                {summary.trueNetRoiPct >= 0 ? '+' : ''}
                {summary.trueNetRoiPct.toFixed(1)}%
              </strong>{' '}
              after ~{defaultFoodCostPct}% food cost &amp; fees
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">Cost Per Order &amp; Break-Even</div>
            <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {summary.avgCpo > 0 ? formatInr(summary.avgCpo) : '₹0'}
            </div>
            <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
              QSR target ₹40–₹75 CPO · Break-even:{' '}
              <strong className="text-slate-800">{summary.breakEvenOrders}</strong> orders @{' '}
              {formatInr(simAov)} AOV
            </div>
          </div>
        </section>

        {/* Inline Create / Edit Campaign Drawer inside section */}
        {isFormOpen && (
          <section className="bg-white border border-slate-300 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  {formState.id ? 'Edit Marketing Campaign' : 'Log Marketing Campaign & Attribution'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tie ad or print spend to a promo code/QR hook, Food Cost %, and channel commission
                  for honest ROI calculation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Campaign Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.campaignName}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, campaignName: e.target.value }))
                    }
                    placeholder="e.g., Crispy Burger Reel Boost (3km Tirupur)"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Channel</label>
                  <select
                    value={formState.channel}
                    onChange={(e) =>
                      handleChannelChange(e.target.value as MarketingCampaignChannel)
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  >
                    {CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={formState.status}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        status: e.target.value as MarketingCampaignStatus,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  >
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                    <option value="planned">Planned</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Month (YYYY-MM)
                  </label>
                  <input
                    type="month"
                    value={formState.monthKey}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, monthKey: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Spend (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formState.spendAmount || ''}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        spendAmount: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="2500"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Promo Code / QR Hook
                  </label>
                  <input
                    type="text"
                    value={formState.promoCode}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, promoCode: e.target.value }))
                    }
                    placeholder="e.g., MNE-IG15"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Geo Radius (km)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={formState.geoRadiusKm}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        geoRadiusKm: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Impressions / Reach
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formState.impressions || ''}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        impressions: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="18000"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Clicks / Scans
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formState.clicks || ''}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        clicks: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="340"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tracked Orders / Redemptions
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formState.redemptions || ''}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        redemptions: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="42"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Attributed Revenue (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formState.attributedRevenue || ''}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        attributedRevenue: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="12800"
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Food Cost %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={formState.foodCostPct}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        foodCostPct: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Platform Commission %
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={formState.channelCommissionPct}
                    onChange={(e) =>
                      setFormState((p) => ({
                        ...p,
                        channelCommissionPct: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Target Audience / Notes
                  </label>
                  <input
                    type="text"
                    value={formState.targetAudience}
                    onChange={(e) =>
                      setFormState((p) => ({ ...p, targetAudience: e.target.value }))
                    }
                    placeholder="e.g., Avinashi Road factory staff & college groups"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-red-700"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : formState.id ? 'Update Campaign' : 'Save Campaign'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Section 01: Campaign & Promo Code ROI Ledger */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                01. Campaign &amp; Promo Attribution Ledger
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                True Net Profit deducts Food Cost % and Swiggy/Zomato Commission % from attributed
                revenue before calculating ROI.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search campaign or code..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:border-red-700 w-48"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['all', 'active', 'completed', 'planned'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'all' ? 'All' : STATUS_LABELS[st]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredCampaigns.length === 0 ? (
            <div className="py-10 px-4 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
              <p className="text-sm font-medium text-slate-800">
                No tracked marketing campaigns yet for this filter
              </p>
              <p className="text-xs text-slate-500 max-w-lg mx-auto">
                Log your Instagram Reel boosts, poster printing, factory gate drops, or Swiggy/Zomato
                ad runs with their promo hook to measure real post-food-cost ROI
                {ownerReportRows.length > 0
                  ? ' — or import existing rows straight from your Owner’s Report.'
                  : '.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={openNewCampaignForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log First Campaign
                </button>
                {ownerReportRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleImportOwnerReportRows}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <Import className="w-3.5 h-3.5" />
                    Import {ownerReportRows.length} Owner&apos;s Report Row(s)
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Campaign &amp; Hook</th>
                    <th className="py-2.5 px-3 font-medium">Channel · Month</th>
                    <th className="py-2.5 px-3 font-medium text-right">Spend</th>
                    <th className="py-2.5 px-3 font-medium text-right">Orders · CPO</th>
                    <th className="py-2.5 px-3 font-medium text-right">Attrib. Rev</th>
                    <th className="py-2.5 px-3 font-medium text-right">Gross ROAS</th>
                    <th className="py-2.5 px-3 font-medium text-right">Net Profit · ROI</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCampaigns.map((c) => {
                    const m = calcCampaignMetrics(c);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-slate-900">{c.campaignName}</div>
                          <div className="text-slate-500 mt-0.5">
                            {STATUS_LABELS[c.status]}
                            {c.promoCode ? ` · Code ${c.promoCode}` : ''}
                            {c.geoRadiusKm > 0 ? ` · ${c.geoRadiusKm}km radius` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-800">{c.channel}</div>
                          <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                            {c.monthKey} · FC {c.foodCostPct}%
                            {c.channelCommissionPct > 0
                              ? ` · Comm ${c.channelCommissionPct}%`
                              : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 font-medium">
                          {formatInr(m.spend)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div className="text-slate-900">{formatInt(m.orders)}</div>
                          <div className="text-slate-500">
                            {m.cpo > 0 ? `${formatInr(m.cpo)}/ord` : '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                          {formatInr(m.rev)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                          {m.grossRoas.toFixed(2)}x
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div
                            className={`font-semibold ${
                              m.netProfitAfterAd >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {m.netProfitAfterAd >= 0 ? '+' : '-'}
                            {formatInr(Math.abs(m.netProfitAfterAd))}
                          </div>
                          <div
                            className={
                              m.netRoiPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                            }
                          >
                            {m.netRoiPct >= 0 ? '+' : ''}
                            {m.netRoiPct.toFixed(1)}% ROI
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditCampaignForm(c)}
                              title="Edit campaign"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === c.id}
                              onClick={() => void handleDelete(c)}
                              title="Delete campaign"
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded disabled:opacity-40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Channel Breakdown Summary Strip when data exists */}
          {summary.channelBreakdown.length > 0 && (
            <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {summary.channelBreakdown.map((ch) => (
                <div
                  key={ch.channel}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs"
                >
                  <div className="font-medium text-slate-800">{ch.channel}</div>
                  <div className="mt-1 flex items-center justify-between font-mono tabular-nums text-slate-600">
                    <span>Spend {formatInr(ch.spend)}</span>
                    <span>{ch.roas.toFixed(1)}x ROAS</span>
                  </div>
                  <div
                    className={`mt-0.5 font-mono tabular-nums font-semibold ${
                      ch.netGain >= 0 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    Net {ch.netGain >= 0 ? '+' : '-'}
                    {formatInr(Math.abs(ch.netGain))} ({ch.netRoiPct.toFixed(0)}%)
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Section 02: Potential ROI & Payback Simulator (Grounded in India QSR & Reddit Data) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                02. Potential ROI &amp; Channel Payback Simulator (Tirupur Unit Economics)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare Month-1 contribution margin vs 3-month repeat customer LTV using Indian QSR
                CPO benchmarks and your store&apos;s food cost %.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onAskArivuAboutMarketing(
                  `Simulate a monthly marketing budget of ${formatInr(simBudget)} at ${formatInr(simAov)} AOV and ${simFoodCostPct}% food cost for Meat N Eat Tirupur. Compare Instagram 3km Reels + WhatsApp QR vs Swiggy/Zomato Boost and tell me how many break-even orders each channel needs.`
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-red-700" />
              Plan {formatInr(simBudget)} Budget with Arivu
            </button>
          </div>

          {/* Interactive Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="font-medium text-slate-700">Monthly Ad Budget</label>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatInr(simBudget)}
                </span>
              </div>
              <input
                type="range"
                min={1000}
                max={35000}
                step={500}
                value={simBudget}
                onChange={(e) => setSimBudget(Number(e.target.value))}
                className="w-full accent-red-700"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-0.5">
                <span>₹1k</span>
                <span>₹18k</span>
                <span>₹35k</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="font-medium text-slate-700">Avg Order Value (AOV)</label>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {formatInr(simAov)}
                </span>
              </div>
              <input
                type="range"
                min={140}
                max={650}
                step={10}
                value={simAov}
                onChange={(e) => setSimAov(Number(e.target.value))}
                className="w-full accent-red-700"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-0.5">
                <span>₹140</span>
                <span>₹390</span>
                <span>₹650</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="font-medium text-slate-700">Outlet Food Cost %</label>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {simFoodCostPct}%
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={55}
                step={1}
                value={simFoodCostPct}
                onChange={(e) => setSimFoodCostPct(Number(e.target.value))}
                className="w-full accent-red-700"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-0.5">
                <span>25%</span>
                <span>40%</span>
                <span>55%</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="font-medium text-slate-700">90-Day Repeat Orders</label>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {simRepeatMultiplier.toFixed(1)}x LTV
                </span>
              </div>
              <input
                type="range"
                min={1.0}
                max={4.0}
                step={0.5}
                value={simRepeatMultiplier}
                onChange={(e) => setSimRepeatMultiplier(Number(e.target.value))}
                className="w-full accent-red-700"
              />
              <div className="flex justify-between text-[11px] text-slate-400 font-mono mt-0.5">
                <span>1.0x (1st)</span>
                <span>2.5x</span>
                <span>4.0x</span>
              </div>
            </div>
          </div>

          {/* 4-Channel Simulator Comparison Table + Visual Gain Bars */}
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Channel Strategy</th>
                  <th className="py-2.5 px-3 font-medium text-right">Est. CPO</th>
                  <th className="py-2.5 px-3 font-medium text-right">Est. Orders</th>
                  <th className="py-2.5 px-3 font-medium text-right">Break-Even</th>
                  <th className="py-2.5 px-3 font-medium text-right">Margin Rate</th>
                  <th className="py-2.5 px-3 font-medium text-right">Month-1 Net Profit</th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    {simRepeatMultiplier.toFixed(1)}x Repeat Net Profit
                  </th>
                  <th className="py-2.5 px-3 font-medium w-40">90-Day ROI Bar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {simulatorRows.map((row) => {
                  const barPct = Math.max(
                    4,
                    Math.min(100, (Math.max(0, row.ltvNetProfit) / maxSimLtvProfit) * 100)
                  );
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{row.label}</div>
                        <div className="text-slate-500 mt-0.5">{row.subtitle}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                        {formatInr(row.estimatedCpoInr)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 font-medium">
                        {formatInt(row.estOrders)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                        {row.breakEvenOrders} ord
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.contribRatePct}%
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            row.month1NetProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {row.month1NetProfit >= 0 ? '+' : '-'}
                          {formatInr(Math.abs(row.month1NetProfit))}
                        </span>
                        <div className="text-slate-500">
                          ({row.month1NetRoiPct >= 0 ? '+' : ''}
                          {row.month1NetRoiPct.toFixed(0)}%)
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            row.ltvNetProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {row.ltvNetProfit >= 0 ? '+' : '-'}
                          {formatInr(Math.abs(row.ltvNetProfit))}
                        </span>
                        <div className="text-slate-500">
                          ({row.ltvRoiPct >= 0 ? '+' : ''}
                          {row.ltvRoiPct.toFixed(0)}%)
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <svg
                          viewBox="0 0 100 10"
                          preserveAspectRatio="none"
                          aria-label={`90-day ROI bar ${Math.round(barPct)}%`}
                          className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden"
                        >
                          <rect
                            x="0"
                            y="0"
                            width={barPct}
                            height="10"
                            rx="5"
                            className={
                              row.ltvNetProfit >= 0 ? 'fill-red-700' : 'fill-slate-400'
                            }
                          />
                        </svg>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 03: Internet & Reddit Restaurateur Playbook */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                03. QSR Field Playbook: Reddit Operators &amp; India Market Reality
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Battle-tested lessons from independent QSR owners (r/restaurantowners, r/restaurant)
                adapted for Meat N Eat Tirupur.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {REDDIT_AND_QSR_PLAYBOOK.map((card) => (
              <article
                key={card.index}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="text-xs text-slate-500">
                    {card.index} · {card.sourceNote}
                  </div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 leading-snug">
                    {card.title}
                  </h3>
                  <p className="text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 leading-relaxed">
                    {card.headlineRule}
                  </p>
                  <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed list-disc pl-4">
                    {card.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onAskArivuAboutMarketing(card.arivuPrompt)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-red-700" />
                    Draft Tirupur Action with Arivu
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
