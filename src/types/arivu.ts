export type SalesSourceType = 'excel' | 'gmail' | 'sheets' | 'petpooja';

export interface TopItemMetric {
  name: string;
  category: string;
  qty: number;
  revenue: number;
  channel: string;
}

export interface OutletProfile {
  id: string;
  ownerUid: string;
  outletName: string;
  locationCity: string;
  takeoverDate: string;
  petpoojaRestId: string;
  targetDineInPct: number;
}

export interface SalesBatch {
  id: string;
  ownerUid: string;
  sourceType: SalesSourceType;
  label: string;
  periodStart: string;
  periodEnd: string;
  totalGross: number;
  totalNet: number;
  dineInSales: number;
  swiggySales: number;
  zomatoSales: number;
  takeawaySales: number;
  rowCount: number;
  topItems: TopItemMetric[];
  createdAtMs?: number;
}

export interface CommissionAudit {
  id: string;
  ownerUid: string;
  platform: 'swiggy' | 'zomato';
  periodLabel: string;
  grossSales: number;
  commissionFee: number;
  gstAndTaxes: number;
  discountsAndAds: number;
  netPayout: number;
  effectiveDeductionPct: number;
  sourceSubject: string;
  createdAtMs?: number;
}

export interface IndentLine {
  itemName: string;
  category: string;
  weeklyAvgQty: number;
  closingStock: number;
  recommendedOrderQty: number;
  unit: string;
  estimatedUnitCost: number;
  lineCost: number;
  rationale: string;
}

export interface IndentPlan {
  id: string;
  ownerUid: string;
  orderDate: string;
  deliveryDate: string;
  status: 'draft' | 'confirmed' | 'delivered';
  totalEstimatedCost: number;
  spreadsheetId: string;
  notes: string;
  itemLines: IndentLine[];
}

export interface CompetitorPlace {
  id: string;
  name: string;
  brandGroup: 'meat_n_eat' | 'kfc' | 'local_qsr';
  formattedAddress: string;
  lat: number;
  lng: number;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  googleMapsUri?: string;
}

export interface PetpoojaOrder {
  id: string;
  restID: string;
  orderID: string;
  channel: 'dine_in' | 'swiggy' | 'zomato' | 'takeaway';
  grossTotal: number;
  discountTotal: number;
  taxTotal: number;
  netTotal: number;
  createdOn: string;
  items: Array<{ name: string; qty: number; price: number }>;
  receivedAt: string;
}

export interface SheetFile {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface SheetPreview {
  spreadsheetId: string;
  title: string;
  sheets: Array<{ sheetId: number; title: string; rowCount: number }>;
  activeSheetTitle: string;
  headers: string[];
  rows: string[][];
  detectedSummary?: Omit<SalesBatch, 'id' | 'ownerUid'> | null;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface AgentMessage {
  id: string;
  ownerUid: string;
  role: 'user' | 'assistant';
  content: string;
  toolsUsed: string[];
  groundingSources?: GroundingSource[];
  draftIndent?: {
    orderDate: string;
    deliveryDate: string;
    totalEstimatedCost: number;
    itemLines: IndentLine[];
  } | null;
  createdAtMs?: number;
}

export interface PurchaseOrderItem {
  itemName: string;
  sku?: string;
  category: string;
  orderedQty: number;
  unit: string;
  unitPrice: number;
  taxAmount: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string;
  ownerUid: string;
  poNumber: string;
  orderDate: string;
  deliveryDate: string;
  vendorName: string;
  sourceType: 'upload' | 'gmail';
  sourceLabel: string;
  totalAmount: number;
  taxTotal: number;
  itemCount: number;
  items: PurchaseOrderItem[];
  createdAtMs?: number;
}

export interface FoodCostItem {
  itemName: string;
  category: string;
  sellingPrice: number;
  foodCost: number;
  foodCostPct: number;
  packagingCost: number;
  dineInMargin: number;
  stockItemRef: string;
  unit: string;
  stockRate: number;
}

export interface FoodCostCatalog {
  id: string;
  ownerUid: string;
  label: string;
  sourceType: 'excel' | 'sheets';
  spreadsheetId: string;
  sheetTab: string;
  itemCount: number;
  avgFoodCostPct: number;
  items: FoodCostItem[];
  createdAtMs?: number;
}

export interface WeeklyPoEntry {
  id: string;
  weekLabel: string;
  poNumber: string;
  date: string;
  amount: number;
}

export interface RkAgencyEntry {
  id: string;
  date: string;
  itemDescription: string;
  invoiceNo: string;
  amount: number;
}

export interface GasPurchaseEntry {
  id: string;
  boughtDate: string;
  paidDate: string;
  cylindersCount: number;
  billNumber: string;
  amount: number;
}

export interface PerishablePurchaseEntry {
  id: string;
  buyDate: string;
  paidDate: string;
  quantityLabel: string;
  billNumber: string;
  amount: number;
}

export interface SalaryAdvanceEntry {
  id: string;
  paidDate: string;
  amount: number;
  note: string;
}

export interface SalaryEntry {
  id: string;
  employeeName: string;
  role: string;
  paidDate: string;
  daysWorked: number;
  leavesDays: number;
  overtimeInfo: string;
  baseSalary: number;
  calculatedSalary: number;
  allowancesAndBenefits: number;
  incentives: number;
  advances: SalaryAdvanceEntry[];
  deductions: number;
  netSalary: number;
}

export type StoreExpenseCategory =
  | 'electrics'
  | 'repair_service'
  | 'cleaning_vim'
  | 'bike_petrol'
  | 'packaging_local'
  | 'other';

export interface MonthlyExpenseEntry {
  id: string;
  date: string;
  category: StoreExpenseCategory;
  otherCategoryName: string;
  description: string;
  vendor: string;
  amount: number;
}

export interface MiscExpenseEntry {
  id: string;
  date: string;
  billNumber: string;
  topic: string;
  description: string;
  amount: number;
}

export type MarketingChannel =
  | 'Instagram Ads'
  | 'Posters & Print'
  | 'Flyers & Banners'
  | 'Swiggy/Zomato Ads'
  | 'Other Promo';

export interface MarketingEntry {
  id: string;
  date: string;
  channel: MarketingChannel;
  campaign: string;
  amount: number;
}

export type CurrentBillMode = 'bi_monthly_paid' | 'monthly_accrual' | 'no_bill_this_month';

export interface MonthlyReport {
  id: string;
  ownerUid: string;
  monthKey: string;
  monthLabel: string;
  // Gross POS Billed Sales
  grossTotalSales: number;
  dineInSales: number;
  swiggyGrossSales: number;
  zomatoGrossSales: number;
  takeawaySales: number;
  // Actual Income Received / Credited
  swiggyNetSales: number;
  zomatoNetSales: number;
  upiCreditedAmount: number;
  counterCashReceived: number;
  counterPettyCashSpent: number;
  counterCashVariance: number;
  otherIncome: number;
  // Store Running Costs (apart from food)
  rentCost: number;
  rentPaidDate: string;
  currentBillAmount: number;
  currentBillPaidDate: string;
  currentBillMode: CurrentBillMode;
  gasCylindersCount: number;
  gasCost: number;
  gasEntries: GasPurchaseEntry[];
  waterAndInternetCost: number;
  internetMobilePaidDate: string;
  posAndSoftwareCost: number;
  // Food Cost (legacy totals kept in sync from itemized entries)
  lettuceCost: number;
  bunBreadCost: number;
  oilCost: number;
  otherLocalVeggiesCost: number;
  weeklyPoEntries: WeeklyPoEntry[];
  rkAgencyEntries: RkAgencyEntry[];
  lettuceEntries: PerishablePurchaseEntry[];
  bunBreadEntries: PerishablePurchaseEntry[];
  oilEntries: PerishablePurchaseEntry[];
  // Salaries, Expenses, Marketing, Miscellaneous
  staffWelfareCost: number;
  salaryEntries: SalaryEntry[];
  expenseEntries: MonthlyExpenseEntry[];
  marketingEntries: MarketingEntry[];
  miscEntries: MiscExpenseEntry[];
  notes: string;
  totalRevenue: number;
  totalExpenses: number;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type MarketingCampaignChannel =
  | 'Instagram Ads'
  | 'Posters & Print'
  | 'Flyers & Banners'
  | 'Swiggy/Zomato Ads'
  | 'WhatsApp / QR Direct'
  | 'Factory & Local Outreach'
  | 'Other Promo';

export type MarketingCampaignStatus = 'active' | 'completed' | 'planned';

export interface MarketingCampaign {
  id: string;
  ownerUid: string;
  campaignName: string;
  channel: MarketingCampaignChannel;
  status: MarketingCampaignStatus;
  monthKey: string;
  startDate: string;
  endDate: string;
  spendAmount: number;
  promoCode: string;
  impressions: number;
  clicks: number;
  redemptions: number;
  attributedRevenue: number;
  foodCostPct: number;
  channelCommissionPct: number;
  geoRadiusKm: number;
  targetAudience: string;
  notes: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export type FreshStockCategory =
  | 'bun_regular'
  | 'bun_small'
  | 'lettuce'
  | 'cooking_oil'
  | 'commercial_gas'
  | 'other_fresh';

export interface FreshStockEntry {
  id: string;
  purchaseDate: string;
  category: FreshStockCategory;
  itemName: string;
  boxesCount: number;
  unitsPerBox: number;
  totalBaseUnits: number;
  baseUnit: 'pcs' | 'kgs' | 'liters' | 'cylinders';
  amount: number;
  source: 'owner_report' | 'manual' | 'notes';
  notes: string;
}

export interface StockBalanceItem {
  category: string;
  rawMaterial: string;
  canonicalKey: string;
  skuCode: string;
  closingText: string;
  purchaseQty: number;
  purchaseUnit: string;
  consumptionQty: number;
  consumptionUnit: string;
  packConversionFactor: number;
  totalBaseUnits: number;
  baseUnit: 'pcs' | 'kgs';
  unitCostInr: number;
  estimatedValueInr: number;
  isNegative: boolean;
}

export interface StockBalanceSnapshot {
  id: string;
  ownerUid: string;
  label: string;
  snapshotDate: string;
  sourceType: 'excel' | 'paste';
  itemCount: number;
  negativeStockCount: number;
  zeroStockCount: number;
  totalEstimatedValue: number;
  items: StockBalanceItem[];
  createdAtMs?: number;
}

export interface MenuRecipeIngredient {
  rawMaterialKey: string;
  displayLabel: string;
  qtyPerServing: number;
  unit: 'pcs' | 'kgs';
  isPoItem: boolean;
}

export interface MenuRecipeItem {
  id: string;
  menuItem: string;
  category: string;
  itemType: 'Veg' | 'Non-Veg' | 'Beverage' | 'Other';
  sellingPrice: number;
  recipeText: string;
  poIngredientCost: number;
  nonPoStockEstimate: number;
  ingredients: MenuRecipeIngredient[];
}

export interface SoldItemQuantity {
  menuItem: string;
  category: string;
  qtySold: number;
}

export interface StockReconciliationReport {
  id: string;
  ownerUid: string;
  periodLabel: string;
  monthKey: string;
  startDate: string;
  endDate: string;
  openingSnapshotId: string;
  closingSnapshotId: string;
  freshEntries: FreshStockEntry[];
  menuRecipes: MenuRecipeItem[];
  soldItems: SoldItemQuantity[];
  totalWastageValueInr: number;
  bunVariancePcs: number;
  thighFilletVariancePcs: number;
  notes: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface ArivuContextSnapshot {
  outlet: OutletProfile | null;
  salesBatches: SalesBatch[];
  commissionAudits: CommissionAudit[];
  indentPlans: IndentPlan[];
  purchaseOrders: PurchaseOrder[];
  foodCostCatalogs: FoodCostCatalog[];
  monthlyReports: MonthlyReport[];
  marketingCampaigns: MarketingCampaign[];
  stockSnapshots: StockBalanceSnapshot[];
  stockReconciliations: StockReconciliationReport[];
  competitorPlaces: CompetitorPlace[];
  petpoojaLiveOrders: PetpoojaOrder[];
  activeSheet: SheetPreview | null;
}

