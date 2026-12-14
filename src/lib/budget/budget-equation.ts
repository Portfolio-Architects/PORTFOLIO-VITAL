import { BudgetCategory, BudgetEntry, SimulationEntry } from '@/types';

export interface EquationMetrics {
  budget: number;

  // Actuals (confirmed ledger)
  actualGeneralSpent: number;
  dailyIssued: number;
  actualDailySpent: number;

  // Legacy standalone planned entries (when simEntries is not provided)
  legacyPlannedGeneral: number;
  legacyPlannedDaily: number;

  // Reserve & locked funds
  actualBidSaving: number;
  plannedBidSaving: number;
  lockedAmount: number;
  reserveTotal: number;

  // Planned simulation entries (active / unsettled, non-bid_saving)
  plannedGeneral: number;
  plannedDaily: number;
  activePlannedCount: number;
  activeBidSavingCount: number;

  // Applied according to includePlanned toggle
  includePlanned: boolean;
  appliedPlannedGeneral: number;
  appliedPlannedDaily: number;
  appliedPlannedTotal: number;

  // Equation hero display amounts (0-won identity: budget === displayGeneralSpent + displayDailySpent + reserveTotal + totalRemaining)
  displayGeneralSpent: number;
  displayDailySpent: number;
  displayTotalSpent: number;

  // Balances & shortfall
  generalRemainingBase: number;
  dailyRemainingBase: number;
  additionalIssuance: number;
  coveredDailyPlanned: number;
  generalRemaining: number;
  dailyRemaining: number;
  totalRemaining: number;

  // Rates (NaN-safe for 0 budget)
  generalPct: number;
  dailyPct: number;
  actualGeneralPct: number;
  actualDailyPct: number;
  appliedPlannedPct: number;
  reservePct: number;
  executionRate: number;
  remainingPct: number;

  // Flags
  isDeficit: boolean;
  needsAdditionalIssuance: boolean;
  hasDailyExpense: boolean;
  hasPlanned: boolean;
}

export interface CategoryEquationMetrics extends EquationMetrics {
  categoryId: string;
  policyProject: string;
  unitProject: string;
  detailedProject: string;
  statItem: string;
  category: BudgetCategory;
}

export interface ProjectEquationGroup {
  detailedProject: string;
  policyProject: string;
  unitProject: string;
  categories: CategoryEquationMetrics[];
  metrics: EquationMetrics;
}

export interface BudgetEquationModel {
  includePlanned: boolean;
  all: EquationMetrics;
  categoryList: CategoryEquationMetrics[];
  categoryMap: Map<string, CategoryEquationMetrics>;
  projectList: ProjectEquationGroup[];
  projectMap: Map<string, ProjectEquationGroup>;
  entriesByCatId: Map<string, BudgetEntry[]>;
  simEntriesByCatId: Map<string, SimulationEntry[]>;
}

function safePct(numerator: number, denominator: number): number {
  if (!Number.isFinite(denominator) || denominator <= 0) return 0;
  return (numerator / denominator) * 100;
}

function computeLockedFromSubItems(cat: BudgetCategory): number {
  let locked = 0;
  if (!cat.subItems) return locked;
  for (let i = 0; i < cat.subItems.length; i++) {
    const sub = cat.subItems[i];
    if (sub.isLocked) {
      locked += sub.amount || 0;
    } else if (sub.calculations) {
      for (let j = 0; j < sub.calculations.length; j++) {
        if (sub.calculations[j].isLocked) {
          locked += sub.calculations[j].amount || 0;
        }
      }
    }
  }
  return locked;
}

function isEntryMatchedToCategory(sim: SimulationEntry, cat: BudgetCategory): boolean {
  if (sim.categoryId) return sim.categoryId === cat.id;
  const catDetail = cat.detailedProject || cat.unitProject || '기타 사업';
  const catStat = cat.statItem || cat.name;
  return sim.detailedProject === catDetail && sim.statItem === catStat;
}

export function computeCategoryEquation(
  cat: BudgetCategory,
  entries: BudgetEntry[],
  simEntries: SimulationEntry[] | undefined,
  includePlanned: boolean,
  extraLockedAmount = 0
): CategoryEquationMetrics {
  const budget = cat.totalBudget || 0;
  const hasSimSource = Array.isArray(simEntries);

  // Deduplication sets from simEntries so mirrored BudgetEntry(isPlanned: true) is never double-counted
  const simIdSet = new Set<string>();
  const simBudgetEntryIdSet = new Set<string>();
  const catSims: SimulationEntry[] = [];

  if (hasSimSource) {
    for (let i = 0; i < simEntries.length; i++) {
      const s = simEntries[i];
      if (!isEntryMatchedToCategory(s, cat)) continue;
      catSims.push(s);
      if (s.id) simIdSet.add(s.id);
      if (s.budgetEntryId) simBudgetEntryIdSet.add(s.budgetEntryId);
    }
  }

  let actualGeneralSpent = 0;
  let dailyIssued = 0;
  let actualDailySpent = 0;
  let legacyPlannedGeneral = 0;
  let legacyPlannedDaily = 0;
  let actualBidSaving = 0;
  let plannedBidSaving = 0;
  let plannedGeneral = 0;
  let plannedDaily = 0;
  let activePlannedCount = 0;
  let activeBidSavingCount = 0;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.categoryId !== cat.id) continue;
    const amt = e.amount || 0;
    const inlineBidSaving =
      !e.actionType || e.actionType === 'general'
        ? Math.max(0, e.bidSavingAmount || 0)
        : 0;

    if (e.isPlanned) {
      if (e.isSettled) continue;
      // Skip if already represented in simEntries
      if (
        hasSimSource &&
        (
          (e.simulationEntryId && simIdSet.has(e.simulationEntryId)) ||
          (e.id && simBudgetEntryIdSet.has(e.id)) ||
          (e.id && simIdSet.has(`sim-be-${e.id}`))
        )
      ) {
        continue;
      }

      if (e.actionType === 'bid_saving') {
        plannedBidSaving += amt;
        activeBidSavingCount += 1;
      } else if (hasSimSource) {
        if (e.actionType === 'daily_expense') {
          plannedDaily += amt;
        } else {
          plannedGeneral += amt;
          if (inlineBidSaving > 0) {
            plannedBidSaving += inlineBidSaving;
            activeBidSavingCount += 1;
          }
        }
        activePlannedCount += 1;
      } else {
        // Standalone mode (no simHook): preserve legacy planned entries in base
        if (e.actionType === 'daily_expense') {
          legacyPlannedDaily += amt;
        } else {
          legacyPlannedGeneral += amt;
          if (inlineBidSaving > 0) {
            actualBidSaving += inlineBidSaving;
            activeBidSavingCount += 1;
          }
        }
        activePlannedCount += 1;
      }
      continue;
    }

    if (e.actionType === 'bid_saving') {
      actualBidSaving += amt;
      activeBidSavingCount += 1;
    } else if (e.actionType === 'issuance') {
      dailyIssued += amt;
    } else if (e.actionType === 'daily_expense') {
      actualDailySpent += amt;
    } else if (e.actionType === 'transfer') {
      if (e.transferDirection === 'out') actualGeneralSpent += amt;
      else actualGeneralSpent -= amt;
    } else {
      actualGeneralSpent += amt;
      if (inlineBidSaving > 0) {
        actualBidSaving += inlineBidSaving;
        activeBidSavingCount += 1;
      }
    }
  }

  for (let i = 0; i < catSims.length; i++) {
    const s = catSims[i];
    if (s.status === 'SETTLED') continue;
    const amt = s.amount || 0;
    if (s.actionType === 'bid_saving') {
      plannedBidSaving += amt;
      activeBidSavingCount += 1;
    } else if (s.actionType === 'daily_expense') {
      plannedDaily += amt;
      activePlannedCount += 1;
    } else {
      plannedGeneral += amt;
      activePlannedCount += 1;
    }
  }

  const lockedAmount = Math.max(computeLockedFromSubItems(cat), extraLockedAmount || 0);
  const reserveTotal = actualBidSaving + lockedAmount + (includePlanned ? plannedBidSaving : 0);

  const appliedPlannedGeneral = includePlanned ? plannedGeneral : 0;
  const appliedPlannedDaily = includePlanned ? plannedDaily : 0;
  const appliedPlannedTotal = appliedPlannedGeneral + appliedPlannedDaily;

  const generalRemainingBase =
    budget - actualGeneralSpent - dailyIssued - reserveTotal - legacyPlannedGeneral;
  const dailyRemainingBase = dailyIssued - actualDailySpent - legacyPlannedDaily;

  // Clamp negative actual daily balance to 0 before checking shortfall so 0 planned daily never creates phantom additionalIssuance
  const positiveDailyCushion = Math.max(0, dailyRemainingBase);
  const additionalIssuance = Math.max(0, appliedPlannedDaily - positiveDailyCushion);
  const coveredDailyPlanned = appliedPlannedDaily - additionalIssuance;

  const dailyRemaining = dailyRemainingBase - coveredDailyPlanned;
  const generalRemaining = generalRemainingBase - appliedPlannedGeneral - additionalIssuance;
  const totalRemaining = generalRemaining + dailyRemaining;

  const displayGeneralSpent = actualGeneralSpent + legacyPlannedGeneral + appliedPlannedGeneral;
  const displayDailySpent = actualDailySpent + legacyPlannedDaily + appliedPlannedDaily;
  const displayTotalSpent = displayGeneralSpent + displayDailySpent;

  return {
    categoryId: cat.id,
    policyProject: cat.policyProject || '분류되지 않음',
    unitProject: cat.unitProject || '',
    detailedProject: cat.detailedProject || cat.unitProject || '기타 사업',
    statItem: cat.statItem || cat.name,
    category: cat,

    budget,
    actualGeneralSpent,
    dailyIssued,
    actualDailySpent,
    legacyPlannedGeneral,
    legacyPlannedDaily,
    actualBidSaving,
    plannedBidSaving,
    lockedAmount,
    reserveTotal,
    plannedGeneral,
    plannedDaily,
    activePlannedCount,
    activeBidSavingCount,
    includePlanned,
    appliedPlannedGeneral,
    appliedPlannedDaily,
    appliedPlannedTotal,
    displayGeneralSpent,
    displayDailySpent,
    displayTotalSpent,
    generalRemainingBase,
    dailyRemainingBase,
    additionalIssuance,
    coveredDailyPlanned,
    generalRemaining,
    dailyRemaining,
    totalRemaining,

    generalPct: safePct(displayGeneralSpent, budget),
    dailyPct: safePct(displayDailySpent, budget),
    actualGeneralPct: safePct(actualGeneralSpent + legacyPlannedGeneral, budget),
    actualDailyPct: safePct(actualDailySpent + legacyPlannedDaily, budget),
    appliedPlannedPct: safePct(appliedPlannedTotal, budget),
    reservePct: safePct(reserveTotal, budget),
    executionRate: safePct(displayTotalSpent, budget),
    remainingPct: safePct(totalRemaining, budget),

    isDeficit: generalRemaining < 0,
    needsAdditionalIssuance: additionalIssuance > 0,
    hasDailyExpense: dailyIssued > 0 || actualDailySpent > 0 || plannedDaily > 0,
    hasPlanned: activePlannedCount > 0 || legacyPlannedGeneral > 0 || legacyPlannedDaily > 0,
  };
}

export function aggregateEquations(
  items: ReadonlyArray<EquationMetrics>,
  includePlanned: boolean
): EquationMetrics {
  let budget = 0;
  let actualGeneralSpent = 0;
  let dailyIssued = 0;
  let actualDailySpent = 0;
  let legacyPlannedGeneral = 0;
  let legacyPlannedDaily = 0;
  let actualBidSaving = 0;
  let plannedBidSaving = 0;
  let lockedAmount = 0;
  let reserveTotal = 0;
  let plannedGeneral = 0;
  let plannedDaily = 0;
  let activePlannedCount = 0;
  let activeBidSavingCount = 0;
  let appliedPlannedGeneral = 0;
  let appliedPlannedDaily = 0;
  let appliedPlannedTotal = 0;
  let displayGeneralSpent = 0;
  let displayDailySpent = 0;
  let displayTotalSpent = 0;
  let generalRemainingBase = 0;
  let dailyRemainingBase = 0;
  let additionalIssuance = 0;
  let coveredDailyPlanned = 0;
  let generalRemaining = 0;
  let dailyRemaining = 0;
  let totalRemaining = 0;
  let anyDeficit = false;

  for (let i = 0; i < items.length; i++) {
    const m = items[i];
    budget += m.budget;
    actualGeneralSpent += m.actualGeneralSpent;
    dailyIssued += m.dailyIssued;
    actualDailySpent += m.actualDailySpent;
    legacyPlannedGeneral += m.legacyPlannedGeneral;
    legacyPlannedDaily += m.legacyPlannedDaily;
    actualBidSaving += m.actualBidSaving;
    plannedBidSaving += m.plannedBidSaving;
    lockedAmount += m.lockedAmount;
    reserveTotal += m.reserveTotal;
    plannedGeneral += m.plannedGeneral;
    plannedDaily += m.plannedDaily;
    activePlannedCount += m.activePlannedCount;
    activeBidSavingCount += m.activeBidSavingCount;
    appliedPlannedGeneral += m.appliedPlannedGeneral;
    appliedPlannedDaily += m.appliedPlannedDaily;
    appliedPlannedTotal += m.appliedPlannedTotal;
    displayGeneralSpent += m.displayGeneralSpent;
    displayDailySpent += m.displayDailySpent;
    displayTotalSpent += m.displayTotalSpent;
    generalRemainingBase += m.generalRemainingBase;
    dailyRemainingBase += m.dailyRemainingBase;
    additionalIssuance += m.additionalIssuance;
    coveredDailyPlanned += m.coveredDailyPlanned;
    generalRemaining += m.generalRemaining;
    dailyRemaining += m.dailyRemaining;
    totalRemaining += m.totalRemaining;
    if (m.isDeficit) anyDeficit = true;
  }

  return {
    budget,
    actualGeneralSpent,
    dailyIssued,
    actualDailySpent,
    legacyPlannedGeneral,
    legacyPlannedDaily,
    actualBidSaving,
    plannedBidSaving,
    lockedAmount,
    reserveTotal,
    plannedGeneral,
    plannedDaily,
    activePlannedCount,
    activeBidSavingCount,
    includePlanned,
    appliedPlannedGeneral,
    appliedPlannedDaily,
    appliedPlannedTotal,
    displayGeneralSpent,
    displayDailySpent,
    displayTotalSpent,
    generalRemainingBase,
    dailyRemainingBase,
    additionalIssuance,
    coveredDailyPlanned,
    generalRemaining,
    dailyRemaining,
    totalRemaining,

    generalPct: safePct(displayGeneralSpent, budget),
    dailyPct: safePct(displayDailySpent, budget),
    actualGeneralPct: safePct(actualGeneralSpent + legacyPlannedGeneral, budget),
    actualDailyPct: safePct(actualDailySpent + legacyPlannedDaily, budget),
    appliedPlannedPct: safePct(appliedPlannedTotal, budget),
    reservePct: safePct(reserveTotal, budget),
    executionRate: safePct(displayTotalSpent, budget),
    remainingPct: safePct(totalRemaining, budget),

    isDeficit: anyDeficit || generalRemaining < 0,
    needsAdditionalIssuance: additionalIssuance > 0,
    hasDailyExpense: dailyIssued > 0 || actualDailySpent > 0 || plannedDaily > 0,
    hasPlanned: activePlannedCount > 0 || legacyPlannedGeneral > 0 || legacyPlannedDaily > 0,
  };
}

export function buildBudgetEquationModel(
  categories: ReadonlyArray<BudgetCategory>,
  entries: ReadonlyArray<BudgetEntry>,
  simEntries: ReadonlyArray<SimulationEntry> | undefined,
  includePlanned: boolean,
  getLockedFallback?: (categoryId: string) => number
): BudgetEquationModel {
  const entriesByCatId = new Map<string, BudgetEntry[]>();
  const simEntriesByCatId = new Map<string, SimulationEntry[]>();
  const dpStatToCatId = new Map<string, string>();

  for (let i = 0; i < categories.length; i++) {
    const c = categories[i];
    entriesByCatId.set(c.id, []);
    simEntriesByCatId.set(c.id, []);
    const dp = c.detailedProject || c.unitProject || '기타 사업';
    const stat = c.statItem || c.name;
    dpStatToCatId.set(`${dp}|||${stat}`, c.id);
  }

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const bucket = entriesByCatId.get(e.categoryId);
    if (bucket) bucket.push(e);
  }

  if (Array.isArray(simEntries)) {
    for (let i = 0; i < simEntries.length; i++) {
      const s = simEntries[i];
      const catId =
        (s.categoryId && simEntriesByCatId.has(s.categoryId) ? s.categoryId : undefined) ||
        dpStatToCatId.get(`${s.detailedProject || '기타 사업'}|||${s.statItem || ''}`);
      if (catId) {
        const bucket = simEntriesByCatId.get(catId);
        if (bucket) bucket.push(s);
      }
    }
  }

  const categoryList: CategoryEquationMetrics[] = [];
  const categoryMap = new Map<string, CategoryEquationMetrics>();
  const projectBuckets = new Map<string, { policyProject: string; unitProject: string; items: CategoryEquationMetrics[] }>();

  for (let i = 0; i < categories.length; i++) {
    const c = categories[i];
    const catEntries = entriesByCatId.get(c.id) || [];
    const catSims = Array.isArray(simEntries) ? (simEntriesByCatId.get(c.id) || []) : undefined;
    const eq = computeCategoryEquation(
      c,
      catEntries,
      catSims,
      includePlanned,
      getLockedFallback ? getLockedFallback(c.id) : 0
    );
    categoryList.push(eq);
    categoryMap.set(c.id, eq);

    let pBucket = projectBuckets.get(eq.detailedProject);
    if (!pBucket) {
      pBucket = {
        policyProject: eq.policyProject,
        unitProject: eq.unitProject,
        items: [],
      };
      projectBuckets.set(eq.detailedProject, pBucket);
    }
    pBucket.items.push(eq);
  }

  const projectList: ProjectEquationGroup[] = [];
  const projectMap = new Map<string, ProjectEquationGroup>();

  projectBuckets.forEach((bucket, detailedProject) => {
    const sortedItems = [...bucket.items].sort(
      (a, b) => (a.category.sortOrder ?? 999) - (b.category.sortOrder ?? 999)
    );
    const group: ProjectEquationGroup = {
      detailedProject,
      policyProject: bucket.policyProject,
      unitProject: bucket.unitProject,
      categories: sortedItems,
      metrics: aggregateEquations(sortedItems, includePlanned),
    };
    projectList.push(group);
    projectMap.set(detailedProject, group);
  });

  const all = aggregateEquations(categoryList, includePlanned);

  return {
    includePlanned,
    all,
    categoryList,
    categoryMap,
    projectList,
    projectMap,
    entriesByCatId,
    simEntriesByCatId,
  };
}
