'use client';

import React, { useState, useCallback, useMemo, useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { BudgetCategory, BudgetEntry, SimulationEntry, BudgetFocusTarget } from '@/types';
import { useBudgetFilters, BudgetQuickFilter } from '@/hooks/useBudgetFilters';
import { useBudget, CategoryStats } from '@/hooks/useBudget';
import { useBudgetSimulator, UseBudgetSimulatorReturn } from '@/hooks/useBudgetSimulator';
import { buildBudgetEquationModel } from '@/lib/budget/budget-equation';
import { SegmentedTabs, SegmentedTabItem } from '@/components/ui/segmented-tabs';
import { BudgetScopeNavigator, BudgetScopeSelection } from './ui/BudgetScopeNavigator';
import { BudgetAccountingPanel } from './ui/BudgetAccountingPanel';
import {
  RefreshCw,
  FilePlus2,
  ShieldAlert,
  CalendarPlus,
} from 'lucide-react';
import dynamic from 'next/dynamic';

const CategoryEditModal = dynamic(
  () => import('./ui/CategoryEditModal').then((mod) => mod.CategoryEditModal),
  { ssr: false }
);

const BatchEditModal = dynamic(
  () => import('./ui/BatchEditModal').then((mod) => mod.BatchEditModal),
  { ssr: false }
);

const ExpenseEntryModal = dynamic(
  () => import('./ui/ExpenseEntryModal').then((mod) => mod.ExpenseEntryModal),
  { ssr: false }
);

const LedgerModal = dynamic(
  () => import('./ui/LedgerModal').then((mod) => mod.LedgerModal),
  { ssr: false }
);

const DailyExpenseStatModal = dynamic(
  () => import('./ui/DailyExpenseStatModal').then((mod) => mod.DailyExpenseStatModal),
  { ssr: false }
);

const SimulationResultTable = dynamic(
  () => import('./ui/SimulationResultTable').then((mod) => mod.SimulationResultTable),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 bg-slate-100/80 rounded-[2px] animate-pulse border border-slate-200/70" />
    ),
  }
);

const SimulationInputModal = dynamic(
  () => import('./ui/SimulationInputModal').then((mod) => mod.SimulationInputModal),
  { ssr: false }
);

const SimulationSettleModal = dynamic(
  () => import('./ui/SimulationSettleModal').then((mod) => mod.SimulationSettleModal),
  { ssr: false }
);

export type BudgetSubView = 'categories' | 'plan';
export type { BudgetQuickFilter };

export interface BudgetDashboardProps {
  categories?: BudgetCategory[];
  entries?: BudgetEntry[];
  addCategory?: (cat: Omit<BudgetCategory, 'id'>) => BudgetCategory;
  updateCategory?: (id: string, updates: Partial<BudgetCategory>) => void;
  deleteCategory?: (id: string) => void;
  replaceCategories?: (cats: BudgetCategory[]) => void;
  addEntry?: (entry: Omit<BudgetEntry, 'id'>) => void;
  updateEntry?: (id: string, updates: Partial<BudgetEntry>) => void;
  deleteEntry?: (id: string) => void;
  batchUpdateEntries?: (
    ids: string[] | Array<{ id: string; [key: string]: any }>,
    updates?: Partial<BudgetEntry>
  ) => void;
  batchDeleteEntries?: (ids: string[]) => void;
  batchSettleEntries?: (ids: string[], status: 'SETTLED' | 'PENDING' | 'REJECTED') => void;
  getCategoryStats?: (id: string, excludePlanned?: boolean) => CategoryStats | null;
  overallStats?: {
    totalBudget: number;
    totalSpent: number;
    totalPlanned: number;
    remaining: number;
    dailyExpenseIssued: number;
    dailyExpenseSpent: number;
    dailyExpenseRemaining: number;
  };
  onNavigateToSimulator?: () => void;
  initialSubView?: BudgetSubView;
  initialShowBurnUp?: boolean;
  focusSeq?: number;
  focusTarget?: BudgetFocusTarget | null;
  onSubViewChange?: (subView: BudgetSubView) => void;
  simHook?: UseBudgetSimulatorReturn;
}

function formatN(n: number) {
  return Math.round(n).toLocaleString('ko-KR');
}

interface BudgetDashboardInnerProps extends BudgetDashboardProps {
  budgetHook?: ReturnType<typeof useBudget>;
}

function BudgetDashboardInner({
  categories: propCategories,
  entries: propEntries,
  addCategory: propAddCategory,
  updateCategory: propUpdateCategory,
  deleteCategory: propDeleteCategory,
  addEntry: propAddEntry,
  updateEntry: propUpdateEntry,
  deleteEntry: propDeleteEntry,
  batchUpdateEntries: propBatchUpdateEntries,
  batchDeleteEntries: propBatchDeleteEntries,
  batchSettleEntries: propBatchSettleEntries,
  getCategoryStats: propGetCategoryStats,
  initialSubView = 'categories',
  focusSeq = 0,
  focusTarget = null,
  onSubViewChange,
  budgetHook: hook,
  simHook,
}: BudgetDashboardInnerProps) {
  const hookCategories = hook?.categories;
  const hookEntries = hook?.entries;
  const categories = useMemo(
    () => propCategories ?? hookCategories ?? [],
    [propCategories, hookCategories]
  );
  const rawBudgetEntries = useMemo(
    () => propEntries ?? hookEntries ?? [],
    [propEntries, hookEntries]
  );
  const entries = useMemo(() => {
    if (propEntries) return propEntries;
    const raw = hookEntries ?? [];
    return raw.filter((e) => !e.isPlanned);
  }, [propEntries, hookEntries]);

  const hookAddCategory = hook?.addCategory;
  const addCategory = useCallback(
    (cat: Omit<BudgetCategory, 'id'>) => {
      if (propAddCategory) return propAddCategory(cat);
      if (hookAddCategory) return hookAddCategory(cat);
      return { ...cat, id: 'temp' } as BudgetCategory;
    },
    [propAddCategory, hookAddCategory]
  );

  const hookUpdateCategory = hook?.updateCategory;
  const updateCategory = useCallback(
    (id: string, updates: Partial<BudgetCategory>) => {
      if (propUpdateCategory) return propUpdateCategory(id, updates);
      if (hookUpdateCategory) return hookUpdateCategory(id, updates);
    },
    [propUpdateCategory, hookUpdateCategory]
  );

  const hookDeleteCategory = hook?.deleteCategory;
  const deleteCategory = useCallback(
    (id: string) => {
      if (propDeleteCategory) return propDeleteCategory(id);
      if (hookDeleteCategory) return hookDeleteCategory(id);
    },
    [propDeleteCategory, hookDeleteCategory]
  );

  const hookAddEntry = hook?.addEntry;
  const addEntry = useCallback(
    (entry: Omit<BudgetEntry, 'id'>) => {
      if (propAddEntry) return propAddEntry(entry);
      if (hookAddEntry) return hookAddEntry(entry);
    },
    [propAddEntry, hookAddEntry]
  );

  const hookUpdateEntry = hook?.updateEntry;
  const updateEntry = useCallback(
    (id: string, updates: Partial<BudgetEntry>) => {
      if (propUpdateEntry) return propUpdateEntry(id, updates);
      if (hookUpdateEntry) return hookUpdateEntry(id, updates);
    },
    [propUpdateEntry, hookUpdateEntry]
  );

  const hookDeleteEntry = hook?.deleteEntry;
  const deleteEntry = useCallback(
    (id: string) => {
      if (propDeleteEntry) return propDeleteEntry(id);
      if (hookDeleteEntry) return hookDeleteEntry(id);
    },
    [propDeleteEntry, hookDeleteEntry]
  );

  const batchUpdateEntries = propBatchUpdateEntries ?? hook?.batchUpdateEntries;
  const batchDeleteEntries = propBatchDeleteEntries ?? hook?.batchDeleteEntries;
  const batchSettleEntries = propBatchSettleEntries ?? hook?.batchSettleEntries;

  const hookGetCategoryStats = hook?.getCategoryStats;
  const getCategoryStats = useCallback(
    (id: string, excludePlanned?: boolean) => {
      if (propGetCategoryStats) return propGetCategoryStats(id, excludePlanned);
      if (hookGetCategoryStats) return hookGetCategoryStats(id, excludePlanned);
      return null;
    },
    [propGetCategoryStats, hookGetCategoryStats]
  );

  // Unified Sub-View & B-1 Scope Selection State
  const [subView, setSubView] = useState<BudgetSubView>(initialSubView);
  const [selection, setSelection] = useState<BudgetScopeSelection>({ level: 'ALL' });
  const [focusedCategoryId, setFocusedCategoryId] = useState<string | null>(null);

  // Budget Modals State
  const [showCatModal, setShowCatModal] = useState(false);
  const [catModalInitialData, setCatModalInitialData] = useState<Partial<BudgetCategory> | null>(null);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [entryModalInitialData, setEntryModalInitialData] = useState<Partial<BudgetEntry> | null>(null);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchCats, setBatchCats] = useState<BudgetCategory[]>([]);
  const [batchTitle, setBatchTitle] = useState('');
  const [returnToEntryModal, setReturnToEntryModal] = useState(false);
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [showDailyStatModal, setShowDailyStatModal] = useState(false);

  // Integrated Simulation Modals State
  const [showSimInputModal, setShowSimInputModal] = useState(false);
  const [editingSimEntry, setEditingSimEntry] = useState<SimulationEntry | null>(null);
  const [settlingSimItem, setSettlingSimItem] = useState<SimulationEntry | null>(null);

  const {
    filterPolicy, setFilterPolicy,
    filterUnit, setFilterUnit,
    filterDetail, setFilterDetail,
    filterStat, setFilterStat,
    filterMonth, setFilterMonth,
    selectedMonthNumber,
    quickFilter, setQuickFilter,
    sortMode, setSortMode,
    includePlanned, setIncludePlanned,
    searchTerm, setSearchTerm,
    deferredSearchTerm,
    savedFilterNotice,
    handleSaveFilters,
    handleResetFilters,
    filteredCategoriesTree,
  } = useBudgetFilters(categories, entries, getCategoryStats);

  // React to explicit navigation / deep-link focusTarget changes (keep sibling projects visible in B-1)
  const focusKey = `${initialSubView}:${focusSeq}:${focusTarget?.detailedProject || ''}:${focusTarget?.statItem || ''}:${focusTarget?.categoryId || ''}`;
  const [prevFocusKey, setPrevFocusKey] = useState<string>(() => (focusTarget ? '' : focusKey));
  if (focusKey !== prevFocusKey) {
    setPrevFocusKey(focusKey);
    setSubView(focusTarget?.subView ?? initialSubView);
    if (focusTarget) {
      setFilterPolicy([]);
      setFilterUnit([]);
      setFilterDetail([]);
      setFilterStat([]);
      setFilterMonth('전체');
      setSearchTerm('');
      setQuickFilter('all');

      const matched = categories.find((c) => {
        if (focusTarget.categoryId && c.id === focusTarget.categoryId) return true;
        if (focusTarget.detailedProject && focusTarget.statItem) {
          return (
            (c.detailedProject || c.unitProject || '기타 사업') === focusTarget.detailedProject &&
            (c.statItem || c.name) === focusTarget.statItem
          );
        }
        return false;
      });

      if (matched) {
        setSelection({ level: 'CATEGORY', categoryId: matched.id });
        setFocusedCategoryId(matched.id);
      } else if (focusTarget.detailedProject) {
        setSelection({ level: 'PROJECT', detailedProject: focusTarget.detailedProject });
        setFocusedCategoryId(null);
      } else {
        setSelection({ level: 'ALL' });
        setFocusedCategoryId(null);
      }
    } else if (focusSeq > 0) {
      setFocusedCategoryId(null);
    }
  }

  // Simulation Derived State
  const simEntries = simHook?.entries;
  const projectSummaries = simHook?.projectSummaries;
  const statItemSummaries = simHook?.statItemSummaries;

  const getLockedFallback = useCallback(
    (categoryId: string) => getCategoryStats(categoryId)?.locked || 0,
    [getCategoryStats]
  );

  // Full pre-quickFilter equation model (for quick filter badge counts)
  const baseEquationModel = useMemo(
    () =>
      buildBudgetEquationModel(
        filteredCategoriesTree,
        entries,
        simEntries,
        includePlanned,
        getLockedFallback
      ),
    [filteredCategoriesTree, entries, simEntries, includePlanned, getLockedFallback]
  );

  const { plannedCatCount, dailyCatCount, effectiveCategoriesTree } = useMemo(() => {
    let pCount = 0;
    let dCount = 0;
    const filtered: BudgetCategory[] = [];

    for (let i = 0; i < baseEquationModel.categoryList.length; i++) {
      const item = baseEquationModel.categoryList[i];
      if (item.hasPlanned) pCount += 1;
      if (item.hasDailyExpense) dCount += 1;

      if (quickFilter === 'has_planned' && !item.hasPlanned) continue;
      if (quickFilter === 'has_daily' && !item.hasDailyExpense) continue;
      filtered.push(item.category);
    }

    return {
      plannedCatCount: pCount,
      dailyCatCount: dCount,
      effectiveCategoriesTree: quickFilter === 'all' ? filteredCategoriesTree : filtered,
    };
  }, [baseEquationModel.categoryList, quickFilter, filteredCategoriesTree]);

  // Effective B-1 equation model after applying quickFilter (0-won identity across ALL/PROJECT/CATEGORY)
  const equationModel = useMemo(
    () =>
      quickFilter === 'all'
        ? baseEquationModel
        : buildBudgetEquationModel(
            effectiveCategoriesTree,
            entries,
            simEntries,
            includePlanned,
            getLockedFallback
          ),
    [
      quickFilter,
      baseEquationModel,
      effectiveCategoriesTree,
      entries,
      simEntries,
      includePlanned,
      getLockedFallback,
    ]
  );

  const hasActiveFilters =
    filterPolicy.length > 0 ||
    filterUnit.length > 0 ||
    filterDetail.length > 0 ||
    filterStat.length > 0 ||
    quickFilter !== 'all' ||
    (Boolean(filterMonth) && filterMonth !== '전체') ||
    Boolean(deferredSearchTerm);

  const handleResetAllFilters = useCallback(() => {
    handleResetFilters();
    setFocusedCategoryId(null);
    setSelection({ level: 'ALL' });
  }, [handleResetFilters]);

  // Filtered views for Sub-View 2 (SimulationResultTable)
  const { visibleStatItemSummaries, visibleProjectSummaries, visibleSimEntries } = useMemo(() => {
    if (!simHook || !statItemSummaries || !simEntries) {
      return {
        visibleStatItemSummaries: [] as NonNullable<typeof statItemSummaries>,
        visibleProjectSummaries: [] as NonNullable<typeof projectSummaries>,
        visibleSimEntries: [] as SimulationEntry[],
      };
    }

    const visibleKeys = new Set<string>();
    const visibleCatIds = new Set<string>();
    for (let i = 0; i < effectiveCategoriesTree.length; i++) {
      const c = effectiveCategoriesTree[i];
      visibleCatIds.add(c.id);
      visibleKeys.add(`${c.detailedProject || '기타'}::${c.statItem || '일반'}`);
    }

    const filteredStatSummaries = hasActiveFilters
      ? statItemSummaries.filter((s) => visibleKeys.has(`${s.detailedProject}::${s.statItem}`))
      : statItemSummaries;

    const filteredSimEntries = hasActiveFilters
      ? simEntries.filter((e) =>
          e.categoryId
            ? visibleCatIds.has(e.categoryId)
            : visibleKeys.has(`${e.detailedProject || '기타'}::${e.statItem || '일반'}`)
        )
      : simEntries;

    let filteredProjSummaries = projectSummaries ?? [];
    if (hasActiveFilters) {
      const projMap = new Map<string, (typeof filteredProjSummaries)[number]>();
      for (let i = 0; i < filteredStatSummaries.length; i++) {
        const item = filteredStatSummaries[i];
        const dp = item.detailedProject;
        let target = projMap.get(dp);
        if (!target) {
          target = {
            detailedProject: dp,
            totalBudget: 0,
            currentSpent: 0,
            currentRemaining: 0,
            simulatedExpenditure: 0,
            simulatedGeneralExpenditure: 0,
            simulatedDailyExpenditure: 0,
            simulatedBidSaving: 0,
            finalExpectedBalance: 0,
            finalDailyExpenseRemaining: 0,
            executionRate: 0,
            isDeficit: false,
            dailyExpenseIssued: 0,
            dailyExpenseSpent: 0,
            dailyExpenseRemaining: 0,
            dailyExpenseShortfall: 0,
            needsAdditionalIssuance: false,
            lockedAmount: 0,
          };
          projMap.set(dp, target);
        }
        target.totalBudget += item.totalBudget;
        target.currentSpent += item.currentSpent;
        target.currentRemaining += item.currentRemaining;
        target.simulatedExpenditure += item.simulatedExpenditure;
        target.simulatedGeneralExpenditure =
          (target.simulatedGeneralExpenditure || 0) + (item.simulatedGeneralExpenditure || 0);
        target.simulatedDailyExpenditure =
          (target.simulatedDailyExpenditure || 0) + (item.simulatedDailyExpenditure || 0);
        target.simulatedBidSaving =
          (target.simulatedBidSaving || 0) + (item.simulatedBidSaving || 0);
        target.dailyExpenseIssued =
          (target.dailyExpenseIssued || 0) + (item.dailyExpenseIssued || 0);
        target.dailyExpenseSpent =
          (target.dailyExpenseSpent || 0) + (item.dailyExpenseSpent || 0);
        target.dailyExpenseRemaining =
          (target.dailyExpenseRemaining || 0) + (item.dailyExpenseRemaining || 0);
        target.dailyExpenseShortfall =
          (target.dailyExpenseShortfall || 0) + (item.dailyExpenseShortfall || 0);
        target.finalDailyExpenseRemaining =
          (target.finalDailyExpenseRemaining || 0) + (item.finalDailyExpenseRemaining || 0);
        target.finalExpectedBalance += item.finalExpectedBalance;
        target.lockedAmount = (target.lockedAmount || 0) + (item.lockedAmount || 0);
      }
      filteredProjSummaries = Array.from(projMap.values())
        .map((target) => ({
          ...target,
          executionRate:
            target.totalBudget > 0
              ? ((target.currentSpent + target.simulatedExpenditure) / target.totalBudget) * 100
              : 0,
          isDeficit: target.finalExpectedBalance < 0,
          needsAdditionalIssuance: (target.dailyExpenseShortfall || 0) > 0,
        }))
        .sort((a, b) => a.detailedProject.localeCompare(b.detailedProject));
    }

    return {
      visibleStatItemSummaries: filteredStatSummaries,
      visibleProjectSummaries: filteredProjSummaries,
      visibleSimEntries: filteredSimEntries,
    };
  }, [simHook, statItemSummaries, projectSummaries, simEntries, effectiveCategoriesTree, hasActiveFilters]);

  // Header risk & deficit badges unified on budget-equation.ts (zero conflicting rates on same screen)
  const deficitProjectsCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < equationModel.projectList.length; i++) {
      if (equationModel.projectList[i].metrics.isDeficit) count += 1;
    }
    return count;
  }, [equationModel.projectList]);

  const riskProjects = useMemo(
    () =>
      equationModel.projectList.filter(
        (p) => p.metrics.executionRate < 70 && p.metrics.totalRemaining > 0
      ),
    [equationModel.projectList]
  );

  const subViewTabs = useMemo<ReadonlyArray<SegmentedTabItem<BudgetSubView>>>(
    () => [
      { id: 'categories', label: '과목별 대조', badgeCount: equationModel.categoryList.length },
      {
        id: 'plan',
        label: '예정 · 소진 표',
        badgeCount:
          equationModel.all.activePlannedCount + equationModel.all.activeBidSavingCount,
      },
    ],
    [
      equationModel.categoryList.length,
      equationModel.all.activePlannedCount,
      equationModel.all.activeBidSavingCount,
    ]
  );

  // Budget CRUD Callbacks
  const handleSaveCategory = useCallback(
    (isEdit: boolean, editCatId: string | null, updates: Partial<BudgetCategory>) => {
      if (isEdit && editCatId) {
        updateCategory(editCatId, updates);
      } else {
        addCategory(updates as Omit<BudgetCategory, 'id'>);
      }
    },
    [updateCategory, addCategory]
  );

  const handleSaveEntry = useCallback(
    (isEdit: boolean, editEntryId: string | null, entryData: Partial<BudgetEntry>) => {
      if (isEdit && editEntryId) {
        updateEntry(editEntryId, entryData);
      } else {
        addEntry(entryData as BudgetEntry);
      }
      if (returnToEntryModal) {
        setShowEntryModal(true);
        setReturnToEntryModal(false);
      }
    },
    [updateEntry, addEntry, returnToEntryModal]
  );

  const handleSettleEntry = useCallback(
    (plannedEntryId: string, actualAmount: number) => {
      const plannedEntry = rawBudgetEntries.find((e) => e.id === plannedEntryId);
      if (!plannedEntry) return;
      updateEntry(plannedEntryId, { isSettled: true });
      addEntry({
        categoryId: plannedEntry.categoryId,
        amount: actualAmount,
        date: new Date().toISOString().split('T')[0],
        purpose: `${plannedEntry.purpose} (정산)`,
        memo: plannedEntry.memo,
        isPlanned: false,
        isSettled: false,
        relatedPlanId: plannedEntryId,
        actionType: plannedEntry.actionType || 'general',
        linkedSubItemId: plannedEntry.linkedSubItemId,
        docRegNum: plannedEntry.docRegNum,
        executor: plannedEntry.executor,
        fundingSource: plannedEntry.fundingSource,
      });
    },
    [rawBudgetEntries, updateEntry, addEntry]
  );

  const handleSwapCategory = useCallback(
    (catId: string, dir: -1 | 1) => {
      for (let i = 0; i < equationModel.projectList.length; i++) {
        const list = equationModel.projectList[i].categories;
        const idx = list.findIndex((c) => c.categoryId === catId);
        if (idx !== -1) {
          const targetIdx = idx + dir;
          if (targetIdx < 0 || targetIdx >= list.length) return;
          updateCategory(list[idx].categoryId, { sortOrder: targetIdx });
          updateCategory(list[targetIdx].categoryId, { sortOrder: idx });
          break;
        }
      }
    },
    [equationModel.projectList, updateCategory]
  );

  const handleAddCategory = useCallback((template?: Partial<BudgetCategory>) => {
    setCatModalInitialData(template || null);
    setShowCatModal(true);
  }, []);

  const handleEditCategory = useCallback((cat: BudgetCategory) => {
    setCatModalInitialData(cat);
    setShowCatModal(true);
  }, []);

  const openEditEntry = useCallback((entry: BudgetEntry) => {
    setEntryModalInitialData(entry);
    setShowEntryModal(true);
  }, []);

  const handleOpenAddEntryForCategory = useCallback((cat: BudgetCategory) => {
    setEntryModalInitialData({
      categoryId: cat.id,
      actionType: 'general',
      isPlanned: false,
    });
    setShowEntryModal(true);
  }, []);

  const openBatchEdit = useCallback((title: string, cats: BudgetCategory[]) => {
    setBatchCats(cats);
    setBatchTitle(title);
    setShowBatchModal(true);
  }, []);

  const handleApplyBatchEdit = useCallback(
    (updates: Partial<BudgetCategory>, fundingSplits?: { source: string; ratio: string }[]) => {
      batchCats.forEach((c) => {
        const finalUpdates = { ...updates };
        if (fundingSplits) {
          const newSplitsArray = fundingSplits.map((br) => ({
            source: br.source || '기타',
            amount: Math.floor(c.totalBudget * (Number(br.ratio || 0) / 100)),
          }));
          const sumNewSplits = newSplitsArray.reduce((s, a) => s + a.amount, 0);
          if (newSplitsArray.length > 0 && sumNewSplits !== c.totalBudget) {
            newSplitsArray[0].amount += c.totalBudget - sumNewSplits;
          }
          finalUpdates.fundingSplits = newSplitsArray;
        }
        updateCategory(c.id, finalUpdates);
      });
      setShowBatchModal(false);
    },
    [batchCats, updateCategory]
  );

  // Integrated Simulation Callbacks
  const handleOpenAddSim = useCallback(() => {
    setEditingSimEntry(null);
    setShowSimInputModal(true);
  }, []);

  const handleOpenAddSimForCategory = useCallback((cat: BudgetCategory) => {
    setEditingSimEntry({
      id: '',
      name: '',
      detailedProject: cat.detailedProject || '',
      statItem: cat.statItem || cat.name || '',
      categoryId: cat.id,
      actionType: 'general',
      unitPrice: 0,
      quantity: 1,
      amount: 0,
      createdAt: new Date().toISOString(),
    });
    setShowSimInputModal(true);
  }, []);

  const handleOpenEditSim = useCallback((entry: SimulationEntry) => {
    setEditingSimEntry(entry);
    setShowSimInputModal(true);
  }, []);

  const handleOpenSettleSim = useCallback(
    (simId: string) => {
      const item = simEntries?.find((e) => e.id === simId);
      if (!item) return;
      setSettlingSimItem(item);
    },
    [simEntries]
  );

  const handleConfirmSettleSim = useCallback(
    async (simId: string, actualAmount: number, actualDate: string) => {
      if (!simHook) return false;
      const result = await simHook.settleEntry(simId, actualAmount, actualDate);
      if (result !== false) {
        setSettlingSimItem(null);
      }
      return result;
    },
    [simHook]
  );

  const handleSafeDeleteSim = useCallback(
    (simId: string) => {
      if (!simHook) return;
      const target = simEntries?.find((e) => e.id === simId);
      const label = target ? `'${target.name}' ` : '';
      if (window.confirm(`${label}지출 예정 항목 삭제 진행 (실집행 원장 보존)`)) {
        simHook.deleteEntry(simId);
      }
    },
    [simHook, simEntries]
  );

  const handleSafeResetSim = useCallback(() => {
    if (!simHook) return;
    if (window.confirm('지출 예정 목록 전체 초기화 진행 (실집행 원장 보존)')) {
      simHook.resetEntries();
    }
  }, [simHook]);

  const handleSafeLoadPresetSim = useCallback(() => {
    if (!simHook) return;
    if (window.confirm('표준 테스트 프리셋 교체 진행 (기존 예정 덮어쓰기)')) {
      simHook.loadTestPreset();
    }
  }, [simHook]);

  const handleSelectScope = useCallback((next: BudgetScopeSelection) => {
    setSelection(next);
    if (next.level === 'CATEGORY') {
      setFocusedCategoryId(next.categoryId);
    } else {
      setFocusedCategoryId(null);
    }
  }, []);

  const plannedTotalAmount =
    equationModel.all.plannedGeneral + equationModel.all.plannedDaily;

  return (
    <div className="space-y-4">
      {/* Compact 1-Line Header Bar */}
      <div className="flex items-center justify-between flex-wrap gap-3 pt-1">
        <div className="flex items-center flex-wrap gap-2.5">
          <h2 className="text-xl font-extrabold text-[#253242] tracking-tight">예산 현황</h2>
          <span className="text-xs sm:text-sm text-[#748396] font-bold font-mono tabular-nums">
            {equationModel.projectList.length}개 세부사업 · {equationModel.categoryList.length}개 통계목
            {equationModel.all.activePlannedCount > 0
              ? ` · ${equationModel.all.activePlannedCount}건 예정`
              : ''}
            {equationModel.all.activeBidSavingCount > 0
              ? ` · ${equationModel.all.activeBidSavingCount}건 유보`
              : ''}
          </span>
          {categories.length > 0 && deficitProjectsCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#f9eaec] border border-rose-200 rounded-[2px] text-[#b2313f] text-xs font-extrabold">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              {deficitProjectsCount}개 사업 초과 경고
            </span>
          )}
        </div>

        <div className="flex items-center flex-wrap gap-2">
          {simHook && (
            <SegmentedTabs
              items={subViewTabs}
              activeId={subView}
              onChange={(nextSub) => {
                setSubView(nextSub);
                onSubViewChange?.(nextSub);
              }}
              size="sm"
              className="w-fit shrink-0"
            />
          )}

          {simHook && subView === 'categories' && (
            <label
              data-testid="budget-include-planned-toggle"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] bg-white border border-[#cbd2da] text-xs font-bold text-[#253242] cursor-pointer select-none"
            >
              <input
                type="checkbox"
                checked={includePlanned}
                onChange={(e) => setIncludePlanned(e.target.checked)}
                className="accent-[#0d4e9c] w-3.5 h-3.5 cursor-pointer"
              />
              <span>지출 예정 반영</span>
              {plannedTotalAmount > 0 && (
                <span className="font-mono tabular-nums text-[11px] text-[#0d4e9c]">
                  ({formatN(plannedTotalAmount)}원)
                </span>
              )}
            </label>
          )}

          {simHook && (
            <button
              type="button"
              onClick={handleOpenAddSim}
              disabled={categories.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-[#0d4e9c] hover:bg-[#0a3b78] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40"
            >
              <CalendarPlus size={14} /> 지출 예정
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEntryModalInitialData(null);
              setShowEntryModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[2px] bg-[#253242] hover:bg-[#182334] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-40"
            disabled={categories.length === 0}
          >
            <FilePlus2 size={14} /> 지출 품의
          </button>
        </div>
      </div>

      {/* Compact 1-Line Risk Monitoring Strip (Unified with budget-equation.ts) */}
      {simHook && riskProjects.length > 0 && (
        <div className="bg-white border border-rose-200/90 rounded-[2px] px-3.5 py-2 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#b2313f] shrink-0">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              불용 위험 ({riskProjects.length})
            </span>
            <span className="h-3.5 w-px bg-slate-200 hidden sm:inline-block" aria-hidden="true" />
            <div className="flex flex-wrap gap-1.5">
              {riskProjects.map((p) => (
                <button
                  key={p.detailedProject}
                  type="button"
                  data-testid={`risk-chip-${p.detailedProject}`}
                  onClick={() => {
                    const firstStat =
                      simHook.getStatItemsForProject(p.detailedProject)[0] ||
                      p.categories[0]?.statItem ||
                      '';
                    setEditingSimEntry({
                      id: '',
                      name: `${p.detailedProject} 하반기 물품/용역 소진`,
                      detailedProject: p.detailedProject,
                      statItem: firstStat,
                      unitPrice: Math.min(p.metrics.totalRemaining, 1000000),
                      quantity: 1,
                      amount: Math.min(p.metrics.totalRemaining, 1000000),
                      createdAt: new Date().toISOString(),
                    });
                    setShowSimInputModal(true);
                  }}
                  title="클릭 → 지출 예정 등록"
                  className="px-2.5 py-1 rounded-[2px] bg-[#fafafa] hover:bg-[#f9eaec] text-[#253242] hover:text-[#b2313f] border border-[#dfe3e8] hover:border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{p.detailedProject}</span>
                  <span className="text-[11px] text-[#b2313f] font-mono tabular-nums">
                    {p.metrics.executionRate.toFixed(1)}% · 잔액 {formatN(p.metrics.totalRemaining)}원
                  </span>
                </button>
              ))}
            </div>
          </div>
          <span className="text-[11px] text-[#748396] font-bold hidden lg:inline">
            클릭 → 지출 예정 등록
          </span>
        </div>
      )}

      {/* Sub-View 1: B-1 Master-Detail Accounting Equation Ledger */}
      {subView === 'categories' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[372px_minmax(0,1fr)] gap-4 items-start">
          <BudgetScopeNavigator
            model={equationModel}
            totalCategoriesCount={categories.length}
            selection={selection}
            onSelect={handleSelectScope}
            focusedCategoryId={focusedCategoryId}
            searchTerm={searchTerm}
            onSearchChange={setSearchTerm}
            filterMonth={filterMonth}
            onFilterMonthChange={setFilterMonth}
            quickFilter={quickFilter}
            onQuickFilterChange={setQuickFilter}
            sortMode={sortMode}
            onSortModeChange={setSortMode}
            plannedCatCount={plannedCatCount}
            dailyCatCount={dailyCatCount}
            hasActiveFilters={hasActiveFilters}
            savedFilterNotice={savedFilterNotice}
            onSaveFilters={handleSaveFilters}
            onResetFilters={handleResetAllFilters}
          />

          <BudgetAccountingPanel
            model={equationModel}
            selection={selection}
            onSelect={handleSelectScope}
            selectedMonthNumber={selectedMonthNumber}
            filterMonth={filterMonth}
            hasActiveFilters={hasActiveFilters}
            onOpenLedger={() => setShowLedgerModal(true)}
            onOpenDailyStat={() => setShowDailyStatModal(true)}
            onAddCategory={handleAddCategory}
            onEditCategory={handleEditCategory}
            onDeleteCategory={deleteCategory}
            onBatchEdit={openBatchEdit}
            onSwapCategory={handleSwapCategory}
            updateCategory={updateCategory}
            onAddEntryForCategory={handleOpenAddEntryForCategory}
            onEditEntry={openEditEntry}
            onDeleteEntry={deleteEntry}
            updateEntry={updateEntry}
            onAddSimForCategory={simHook ? handleOpenAddSimForCategory : undefined}
            onEditSimEntry={simHook ? handleOpenEditSim : undefined}
            onDeleteSimEntry={simHook ? handleSafeDeleteSim : undefined}
            onSettleSimEntry={simHook ? handleOpenSettleSim : undefined}
          />
        </div>
      ) : simHook ? (
        /* Sub-View 2: Full-Width Planned & Burn-down Analysis Table */
        <div className="space-y-3">
          {hasActiveFilters && (
            <div className="flex items-center justify-between flex-wrap gap-2 px-4 py-2.5 bg-[#e6eff9]/70 border border-[#b3cae6] rounded-[2px] text-xs">
              <span className="font-bold text-[#0a3b78]">
                필터 적용 중 · {effectiveCategoriesTree.length}개 통계목 ·{' '}
                {equationModel.all.activePlannedCount}건 예정 기준 조회
              </span>
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="px-2.5 py-1 rounded-[2px] bg-white hover:bg-[#e6eff9] border border-[#b3cae6] text-[#0d4e9c] font-bold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RefreshCw size={11} /> 필터 해제
              </button>
            </div>
          )}
          <SimulationResultTable
            categories={hasActiveFilters ? effectiveCategoriesTree : categories}
            budgetEntries={rawBudgetEntries}
            projectSummaries={visibleProjectSummaries}
            statItemSummaries={visibleStatItemSummaries}
            entries={visibleSimEntries}
            onEditEntry={handleOpenEditSim}
            onDeleteEntry={handleSafeDeleteSim}
            onSettleEntry={handleOpenSettleSim}
            onResetAll={handleSafeResetSim}
            onLoadTestPreset={handleSafeLoadPresetSim}
          />
        </div>
      ) : null}

      {/* Category Modal */}
      {showCatModal && (
        <CategoryEditModal
          isOpen={showCatModal}
          onClose={() => {
            setShowCatModal(false);
            if (returnToEntryModal) {
              setShowEntryModal(true);
              setReturnToEntryModal(false);
            }
          }}
          categoriesLength={categories.length}
          initialData={catModalInitialData}
          onSave={handleSaveCategory}
        />
      )}

      {/* Batch Edit Modal */}
      {showBatchModal && (
        <BatchEditModal
          isOpen={showBatchModal}
          onClose={() => setShowBatchModal(false)}
          title={batchTitle}
          categories={batchCats}
          onApply={handleApplyBatchEdit}
        />
      )}

      {/* Expense Entry Modal */}
      {showEntryModal && (
        <ExpenseEntryModal
          isOpen={showEntryModal}
          onClose={() => setShowEntryModal(false)}
          categories={categories}
          entries={rawBudgetEntries}
          getCategoryStats={getCategoryStats}
          initialData={entryModalInitialData}
          onSave={handleSaveEntry}
          onOpenCategoryModal={() => {
            setShowEntryModal(false);
            setReturnToEntryModal(true);
            setCatModalInitialData(null);
            setShowCatModal(true);
          }}
        />
      )}

      {/* Ledger Modal */}
      {showLedgerModal && (
        <LedgerModal
          isOpen={showLedgerModal}
          onClose={() => setShowLedgerModal(false)}
          categories={categories}
          entries={entries}
          getCategoryStats={getCategoryStats}
          onSettle={handleSettleEntry}
          batchUpdateEntries={batchUpdateEntries}
          batchDeleteEntries={batchDeleteEntries}
          batchSettleEntries={batchSettleEntries}
          onOpenExpenseEntry={(entry) => openEditEntry(entry)}
        />
      )}

      {/* Daily Expense Stat Modal */}
      {showDailyStatModal && (
        <DailyExpenseStatModal
          isOpen={showDailyStatModal}
          onClose={() => setShowDailyStatModal(false)}
          categories={effectiveCategoriesTree}
          getCategoryStats={getCategoryStats}
        />
      )}

      {/* Integrated Simulation Input Modal */}
      {simHook && showSimInputModal && (
        <SimulationInputModal
          isOpen={showSimInputModal}
          onClose={() => {
            setShowSimInputModal(false);
            setEditingSimEntry(null);
          }}
          detailedProjects={simHook.availableDetailedProjects}
          getStatItemsForProject={simHook.getStatItemsForProject}
          statItemSummaries={simHook.statItemSummaries}
          editingEntry={editingSimEntry}
          onAddEntry={simHook.addEntry}
          onUpdateEntry={simHook.updateEntry}
          onResetAll={simHook.resetEntries}
          onLoadTestPreset={simHook.loadTestPreset}
        />
      )}

      {/* Integrated Simulation Settlement Modal */}
      {simHook && settlingSimItem && (
        <SimulationSettleModal
          item={settlingSimItem}
          onClose={() => setSettlingSimItem(null)}
          onConfirm={handleConfirmSettleSim}
        />
      )}
    </div>
  );
}

function BudgetDashboardWithHook(props: BudgetDashboardProps) {
  const budgetHook = useBudget();
  const simHook = useBudgetSimulator();
  return <BudgetDashboardInner {...props} budgetHook={budgetHook} simHook={props.simHook ?? simHook} />;
}

export function BudgetDashboard(props: BudgetDashboardProps = {}) {
  const queryClient = useContext(QueryClientContext);
  if (queryClient && (!props.categories || !props.entries)) {
    return <BudgetDashboardWithHook {...props} />;
  }
  return <BudgetDashboardInner {...props} />;
}
