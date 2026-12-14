import { useState, useMemo } from 'react';
import { BudgetCategory, BudgetEntry } from '@/types';

export interface ExecutionRiskCategoryItem {
  id: string;
  detailedProject: string;
  formationItem?: string;
  statItem?: string;
  name: string;
  totalBudget: number;
  generalExecuted: number;
  dailyIssued: number;
  dailyExecuted: number;
  generalPlanned: number;
  dailyPlanned: number;
  lockedAmount: number;
  generalUnplanned: number;
  dailyUnplanned: number;
  unplannedRisk: number;
}

export interface ExecutionDiagnosisSummary {
  totalBudget: number;
  generalExecuted: number;
  dailyIssued: number;
  dailyExecuted: number;
  generalPlanned: number;
  dailyPlanned: number;
  lockedAmount: number;
  committedPlanned: number;
  generalUnplanned: number;
  dailyUnplanned: number;
  unplannedRisk: number;
  realExecutionRate: number;
  committedDesignRate: number;
  riskCategories: ExecutionRiskCategoryItem[];
}

export interface BudgetPendingEntryItem {
  id: string;
  categoryId: string;
  purpose: string;
  amount: number;
  date: string;
  ageDays: number;
  actionType: 'general' | 'daily_expense';
  statItem: string;
  detailedProject: string;
}

export interface BudgetStatItemBacklog {
  id: string;
  categoryIds: string[];
  detailedProject: string;
  statItem: string;
  formationItem?: string;
  totalBudget: number;
  realExecuted: number;
  unexecutedRemaining: number;
  pendingAmount: number;
  pendingCount: number;
  unplannedAmount: number;
  dailyCashRemaining: number;
  dailyCashUnplanned: number;
  share: number;
  shareLabel: string;
  pendingEntries: BudgetPendingEntryItem[];
}

export interface BudgetProjectBacklog {
  id: string;
  detailedProject: string;
  totalBudget: number;
  realExecuted: number;
  unexecutedRemaining: number;
  pendingAmount: number;
  pendingCount: number;
  unplannedAmount: number;
  dailyCashRemaining: number;
  dailyCashUnplanned: number;
  share: number;
  shareLabel: string;
  statItems: BudgetStatItemBacklog[];
}

export interface BudgetBacklogSummary {
  level: 'project' | 'statItem';
  selectedProject: string;
  totalBudget: number;
  realExecuted: number;
  unexecutedRemaining: number;
  pendingAmount: number;
  pendingCount: number;
  pendingShareOfRemaining: number;
  unplannedAmount: number;
  dailyCashRemaining: number;
  dailyCashUnplanned: number;
  projects: BudgetProjectBacklog[];
  activeStatItems: BudgetStatItemBacklog[];
}

function resolveDetailedProject(category: BudgetCategory): string {
  return (
    category.detailedProject?.trim() ||
    category.unitProject?.trim() ||
    category.policyProject?.trim() ||
    category.name?.trim() ||
    '기타 사업'
  );
}

function resolveStatItemLabel(category: BudgetCategory): string {
  return (
    category.statItem?.trim() ||
    category.name?.trim() ||
    category.formationItem?.trim() ||
    '기타 통계목'
  );
}

function formatBacklogShare(amount: number, denom: number): { share: number; shareLabel: string } {
  const rawShare = denom > 0 ? (amount / denom) * 100 : 0;
  const share = Number(rawShare.toFixed(1));
  const shareLabel = amount > 0 && rawShare > 0 && rawShare < 0.1 ? '<0.1%' : `${share.toFixed(1)}%`;
  return { share, shareLabel };
}

function computeEntryAgeDays(dateStr?: string, todayUtcMs?: number): number {
  if (!dateStr || dateStr.length < 10) return 0;
  const y = Number(dateStr.slice(0, 4));
  const m = Number(dateStr.slice(5, 7));
  const d = Number(dateStr.slice(8, 10));
  if (!y || !m || !d) return 0;
  const entryUtc = Date.UTC(y, m - 1, d);
  const now = new Date();
  const refMs = todayUtcMs ?? Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((refMs - entryUtc) / 86400000));
}

export function usePortfolioAnalytics(budgetCategories: BudgetCategory[], budgetEntries: BudgetEntry[]) {
  const [selectedProject, setSelectedProject] = useState('ALL');
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
  const [predictionModel, setPredictionModel] = useState<'conservative' | 'baseline' | 'aggressive'>('baseline');
  const [routineSpend, setRoutineSpend] = useState<number>(0); // 월 고정/루틴 지출액

  const detailedProjects = useMemo(() => {
    const projects = new Set<string>();
    for (let i = 0; i < budgetCategories.length; i++) {
      const dp = resolveDetailedProject(budgetCategories[i]);
      if (dp) projects.add(dp);
    }
    return Array.from(projects);
  }, [budgetCategories]);

  // Filter categories for the pie chart
  const filteredCategories = useMemo(() => {
    return selectedProject === 'ALL' 
      ? budgetCategories 
      : budgetCategories.filter(c => resolveDetailedProject(c) === selectedProject);
  }, [budgetCategories, selectedProject]);

  // Calculate Budget Stats
  const totalBudget = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < filteredCategories.length; i++) {
      sum += filteredCategories[i].totalBudget;
    }
    return sum;
  }, [filteredCategories]);
  
  // 실집행 기준(일반지출 + 일상경비 실지출, 단순 교부 issuance 및 정산 settle 제외)으로 도넛·KPI·월별 추이 0원 통일
  const executedBudget = useMemo(() => {
    const validCategoryIds = new Set<string>();
    for (let i = 0; i < filteredCategories.length; i++) {
      validCategoryIds.add(filteredCategories[i].id);
    }
    let sum = 0;
    for (let i = 0; i < budgetEntries.length; i++) {
      const e = budgetEntries[i];
      if (!e.isPlanned && e.actionType !== 'settle' && e.actionType !== 'issuance' && e.actionType !== 'bid_saving' && validCategoryIds.has(e.categoryId)) {
        if (e.actionType === 'transfer') {
          sum += e.transferDirection === 'out' ? e.amount : -e.amount;
        } else {
          sum += e.amount;
        }
      }
    }
    return sum;
  }, [budgetEntries, filteredCategories]);

  const remainingBudget = totalBudget - executedBudget;
  const executionRate = totalBudget > 0 ? (executedBudget / totalBudget) * 100 : 0;

  // Asset Allocation
  const pieData = useMemo(() => [
    { name: '집행 완료', value: executedBudget, color: '#3B82F6' },
    { name: '잔여 예산', value: Math.max(0, remainingBudget), color: '#E2E8F0' }
  ], [executedBudget, remainingBudget]);

  const breakdownData = useMemo<{ id?: string; name: string; total: number; executed: number; rate: number; formationItem?: string }[]>(() => {
    // Pre-group categories by resolved detailedProject in a single O(C) pass using Map
    const catsByDetailedProject = new Map<string, BudgetCategory[]>();
    for (let i = 0; i < budgetCategories.length; i++) {
      const c = budgetCategories[i];
      const dp = resolveDetailedProject(c);
      let list = catsByDetailedProject.get(dp);
      if (!list) {
        list = [];
        catsByDetailedProject.set(dp, list);
      }
      list.push(c);
    }

    // Aggregate executed amount by categoryId in O(E)
    const executedByCatId: Record<string, number> = {};
    for (let i = 0; i < budgetCategories.length; i++) {
      executedByCatId[budgetCategories[i].id] = 0;
    }
    for (let i = 0; i < budgetEntries.length; i++) {
      const e = budgetEntries[i];
      if (!e.isPlanned && e.actionType !== 'settle' && e.actionType !== 'issuance' && e.actionType !== 'bid_saving' && executedByCatId[e.categoryId] !== undefined) {
        if (e.actionType === 'transfer') {
          executedByCatId[e.categoryId] += e.transferDirection === 'out' ? e.amount : -e.amount;
        } else {
          executedByCatId[e.categoryId] += e.amount;
        }
      }
    }

    if (selectedProject === 'ALL') {
      const projectsData: { id?: string; name: string; total: number; executed: number; rate: number }[] = [];
      for (let i = 0; i < detailedProjects.length; i++) {
        const dp = detailedProjects[i];
        const cats = catsByDetailedProject.get(dp) || [];
        let total = 0;
        let executed = 0;
        for (let j = 0; j < cats.length; j++) {
          total += cats[j].totalBudget;
          executed += (executedByCatId[cats[j].id] || 0);
        }
        const rate = total > 0 ? (executed / total) * 100 : 0;
        projectsData.push({ id: `dp-${dp}`, name: dp, total, executed, rate });
      }
      return projectsData.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      const cats = catsByDetailedProject.get(selectedProject) || [];
      const result: { id?: string; name: string; formationItem?: string; total: number; executed: number; rate: number }[] = [];
      for (let i = 0; i < cats.length; i++) {
        const cat = cats[i];
        const executed = executedByCatId[cat.id] || 0;
        const rate = cat.totalBudget > 0 ? (executed / cat.totalBudget) * 100 : 0;
        result.push({ id: cat.id, name: cat.name, formationItem: cat.formationItem, total: cat.totalBudget, executed, rate });
      }
      return result.sort((a, b) => a.name.localeCompare(b.name));
    }
  }, [budgetCategories, budgetEntries, selectedProject, detailedProjects]);

  // 일반지출 + 부서 일상경비 통장(daily_expense) 통합 집행·불용 위험 정밀 분해 (오차 0원 수리 정합성 보장)
  const executionDiagnosis = useMemo<ExecutionDiagnosisSummary>(() => {
    const entriesByCatId = new Map<string, BudgetEntry[]>();
    for (let i = 0; i < budgetEntries.length; i++) {
      const e = budgetEntries[i];
      let list = entriesByCatId.get(e.categoryId);
      if (!list) {
        list = [];
        entriesByCatId.set(e.categoryId, list);
      }
      list.push(e);
    }

    let totalGeneralExecuted = 0;
    let totalDailyIssued = 0;
    let totalDailyExecuted = 0;
    let totalGeneralPlanned = 0;
    let totalDailyPlanned = 0;
    let totalLockedAmount = 0;
    let totalGeneralUnplanned = 0;
    let totalDailyUnplanned = 0;
    const riskCategories: ExecutionRiskCategoryItem[] = [];

    for (let i = 0; i < filteredCategories.length; i++) {
      const cat = filteredCategories[i];
      const catEntries = entriesByCatId.get(cat.id) || [];

      let generalSpent = 0;
      let dailyIssued = 0;
      let dailyExecuted = 0;
      let generalPlanned = 0;
      let dailyPlanned = 0;
      let bidSaving = 0;

      for (let j = 0; j < catEntries.length; j++) {
        const e = catEntries[j];
        const inlineBidSaving =
          !e.actionType || e.actionType === 'general'
            ? Math.max(0, e.bidSavingAmount || 0)
            : 0;
        if (e.isPlanned) {
          if (!e.isSettled) {
            if (e.actionType === 'daily_expense') {
              dailyPlanned += e.amount;
            } else if (e.actionType === 'bid_saving') {
              bidSaving += e.amount;
            } else {
              generalPlanned += e.amount;
              if (inlineBidSaving > 0) bidSaving += inlineBidSaving;
            }
          }
        } else if (e.actionType !== 'settle') {
          if (e.actionType === 'bid_saving') {
            bidSaving += e.amount;
          } else if (!e.actionType || e.actionType === 'general' || e.actionType === 'correction' || e.actionType === 'transfer') {
            if (e.actionType === 'transfer') {
              if (e.transferDirection === 'out') generalSpent += e.amount;
              else generalSpent -= e.amount;
            } else {
              generalSpent += e.amount;
            }
            if (inlineBidSaving > 0) bidSaving += inlineBidSaving;
          } else if (e.actionType === 'issuance') {
            dailyIssued += e.amount;
          } else if (e.actionType === 'daily_expense') {
            dailyExecuted += e.amount;
          }
        }
      }

      let lockedAmount = 0;
      if (cat.subItems) {
        for (let s = 0; s < cat.subItems.length; s++) {
          const sub = cat.subItems[s];
          if (sub.isLocked) {
            lockedAmount += sub.amount;
          } else if (sub.calculations) {
            for (let k = 0; k < sub.calculations.length; k++) {
              if (sub.calculations[k].isLocked) {
                lockedAmount += sub.calculations[k].amount;
              }
            }
          }
        }
      }

      const generalUnplanned = cat.totalBudget - generalSpent - dailyIssued - generalPlanned - lockedAmount - bidSaving;
      const dailyUnplanned = dailyIssued - dailyExecuted - dailyPlanned;
      const unplannedRisk = generalUnplanned + dailyUnplanned;

      totalGeneralExecuted += generalSpent;
      totalDailyIssued += dailyIssued;
      totalDailyExecuted += dailyExecuted;
      totalGeneralPlanned += generalPlanned;
      totalDailyPlanned += dailyPlanned;
      totalLockedAmount += lockedAmount;
      totalGeneralUnplanned += generalUnplanned;
      totalDailyUnplanned += dailyUnplanned;

      if (unplannedRisk > 0) {
        riskCategories.push({
          id: cat.id,
          detailedProject: resolveDetailedProject(cat),
          formationItem: cat.formationItem,
          statItem: cat.statItem,
          name: cat.name,
          totalBudget: cat.totalBudget,
          generalExecuted: generalSpent,
          dailyIssued,
          dailyExecuted,
          generalPlanned,
          dailyPlanned,
          lockedAmount,
          generalUnplanned,
          dailyUnplanned,
          unplannedRisk,
        });
      }
    }

    riskCategories.sort((a, b) => b.unplannedRisk - a.unplannedRisk || a.name.localeCompare(b.name));

    const committedPlanned = totalGeneralPlanned + totalDailyPlanned + totalLockedAmount;
    const unplannedRisk = totalGeneralUnplanned + totalDailyUnplanned;
    const realExecutedTotal = totalGeneralExecuted + totalDailyExecuted;
    const realExecutionRate = totalBudget > 0 ? (realExecutedTotal / totalBudget) * 100 : 0;
    const committedDesignRate = totalBudget > 0 ? ((realExecutedTotal + committedPlanned) / totalBudget) * 100 : 0;

    return {
      totalBudget,
      generalExecuted: totalGeneralExecuted,
      dailyIssued: totalDailyIssued,
      dailyExecuted: totalDailyExecuted,
      generalPlanned: totalGeneralPlanned,
      dailyPlanned: totalDailyPlanned,
      lockedAmount: totalLockedAmount,
      committedPlanned,
      generalUnplanned: totalGeneralUnplanned,
      dailyUnplanned: totalDailyUnplanned,
      unplannedRisk,
      realExecutionRate,
      committedDesignRate,
      riskCategories,
    };
  }, [filteredCategories, budgetEntries, totalBudget]);

  // 세부사업 -> 통계목 2단계 미집행 잔액·처리대기 정밀 집계 (오차 0원 수리 정합성 보장)
  const budgetBacklog = useMemo<BudgetBacklogSummary>(() => {
    const entriesByCatId = new Map<string, BudgetEntry[]>();
    for (let i = 0; i < budgetEntries.length; i++) {
      const e = budgetEntries[i];
      let list = entriesByCatId.get(e.categoryId);
      if (!list) {
        list = [];
        entriesByCatId.set(e.categoryId, list);
      }
      list.push(e);
    }

    const now = new Date();
    const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());

    interface StatAccum {
      id: string;
      categoryIds: string[];
      detailedProject: string;
      statItem: string;
      formationItem?: string;
      totalBudget: number;
      realExecuted: number;
      unexecutedRemaining: number;
      pendingAmount: number;
      pendingCount: number;
      unplannedAmount: number;
      dailyCashRemaining: number;
      dailyCashUnplanned: number;
      pendingEntries: BudgetPendingEntryItem[];
    }

    interface ProjectAccum {
      detailedProject: string;
      totalBudget: number;
      realExecuted: number;
      unexecutedRemaining: number;
      pendingAmount: number;
      pendingCount: number;
      unplannedAmount: number;
      dailyCashRemaining: number;
      dailyCashUnplanned: number;
      statMap: Map<string, StatAccum>;
    }

    const projectMap = new Map<string, ProjectAccum>();
    let allTotalBudget = 0;
    let allRealExecuted = 0;
    let allUnexecutedRemaining = 0;
    let allPendingAmount = 0;
    let allPendingCount = 0;
    let allUnplannedAmount = 0;
    let allDailyCashRemaining = 0;
    let allDailyCashUnplanned = 0;

    for (let i = 0; i < budgetCategories.length; i++) {
      const cat = budgetCategories[i];
      const dp = resolveDetailedProject(cat);
      const statLabel = resolveStatItemLabel(cat);
      const catEntries = entriesByCatId.get(cat.id) || [];

      let generalSpent = 0;
      let dailyIssued = 0;
      let dailyExecuted = 0;
      let generalPlanned = 0;
      let dailyPlanned = 0;
      let bidSaving = 0;
      const catPendingEntries: BudgetPendingEntryItem[] = [];

      for (let j = 0; j < catEntries.length; j++) {
        const e = catEntries[j];
        const inlineBidSaving =
          !e.actionType || e.actionType === 'general'
            ? Math.max(0, e.bidSavingAmount || 0)
            : 0;
        if (e.isPlanned) {
          if (!e.isSettled) {
            if (e.actionType === 'bid_saving') {
              bidSaving += e.amount;
              continue;
            }
            const isDaily = e.actionType === 'daily_expense';
            if (isDaily) dailyPlanned += e.amount;
            else {
              generalPlanned += e.amount;
              if (inlineBidSaving > 0) bidSaving += inlineBidSaving;
            }
            catPendingEntries.push({
              id: e.id,
              categoryId: cat.id,
              purpose: (e.purpose || '').trim() || '지출 예정',
              amount: e.amount,
              date: e.date || '',
              ageDays: computeEntryAgeDays(e.date, todayUtcMs),
              actionType: isDaily ? 'daily_expense' : 'general',
              statItem: statLabel,
              detailedProject: dp,
            });
          }
        } else if (e.actionType !== 'settle') {
          if (e.actionType === 'bid_saving') {
            bidSaving += e.amount;
          } else if (!e.actionType || e.actionType === 'general' || e.actionType === 'correction' || e.actionType === 'transfer') {
            if (e.actionType === 'transfer') {
              if (e.transferDirection === 'out') generalSpent += e.amount;
              else generalSpent -= e.amount;
            } else {
              generalSpent += e.amount;
            }
            if (inlineBidSaving > 0) bidSaving += inlineBidSaving;
          } else if (e.actionType === 'issuance') {
            dailyIssued += e.amount;
          } else if (e.actionType === 'daily_expense') {
            dailyExecuted += e.amount;
          }
        }
      }

      let lockedAmount = 0;
      if (cat.subItems) {
        for (let s = 0; s < cat.subItems.length; s++) {
          const sub = cat.subItems[s];
          if (sub.isLocked) {
            lockedAmount += sub.amount;
          } else if (sub.calculations) {
            for (let k = 0; k < sub.calculations.length; k++) {
              if (sub.calculations[k].isLocked) {
                lockedAmount += sub.calculations[k].amount;
              }
            }
          }
        }
      }

      const realExecuted = generalSpent + dailyExecuted;
      const unexecutedRemaining = cat.totalBudget - realExecuted;
      const pendingAmount = generalPlanned + dailyPlanned + lockedAmount;
      const generalUnplanned = cat.totalBudget - generalSpent - dailyIssued - generalPlanned - lockedAmount - bidSaving;
      const dailyUnplannedRaw = dailyIssued - dailyExecuted - dailyPlanned;
      const unplannedAmount = generalUnplanned + dailyUnplannedRaw;
      const dailyCashRemaining = Math.max(0, dailyIssued - dailyExecuted);
      const dailyCashUnplanned = Math.max(0, dailyUnplannedRaw);

      allTotalBudget += cat.totalBudget;
      allRealExecuted += realExecuted;
      allUnexecutedRemaining += unexecutedRemaining;
      allPendingAmount += pendingAmount;
      allPendingCount += catPendingEntries.length;
      allUnplannedAmount += unplannedAmount;
      allDailyCashRemaining += dailyCashRemaining;
      allDailyCashUnplanned += dailyCashUnplanned;

      let projAcc = projectMap.get(dp);
      if (!projAcc) {
        projAcc = {
          detailedProject: dp,
          totalBudget: 0,
          realExecuted: 0,
          unexecutedRemaining: 0,
          pendingAmount: 0,
          pendingCount: 0,
          unplannedAmount: 0,
          dailyCashRemaining: 0,
          dailyCashUnplanned: 0,
          statMap: new Map(),
        };
        projectMap.set(dp, projAcc);
      }

      projAcc.totalBudget += cat.totalBudget;
      projAcc.realExecuted += realExecuted;
      projAcc.unexecutedRemaining += unexecutedRemaining;
      projAcc.pendingAmount += pendingAmount;
      projAcc.pendingCount += catPendingEntries.length;
      projAcc.unplannedAmount += unplannedAmount;
      projAcc.dailyCashRemaining += dailyCashRemaining;
      projAcc.dailyCashUnplanned += dailyCashUnplanned;

      let statAcc = projAcc.statMap.get(statLabel);
      if (!statAcc) {
        statAcc = {
          id: `${dp}::${statLabel}`,
          categoryIds: [],
          detailedProject: dp,
          statItem: statLabel,
          formationItem: cat.formationItem,
          totalBudget: 0,
          realExecuted: 0,
          unexecutedRemaining: 0,
          pendingAmount: 0,
          pendingCount: 0,
          unplannedAmount: 0,
          dailyCashRemaining: 0,
          dailyCashUnplanned: 0,
          pendingEntries: [],
        };
        projAcc.statMap.set(statLabel, statAcc);
      }

      statAcc.categoryIds.push(cat.id);
      statAcc.totalBudget += cat.totalBudget;
      statAcc.realExecuted += realExecuted;
      statAcc.unexecutedRemaining += unexecutedRemaining;
      statAcc.pendingAmount += pendingAmount;
      statAcc.pendingCount += catPendingEntries.length;
      statAcc.unplannedAmount += unplannedAmount;
      statAcc.dailyCashRemaining += dailyCashRemaining;
      statAcc.dailyCashUnplanned += dailyCashUnplanned;
      for (let p = 0; p < catPendingEntries.length; p++) {
        statAcc.pendingEntries.push(catPendingEntries[p]);
      }
    }

    const allProjectAccs = Array.from(projectMap.values());
    const positiveProjects = allProjectAccs
      .filter((p) => p.unexecutedRemaining > 0)
      .sort((a, b) => b.unexecutedRemaining - a.unexecutedRemaining || a.detailedProject.localeCompare(b.detailedProject));

    const overallPositiveDenom = positiveProjects.reduce((acc, p) => acc + p.unexecutedRemaining, 0);

    const buildStatItemsForProject = (projAcc: ProjectAccum): BudgetStatItemBacklog[] => {
      const positiveStats = Array.from(projAcc.statMap.values())
        .filter((s) => s.unexecutedRemaining > 0)
        .sort((a, b) => b.unexecutedRemaining - a.unexecutedRemaining || a.statItem.localeCompare(b.statItem));
      const statDenom = positiveStats.reduce((acc, s) => acc + s.unexecutedRemaining, 0);

      return positiveStats.map((s) => {
        const { share, shareLabel } = formatBacklogShare(s.unexecutedRemaining, statDenom);
        const sortedEntries = [...s.pendingEntries].sort(
          (a, b) => b.ageDays - a.ageDays || b.amount - a.amount || a.id.localeCompare(b.id)
        );
        return {
          id: s.id,
          categoryIds: s.categoryIds,
          detailedProject: s.detailedProject,
          statItem: s.statItem,
          formationItem: s.formationItem,
          totalBudget: s.totalBudget,
          realExecuted: s.realExecuted,
          unexecutedRemaining: s.unexecutedRemaining,
          pendingAmount: s.pendingAmount,
          pendingCount: s.pendingCount,
          unplannedAmount: s.unplannedAmount,
          dailyCashRemaining: s.dailyCashRemaining,
          dailyCashUnplanned: s.dailyCashUnplanned,
          share,
          shareLabel,
          pendingEntries: sortedEntries,
        };
      });
    };

    const projects: BudgetProjectBacklog[] = positiveProjects.map((p) => {
      const { share, shareLabel } = formatBacklogShare(p.unexecutedRemaining, overallPositiveDenom);
      return {
        id: `dp-${p.detailedProject}`,
        detailedProject: p.detailedProject,
        totalBudget: p.totalBudget,
        realExecuted: p.realExecuted,
        unexecutedRemaining: p.unexecutedRemaining,
        pendingAmount: p.pendingAmount,
        pendingCount: p.pendingCount,
        unplannedAmount: p.unplannedAmount,
        dailyCashRemaining: p.dailyCashRemaining,
        dailyCashUnplanned: p.dailyCashUnplanned,
        share,
        shareLabel,
        statItems: buildStatItemsForProject(p),
      };
    });

    if (selectedProject === 'ALL') {
      const pendingShareOfRemaining =
        allUnexecutedRemaining > 0 ? (allPendingAmount / allUnexecutedRemaining) * 100 : 0;
      return {
        level: 'project',
        selectedProject,
        totalBudget: allTotalBudget,
        realExecuted: allRealExecuted,
        unexecutedRemaining: allUnexecutedRemaining,
        pendingAmount: allPendingAmount,
        pendingCount: allPendingCount,
        pendingShareOfRemaining,
        unplannedAmount: allUnplannedAmount,
        dailyCashRemaining: allDailyCashRemaining,
        dailyCashUnplanned: allDailyCashUnplanned,
        projects,
        activeStatItems: [],
      };
    }

    const selectedAcc = projectMap.get(selectedProject);
    if (!selectedAcc) {
      return {
        level: 'statItem',
        selectedProject,
        totalBudget: 0,
        realExecuted: 0,
        unexecutedRemaining: 0,
        pendingAmount: 0,
        pendingCount: 0,
        pendingShareOfRemaining: 0,
        unplannedAmount: 0,
        dailyCashRemaining: 0,
        dailyCashUnplanned: 0,
        projects,
        activeStatItems: [],
      };
    }

    const activeStatItems = buildStatItemsForProject(selectedAcc);
    const pendingShareOfRemaining =
      selectedAcc.unexecutedRemaining > 0
        ? (selectedAcc.pendingAmount / selectedAcc.unexecutedRemaining) * 100
        : 0;

    return {
      level: 'statItem',
      selectedProject,
      totalBudget: selectedAcc.totalBudget,
      realExecuted: selectedAcc.realExecuted,
      unexecutedRemaining: selectedAcc.unexecutedRemaining,
      pendingAmount: selectedAcc.pendingAmount,
      pendingCount: selectedAcc.pendingCount,
      pendingShareOfRemaining,
      unplannedAmount: selectedAcc.unplannedAmount,
      dailyCashRemaining: selectedAcc.dailyCashRemaining,
      dailyCashUnplanned: selectedAcc.dailyCashUnplanned,
      projects,
      activeStatItems,
    };
  }, [budgetCategories, budgetEntries, selectedProject]);


  // Monthly Execution Trend Analysis & Target Spend-down Planner
  const { 
    monthlyExecutionData, 
    maxSpendMonth, 
    avgMonthlySpend, 
    remainingTargetAmount, 
    recommendedMonthlySpendForTarget,
    exhaustionMonthName,
    projectedEoyExecutionRate,
    totalPlannedInDraft,
    unplannedRemainingAmount,
    totalVirtualAdjustment
  } = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth() + 1; // 동적으로 현재 월 반영 (예: 6월이면 6)
    const validCategoryIds = new Set<string>();
    for (let i = 0; i < filteredCategories.length; i++) {
      validCategoryIds.add(filteredCategories[i].id);
    }
    
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyAmounts = new Array<number>(12).fill(0);
    const plannedMonthlyAmounts = new Array<number>(12).fill(0);
    const executedNoIssuanceByCatId: Record<string, number> = {};
    for (let i = 0; i < filteredCategories.length; i++) {
      executedNoIssuanceByCatId[filteredCategories[i].id] = 0;
    }

    for (let i = 0; i < budgetEntries.length; i++) {
      const e = budgetEntries[i];
      if (!validCategoryIds.has(e.categoryId)) continue;

      // Zero-allocation fast month index parsing (format: 'YYYY-MM-DD')
      let monthIdx = -1;
      if (e.date && e.date.length >= 7 && e.date.charCodeAt(4) === 45) {
        monthIdx = (e.date.charCodeAt(5) - 48) * 10 + (e.date.charCodeAt(6) - 48) - 1;
      }

      if (!e.isPlanned && e.actionType !== 'settle' && e.actionType !== 'bid_saving') {
        if (e.actionType !== 'issuance' && monthIdx >= 0 && monthIdx < 12) {
          const amount =
            e.actionType === 'transfer'
              ? e.transferDirection === 'out'
                ? e.amount
                : -e.amount
              : e.amount;
          monthlyAmounts[monthIdx] += amount;
        }
        if (e.actionType !== 'issuance' && executedNoIssuanceByCatId[e.categoryId] !== undefined) {
          if (e.actionType === 'transfer') {
            executedNoIssuanceByCatId[e.categoryId] += e.transferDirection === 'out' ? e.amount : -e.amount;
          } else {
            executedNoIssuanceByCatId[e.categoryId] += e.amount;
          }
        }
      } else if (e.isPlanned && !e.isSettled && e.actionType !== 'bid_saving') {
        if (monthIdx >= 0 && monthIdx <= 11) {
          plannedMonthlyAmounts[monthIdx] += e.amount;
        }
      }
    }

    // 11월(Index 10)까지 100% 소진 목표선형 가이드
    const monthlyTargetUnit = totalBudget / 11;

    // --- 1. Linear Regression (최소자승법 선형 회귀) ---
    const N = currentMonth;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    
    let tempCumulative = 0;
    for (let k = 1; k <= N; k++) {
      tempCumulative += monthlyAmounts[k - 1];
      sumX += k;
      sumY += tempCumulative;
      sumXY += k * tempCumulative;
      sumXX += k * k;
    }
    
    const slope = (N * sumXY - sumX * sumY) / (N * sumXX - sumX * sumX || 1);
    const intercept = (sumY - slope * sumX) / N;

    // --- 2. Target Burn-down Plan by Nov 30 ---
    const actualCumulative = tempCumulative;
    const remainTargetAmt = Math.max(0, totalBudget - actualCumulative);

    // 가상 조정액(Virtual Adjustment) 총합 계산 (개별 카테고리 단위로 실제 집행액을 하한선으로 보정)
    let totalVirtualAdjustment = 0;
    for (let cIdx = 0; cIdx < filteredCategories.length; cIdx++) {
      const cat = filteredCategories[cIdx];
      let catVirtualAdjustment = 0;
      if (cat.subItems) {
        for (let sIdx = 0; sIdx < cat.subItems.length; sIdx++) {
          const sub = cat.subItems[sIdx];
          const hasCalcs = sub.calculations && sub.calculations.length > 0;
          if (hasCalcs) {
            const calcs = sub.calculations!;
            for (let calcIdx = 0; calcIdx < calcs.length; calcIdx++) {
              const calc = calcs[calcIdx];
              if (typeof calc.virtualAdjustment === 'number') {
                catVirtualAdjustment += calc.virtualAdjustment;
              }
            }
          } else {
            if (typeof sub.virtualAdjustment === 'number') {
              catVirtualAdjustment += sub.virtualAdjustment;
            }
          }
        }
      }

      // 개별 카테고리(통계목) 단위의 실제 집행액 계산 (단순 한도 배정인 issuance 교부 건은 제외)
      const catExecuted = executedNoIssuanceByCatId[cat.id] || 0;

      totalVirtualAdjustment += Math.max(catExecuted, catVirtualAdjustment);
    }

    let totalPlannedInDraft = 0;
    for (let pIdx = 0; pIdx < plannedMonthlyAmounts.length; pIdx++) {
      totalPlannedInDraft += plannedMonthlyAmounts[pIdx];
    }
    // 가상 조정액 보정치 반영 (설계 완료로 인식하여 차감)
    const unplannedRemainingAmount = remainTargetAmt - totalPlannedInDraft - totalVirtualAdjustment;

    // 월 권장 지출액 (참고용 기준값)
    const recommendedMonthlySpendForTarget = Math.round(remainTargetAmt / 6);

    let cumulative = 0;
    let planCumulativeVal = 0;
    
    const trendData = months.map((m, i) => {
      const actualMonthAmount = monthlyAmounts[i];
      cumulative += actualMonthAmount;
      
      const targetVal = i < 11 
        ? Math.round(monthlyTargetUnit * (i + 1)) 
        : totalBudget;

      const regVal = Math.round(slope * (i + 1) + intercept);
      const plannedMonthSpend = Math.round(plannedMonthlyAmounts[i]);
      
      const cumulativeRate = totalBudget > 0 ? Number(((cumulative / totalBudget) * 100).toFixed(1)) : 0;
      const targetRate = totalBudget > 0 ? Number(((targetVal / totalBudget) * 100).toFixed(1)) : 0;
      
      if (i <= currentMonth - 1) {
        // 1월~현재 월 (실제 데이터 반영)
        // 가계획 입력값이 있다면 계획값을 사용하고, 없으면 실제 누적 실적값을 계획선 베이스로 적용
        const effectivePlanSpend = plannedMonthSpend > 0 ? plannedMonthSpend : actualMonthAmount;
        planCumulativeVal += effectivePlanSpend;
        return {
          name: m,
          monthly: actualMonthAmount,
          cumulative: cumulative,
          cumulativeRate: cumulativeRate,
          targetRate: targetRate,
          planCumulative: planCumulativeVal,
          planMonthly: plannedMonthSpend > 0 ? plannedMonthSpend : actualMonthAmount,
          regressionCumulative: regVal >= 0 ? regVal : 0,
          targetCumulative: targetVal
        };
      } else {
        // 6월~12월 (계획/예측 데이터 반영)
        planCumulativeVal += plannedMonthSpend;
        
        return {
          name: m,
          monthly: undefined,
          cumulative: undefined,
          cumulativeRate: undefined,
          targetRate: targetRate,
          planCumulative: planCumulativeVal,
          planMonthly: plannedMonthSpend,
          regressionCumulative: regVal >= 0 ? regVal : 0,
          targetCumulative: targetVal
        };
      }
    });
    
    // 최대 지출월 찾기 (Direct for loop)
    let maxAmt = 0;
    let maxMonthName = 'None';
    for (let i = 0; i < monthlyAmounts.length; i++) {
      const amt = monthlyAmounts[i];
      if (amt > maxAmt) {
        maxAmt = amt;
        maxMonthName = months[i];
      }
    }
    
    const avgSpend = currentMonth > 0 ? executedBudget / currentMonth : 0;
    
    // 자연 소진 월(exhaustion month) 구하기
    let exhaustionMonth = 'N/A';
    if (slope > 0) {
      const monthFloat = (totalBudget - intercept) / slope;
      if (monthFloat > 0 && monthFloat <= 24) {
        const monthNum = Math.ceil(monthFloat);
        if (monthNum <= 12) {
          exhaustionMonth = `2026년 ${monthNum}월`;
        } else {
          exhaustionMonth = `2027년 ${monthNum - 12}월`;
        }
      } else if (monthFloat > 24) {
        exhaustionMonth = '2년 이상 소요';
      }
    } else {
      exhaustionMonth = '지출 증가세 없음';
    }

    // 2026년 말 최종 예상 소진율
    const regEoyVal = trendData[11].regressionCumulative;
    const projectedEoyRate = totalBudget > 0 ? (regEoyVal / totalBudget) * 100 : 0;
    
    return {
      monthlyExecutionData: trendData,
      maxSpendMonth: { month: maxMonthName, amount: maxAmt },
      avgMonthlySpend: avgSpend,
      remainingTargetAmount: remainTargetAmt,
      recommendedMonthlySpendForTarget,
      exhaustionMonthName: exhaustionMonth,
      projectedEoyExecutionRate: projectedEoyRate,
      totalPlannedInDraft,
      unplannedRemainingAmount,
      totalVirtualAdjustment
    };
  }, [filteredCategories, budgetEntries, executedBudget, totalBudget]);

  return {
    selectedProject, setSelectedProject,
    expandedCategory, setExpandedCategory,
    predictionModel, setPredictionModel,
    routineSpend, setRoutineSpend,
    detailedProjects,
    filteredCategories,
    totalBudget,
    executedBudget,
    remainingBudget,
    executionRate,
    pieData,
    breakdownData,
    executionDiagnosis,
    budgetBacklog,
    monthlyExecutionData,
    maxSpendMonth,
    avgMonthlySpend,
    remainingTargetAmount,
    recommendedMonthlySpendForTarget,
    exhaustionMonthName,
    projectedEoyExecutionRate,
    totalPlannedInDraft,
    unplannedRemainingAmount,
    totalVirtualAdjustment
  };
}
