import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AgentMessage,
  CommissionAudit,
  FoodCostCatalog,
  IndentPlan,
  MarketingCampaign,
  MonthlyReport,
  OutletProfile,
  PurchaseOrder,
  SalesBatch,
  StockBalanceSnapshot,
  StockReconciliationReport,
} from '../types/arivu';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId || 'ai-studio-bd605333-8175-43e6-8005-3872a161a224'
);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
];

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'consent' });

let isSigningIn = false;
// Store Workspace OAuth access token strictly in memory (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration. Client is offline.');
    }
  }
}

void testConnection();

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to obtain Google Workspace access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCachedToken(): void {
  cachedAccessToken = null;
}

export async function logout(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export async function ensureOutletProfile(user: User): Promise<OutletProfile> {
  const outletId = `mne_${user.uid.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  const path = `outlets/${outletId}`;
  try {
    const ref = doc(db, 'outlets', outletId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: outletId,
        ownerUid: String(data.ownerUid || user.uid),
        outletName: String(data.outletName || 'Meat N Eat — Tirupur'),
        locationCity: String(data.locationCity || 'Tirupur, Tamil Nadu'),
        takeoverDate: String(data.takeoverDate || '2026-06-23'),
        petpoojaRestId: String(data.petpoojaRestId || ''),
        targetDineInPct: Number(data.targetDineInPct ?? 45),
      };
    }

    const payload = {
      ownerUid: user.uid,
      outletName: 'Meat N Eat — Tirupur',
      locationCity: 'Tirupur, Tamil Nadu',
      takeoverDate: '2026-06-23',
      petpoojaRestId: '',
      targetDineInPct: 45,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      id: outletId,
      ownerUid: user.uid,
      outletName: payload.outletName,
      locationCity: payload.locationCity,
      takeoverDate: payload.takeoverDate,
      petpoojaRestId: payload.petpoojaRestId,
      targetDineInPct: payload.targetDineInPct,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateOutletSettings(
  outletId: string,
  updates: Partial<Pick<OutletProfile, 'outletName' | 'locationCity' | 'petpoojaRestId' | 'targetDineInPct'>>
): Promise<void> {
  const path = `outlets/${outletId}`;
  try {
    const ref = doc(db, 'outlets', outletId);
    await updateDoc(ref, {
      ...(updates.outletName !== undefined ? { outletName: updates.outletName.slice(0, 120) } : {}),
      ...(updates.locationCity !== undefined ? { locationCity: updates.locationCity.slice(0, 80) } : {}),
      ...(updates.petpoojaRestId !== undefined ? { petpoojaRestId: updates.petpoojaRestId.slice(0, 64) } : {}),
      ...(updates.targetDineInPct !== undefined ? { targetDineInPct: Math.max(0, Math.min(100, updates.targetDineInPct)) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadOutletWorkspaceData(outletId: string, ownerUid: string) {
  try {
    const batchesPath = `outlets/${outletId}/salesBatches`;
    const auditsPath = `outlets/${outletId}/commissionAudits`;
    const indentsPath = `outlets/${outletId}/indentPlans`;
    const messagesPath = `outlets/${outletId}/agentMessages`;
    const posPath = `outlets/${outletId}/purchaseOrders`;
    const foodCostPath = `outlets/${outletId}/foodCostCatalogs`;
    const monthlyReportsPath = `outlets/${outletId}/monthlyReports`;
    const marketingCampaignsPath = `outlets/${outletId}/marketingCampaigns`;
    const stockSnapshotsPath = `outlets/${outletId}/stockSnapshots`;
    const stockReconciliationsPath = `outlets/${outletId}/stockReconciliations`;

    const [
      batchesSnap,
      auditsSnap,
      indentsSnap,
      messagesSnap,
      posSnap,
      foodCostSnap,
      reportsSnap,
      campaignsSnap,
      stockSnapshotsSnap,
      stockReconciliationsSnap,
    ] = await Promise.all([
      getDocs(
        query(
          collection(db, batchesPath),
          where('ownerUid', '==', ownerUid),
          limit(30)
        )
      ),
      getDocs(
        query(
          collection(db, auditsPath),
          where('ownerUid', '==', ownerUid),
          limit(40)
        )
      ),
      getDocs(
        query(
          collection(db, indentsPath),
          where('ownerUid', '==', ownerUid),
          limit(15)
        )
      ),
      getDocs(
        query(
          collection(db, messagesPath),
          where('ownerUid', '==', ownerUid),
          limit(60)
        )
      ),
      getDocs(
        query(
          collection(db, posPath),
          where('ownerUid', '==', ownerUid),
          limit(30)
        )
      ),
      getDocs(
        query(
          collection(db, foodCostPath),
          where('ownerUid', '==', ownerUid),
          limit(15)
        )
      ),
      getDocs(
        query(
          collection(db, monthlyReportsPath),
          where('ownerUid', '==', ownerUid),
          limit(24)
        )
      ),
      getDocs(
        query(
          collection(db, marketingCampaignsPath),
          where('ownerUid', '==', ownerUid),
          limit(60)
        )
      ),
      getDocs(
        query(
          collection(db, stockSnapshotsPath),
          where('ownerUid', '==', ownerUid),
          limit(24)
        )
      ),
      getDocs(
        query(
          collection(db, stockReconciliationsPath),
          where('ownerUid', '==', ownerUid),
          limit(24)
        )
      ),
    ]);

    const salesBatches: SalesBatch[] = batchesSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          sourceType: x.sourceType,
          label: String(x.label),
          periodStart: String(x.periodStart || ''),
          periodEnd: String(x.periodEnd || ''),
          totalGross: Number(x.totalGross || 0),
          totalNet: Number(x.totalNet || 0),
          dineInSales: Number(x.dineInSales || 0),
          swiggySales: Number(x.swiggySales || 0),
          zomatoSales: Number(x.zomatoSales || 0),
          takeawaySales: Number(x.takeawaySales || 0),
          rowCount: Number(x.rowCount || 0),
          topItems: Array.isArray(x.topItems) ? x.topItems : [],
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const commissionAudits: CommissionAudit[] = auditsSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          platform: (x.platform === 'zomato' ? 'zomato' : 'swiggy') as CommissionAudit['platform'],
          periodLabel: String(x.periodLabel),
          grossSales: Number(x.grossSales || 0),
          commissionFee: Number(x.commissionFee || 0),
          gstAndTaxes: Number(x.gstAndTaxes || 0),
          discountsAndAds: Number(x.discountsAndAds || 0),
          netPayout: Number(x.netPayout || 0),
          effectiveDeductionPct: Number(x.effectiveDeductionPct || 0),
          sourceSubject: String(x.sourceSubject || ''),
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const indentPlans: IndentPlan[] = indentsSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          orderDate: String(x.orderDate),
          deliveryDate: String(x.deliveryDate),
          status: x.status,
          totalEstimatedCost: Number(x.totalEstimatedCost || 0),
          spreadsheetId: String(x.spreadsheetId || ''),
          notes: String(x.notes || ''),
          itemLines: Array.isArray(x.itemLines) ? x.itemLines : [],
          _createdAtMs: x.createdAt?.toMillis?.() ?? 0,
        };
      })
      .sort((a, b) => b._createdAtMs - a._createdAtMs)
      .map(({ _createdAtMs: _ignore, ...plan }) => plan);

    const agentMessages: AgentMessage[] = messagesSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          role: x.role === 'user' ? ('user' as const) : ('assistant' as const),
          content: String(x.content),
          toolsUsed: Array.isArray(x.toolsUsed) ? x.toolsUsed : [],
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));

    const purchaseOrders: PurchaseOrder[] = posSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          poNumber: String(x.poNumber || 'PO'),
          orderDate: String(x.orderDate || ''),
          deliveryDate: String(x.deliveryDate || ''),
          vendorName: String(x.vendorName || 'Meat N Eat Franchise'),
          sourceType: (x.sourceType === 'gmail' ? 'gmail' : 'upload') as PurchaseOrder['sourceType'],
          sourceLabel: String(x.sourceLabel || 'Purchase Order'),
          totalAmount: Number(x.totalAmount || 0),
          taxTotal: Number(x.taxTotal || 0),
          itemCount: Number(x.itemCount || 0),
          items: Array.isArray(x.items) ? x.items : [],
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const foodCostCatalogs: FoodCostCatalog[] = foodCostSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          label: String(x.label || 'Food Cost Catalog'),
          sourceType: (x.sourceType === 'sheets' ? 'sheets' : 'excel') as FoodCostCatalog['sourceType'],
          spreadsheetId: String(x.spreadsheetId || ''),
          sheetTab: String(x.sheetTab || ''),
          itemCount: Number(x.itemCount || 0),
          avgFoodCostPct: Number(x.avgFoodCostPct || 0),
          items: Array.isArray(x.items) ? x.items : [],
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const monthlyReports: MonthlyReport[] = reportsSnap.docs
      .map((d) => {
        const x = d.data();
        const inc = (
          x.incomeDetails && typeof x.incomeDetails === 'object' ? x.incomeDetails : {}
        ) as Record<string, unknown>;
        const rDates = (
          x.runningDates && typeof x.runningDates === 'object' ? x.runningDates : {}
        ) as Record<string, unknown>;
        const pLogs = (
          x.purchaseLogs && typeof x.purchaseLogs === 'object' ? x.purchaseLogs : {}
        ) as Record<string, unknown>;

        const rawSalaries = Array.isArray(x.salaryEntries) ? x.salaryEntries : [];
        const salaryEntries = rawSalaries.map((s: Record<string, unknown>, idx: number) => {
          const baseSalary = Number(s.baseSalary || 0);
          const calculatedSalary = Number(
            s.calculatedSalary !== undefined ? s.calculatedSalary : baseSalary
          );
          const allowancesAndBenefits = Number(s.allowancesAndBenefits || 0);
          const incentives = Number(s.incentives || 0);
          const advances = Array.isArray(s.advances)
            ? s.advances.map((a: Record<string, unknown>, aIdx: number) => ({
                id: String(a.id || `adv_${idx}_${aIdx}`),
                paidDate: String(a.paidDate || ''),
                amount: Number(a.amount || 0),
                note: String(a.note || ''),
              }))
            : [];
          const deductions = Number(s.deductions || 0);
          const advSum = advances.reduce((sum, a) => sum + (a.amount || 0), 0);
          const netSalary =
            s.netSalary !== undefined
              ? Number(s.netSalary || 0)
              : Math.max(0, calculatedSalary + allowancesAndBenefits + incentives - advSum - deductions);
          return {
            id: String(s.id || `sal_${idx}`),
            employeeName: String(s.employeeName || ''),
            role: String(s.role || ''),
            paidDate: String(s.paidDate || ''),
            daysWorked: Number(s.daysWorked || 0),
            leavesDays: Number(s.leavesDays || 0),
            overtimeInfo: String(s.overtimeInfo || ''),
            baseSalary,
            calculatedSalary,
            allowancesAndBenefits,
            incentives,
            advances,
            deductions,
            netSalary,
          };
        });

        const rawExpenses = Array.isArray(x.expenseEntries) ? x.expenseEntries : [];
        const expenseEntries = rawExpenses.map((e: Record<string, unknown>, idx: number) => ({
          id: String(e.id || `exp_${idx}`),
          date: String(e.date || ''),
          category: (e.category || 'other') as MonthlyReport['expenseEntries'][number]['category'],
          otherCategoryName: String(e.otherCategoryName || ''),
          description: String(e.description || ''),
          vendor: String(e.vendor || ''),
          amount: Number(e.amount || 0),
        }));

        const rawMisc = Array.isArray(x.miscEntries) ? x.miscEntries : [];
        const miscEntries = rawMisc.map((m: Record<string, unknown>, idx: number) => ({
          id: String(m.id || `misc_${idx}`),
          date: String(m.date || ''),
          billNumber: String(m.billNumber || ''),
          topic: String(m.topic || ''),
          description: String(m.description || ''),
          amount: Number(m.amount || 0),
        }));

        const gasEntries = Array.isArray(pLogs.gasEntries)
          ? pLogs.gasEntries.map((g: Record<string, unknown>, idx: number) => ({
              id: String(g.id || `gas_${idx}`),
              boughtDate: String(g.boughtDate || ''),
              paidDate: String(g.paidDate || g.boughtDate || ''),
              cylindersCount: Number(g.cylindersCount || 0),
              billNumber: String(g.billNumber || ''),
              amount: Number(g.amount || 0),
            }))
          : [];

        const mapPerishables = (raw: unknown, prefix: string) =>
          Array.isArray(raw)
            ? raw.map((p: Record<string, unknown>, idx: number) => ({
                id: String(p.id || `${prefix}_${idx}`),
                buyDate: String(p.buyDate || ''),
                paidDate: String(p.paidDate || p.buyDate || ''),
                quantityLabel: String(p.quantityLabel || ''),
                billNumber: String(p.billNumber || ''),
                amount: Number(p.amount || 0),
              }))
            : [];

        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          monthKey: String(x.monthKey || d.id),
          monthLabel: String(x.monthLabel || d.id),
          grossTotalSales: Number(inc.grossTotalSales || 0),
          dineInSales: Number(x.dineInSales || 0),
          swiggyGrossSales: Number(inc.swiggyGrossSales || 0),
          zomatoGrossSales: Number(inc.zomatoGrossSales || 0),
          takeawaySales: Number(x.takeawaySales || 0),
          swiggyNetSales: Number(x.swiggyNetSales || 0),
          zomatoNetSales: Number(x.zomatoNetSales || 0),
          upiCreditedAmount: Number(inc.upiCreditedAmount || 0),
          counterCashReceived: Number(inc.counterCashReceived || 0),
          counterPettyCashSpent: Number(inc.counterPettyCashSpent || 0),
          counterCashVariance: Number(inc.counterCashVariance || 0),
          otherIncome: Number(x.otherIncome || 0),
          rentCost: Number(x.rentCost || 0),
          rentPaidDate: String(rDates.rentPaidDate || ''),
          currentBillAmount: Number(x.currentBillAmount || 0),
          currentBillPaidDate: String(rDates.currentBillPaidDate || ''),
          currentBillMode: (
            x.currentBillMode === 'monthly_accrual' || x.currentBillMode === 'no_bill_this_month'
              ? x.currentBillMode
              : 'bi_monthly_paid'
          ) as MonthlyReport['currentBillMode'],
          gasCylindersCount: Number(x.gasCylindersCount || 0),
          gasCost: Number(x.gasCost || 0),
          gasEntries,
          waterAndInternetCost: Number(x.waterAndInternetCost || 0),
          internetMobilePaidDate: String(rDates.internetMobilePaidDate || ''),
          posAndSoftwareCost: Number(x.posAndSoftwareCost || 0),
          lettuceCost: Number(x.lettuceCost || 0),
          bunBreadCost: Number(x.bunBreadCost || 0),
          oilCost: Number(rDates.oilCost || 0),
          otherLocalVeggiesCost: Number(x.otherLocalVeggiesCost || 0),
          weeklyPoEntries: Array.isArray(x.weeklyPoEntries) ? x.weeklyPoEntries : [],
          rkAgencyEntries: Array.isArray(x.rkAgencyEntries) ? x.rkAgencyEntries : [],
          lettuceEntries: mapPerishables(pLogs.lettuceEntries, 'let'),
          bunBreadEntries: mapPerishables(pLogs.bunBreadEntries, 'bun'),
          oilEntries: mapPerishables(pLogs.oilEntries, 'oil'),
          staffWelfareCost: Number(x.staffWelfareCost || 0),
          salaryEntries,
          expenseEntries,
          marketingEntries: Array.isArray(x.marketingEntries) ? x.marketingEntries : [],
          miscEntries,
          notes: String(x.notes || ''),
          totalRevenue: Number(x.totalRevenue || 0),
          totalExpenses: Number(x.totalExpenses || 0),
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
          updatedAtMs: x.updatedAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));

    const marketingCampaigns: MarketingCampaign[] = campaignsSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          campaignName: String(x.campaignName || 'Campaign'),
          channel: x.channel as MarketingCampaign['channel'],
          status: (x.status || 'active') as MarketingCampaign['status'],
          monthKey: String(x.monthKey || ''),
          startDate: String(x.startDate || ''),
          endDate: String(x.endDate || ''),
          spendAmount: Number(x.spendAmount || 0),
          promoCode: String(x.promoCode || ''),
          impressions: Number(x.impressions || 0),
          clicks: Number(x.clicks || 0),
          redemptions: Number(x.redemptions || 0),
          attributedRevenue: Number(x.attributedRevenue || 0),
          foodCostPct: Number(x.foodCostPct || 38),
          channelCommissionPct: Number(x.channelCommissionPct || 0),
          geoRadiusKm: Number(x.geoRadiusKm || 3),
          targetAudience: String(x.targetAudience || ''),
          notes: String(x.notes || ''),
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
          updatedAtMs: x.updatedAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));

    const stockSnapshots: StockBalanceSnapshot[] = stockSnapshotsSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          label: String(x.label || 'Stock Balance'),
          snapshotDate: String(x.snapshotDate || ''),
          sourceType: (x.sourceType === 'paste' ? 'paste' : 'excel') as StockBalanceSnapshot['sourceType'],
          itemCount: Number(x.itemCount || 0),
          negativeStockCount: Number(x.negativeStockCount || 0),
          zeroStockCount: Number(x.zeroStockCount || 0),
          totalEstimatedValue: Number(x.totalEstimatedValue || 0),
          items: Array.isArray(x.items) ? x.items : [],
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));

    const stockReconciliations: StockReconciliationReport[] = stockReconciliationsSnap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          ownerUid: String(x.ownerUid),
          periodLabel: String(x.periodLabel || d.id),
          monthKey: String(x.monthKey || ''),
          startDate: String(x.startDate || ''),
          endDate: String(x.endDate || ''),
          openingSnapshotId: String(x.openingSnapshotId || ''),
          closingSnapshotId: String(x.closingSnapshotId || ''),
          freshEntries: Array.isArray(x.freshEntries) ? x.freshEntries : [],
          menuRecipes: Array.isArray(x.menuRecipes) ? x.menuRecipes : [],
          soldItems: Array.isArray(x.soldItems) ? x.soldItems : [],
          totalWastageValueInr: Number(x.totalWastageValueInr || 0),
          bunVariancePcs: Number(x.bunVariancePcs || 0),
          thighFilletVariancePcs: Number(x.thighFilletVariancePcs || 0),
          notes: String(x.notes || ''),
          createdAtMs: x.createdAt?.toMillis?.() ?? Date.now(),
          updatedAtMs: x.updatedAt?.toMillis?.() ?? Date.now(),
        };
      })
      .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));

    return {
      salesBatches,
      commissionAudits,
      indentPlans,
      agentMessages,
      purchaseOrders,
      foodCostCatalogs,
      monthlyReports,
      marketingCampaigns,
      stockSnapshots,
      stockReconciliations,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `outlets/${outletId}`);
  }
}

export async function saveSalesBatch(
  outletId: string,
  ownerUid: string,
  batch: Omit<SalesBatch, 'id' | 'ownerUid'>
): Promise<SalesBatch> {
  const path = `outlets/${outletId}/salesBatches`;
  try {
    const cleanTopItems = (batch.topItems || []).slice(0, 40).map((it) => ({
      name: String(it.name || '').slice(0, 80),
      category: String(it.category || 'Menu').slice(0, 40),
      qty: Math.max(0, Math.round(Number(it.qty) || 0)),
      revenue: Math.max(0, Number(it.revenue) || 0),
      channel: String(it.channel || 'Mixed').slice(0, 32),
    }));

    const payload = {
      ownerUid,
      sourceType: batch.sourceType,
      label: String(batch.label || 'Sales Import').slice(0, 160),
      periodStart: String(batch.periodStart || '').slice(0, 32),
      periodEnd: String(batch.periodEnd || '').slice(0, 32),
      totalGross: Math.max(0, Number(batch.totalGross) || 0),
      totalNet: Math.max(0, Number(batch.totalNet) || 0),
      dineInSales: Math.max(0, Number(batch.dineInSales) || 0),
      swiggySales: Math.max(0, Number(batch.swiggySales) || 0),
      zomatoSales: Math.max(0, Number(batch.zomatoSales) || 0),
      takeawaySales: Math.max(0, Number(batch.takeawaySales) || 0),
      rowCount: Math.max(0, Math.round(Number(batch.rowCount) || 0)),
      topItems: cleanTopItems,
      createdAt: serverTimestamp(),
    };

    const ref = await addDoc(collection(db, path), payload);
    return {
      id: ref.id,
      ownerUid,
      ...batch,
      topItems: cleanTopItems,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveCommissionAudits(
  outletId: string,
  ownerUid: string,
  audits: Array<Omit<CommissionAudit, 'id' | 'ownerUid'>>
): Promise<CommissionAudit[]> {
  const path = `outlets/${outletId}/commissionAudits`;
  const saved: CommissionAudit[] = [];
  try {
    for (const a of audits.slice(0, 20)) {
      const payload = {
        ownerUid,
        platform: a.platform === 'zomato' ? 'zomato' : 'swiggy',
        periodLabel: String(a.periodLabel || 'Statement').slice(0, 120),
        grossSales: Math.max(0, Number(a.grossSales) || 0),
        commissionFee: Math.max(0, Number(a.commissionFee) || 0),
        gstAndTaxes: Math.max(0, Number(a.gstAndTaxes) || 0),
        discountsAndAds: Math.max(0, Number(a.discountsAndAds) || 0),
        netPayout: Number(a.netPayout) || 0,
        effectiveDeductionPct: Math.max(0, Math.min(100, Number(a.effectiveDeductionPct) || 0)),
        sourceSubject: String(a.sourceSubject || '').slice(0, 240),
        createdAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, path), payload);
      saved.push({
        id: ref.id,
        ownerUid,
        ...a,
        createdAtMs: Date.now(),
      });
    }
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveIndentPlan(
  outletId: string,
  ownerUid: string,
  plan: Omit<IndentPlan, 'id' | 'ownerUid'>
): Promise<IndentPlan> {
  const path = `outlets/${outletId}/indentPlans`;
  try {
    const cleanLines = (plan.itemLines || []).slice(0, 60);
    const payload = {
      ownerUid,
      orderDate: String(plan.orderDate).slice(0, 32),
      deliveryDate: String(plan.deliveryDate).slice(0, 32),
      status: plan.status,
      totalEstimatedCost: Math.max(0, Number(plan.totalEstimatedCost) || 0),
      spreadsheetId: String(plan.spreadsheetId || '').slice(0, 160),
      notes: String(plan.notes || '').slice(0, 1000),
      itemLines: cleanLines,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const ref = await addDoc(collection(db, path), payload);
    return {
      id: ref.id,
      ownerUid,
      ...plan,
      itemLines: cleanLines,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveAgentMessage(
  outletId: string,
  ownerUid: string,
  msg: Pick<AgentMessage, 'role' | 'content' | 'toolsUsed'>
): Promise<AgentMessage> {
  const path = `outlets/${outletId}/agentMessages`;
  try {
    const cleanTools = (msg.toolsUsed || []).slice(0, 15).map((t) => String(t).slice(0, 64));
    const cleanContent = String(msg.content || '').slice(0, 24000) || 'Empty message';
    const payload = {
      ownerUid,
      role: msg.role,
      content: cleanContent,
      toolsUsed: cleanTools,
      createdAt: serverTimestamp(),
    };
    const ref = await addDoc(collection(db, path), payload);
    return {
      id: ref.id,
      ownerUid,
      role: msg.role,
      content: cleanContent,
      toolsUsed: cleanTools,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function savePurchaseOrders(
  outletId: string,
  ownerUid: string,
  orders: Array<Omit<PurchaseOrder, 'id' | 'ownerUid'>>
): Promise<PurchaseOrder[]> {
  const path = `outlets/${outletId}/purchaseOrders`;
  const saved: PurchaseOrder[] = [];
  try {
    for (const po of orders.slice(0, 15)) {
      const cleanItems = (po.items || []).slice(0, 80).map((it) => ({
        itemName: String(it.itemName || 'Item').slice(0, 100),
        sku: String(it.sku || '').slice(0, 40),
        category: String(it.category || 'Supply').slice(0, 40),
        orderedQty: Math.max(0, Number(it.orderedQty) || 0),
        unit: String(it.unit || 'units').slice(0, 24),
        unitPrice: Math.max(0, Number(it.unitPrice) || 0),
        taxAmount: Math.max(0, Number(it.taxAmount) || 0),
        lineTotal: Math.max(0, Number(it.lineTotal) || 0),
      }));

      const payload = {
        ownerUid,
        poNumber: String(po.poNumber || `PO-${Date.now()}`).slice(0, 80),
        orderDate: String(po.orderDate || '').slice(0, 32),
        deliveryDate: String(po.deliveryDate || '').slice(0, 32),
        vendorName: String(po.vendorName || 'Meat N Eat Franchise').slice(0, 120),
        sourceType: po.sourceType === 'gmail' ? 'gmail' : 'upload',
        sourceLabel: String(po.sourceLabel || 'Purchase Order').slice(0, 200),
        totalAmount: Math.max(0, Number(po.totalAmount) || 0),
        taxTotal: Math.max(0, Number(po.taxTotal) || 0),
        itemCount: Math.max(0, Math.round(Number(po.itemCount) || cleanItems.length)),
        items: cleanItems,
        createdAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, path), payload);
      saved.push({
        id: ref.id,
        ownerUid,
        poNumber: payload.poNumber,
        orderDate: payload.orderDate,
        deliveryDate: payload.deliveryDate,
        vendorName: payload.vendorName,
        sourceType: payload.sourceType as PurchaseOrder['sourceType'],
        sourceLabel: payload.sourceLabel,
        totalAmount: payload.totalAmount,
        taxTotal: payload.taxTotal,
        itemCount: payload.itemCount,
        items: cleanItems,
        createdAtMs: Date.now(),
      });
    }
    return saved;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveFoodCostCatalog(
  outletId: string,
  ownerUid: string,
  catalog: Omit<FoodCostCatalog, 'id' | 'ownerUid'>
): Promise<FoodCostCatalog> {
  const path = `outlets/${outletId}/foodCostCatalogs`;
  try {
    const cleanItems = (catalog.items || []).slice(0, 200).map((it) => {
      const sellingPrice = Math.max(0, Math.round((Number(it.sellingPrice) || 0) * 100) / 100);
      const foodCost = Math.max(0, Math.round((Number(it.foodCost) || 0) * 100) / 100);
      const packagingCost = Math.max(0, Math.round((Number(it.packagingCost) || 0) * 100) / 100);
      const foodCostPct = Math.max(
        0,
        Math.min(500, Math.round((Number(it.foodCostPct) || 0) * 10) / 10)
      );
      const dineInMargin = Math.round((sellingPrice - foodCost - packagingCost) * 100) / 100;
      return {
        itemName: String(it.itemName || 'Item').slice(0, 100),
        category: String(it.category || 'Menu').slice(0, 48),
        sellingPrice,
        foodCost,
        foodCostPct,
        packagingCost,
        dineInMargin,
        stockItemRef: String(it.stockItemRef || '').slice(0, 120),
        unit: String(it.unit || 'portion').slice(0, 24),
        stockRate: Math.max(0, Math.round((Number(it.stockRate) || 0) * 100) / 100),
      };
    });

    const payload = {
      ownerUid,
      label: String(catalog.label || 'Food Cost Catalog').slice(0, 160),
      sourceType: catalog.sourceType === 'sheets' ? 'sheets' : 'excel',
      spreadsheetId: String(catalog.spreadsheetId || '').slice(0, 160),
      sheetTab: String(catalog.sheetTab || '').slice(0, 80),
      itemCount: Math.max(0, Math.round(Number(catalog.itemCount) || cleanItems.length)),
      avgFoodCostPct: Math.max(
        0,
        Math.min(500, Math.round((Number(catalog.avgFoodCostPct) || 0) * 10) / 10)
      ),
      items: cleanItems,
      createdAt: serverTimestamp(),
    };

    const ref = await addDoc(collection(db, path), payload);
    return {
      id: ref.id,
      ownerUid,
      label: payload.label,
      sourceType: payload.sourceType as FoodCostCatalog['sourceType'],
      spreadsheetId: payload.spreadsheetId,
      sheetTab: payload.sheetTab,
      itemCount: payload.itemCount,
      avgFoodCostPct: payload.avgFoodCostPct,
      items: cleanItems,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveMonthlyReport(
  outletId: string,
  ownerUid: string,
  report: Omit<MonthlyReport, 'id' | 'ownerUid'>
): Promise<MonthlyReport> {
  const reportId = report.monthKey.replace(/[^0-9-]/g, '').slice(0, 7);
  const path = `outlets/${outletId}/monthlyReports/${reportId}`;
  try {
    const cleanPos = (report.weeklyPoEntries || []).slice(0, 15).map((p) => ({
      id: String(p.id || '').slice(0, 40),
      weekLabel: String(p.weekLabel || '').slice(0, 40),
      poNumber: String(p.poNumber || '').slice(0, 48),
      date: String(p.date || '').slice(0, 20),
      amount: Math.max(0, Number(p.amount) || 0),
    }));

    const cleanRk = (report.rkAgencyEntries || []).slice(0, 60).map((r) => ({
      id: String(r.id || '').slice(0, 40),
      date: String(r.date || '').slice(0, 20),
      itemDescription: String(r.itemDescription || '').slice(0, 100),
      invoiceNo: String(r.invoiceNo || '').slice(0, 48),
      amount: Math.max(0, Number(r.amount) || 0),
    }));

    const cleanGasEntries = (report.gasEntries || []).slice(0, 40).map((g) => {
      const boughtDate = String(g.boughtDate || '').slice(0, 20);
      return {
        id: String(g.id || '').slice(0, 40),
        boughtDate,
        paidDate: String(g.paidDate || boughtDate).slice(0, 20),
        cylindersCount: Math.max(0, Number(g.cylindersCount) || 0),
        billNumber: String(g.billNumber || '').slice(0, 48),
        amount: Math.max(0, Number(g.amount) || 0),
      };
    });

    const cleanPerishables = (
      entries: MonthlyReport['lettuceEntries'] | undefined
    ) =>
      (entries || []).slice(0, 40).map((p) => {
        const buyDate = String(p.buyDate || '').slice(0, 20);
        return {
          id: String(p.id || '').slice(0, 40),
          buyDate,
          paidDate: String(p.paidDate || buyDate).slice(0, 20),
          quantityLabel: String(p.quantityLabel || '').slice(0, 40),
          billNumber: String(p.billNumber || '').slice(0, 48),
          amount: Math.max(0, Number(p.amount) || 0),
        };
      });

    const cleanLettuceEntries = cleanPerishables(report.lettuceEntries);
    const cleanBunBreadEntries = cleanPerishables(report.bunBreadEntries);
    const cleanOilEntries = cleanPerishables(report.oilEntries);

    const cleanSalaries = (report.salaryEntries || []).slice(0, 50).map((s) => {
      const base = Math.max(0, Number(s.baseSalary) || 0);
      const calculatedSalary = Math.max(
        0,
        Number(s.calculatedSalary !== undefined ? s.calculatedSalary : base) || 0
      );
      const allow = Math.max(0, Number(s.allowancesAndBenefits) || 0);
      const incentives = Math.max(0, Number(s.incentives) || 0);
      const advances = (s.advances || []).slice(0, 25).map((a) => ({
        id: String(a.id || '').slice(0, 40),
        paidDate: String(a.paidDate || '').slice(0, 20),
        amount: Math.max(0, Number(a.amount) || 0),
        note: String(a.note || '').slice(0, 80),
      }));
      const advSum = advances.reduce((sum, a) => sum + a.amount, 0);
      const ded = Math.max(0, Number(s.deductions) || 0);
      return {
        id: String(s.id || '').slice(0, 40),
        employeeName: String(s.employeeName || '').slice(0, 80),
        role: String(s.role || '').slice(0, 48),
        paidDate: String(s.paidDate || '').slice(0, 20),
        daysWorked: Math.max(0, Math.min(31, Number(s.daysWorked) || 0)),
        leavesDays: Math.max(0, Math.min(31, Number(s.leavesDays) || 0)),
        overtimeInfo: String(s.overtimeInfo || '').slice(0, 80),
        baseSalary: base,
        calculatedSalary,
        allowancesAndBenefits: allow,
        incentives,
        advances,
        deductions: ded,
        netSalary: Math.max(0, calculatedSalary + allow + incentives - advSum - ded),
      };
    });

    const cleanExpenses = (report.expenseEntries || []).slice(0, 120).map((e) => ({
      id: String(e.id || '').slice(0, 40),
      date: String(e.date || '').slice(0, 20),
      category: e.category,
      otherCategoryName: String(e.otherCategoryName || '').slice(0, 60),
      description: String(e.description || '').slice(0, 120),
      vendor: String(e.vendor || '').slice(0, 80),
      amount: Math.max(0, Number(e.amount) || 0),
    }));

    const cleanMarketing = (report.marketingEntries || []).slice(0, 60).map((m) => ({
      id: String(m.id || '').slice(0, 40),
      date: String(m.date || '').slice(0, 20),
      channel: m.channel,
      campaign: String(m.campaign || '').slice(0, 120),
      amount: Math.max(0, Number(m.amount) || 0),
    }));

    const cleanMisc = (report.miscEntries || []).slice(0, 100).map((m) => ({
      id: String(m.id || '').slice(0, 40),
      date: String(m.date || '').slice(0, 20),
      billNumber: String(m.billNumber || '').slice(0, 48),
      topic: String(m.topic || '').slice(0, 64),
      description: String(m.description || '').slice(0, 160),
      amount: Math.max(0, Number(m.amount) || 0),
    }));

    const grossTotalSales = Math.max(0, Number(report.grossTotalSales) || 0);
    const dineInSales = Math.max(0, Number(report.dineInSales) || 0);
    const swiggyGrossSales = Math.max(0, Number(report.swiggyGrossSales) || 0);
    const zomatoGrossSales = Math.max(0, Number(report.zomatoGrossSales) || 0);
    const takeawaySales = Math.max(0, Number(report.takeawaySales) || 0);

    const swiggyNetSales = Math.max(0, Number(report.swiggyNetSales) || 0);
    const zomatoNetSales = Math.max(0, Number(report.zomatoNetSales) || 0);
    const upiCreditedAmount = Math.max(0, Number(report.upiCreditedAmount) || 0);
    const counterCashReceived = Math.max(0, Number(report.counterCashReceived) || 0);
    const counterPettyCashSpent = Math.max(0, Number(report.counterPettyCashSpent) || 0);
    const counterCashVariance = Number(report.counterCashVariance) || 0;
    const otherIncome = Math.max(0, Number(report.otherIncome) || 0);

    const usesActualCashUpiLedger = upiCreditedAmount > 0 || counterCashReceived > 0;
    const totalRevenue = usesActualCashUpiLedger
      ? swiggyNetSales + zomatoNetSales + upiCreditedAmount + counterCashReceived + otherIncome
      : dineInSales + takeawaySales + swiggyNetSales + zomatoNetSales + otherIncome;

    const rentCost = Math.max(0, Number(report.rentCost) || 0);
    const rentPaidDate = String(report.rentPaidDate || '').slice(0, 20);
    const currentBillAmount = Math.max(0, Number(report.currentBillAmount) || 0);
    const currentBillPaidDate = String(report.currentBillPaidDate || '').slice(0, 20);
    const waterAndInternetCost = Math.max(0, Number(report.waterAndInternetCost) || 0);
    const internetMobilePaidDate = String(report.internetMobilePaidDate || '').slice(0, 20);
    const posAndSoftwareCost = Math.max(0, Number(report.posAndSoftwareCost) || 0);

    const gasCylindersCount =
      cleanGasEntries.length > 0
        ? cleanGasEntries.reduce((s, g) => s + g.cylindersCount, 0)
        : Math.max(0, Number(report.gasCylindersCount) || 0);
    const gasCost =
      cleanGasEntries.length > 0
        ? cleanGasEntries.reduce((s, g) => s + g.amount, 0)
        : Math.max(0, Number(report.gasCost) || 0);

    const lettuceCost =
      cleanLettuceEntries.length > 0
        ? cleanLettuceEntries.reduce((s, p) => s + p.amount, 0)
        : Math.max(0, Number(report.lettuceCost) || 0);
    const bunBreadCost =
      cleanBunBreadEntries.length > 0
        ? cleanBunBreadEntries.reduce((s, p) => s + p.amount, 0)
        : Math.max(0, Number(report.bunBreadCost) || 0);
    const oilCost =
      cleanOilEntries.length > 0
        ? cleanOilEntries.reduce((s, p) => s + p.amount, 0)
        : Math.max(0, Number(report.oilCost) || 0);

    const otherLocalVeggiesCost = Math.max(0, Number(report.otherLocalVeggiesCost) || 0);
    const staffWelfareCost = Math.max(0, Number(report.staffWelfareCost) || 0);

    const poSum = cleanPos.reduce((s, p) => s + p.amount, 0);
    const rkSum = cleanRk.reduce((s, r) => s + r.amount, 0);
    const salSum = cleanSalaries.reduce((s, x) => s + x.netSalary, 0);
    const expSum = cleanExpenses.reduce((s, e) => s + e.amount, 0);
    const mktSum = cleanMarketing.reduce((s, m) => s + m.amount, 0);
    const miscSum = cleanMisc.reduce((s, m) => s + m.amount, 0);

    const totalExpenses =
      rentCost +
      currentBillAmount +
      gasCost +
      waterAndInternetCost +
      posAndSoftwareCost +
      lettuceCost +
      bunBreadCost +
      oilCost +
      otherLocalVeggiesCost +
      staffWelfareCost +
      poSum +
      rkSum +
      salSum +
      expSum +
      mktSum +
      miscSum;

    const baseData = {
      monthLabel: String(report.monthLabel || reportId).slice(0, 40),
      dineInSales,
      takeawaySales,
      swiggyNetSales,
      zomatoNetSales,
      otherIncome,
      rentCost,
      currentBillAmount,
      currentBillMode: report.currentBillMode,
      gasCylindersCount,
      gasCost,
      waterAndInternetCost,
      posAndSoftwareCost,
      lettuceCost,
      bunBreadCost,
      otherLocalVeggiesCost,
      staffWelfareCost,
      weeklyPoEntries: cleanPos,
      rkAgencyEntries: cleanRk,
      salaryEntries: cleanSalaries,
      expenseEntries: cleanExpenses,
      marketingEntries: cleanMarketing,
      miscEntries: cleanMisc,
      incomeDetails: {
        grossTotalSales,
        swiggyGrossSales,
        zomatoGrossSales,
        upiCreditedAmount,
        counterCashReceived,
        counterPettyCashSpent,
        counterCashVariance,
      },
      runningDates: {
        rentPaidDate,
        currentBillPaidDate,
        internetMobilePaidDate,
        oilCost,
      },
      purchaseLogs: {
        gasEntries: cleanGasEntries,
        lettuceEntries: cleanLettuceEntries,
        bunBreadEntries: cleanBunBreadEntries,
        oilEntries: cleanOilEntries,
      },
      notes: String(report.notes || '').slice(0, 2000),
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      updatedAt: serverTimestamp(),
    };

    const ref = doc(db, 'outlets', outletId, 'monthlyReports', reportId);
    const existingSnap = await getDoc(ref);

    if (existingSnap.exists()) {
      await updateDoc(ref, baseData);
    } else {
      await setDoc(ref, {
        ownerUid,
        monthKey: reportId,
        ...baseData,
        createdAt: serverTimestamp(),
      });
    }

    return {
      id: reportId,
      ownerUid,
      monthKey: reportId,
      monthLabel: baseData.monthLabel,
      grossTotalSales,
      dineInSales,
      swiggyGrossSales,
      zomatoGrossSales,
      takeawaySales,
      swiggyNetSales,
      zomatoNetSales,
      upiCreditedAmount,
      counterCashReceived,
      counterPettyCashSpent,
      counterCashVariance,
      otherIncome,
      rentCost,
      rentPaidDate,
      currentBillAmount,
      currentBillPaidDate,
      currentBillMode: baseData.currentBillMode,
      gasCylindersCount,
      gasCost,
      gasEntries: cleanGasEntries,
      waterAndInternetCost,
      internetMobilePaidDate,
      posAndSoftwareCost,
      lettuceCost,
      bunBreadCost,
      oilCost,
      otherLocalVeggiesCost,
      weeklyPoEntries: cleanPos,
      rkAgencyEntries: cleanRk,
      lettuceEntries: cleanLettuceEntries,
      bunBreadEntries: cleanBunBreadEntries,
      oilEntries: cleanOilEntries,
      staffWelfareCost,
      salaryEntries: cleanSalaries,
      expenseEntries: cleanExpenses,
      marketingEntries: cleanMarketing,
      miscEntries: cleanMisc,
      notes: baseData.notes,
      totalRevenue: baseData.totalRevenue,
      totalExpenses: baseData.totalExpenses,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveMarketingCampaign(
  outletId: string,
  ownerUid: string,
  campaign: Omit<MarketingCampaign, 'id' | 'ownerUid'> & { id?: string }
): Promise<MarketingCampaign> {
  const collectionPath = `outlets/${outletId}/marketingCampaigns`;
  const cleanId = campaign.id
    ? campaign.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
    : '';
  const path = cleanId ? `${collectionPath}/${cleanId}` : collectionPath;
  try {
    const cleanMonth = /^\d{4}-\d{2}$/.test(campaign.monthKey)
      ? campaign.monthKey
      : new Date().toISOString().slice(0, 7);

    const editable = {
      campaignName: String(campaign.campaignName || 'Tirupur Campaign').trim().slice(0, 140) || 'Tirupur Campaign',
      channel: campaign.channel,
      status: campaign.status,
      monthKey: cleanMonth,
      startDate: String(campaign.startDate || '').slice(0, 20),
      endDate: String(campaign.endDate || '').slice(0, 20),
      spendAmount: Math.max(0, Number(campaign.spendAmount) || 0),
      promoCode: String(campaign.promoCode || '').slice(0, 40),
      impressions: Math.max(0, Math.round(Number(campaign.impressions) || 0)),
      clicks: Math.max(0, Math.round(Number(campaign.clicks) || 0)),
      redemptions: Math.max(0, Math.round(Number(campaign.redemptions) || 0)),
      attributedRevenue: Math.max(0, Number(campaign.attributedRevenue) || 0),
      foodCostPct: Math.max(0, Math.min(100, Number(campaign.foodCostPct) || 0)),
      channelCommissionPct: Math.max(0, Math.min(100, Number(campaign.channelCommissionPct) || 0)),
      geoRadiusKm: Math.max(0, Math.min(100, Number(campaign.geoRadiusKm) || 0)),
      targetAudience: String(campaign.targetAudience || '').slice(0, 120),
      notes: String(campaign.notes || '').slice(0, 1000),
      updatedAt: serverTimestamp(),
    };

    if (cleanId) {
      const ref = doc(db, 'outlets', outletId, 'marketingCampaigns', cleanId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, editable);
        return {
          id: cleanId,
          ownerUid,
          ...editable,
          updatedAtMs: Date.now(),
        };
      }
      await setDoc(ref, {
        ownerUid,
        ...editable,
        createdAt: serverTimestamp(),
      });
      return {
        id: cleanId,
        ownerUid,
        ...editable,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    }

    const ref = await addDoc(collection(db, collectionPath), {
      ownerUid,
      ...editable,
      createdAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      ownerUid,
      ...editable,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMarketingCampaign(
  outletId: string,
  campaignId: string
): Promise<void> {
  const path = `outlets/${outletId}/marketingCampaigns/${campaignId}`;
  try {
    await deleteDoc(doc(db, 'outlets', outletId, 'marketingCampaigns', campaignId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveStockBalanceSnapshot(
  outletId: string,
  ownerUid: string,
  snapshot: Omit<StockBalanceSnapshot, 'id' | 'ownerUid' | 'createdAtMs'>
): Promise<StockBalanceSnapshot> {
  const path = `outlets/${outletId}/stockSnapshots`;
  try {
    const cleanItems = (snapshot.items || []).slice(0, 180).map((it) => ({
      category: String(it.category || 'Commissary').slice(0, 60),
      rawMaterial: String(it.rawMaterial || 'Item').slice(0, 140),
      canonicalKey: String(it.canonicalKey || 'item').slice(0, 80),
      skuCode: String(it.skuCode || '').slice(0, 48),
      closingText: String(it.closingText || '').slice(0, 64),
      purchaseQty: Number(it.purchaseQty) || 0,
      purchaseUnit: String(it.purchaseUnit || 'Pac').slice(0, 20),
      consumptionQty: Number(it.consumptionQty) || 0,
      consumptionUnit: String(it.consumptionUnit || 'pcs').slice(0, 20),
      packConversionFactor: Math.max(0.01, Number(it.packConversionFactor) || 1),
      totalBaseUnits: Number(it.totalBaseUnits) || 0,
      baseUnit: (it.baseUnit === 'kgs' ? 'kgs' : 'pcs') as 'pcs' | 'kgs',
      unitCostInr: Math.max(0, Number(it.unitCostInr) || 0),
      estimatedValueInr: Number(it.estimatedValueInr) || 0,
      isNegative: Boolean(it.isNegative),
    }));

    const payload = {
      ownerUid,
      label: String(snapshot.label || 'Stock Balance').slice(0, 160),
      snapshotDate: String(snapshot.snapshotDate || new Date().toISOString().slice(0, 10)).slice(0, 32),
      sourceType: (snapshot.sourceType === 'paste' ? 'paste' : 'excel') as 'excel' | 'paste',
      itemCount: cleanItems.length,
      negativeStockCount: cleanItems.filter((i) => i.isNegative).length,
      zeroStockCount: cleanItems.filter((i) => i.totalBaseUnits === 0).length,
      totalEstimatedValue:
        Math.round(cleanItems.reduce((s, i) => s + Math.max(0, i.estimatedValueInr), 0) * 100) /
        100,
      items: cleanItems,
      createdAt: serverTimestamp(),
    };

    const ref = await addDoc(collection(db, path), payload);
    return {
      id: ref.id,
      ...payload,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteStockBalanceSnapshot(
  outletId: string,
  snapshotId: string
): Promise<void> {
  const path = `outlets/${outletId}/stockSnapshots/${snapshotId}`;
  try {
    await deleteDoc(doc(db, 'outlets', outletId, 'stockSnapshots', snapshotId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveStockReconciliation(
  outletId: string,
  ownerUid: string,
  audit: Omit<StockReconciliationReport, 'id' | 'ownerUid' | 'createdAtMs' | 'updatedAtMs'> & {
    id?: string;
  }
): Promise<StockReconciliationReport> {
  const collectionPath = `outlets/${outletId}/stockReconciliations`;
  const cleanId = audit.id ? audit.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
  const path = cleanId ? `${collectionPath}/${cleanId}` : collectionPath;
  try {
    const cleanFresh = (audit.freshEntries || []).slice(0, 80).map((f) => ({
      id: String(f.id || '').slice(0, 48),
      purchaseDate: String(f.purchaseDate || '').slice(0, 20),
      category: f.category,
      itemName: String(f.itemName || '').slice(0, 80),
      boxesCount: Math.max(0, Number(f.boxesCount) || 0),
      unitsPerBox: Math.max(0, Number(f.unitsPerBox) || 0),
      totalBaseUnits: Math.max(0, Number(f.totalBaseUnits) || 0),
      baseUnit: f.baseUnit,
      amount: Math.max(0, Number(f.amount) || 0),
      source: f.source,
      notes: String(f.notes || '').slice(0, 120),
    }));

    const cleanRecipes = (audit.menuRecipes || []).slice(0, 140).map((r) => ({
      id: String(r.id || '').slice(0, 48),
      menuItem: String(r.menuItem || '').slice(0, 100),
      category: String(r.category || 'Menu').slice(0, 48),
      itemType: r.itemType,
      sellingPrice: Math.max(0, Number(r.sellingPrice) || 0),
      recipeText: String(r.recipeText || '').slice(0, 240),
      poIngredientCost: Math.max(0, Number(r.poIngredientCost) || 0),
      nonPoStockEstimate: Math.max(0, Number(r.nonPoStockEstimate) || 0),
      ingredients: (r.ingredients || []).slice(0, 12).map((ing) => ({
        rawMaterialKey: String(ing.rawMaterialKey || '').slice(0, 64),
        displayLabel: String(ing.displayLabel || '').slice(0, 64),
        qtyPerServing: Math.max(0, Number(ing.qtyPerServing) || 0),
        unit: (ing.unit === 'kgs' ? 'kgs' : 'pcs') as 'pcs' | 'kgs',
        isPoItem: Boolean(ing.isPoItem),
      })),
    }));

    const cleanSold = (audit.soldItems || []).slice(0, 140).map((s) => ({
      menuItem: String(s.menuItem || '').slice(0, 100),
      category: String(s.category || 'Menu').slice(0, 48),
      qtySold: Math.max(0, Math.round(Number(s.qtySold) || 0)),
    }));

    const cleanMonth = /^\d{4}-\d{2}$/.test(audit.monthKey)
      ? audit.monthKey
      : new Date().toISOString().slice(0, 7);

    const editable = {
      periodLabel: String(audit.periodLabel || 'Weekly Audit').trim().slice(0, 80) || 'Weekly Audit',
      monthKey: cleanMonth,
      startDate: String(audit.startDate || '').slice(0, 20),
      endDate: String(audit.endDate || '').slice(0, 20),
      openingSnapshotId: String(audit.openingSnapshotId || '').slice(0, 128),
      closingSnapshotId: String(audit.closingSnapshotId || '').slice(0, 128),
      freshEntries: cleanFresh,
      menuRecipes: cleanRecipes,
      soldItems: cleanSold,
      totalWastageValueInr: Number(audit.totalWastageValueInr) || 0,
      bunVariancePcs: Number(audit.bunVariancePcs) || 0,
      thighFilletVariancePcs: Number(audit.thighFilletVariancePcs) || 0,
      notes: String(audit.notes || '').slice(0, 2000),
      updatedAt: serverTimestamp(),
    };

    if (cleanId) {
      const ref = doc(db, 'outlets', outletId, 'stockReconciliations', cleanId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, editable);
        return {
          id: cleanId,
          ownerUid,
          ...editable,
          updatedAtMs: Date.now(),
        };
      }
      await setDoc(ref, {
        ownerUid,
        ...editable,
        createdAt: serverTimestamp(),
      });
      return {
        id: cleanId,
        ownerUid,
        ...editable,
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    }

    const ref = await addDoc(collection(db, collectionPath), {
      ownerUid,
      ...editable,
      createdAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      ownerUid,
      ...editable,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

