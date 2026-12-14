'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { BudgetCategory, BudgetEntry, SimulationEntry } from '@/types';
import {
  BudgetEquationModel,
  CategoryEquationMetrics,
  EquationMetrics,
  ProjectEquationGroup,
} from '@/lib/budget/budget-equation';
import { BudgetScopeSelection, ProportionalStackBar } from './BudgetScopeNavigator';
import { InlineEditCell } from './InlineEditCell';
import {
  ArrowUp,
  ArrowDown,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck,
  FilePlus2,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

export type LedgerMethodFilter =
  | 'all'
  | 'general'
  | 'daily_expense'
  | 'issuance'
  | 'planned'
  | 'bid_saving';

export interface BudgetAccountingPanelProps {
  model: BudgetEquationModel;
  selection: BudgetScopeSelection;
  onSelect: (next: BudgetScopeSelection) => void;
  selectedMonthNumber: number | null;
  filterMonth: string;
  hasActiveFilters: boolean;
  onOpenLedger: () => void;
  onOpenDailyStat: () => void;
  onAddCategory: (template?: Partial<BudgetCategory>) => void;
  onEditCategory: (cat: BudgetCategory) => void;
  onDeleteCategory: (id: string) => void;
  onBatchEdit: (title: string, cats: BudgetCategory[]) => void;
  onSwapCategory?: (catId: string, dir: -1 | 1) => void;
  updateCategory?: (id: string, updates: Partial<BudgetCategory>) => void;
  onAddEntryForCategory: (cat: BudgetCategory) => void;
  onEditEntry: (entry: BudgetEntry) => void;
  onDeleteEntry: (id: string) => void;
  updateEntry?: (id: string, updates: Partial<BudgetEntry>) => void;
  onAddSimForCategory?: (cat: BudgetCategory) => void;
  onEditSimEntry?: (entry: SimulationEntry) => void;
  onDeleteSimEntry?: (id: string) => void;
  onSettleSimEntry?: (simId: string) => void;
}

function formatN(n: number): string {
  return Math.round(n).toLocaleString('ko-KR');
}

function matchesMonth(dateStr: string | undefined, monthNum: number | null): boolean {
  if (monthNum === null) return true;
  if (!dateStr) return false;
  const parts = dateStr.split('-');
  if (parts.length < 2) return false;
  return parseInt(parts[1], 10) === monthNum;
}

function renderMethodBadge(entry: BudgetEntry) {
  if (entry.actionType === 'bid_saving') {
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#efedf7] text-[#534982] border border-[#d2cbe8] whitespace-nowrap">
        <Lock size={10} /> 낙찰차액
      </span>
    );
  }
  if (entry.actionType === 'daily_expense') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#e6f5f4] text-[#0a7672] border border-[#a7dfd9] whitespace-nowrap">
        일상경비지급
      </span>
    );
  }
  if (entry.actionType === 'issuance') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#f8f2e6] text-[#9a5a12] border border-[#e6d1ae] whitespace-nowrap">
        일상경비 교부
      </span>
    );
  }
  if (entry.isPlanned && !entry.isSettled) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#e6eff9] text-[#0a3b78] border border-[#b3cae6] whitespace-nowrap">
        품의 예정
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#e6eff9] text-[#0a3b78] border border-[#b3cae6] whitespace-nowrap">
      일반지출
    </span>
  );
}

const BudgetAccountingPanelComponent: React.FC<BudgetAccountingPanelProps> = ({
  model,
  selection,
  onSelect,
  selectedMonthNumber,
  filterMonth,
  hasActiveFilters,
  onOpenLedger,
  onOpenDailyStat,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onBatchEdit,
  onSwapCategory,
  updateCategory,
  onAddEntryForCategory,
  onEditEntry,
  onDeleteEntry,
  updateEntry,
  onAddSimForCategory,
  onEditSimEntry,
  onDeleteSimEntry,
  onSettleSimEntry,
}) => {
  const [detailTab, setDetailTab] = useState<'ledger' | 'basis'>('ledger');
  const [methodFilter, setMethodFilter] = useState<LedgerMethodFilter>('all');
  const [executorFilter, setExecutorFilter] = useState<string>('ALL');
  const [showIssuanceDrawer, setShowIssuanceDrawer] = useState<boolean>(false);
  const [activeCellId, setActiveCellId] = useState<string | null>(null);

  // Resolve effective scope (gracefully fall back to ALL if filter hides selected item)
  const resolved = useMemo<{
    level: 'ALL' | 'PROJECT' | 'CATEGORY';
    metrics: EquationMetrics;
    projectGroup: ProjectEquationGroup | null;
    categoryItem: CategoryEquationMetrics | null;
    scopeCategories: CategoryEquationMetrics[];
  }>(() => {
    if (selection.level === 'CATEGORY') {
      const catItem = model.categoryMap.get(selection.categoryId) || null;
      if (catItem) {
        const projGroup = model.projectMap.get(catItem.detailedProject) || null;
        return {
          level: 'CATEGORY',
          metrics: catItem,
          projectGroup: projGroup,
          categoryItem: catItem,
          scopeCategories: [catItem],
        };
      }
    }
    if (selection.level === 'PROJECT') {
      const projGroup = model.projectMap.get(selection.detailedProject) || null;
      if (projGroup) {
        return {
          level: 'PROJECT',
          metrics: projGroup.metrics,
          projectGroup: projGroup,
          categoryItem: null,
          scopeCategories: projGroup.categories,
        };
      }
    }
    return {
      level: 'ALL',
      metrics: model.all,
      projectGroup: null,
      categoryItem: null,
      scopeCategories: model.categoryList,
    };
  }, [model, selection]);

  const effectiveTab: 'ledger' | 'basis' =
    resolved.level === 'CATEGORY' ? detailTab : 'ledger';

  const catLookup = useMemo(() => {
    const map = new Map<string, BudgetCategory>();
    for (let i = 0; i < model.categoryList.length; i++) {
      map.set(model.categoryList[i].categoryId, model.categoryList[i].category);
    }
    return map;
  }, [model.categoryList]);

  // Collect ledger entries + simulation entries for the active scope, separating issuance from actual expenditures
  const {
    spendingEntries,
    issuanceEntries,
    issuanceTotalAmount,
    scopeSims,
    hasBidSavingRows,
    generalCount,
    dailyCount,
    plannedCount,
  } = useMemo(() => {
    const spending: BudgetEntry[] = [];
    const issuance: BudgetEntry[] = [];
    const rawSims: SimulationEntry[] = [];
    let issuanceSum = 0;
    let hasBid = false;
    let genCnt = 0;
    let dailyCnt = 0;
    let legacyPlanCnt = 0;

    for (let i = 0; i < resolved.scopeCategories.length; i++) {
      const cId = resolved.scopeCategories[i].categoryId;
      const list = model.entriesByCatId.get(cId) || [];
      for (let j = 0; j < list.length; j++) {
        const e = list[j];
        if (!matchesMonth(e.date, selectedMonthNumber)) continue;
        if (e.actionType === 'issuance') {
          issuance.push(e);
          issuanceSum += e.amount || 0;
        } else {
          spending.push(e);
          if (e.actionType === 'daily_expense') {
            dailyCnt += 1;
          } else if (e.actionType === 'bid_saving') {
            hasBid = true;
          } else {
            genCnt += 1;
            if ((e.bidSavingAmount || 0) > 0) hasBid = true;
          }
          if (e.isPlanned && !e.isSettled) legacyPlanCnt += 1;
        }
      }
      const sList = model.simEntriesByCatId.get(cId) || [];
      for (let j = 0; j < sList.length; j++) {
        const s = sList[j];
        if (selectedMonthNumber !== null) {
          const refDate = s.settledDate || (s.createdAt ? s.createdAt.slice(0, 10) : '');
          if (!matchesMonth(refDate, selectedMonthNumber)) continue;
        }
        rawSims.push(s);
        if (s.actionType === 'bid_saving') hasBid = true;
      }
    }

    spending.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
    issuance.sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
    rawSims.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

    const simPlannedCnt = rawSims.filter((s) => s.actionType !== 'bid_saving').length;

    return {
      spendingEntries: spending,
      issuanceEntries: issuance,
      issuanceTotalAmount: issuanceSum,
      scopeSims: rawSims,
      hasBidSavingRows: hasBid,
      generalCount: genCnt,
      dailyCount: dailyCnt,
      plannedCount: legacyPlanCnt + simPlannedCnt,
    };
  }, [resolved.scopeCategories, model.entriesByCatId, model.simEntriesByCatId, selectedMonthNumber]);

  // Per-executor summary across spending entries in the current scope
  const executorSummaries = useMemo(() => {
    const map = new Map<string, { name: string; count: number; amount: number }>();
    for (let i = 0; i < spendingEntries.length; i++) {
      const e = spendingEntries[i];
      const name = (e.executor || '').trim();
      if (!name) continue;
      let cur = map.get(name);
      if (!cur) {
        cur = { name, count: 0, amount: 0 };
        map.set(name, cur);
      }
      cur.count += 1;
      cur.amount += e.amount || 0;
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [spendingEntries]);

  const effectiveExecutorFilter = useMemo(() => {
    if (executorFilter === 'ALL') return 'ALL';
    return executorSummaries.some((s) => s.name === executorFilter) ? executorFilter : 'ALL';
  }, [executorFilter, executorSummaries]);

  const filteredEntries = useMemo(() => {
    let base: BudgetEntry[];
    if (methodFilter === 'issuance') {
      base = issuanceEntries;
    } else if (methodFilter === 'planned') {
      base = spendingEntries.filter((e) => e.isPlanned && !e.isSettled);
    } else if (methodFilter === 'all') {
      base = spendingEntries;
    } else if (methodFilter === 'general') {
      base = spendingEntries.filter(
        (e) =>
          !e.actionType ||
          e.actionType === 'general' ||
          e.actionType === 'correction' ||
          e.actionType === 'transfer'
      );
    } else if (methodFilter === 'daily_expense') {
      base = spendingEntries.filter((e) => e.actionType === 'daily_expense');
    } else if (methodFilter === 'bid_saving') {
      base = spendingEntries.filter(
        (e) => e.actionType === 'bid_saving' || (e.bidSavingAmount || 0) > 0
      );
    } else {
      base = spendingEntries;
    }

    if (effectiveExecutorFilter !== 'ALL') {
      return base.filter((e) => (e.executor || '').trim() === effectiveExecutorFilter);
    }
    return base;
  }, [spendingEntries, issuanceEntries, methodFilter, effectiveExecutorFilter]);

  const filteredSims = useMemo(() => {
    if (methodFilter === 'all') return scopeSims;
    if (methodFilter === 'planned') return scopeSims.filter((s) => s.actionType !== 'bid_saving');
    if (methodFilter === 'general') {
      return scopeSims.filter((s) => !s.actionType || s.actionType === 'general');
    }
    if (methodFilter === 'daily_expense') {
      return scopeSims.filter((s) => s.actionType === 'daily_expense');
    }
    if (methodFilter === 'bid_saving') {
      return scopeSims.filter((s) => s.actionType === 'bid_saving');
    }
    return [];
  }, [scopeSims, methodFilter]);

  // Show full ledger entries by default (no 25-row truncation cap)
  const visibleEntries = filteredEntries;

  const activeCatId = resolved.categoryItem?.categoryId ?? null;
  const activeCatSubItemsLen = resolved.categoryItem?.category.subItems?.length ?? 0;

  const { cellIdList, cellIdIndexMap } = useMemo(() => {
    const list: string[] = [];
    if (activeCatId) {
      list.push(`${activeCatId}:statItem`);
      list.push(`${activeCatId}:totalBudget`);
      if (effectiveTab === 'basis') {
        for (let idx = 0; idx < activeCatSubItemsLen; idx++) {
          list.push(`${activeCatId}:sub:${idx}:name`);
          list.push(`${activeCatId}:sub:${idx}:amount`);
        }
      }
    }
    if (effectiveTab === 'ledger') {
      for (let i = 0; i < visibleEntries.length; i++) {
        const id = visibleEntries[i].id;
        list.push(`${id}:date`);
        list.push(`${id}:docRegNum`);
        list.push(`${id}:executor`);
        list.push(`${id}:purpose`);
        list.push(`${id}:amount`);
      }
      if (methodFilter === 'all' && showIssuanceDrawer) {
        for (let i = 0; i < issuanceEntries.length; i++) {
          const id = issuanceEntries[i].id;
          list.push(`${id}:date`);
          list.push(`${id}:docRegNum`);
          list.push(`${id}:executor`);
          list.push(`${id}:purpose`);
          list.push(`${id}:amount`);
        }
      }
    }
    const map = new Map<string, number>();
    for (let i = 0; i < list.length; i++) {
      map.set(list[i], i);
    }
    return { cellIdList: list, cellIdIndexMap: map };
  }, [
    activeCatId,
    activeCatSubItemsLen,
    effectiveTab,
    visibleEntries,
    methodFilter,
    showIssuanceDrawer,
    issuanceEntries,
  ]);

  const handleCellNavigate = useCallback(
    (currentCellId: string, direction: 'next' | 'prev') => {
      const idx = cellIdIndexMap.get(currentCellId) ?? -1;
      if (idx === -1 || cellIdList.length === 0) return;
      let target = direction === 'next' ? idx + 1 : idx - 1;
      if (target >= cellIdList.length) target = 0;
      if (target < 0) target = cellIdList.length - 1;
      setActiveCellId(cellIdList[target]);
    },
    [cellIdList, cellIdIndexMap]
  );

  const handleSubItemUpdate = useCallback(
    (cat: BudgetCategory, subIdx: number, field: 'name' | 'amount', newValue: string | number) => {
      if (!updateCategory || !cat.subItems) return;
      const nextSubs = cat.subItems.map((sub, idx) => {
        if (idx !== subIdx) return sub;
        if (field === 'amount') {
          const cleaned = String(newValue).replace(/,/g, '').replace(/원/g, '').trim();
          const numAmt = Number(cleaned);
          return { ...sub, amount: Number.isNaN(numAmt) ? 0 : numAmt };
        }
        return { ...sub, name: String(newValue) };
      });
      updateCategory(cat.id, { subItems: nextSubs });
    },
    [updateCategory]
  );

  const metrics = resolved.metrics;
  const activeCat = resolved.categoryItem?.category || null;
  const activeProjCats = resolved.projectGroup?.categories || [];
  const activeCatIndex = activeCat
    ? activeProjCats.findIndex((c) => c.categoryId === activeCat.id)
    : -1;
  const isFirstCat = activeCatIndex <= 0;
  const isLastCat = activeCatIndex < 0 || activeCatIndex >= activeProjCats.length - 1;

  const totalLedgerCount = spendingEntries.length + scopeSims.length;
  const basisCount = activeCat
    ? (activeCat.subItems?.length || 0) + (activeCat.fundingSplits?.length || 0)
    : 0;

  return (
    <section
      aria-label="예산 회계 원장 상세"
      data-testid="budget-accounting-panel"
      className="bg-white border border-[#dfe3e8] border-t-2 border-t-[#0d4e9c] rounded-[2px] p-4 sm:p-5 min-w-0"
    >
      {/* Scope Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 pb-3.5 border-b border-[#dfe3e8]">
        <div className="min-w-0">
          {/* Breadcrumb / Parent label */}
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#0d4e9c] flex-wrap">
            {resolved.level === 'ALL' && (
              <span>{hasActiveFilters ? '필터 적용 범위' : '2026 전체 예산'}</span>
            )}
            {resolved.level === 'PROJECT' && resolved.projectGroup && (
              <>
                <button
                  type="button"
                  onClick={() => onSelect({ level: 'ALL' })}
                  className="text-[#536275] hover:text-[#0d4e9c] cursor-pointer"
                >
                  전체 예산
                </button>
                <span className="text-[#748396]">/</span>
                <span>{resolved.projectGroup.policyProject}</span>
              </>
            )}
            {resolved.level === 'CATEGORY' && activeCat && (
              <>
                <button
                  type="button"
                  onClick={() => onSelect({ level: 'ALL' })}
                  className="text-[#536275] hover:text-[#0d4e9c] cursor-pointer"
                >
                  전체 예산
                </button>
                <span className="text-[#748396]">/</span>
                <button
                  type="button"
                  onClick={() =>
                    onSelect({
                      level: 'PROJECT',
                      detailedProject: resolved.categoryItem!.detailedProject,
                    })
                  }
                  className="hover:underline cursor-pointer"
                >
                  {resolved.categoryItem!.detailedProject}
                </button>
              </>
            )}
          </div>

          {/* Primary Scope Title */}
          <div className="mt-1 flex items-center gap-2 flex-wrap">
            {resolved.level === 'CATEGORY' && activeCat ? (
              <>
                {activeCat.formationItem && (
                  <span className="text-xs font-mono font-bold text-[#748396]">
                    [{activeCat.formationItem}]
                  </span>
                )}
                <InlineEditCell
                  cellId={`${activeCat.id}:statItem`}
                  value={activeCat.statItem || activeCat.name}
                  type="text"
                  isEditing={activeCellId === `${activeCat.id}:statItem`}
                  onStartEdit={() => setActiveCellId(`${activeCat.id}:statItem`)}
                  onCancelEdit={() => setActiveCellId(null)}
                  onSave={(newVal) =>
                    updateCategory && updateCategory(activeCat.id, { statItem: String(newVal) })
                  }
                  onNavigate={(dir) => handleCellNavigate(`${activeCat.id}:statItem`, dir)}
                  className="text-[18px] font-extrabold text-[#253242] tracking-tight"
                />
                {activeCat.managementProject && (
                  <span className="text-xs font-bold text-[#536275]">
                    ({activeCat.managementProject})
                  </span>
                )}
                {activeCat.budgetType && activeCat.budgetType !== '본예산' && (
                  <span className="px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#efedf7] text-[#534982] border border-[#d2cbe8]">
                    {activeCat.budgetType}
                  </span>
                )}
                {activeCat.fundingSource && (
                  <span className="px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#f2f4f7] text-[#536275] border border-[#dfe3e8]">
                    {activeCat.fundingSource.replace(/구비\(자체\)/g, '구비')}
                  </span>
                )}
              </>
            ) : (
              <>
                <h3 className="text-[18px] font-extrabold text-[#253242] tracking-tight">
                  {resolved.level === 'PROJECT' && resolved.projectGroup
                    ? resolved.projectGroup.detailedProject
                    : hasActiveFilters
                      ? '필터 합계'
                      : '전체 예산'}
                </h3>
                <span className="text-xs font-mono font-bold text-[#536275]">
                  {resolved.scopeCategories.length}개 통계목
                </span>
              </>
            )}

            {selectedMonthNumber !== null && (
              <span className="px-2 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#e6eff9] text-[#0a3b78] border border-[#b3cae6]">
                {filterMonth} 명세 · 연간 등식
              </span>
            )}
          </div>
        </div>

        {/* Contextual Action Buttons */}
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {resolved.level === 'CATEGORY' && activeCat ? (
            <>
              <button
                type="button"
                data-testid={`cat-quick-add-entry-${activeCat.id}`}
                onClick={() => onAddEntryForCategory(activeCat)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#253242] hover:bg-[#182334] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <FilePlus2 size={13} /> 품의+
              </button>
              {onAddSimForCategory && (
                <button
                  type="button"
                  data-testid={`cat-quick-add-sim-${activeCat.id}`}
                  onClick={() => onAddSimForCategory(activeCat)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-[#e6eff9] hover:bg-[#d5e5f7] text-[#0a3b78] border border-[#b3cae6] text-xs font-bold cursor-pointer transition-colors"
                >
                  <Plus size={13} /> 예정+
                </button>
              )}
              <div className="flex items-center gap-0.5 pl-1 ml-0.5 border-l border-[#dfe3e8]">
                {onSwapCategory && !isFirstCat && (
                  <button
                    type="button"
                    onClick={() => onSwapCategory(activeCat.id, -1)}
                    className="p-1.5 rounded-[2px] hover:bg-[#f2f4f7] text-[#536275] cursor-pointer"
                    title="위로 이동"
                  >
                    <ArrowUp size={13} />
                  </button>
                )}
                {onSwapCategory && !isLastCat && (
                  <button
                    type="button"
                    onClick={() => onSwapCategory(activeCat.id, 1)}
                    className="p-1.5 rounded-[2px] hover:bg-[#f2f4f7] text-[#536275] cursor-pointer"
                    title="아래로 이동"
                  >
                    <ArrowDown size={13} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEditCategory(activeCat)}
                  className="p-1.5 rounded-[2px] hover:bg-[#f2f4f7] text-[#536275] cursor-pointer"
                  title="과목 수정"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`'${activeCat.statItem || activeCat.name}' 과목 삭제 진행`)) {
                      onDeleteCategory(activeCat.id);
                    }
                  }}
                  className="p-1.5 rounded-[2px] hover:bg-[#f9eaec] text-[#536275] hover:text-[#b2313f] cursor-pointer"
                  title="과목 삭제"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </>
          ) : (
            <>
              {resolved.level === 'PROJECT' && resolved.projectGroup && (
                <button
                  type="button"
                  onClick={() =>
                    onBatchEdit(
                      resolved.projectGroup!.detailedProject,
                      resolved.projectGroup!.categories.map((c) => c.category)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-white hover:bg-[#f2f4f7] text-[#253242] border border-[#cbd2da] text-xs font-bold cursor-pointer transition-colors"
                >
                  <Pencil size={12} /> 비율 일괄 설정
                </button>
              )}
              <button
                type="button"
                onClick={onOpenDailyStat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-white hover:bg-[#e6f5f4] text-[#0a7672] border border-[#a7dfd9] text-xs font-bold cursor-pointer transition-colors"
              >
                <Receipt size={12} /> 일상경비 통계목별
              </button>
              <button
                type="button"
                onClick={onOpenLedger}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-white hover:bg-[#e6eff9] text-[#0d4e9c] border border-[#b3cae6] text-xs font-bold cursor-pointer transition-colors"
              >
                <Search size={12} /> 전체 원장 대조
              </button>
              <button
                type="button"
                onClick={() =>
                  onAddCategory(
                    resolved.projectGroup
                      ? {
                          policyProject: resolved.projectGroup.policyProject,
                          unitProject: resolved.projectGroup.unitProject,
                          detailedProject: resolved.projectGroup.detailedProject,
                        }
                      : undefined
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] bg-white hover:bg-[#f2f4f7] text-[#253242] border border-[#cbd2da] text-xs font-bold cursor-pointer transition-colors"
              >
                <Plus size={12} /> 과목 추가
              </button>
            </>
          )}
        </div>
      </div>

      {/* Accounting Equation Strip: 편성 예산 = 일반지출 + 일상경비지급 (+ 유보) + 남은 잔액 */}
      <div data-testid="budget-equation-strip" className="mt-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:flex xl:items-stretch gap-2">
          {/* Box 1: 편성 예산 */}
          <div
            data-testid="eq-box-budget"
            className="xl:flex-1 bg-[#fafafa] border border-[#dfe3e8] rounded-[2px] px-3 py-2.5 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-[11.5px] font-bold text-[#536275]">
              <span>편성 예산</span>
              <span className="font-mono tabular-nums text-[#748396]">100%</span>
            </div>
            <div className="mt-1 text-[18px] font-extrabold text-[#253242] font-mono tabular-nums tracking-tight">
              {resolved.level === 'CATEGORY' && activeCat ? (
                <span className="inline-flex items-baseline">
                  <InlineEditCell
                    cellId={`${activeCat.id}:totalBudget`}
                    value={activeCat.totalBudget}
                    type="number"
                    isEditing={activeCellId === `${activeCat.id}:totalBudget`}
                    onStartEdit={() => setActiveCellId(`${activeCat.id}:totalBudget`)}
                    onCancelEdit={() => setActiveCellId(null)}
                    onSave={(newVal) => {
                      const cleanNum = Number(String(newVal).replace(/,/g, '').trim());
                      if (updateCategory) {
                        updateCategory(activeCat.id, {
                          totalBudget: Number.isNaN(cleanNum) ? 0 : cleanNum,
                        });
                      }
                    }}
                    onNavigate={(dir) => handleCellNavigate(`${activeCat.id}:totalBudget`, dir)}
                    displayFormatter={(v) => formatN(Number(v))}
                    className="font-extrabold text-[#253242] font-mono tabular-nums"
                    inputClassName="w-32 text-right"
                  />
                  <span className="text-xs font-bold text-[#748396] ml-0.5">원</span>
                </span>
              ) : (
                <>
                  {formatN(metrics.budget)}
                  <span className="text-xs font-bold text-[#748396] ml-0.5">원</span>
                </>
              )}
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#536275]">
              집행 {metrics.executionRate.toFixed(1)}% · 미집행 {metrics.remainingPct.toFixed(1)}%
            </div>
          </div>

          <div className="hidden xl:flex items-center justify-center text-base font-extrabold text-[#748396] px-0.5">
            =
          </div>

          {/* Box 2: 일반지출 */}
          <div
            data-testid="eq-box-general"
            className="xl:flex-1 bg-[#fafafa] border border-[#dfe3e8] border-t-2 border-t-[#0d4e9c] rounded-[2px] px-3 py-2.5 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-[11.5px] font-bold">
              <span className="text-[#0a3b78]">일반지출</span>
              <span className="font-mono tabular-nums text-[#0d4e9c]">
                {metrics.generalPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1 text-[18px] font-extrabold text-[#0a3b78] font-mono tabular-nums tracking-tight">
              {formatN(metrics.displayGeneralSpent)}
              <span className="text-xs font-bold text-[#748396] ml-0.5">원</span>
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#536275] flex flex-wrap gap-x-2">
              <span>확정 {formatN(metrics.actualGeneralSpent)}원</span>
              {metrics.appliedPlannedGeneral > 0 && (
                <span className="font-bold text-[#0d4e9c]">
                  예정 +{formatN(metrics.appliedPlannedGeneral)}원
                </span>
              )}
              {metrics.legacyPlannedGeneral > 0 && (
                <span className="font-bold text-[#9a5a12]">
                  품의 {formatN(metrics.legacyPlannedGeneral)}원
                </span>
              )}
            </div>
          </div>

          <div className="hidden xl:flex items-center justify-center text-base font-extrabold text-[#748396] px-0.5">
            +
          </div>

          {/* Box 3: 일상경비지급 */}
          <div
            data-testid="eq-box-daily"
            className="xl:flex-1 bg-[#fafafa] border border-[#dfe3e8] border-t-2 border-t-[#04b4ae] rounded-[2px] px-3 py-2.5 flex flex-col justify-between"
          >
            <div className="flex items-center justify-between text-[11.5px] font-bold">
              <span className="text-[#0a7672]">일상경비지급</span>
              <span className="font-mono tabular-nums text-[#0a7672]">
                {metrics.dailyPct.toFixed(1)}%
              </span>
            </div>
            <div className="mt-1 text-[18px] font-extrabold text-[#0a7672] font-mono tabular-nums tracking-tight">
              {formatN(metrics.displayDailySpent)}
              <span className="text-xs font-bold text-[#748396] ml-0.5">원</span>
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#536275] flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>교부 {formatN(metrics.dailyIssued)}원</span>
              {metrics.appliedPlannedDaily > 0 && (
                <span className="font-bold text-[#0d4e9c]">
                  확정 {formatN(metrics.actualDailySpent)} · 예정 +{formatN(metrics.appliedPlannedDaily)}원
                </span>
              )}
              {metrics.additionalIssuance > 0 && (
                <span className="px-1.5 py-0.2 rounded-[2px] bg-[#f9eaec] text-[#b2313f] border border-rose-200 font-bold">
                  추가교부 +{formatN(metrics.additionalIssuance)}원
                </span>
              )}
            </div>
          </div>

          {/* Conditional Box: 유보 (only when reserveTotal > 0 so visible '=' balances to exact 0원) */}
          {metrics.reserveTotal > 0 && (
            <>
              <div className="hidden xl:flex items-center justify-center text-base font-extrabold text-[#748396] px-0.5">
                +
              </div>
              <div
                data-testid="eq-box-reserve"
                className="xl:w-[152px] xl:shrink-0 bg-[#efedf7]/70 border border-[#d2cbe8] border-t-2 border-t-[#534982] rounded-[2px] px-3 py-2.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between text-[11.5px] font-bold text-[#534982]">
                  <span className="inline-flex items-center gap-1">
                    <Lock size={11} /> 유보
                  </span>
                  <span className="font-mono tabular-nums">{metrics.reservePct.toFixed(1)}%</span>
                </div>
                <div className="mt-1 text-[17px] font-extrabold text-[#534982] font-mono tabular-nums tracking-tight">
                  {formatN(metrics.reserveTotal)}
                  <span className="text-xs font-bold text-[#748396] ml-0.5">원</span>
                </div>
                <div className="mt-1 text-[11px] font-mono tabular-nums text-[#536275]">
                  {metrics.lockedAmount > 0 && metrics.actualBidSaving + metrics.plannedBidSaving > 0
                    ? `낙찰 ${formatN(metrics.reserveTotal - metrics.lockedAmount)} · 잠금 ${formatN(metrics.lockedAmount)}`
                    : metrics.lockedAmount > 0
                      ? '집행 잠금'
                      : '낙찰차액'}
                </div>
              </div>
            </>
          )}

          <div className="hidden xl:flex items-center justify-center text-base font-extrabold text-[#748396] px-0.5">
            +
          </div>

          {/* Box 4: 남은 잔액 */}
          <div
            data-testid="eq-box-remaining"
            className={`xl:flex-[1.1] border rounded-[2px] px-3 py-2.5 flex flex-col justify-between ${
              metrics.totalRemaining < 0 || metrics.isDeficit
                ? 'bg-[#f9eaec] border-rose-200 border-t-2 border-t-[#b2313f]'
                : 'bg-[#e8f4ef]/75 border-[#b7dccd] border-t-2 border-t-[#1b6950]'
            }`}
          >
            <div className="flex items-center justify-between text-[11.5px] font-bold">
              <span
                className={
                  metrics.totalRemaining < 0 || metrics.isDeficit
                    ? 'text-[#b2313f]'
                    : 'text-[#1b6950]'
                }
              >
                남은 잔액
              </span>
              <span
                className={`font-mono tabular-nums ${
                  metrics.totalRemaining < 0 || metrics.isDeficit
                    ? 'text-[#b2313f]'
                    : 'text-[#1b6950]'
                }`}
              >
                미집행 {metrics.remainingPct.toFixed(1)}%
              </span>
            </div>
            <div
              className={`mt-1 text-[18px] font-extrabold font-mono tabular-nums tracking-tight ${
                metrics.totalRemaining < 0 || metrics.isDeficit
                  ? 'text-[#b2313f]'
                  : 'text-[#1b6950]'
              }`}
            >
              {formatN(metrics.totalRemaining)}
              <span className="text-xs font-bold text-[#748396] ml-0.5">원</span>
            </div>
            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#536275] flex flex-wrap gap-x-2">
              <span className={metrics.generalRemaining < 0 ? 'font-bold text-[#b2313f]' : ''}>
                일반 {formatN(metrics.generalRemaining)}원
              </span>
              <span>·</span>
              <span className={metrics.dailyRemaining < 0 ? 'font-bold text-[#b2313f]' : ''}>
                일상 {formatN(metrics.dailyRemaining)}원
              </span>
            </div>
          </div>
        </div>

        {/* Single Proportional Stacked Bar & Legend */}
        <div className="mt-3">
          <ProportionalStackBar metrics={metrics} size="lg" />
          <div className="mt-1.5 flex items-center justify-between flex-wrap gap-2 text-[11.5px] text-[#536275]">
            <div className="flex items-center gap-3 flex-wrap font-bold">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0d4e9c]" />
                일반지출
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#04b4ae]" />
                일상경비지급
              </span>
              {metrics.appliedPlannedTotal > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-[2px]"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(-45deg, #2a68b3, #2a68b3 2px, #a8c7ec 2px, #a8c7ec 4px)',
                    }}
                  />
                  지출 예정 ({formatN(metrics.appliedPlannedTotal)}원)
                </span>
              )}
              {metrics.reserveTotal > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#534982]" />
                  유보
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#e9edf2] border border-[#cbd2da]" />
                남은 잔액
              </span>
            </div>
            <span className="font-mono tabular-nums font-bold text-[#253242]">
              실집행 {formatN(metrics.actualGeneralSpent + metrics.actualDailySpent)}원
              {metrics.appliedPlannedTotal > 0
                ? ` · 예정포함 ${formatN(metrics.displayTotalSpent)}원`
                : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Sub-Scope Comparison Block (ALL -> Projects, PROJECT -> Categories) */}
      {resolved.level !== 'CATEGORY' &&
        (resolved.level === 'ALL' ? model.projectList.length > 0 : activeProjCats.length > 0) && (
          <div className="mt-4 border border-[#dfe3e8] rounded-[2px] overflow-hidden">
            <div className="px-3 py-2 bg-[#f3f5f8] border-b border-[#dfe3e8] flex items-center justify-between text-xs font-extrabold text-[#536275]">
              <span>{resolved.level === 'ALL' ? '세부사업 비교' : '소속 통계목 비교'}</span>
              <span className="text-[11px] font-bold text-[#748396]">항목 클릭 → 상세 전환</span>
            </div>

            <div className="divide-y divide-slate-100">
              {resolved.level === 'ALL'
                ? model.projectList.map((group) => (
                    <button
                      key={group.detailedProject}
                      type="button"
                      onClick={() =>
                        onSelect({ level: 'PROJECT', detailedProject: group.detailedProject })
                      }
                      className="w-full text-left px-3 py-2.5 hover:bg-[#f5f7fa] transition-colors cursor-pointer grid grid-cols-1 md:grid-cols-[200px_1fr_165px] gap-2.5 items-center"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-extrabold text-[#253242] truncate flex items-center gap-1.5">
                          <span className="truncate">{group.detailedProject}</span>
                          {group.metrics.isDeficit && (
                            <ShieldAlert size={13} className="text-[#b2313f] shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-[#748396] font-mono tabular-nums">
                          예산 {formatN(group.metrics.budget)}원 · {group.categories.length}개 목
                        </div>
                      </div>

                      <div className="min-w-0">
                        <ProportionalStackBar metrics={group.metrics} size="sm" />
                        <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#536275]">
                          <span>일반지출 {formatN(group.metrics.displayGeneralSpent)}원</span>
                          <span>일상경비지급 {formatN(group.metrics.displayDailySpent)}원</span>
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <div className="text-[13px] font-extrabold text-[#253242]">
                          {group.metrics.executionRate.toFixed(1)}%
                        </div>
                        <div
                          className={`text-[11.5px] font-bold ${
                            group.metrics.totalRemaining < 0
                              ? 'text-[#b2313f]'
                              : group.metrics.totalRemaining > 0
                                ? 'text-[#1b6950]'
                                : 'text-[#748396]'
                          }`}
                        >
                          잔액 {formatN(group.metrics.totalRemaining)}원
                        </div>
                      </div>
                    </button>
                  ))
                : activeProjCats.map((catItem) => (
                    <button
                      key={catItem.categoryId}
                      type="button"
                      onClick={() =>
                        onSelect({ level: 'CATEGORY', categoryId: catItem.categoryId })
                      }
                      className="w-full text-left px-3 py-2.5 hover:bg-[#f5f7fa] transition-colors cursor-pointer grid grid-cols-1 md:grid-cols-[200px_1fr_165px] gap-2.5 items-center"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-extrabold text-[#253242] truncate flex items-center gap-1.5">
                          <span className="truncate">{catItem.statItem}</span>
                          {catItem.isDeficit && (
                            <ShieldAlert size={13} className="text-[#b2313f] shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-[#748396] font-mono tabular-nums">
                          예산 {formatN(catItem.budget)}원
                        </div>
                      </div>

                      <div className="min-w-0">
                        <ProportionalStackBar metrics={catItem} size="sm" />
                        <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#536275]">
                          <span>일반지출 {formatN(catItem.displayGeneralSpent)}원</span>
                          <span>일상경비지급 {formatN(catItem.displayDailySpent)}원</span>
                        </div>
                      </div>

                      <div className="text-right font-mono tabular-nums">
                        <div className="text-[13px] font-extrabold text-[#253242]">
                          {catItem.executionRate.toFixed(1)}%
                        </div>
                        <div
                          className={`text-[11.5px] font-bold ${
                            catItem.totalRemaining < 0
                              ? 'text-[#b2313f]'
                              : catItem.totalRemaining > 0
                                ? 'text-[#1b6950]'
                                : 'text-[#748396]'
                          }`}
                        >
                          잔액 {formatN(catItem.totalRemaining)}원
                        </div>
                      </div>
                    </button>
                  ))}
            </div>
          </div>
        )}

      {/* Bottom 2-Tab Bar: 지출 명세 vs 산출기초 · 재원 */}
      <div className="mt-5 pt-3 border-t border-[#dfe3e8] flex items-center justify-between flex-wrap gap-2">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDetailTab('ledger')}
            className={`px-3 py-1.5 rounded-[2px] text-xs font-bold border cursor-pointer transition-colors ${
              effectiveTab === 'ledger'
                ? 'bg-[#253242] text-white border-[#253242]'
                : 'bg-white hover:bg-[#f2f4f7] text-[#536275] border-[#cbd2da]'
            }`}
          >
            지출 명세 <span className="font-mono tabular-nums ml-1 opacity-80">{totalLedgerCount}</span>
          </button>

          {resolved.level === 'CATEGORY' && (
            <button
              type="button"
              onClick={() => setDetailTab('basis')}
              className={`px-3 py-1.5 rounded-[2px] text-xs font-bold border cursor-pointer transition-colors ${
                effectiveTab === 'basis'
                  ? 'bg-[#253242] text-white border-[#253242]'
                  : 'bg-white hover:bg-[#f2f4f7] text-[#536275] border-[#cbd2da]'
              }`}
            >
              산출기초 · 재원 <span className="font-mono tabular-nums ml-1 opacity-80">{basisCount}</span>
            </button>
          )}
        </div>

        {/* Method Filter Chips (Ledger Tab — Actual Spending vs Separate Issuance Pool) */}
        {effectiveTab === 'ledger' && (
          <div className="flex items-center gap-1 flex-wrap" role="group" aria-label="지출방식 필터">
            {(
              [
                { id: 'all', label: '전체 지출', count: totalLedgerCount },
                { id: 'general', label: '일반지출', count: generalCount },
                { id: 'daily_expense', label: '일상경비지급', count: dailyCount },
                { id: 'planned', label: '지출 예정', count: plannedCount },
                ...(hasBidSavingRows ? [{ id: 'bid_saving' as const, label: '낙찰차액', count: null }] : []),
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                data-testid={`ledger-filter-${chip.id}`}
                aria-pressed={methodFilter === chip.id}
                onClick={() => setMethodFilter(chip.id)}
                className={`px-2 py-1 rounded-[2px] text-[11.5px] font-bold border cursor-pointer transition-colors ${
                  methodFilter === chip.id
                    ? 'bg-[#e6eff9] text-[#0a3b78] border-[#b3cae6]'
                    : 'bg-white hover:bg-[#f2f4f7] text-[#536275] border-[#cbd2da]'
                }`}
              >
                {chip.label}
                {chip.count !== null && (
                  <span className="font-mono tabular-nums ml-1 opacity-75">{chip.count}</span>
                )}
              </button>
            ))}

            {issuanceEntries.length > 0 && (
              <>
                <span className="h-4 w-px bg-[#cbd2da] mx-0.5 hidden sm:inline-block" aria-hidden="true" />
                <button
                  type="button"
                  data-testid="ledger-filter-issuance"
                  aria-pressed={methodFilter === 'issuance'}
                  onClick={() => setMethodFilter('issuance')}
                  className={`px-2 py-1 rounded-[2px] text-[11.5px] font-bold border cursor-pointer transition-colors ${
                    methodFilter === 'issuance'
                      ? 'bg-[#f8f2e6] text-[#9a5a12] border-[#d9b880]'
                      : 'bg-[#fdfaf3] hover:bg-[#f8f2e6] text-[#9a5a12] border-[#e6d1ae]'
                  }`}
                >
                  일상경비 교부{' '}
                  <span className="font-mono tabular-nums ml-0.5 opacity-80">
                    {issuanceEntries.length}
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Tab Content 1: 지출 명세 */}
      {effectiveTab === 'ledger' && (
        <div className="mt-3 space-y-3">
          {/* Per-Executor Summary & Filter Strip (auto-surfaces when >=1 entry has executor) */}
          {executorSummaries.length > 0 && (
            <div
              data-testid="executor-summary-strip"
              className="flex items-center gap-1.5 flex-wrap px-2.5 py-2 bg-[#fafafa] border border-[#dfe3e8] rounded-[2px]"
            >
              <span className="text-[11px] font-extrabold text-[#536275] mr-1">집행자별</span>
              <button
                type="button"
                data-testid="executor-filter-ALL"
                aria-pressed={effectiveExecutorFilter === 'ALL'}
                onClick={() => setExecutorFilter('ALL')}
                className={`px-2 py-0.5 rounded-[2px] text-[11px] font-bold border cursor-pointer transition-colors ${
                  effectiveExecutorFilter === 'ALL'
                    ? 'bg-[#253242] text-white border-[#253242]'
                    : 'bg-white hover:bg-[#f2f4f7] text-[#536275] border-[#cbd2da]'
                }`}
              >
                전체
              </button>
              {executorSummaries.map((ex) => {
                const isSelected = effectiveExecutorFilter === ex.name;
                return (
                  <button
                    key={ex.name}
                    type="button"
                    data-testid={`executor-filter-${ex.name}`}
                    aria-pressed={isSelected}
                    onClick={() => setExecutorFilter(isSelected ? 'ALL' : ex.name)}
                    className={`px-2 py-0.5 rounded-[2px] text-[11px] font-bold border font-mono tabular-nums cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#e6eff9] text-[#0a3b78] border-[#b3cae6]'
                        : 'bg-white hover:bg-[#f2f4f7] text-[#253242] border-[#cbd2da]'
                    }`}
                  >
                    {ex.name} {ex.count}건 · {formatN(ex.amount)}원
                  </button>
                );
              })}
            </div>
          )}

          {/* Planned Simulation Entries Block (if visible under filter) */}
          {filteredSims.length > 0 && (
            <div className="border border-[#b3cae6] bg-[#e6eff9]/30 rounded-[2px] overflow-hidden">
              <div className="px-3 py-2 bg-[#e6eff9]/70 border-b border-[#b3cae6] flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-extrabold text-[#0a3b78] inline-flex items-center gap-1.5">
                  <CalendarClock size={13} />
                  지출 예정 ({filteredSims.length}건)
                </span>
                {resolved.level === 'CATEGORY' && activeCat && onAddSimForCategory && (
                  <button
                    type="button"
                    onClick={() => onAddSimForCategory(activeCat)}
                    className="px-2 py-0.5 rounded-[2px] bg-white hover:bg-[#e6eff9] border border-[#b3cae6] text-[#0a3b78] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={11} /> 예정 추가
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#dfe3e8]">
                {filteredSims.map((sim) => {
                  const isSettled = sim.status === 'SETTLED';
                  const isDaily = sim.actionType === 'daily_expense';
                  const isBidSaving = sim.actionType === 'bid_saving';
                  return (
                    <div
                      key={sim.id}
                      className={`px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white ${
                        isSettled ? 'opacity-65 bg-[#fafafa]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold border shrink-0 ${
                            isSettled
                              ? 'bg-[#e8f4ef] text-[#1b6950] border-[#b7dccd]'
                              : isDaily
                                ? 'bg-[#e6f5f4] text-[#0a7672] border-[#a7dfd9]'
                                : isBidSaving
                                  ? 'bg-[#efedf7] text-[#534982] border-[#d2cbe8]'
                                  : 'bg-[#e6eff9] text-[#0a3b78] border-[#b3cae6]'
                          }`}
                        >
                          {isSettled
                            ? '정산완료'
                            : isDaily
                              ? '일상경비지급 예정'
                              : isBidSaving
                                ? '낙찰차액 유보'
                                : '일반지출 예정'}
                        </span>
                        <span
                          className={`text-[13px] font-bold truncate ${
                            isSettled ? 'line-through text-[#748396]' : 'text-[#253242]'
                          }`}
                        >
                          {sim.name}
                        </span>
                        {resolved.level !== 'CATEGORY' && (
                          <span className="text-[11px] text-[#748396] truncate">
                            {sim.detailedProject} · {sim.statItem}
                          </span>
                        )}
                        <span className="text-[11px] font-mono tabular-nums text-[#748396] shrink-0">
                          {formatN(sim.unitPrice)} × {sim.quantity}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <span
                          className={`text-[13px] font-extrabold font-mono tabular-nums ${
                            isBidSaving ? 'text-[#534982]' : 'text-[#253242]'
                          }`}
                        >
                          {formatN(sim.amount)}원
                        </span>
                        {!isSettled && (
                          <div className="flex items-center gap-1">
                            {!isBidSaving && onSettleSimEntry && (
                              <button
                                type="button"
                                onClick={() => onSettleSimEntry(sim.id)}
                                className="px-2 py-1 rounded-[2px] bg-[#e8f4ef] hover:bg-[#d5ece3] border border-[#b7dccd] text-[#1b6950] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="실지출 전환"
                              >
                                <CheckCircle2 size={11} /> 실지출 전환
                              </button>
                            )}
                            {onEditSimEntry && (
                              <button
                                type="button"
                                onClick={() => onEditSimEntry(sim)}
                                className="p-1 rounded-[2px] hover:bg-[#f2f4f7] text-[#536275] cursor-pointer"
                                title="예정 항목 수정"
                              >
                                <Pencil size={12} />
                              </button>
                            )}
                            {onDeleteSimEntry && (
                              <button
                                type="button"
                                onClick={() => onDeleteSimEntry(sim.id)}
                                className="p-1 rounded-[2px] hover:bg-[#f9eaec] text-[#536275] hover:text-[#b2313f] cursor-pointer"
                                title="예정 항목 삭제"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Confirmed Entries Table (Full list by default; Issuance isolated from spending) */}
          {visibleEntries.length === 0 && filteredSims.length === 0 ? (
            <div className="py-8 px-4 bg-[#fafafa] border border-dashed border-[#cbd2da] rounded-[2px] text-center text-xs font-bold text-[#748396]">
              {methodFilter === 'issuance' ? '등록 일상경비 교부 없음' : '등록 지출 · 예정 내역 없음'}
            </div>
          ) : visibleEntries.length > 0 ? (
            <div
              data-testid={methodFilter === 'issuance' ? 'issuance-ledger-table' : 'spending-ledger-table'}
              className={`border rounded-[2px] overflow-x-auto ${
                methodFilter === 'issuance' ? 'border-[#e6d1ae]' : 'border-[#dfe3e8]'
              }`}
            >
              {methodFilter === 'issuance' && (
                <div className="px-3 py-2 bg-[#f8f2e6] border-b border-[#e6d1ae] flex items-center justify-between flex-wrap gap-2 text-xs">
                  <span className="font-extrabold text-[#9a5a12]">
                    일상경비 교부 이력 · {issuanceEntries.length}건 · 합계 {formatN(issuanceTotalAmount)}원
                  </span>
                  <span className="px-1.5 py-0.5 rounded-[2px] bg-white border border-[#e6d1ae] text-[#9a5a12] text-[11px] font-bold">
                    재원 교부 · 실지출 합계 제외
                  </span>
                </div>
              )}
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr
                    className={`border-b text-[11.5px] font-extrabold ${
                      methodFilter === 'issuance'
                        ? 'bg-[#fdfaf3] border-[#e6d1ae] text-[#9a5a12]'
                        : 'bg-[#f3f5f8] border-[#cbd2da] text-[#536275]'
                    }`}
                  >
                    <th className="py-2 px-2.5 whitespace-nowrap w-[104px]">
                      {methodFilter === 'issuance' ? '구분' : '지출방식'}
                    </th>
                    <th className="py-2 px-2.5 whitespace-nowrap w-[90px]">일자</th>
                    <th className="py-2 px-2.5 whitespace-nowrap hidden xl:table-cell w-px">
                      문서번호
                    </th>
                    <th className="py-2 px-2.5 whitespace-nowrap w-px">집행자</th>
                    <th className="py-2 px-2.5">
                      {methodFilter === 'issuance' ? '교부 내역' : '집행 내역'}
                    </th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap w-[132px]">금액</th>
                    <th className="py-2 px-2 text-right whitespace-nowrap w-[64px]">관리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[12.5px]">
                  {visibleEntries.map((entry) => {
                    const parentCat = catLookup.get(entry.categoryId);
                    const inlineBidSaving =
                      (!entry.actionType || entry.actionType === 'general') &&
                      (entry.bidSavingAmount || 0) > 0
                        ? entry.bidSavingAmount!
                        : 0;

                    return (
                      <tr key={entry.id} className="hover:bg-[#f5f7fa] group">
                        <td className="py-2 px-2.5 align-middle">
                          <button
                            type="button"
                            onClick={() => onEditEntry(entry)}
                            className="cursor-pointer hover:opacity-80"
                            title="상세 수정"
                          >
                            {renderMethodBadge(entry)}
                          </button>
                        </td>

                        <td className="py-2 px-2.5 align-middle font-mono tabular-nums text-[12px] text-[#536275]">
                          <InlineEditCell
                            cellId={`${entry.id}:date`}
                            value={entry.date}
                            type="date"
                            isEditing={activeCellId === `${entry.id}:date`}
                            onStartEdit={() => setActiveCellId(`${entry.id}:date`)}
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(val) =>
                              updateEntry && updateEntry(entry.id, { date: String(val) })
                            }
                            onNavigate={(dir) => handleCellNavigate(`${entry.id}:date`, dir)}
                            displayFormatter={(v) => String(v).replace(/-/g, '.')}
                            className="whitespace-nowrap"
                          />
                        </td>

                        <td className="py-2 px-2.5 align-middle hidden xl:table-cell font-mono text-[11.5px] text-[#536275] whitespace-nowrap">
                          <InlineEditCell
                            cellId={`${entry.id}:docRegNum`}
                            value={entry.docRegNum || ''}
                            type="text"
                            placeholder="문서번호"
                            isEditing={activeCellId === `${entry.id}:docRegNum`}
                            onStartEdit={() => setActiveCellId(`${entry.id}:docRegNum`)}
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(val) =>
                              updateEntry && updateEntry(entry.id, { docRegNum: String(val) })
                            }
                            onNavigate={(dir) => handleCellNavigate(`${entry.id}:docRegNum`, dir)}
                            className="inline-block whitespace-nowrap"
                            inputClassName="w-36"
                            displayFormatter={(v) =>
                              v ? (
                                <span className="inline-block whitespace-nowrap px-1.5 py-0.5 bg-[#f2f4f7] rounded-[2px] text-[#536275]">
                                  {String(v)}
                                </span>
                              ) : (
                                <span className="text-[#cbd2da]">-</span>
                              )
                            }
                          />
                        </td>

                        <td className="py-2 px-2.5 align-middle whitespace-nowrap text-[12px]">
                          <InlineEditCell
                            cellId={`${entry.id}:executor`}
                            value={entry.executor || ''}
                            type="text"
                            placeholder="집행자"
                            isEditing={activeCellId === `${entry.id}:executor`}
                            onStartEdit={() => setActiveCellId(`${entry.id}:executor`)}
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(val) =>
                              updateEntry &&
                              updateEntry(entry.id, { executor: String(val).trim() || undefined })
                            }
                            onNavigate={(dir) => handleCellNavigate(`${entry.id}:executor`, dir)}
                            className="inline-block whitespace-nowrap"
                            inputClassName="w-24"
                            displayFormatter={(v) =>
                              v ? (
                                <span className="inline-block whitespace-nowrap px-1.5 py-0.5 rounded-[2px] bg-[#f2f4f7] border border-[#dfe3e8] font-bold text-[#253242] text-[11.5px]">
                                  {String(v)}
                                </span>
                              ) : (
                                <span className="text-[#cbd2da]">-</span>
                              )
                            }
                          />
                        </td>

                        <td className="py-2 px-2.5 align-middle min-w-[160px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <InlineEditCell
                              cellId={`${entry.id}:purpose`}
                              value={entry.purpose || ''}
                              type="text"
                              isEditing={activeCellId === `${entry.id}:purpose`}
                              onStartEdit={() => setActiveCellId(`${entry.id}:purpose`)}
                              onCancelEdit={() => setActiveCellId(null)}
                              onSave={(val) =>
                                updateEntry && updateEntry(entry.id, { purpose: String(val) })
                              }
                              onNavigate={(dir) => handleCellNavigate(`${entry.id}:purpose`, dir)}
                              className="font-bold text-[#253242]"
                            />
                            {inlineBidSaving > 0 && (
                              <button
                                type="button"
                                onClick={() => onEditEntry(entry)}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[2px] bg-[#efedf7] text-[#534982] border border-[#d2cbe8] text-[10.5px] font-mono tabular-nums font-bold cursor-pointer"
                              >
                                <Lock size={9} /> 낙찰차액 {formatN(inlineBidSaving)}원
                              </button>
                            )}
                          </div>
                          {resolved.level !== 'CATEGORY' && parentCat && (
                            <div className="text-[11px] text-[#748396] truncate">
                              {parentCat.detailedProject} · {parentCat.statItem || parentCat.name}
                            </div>
                          )}
                        </td>

                        <td className="py-2 px-2.5 align-middle text-right font-mono tabular-nums font-extrabold text-[#253242]">
                          <InlineEditCell
                            cellId={`${entry.id}:amount`}
                            value={entry.amount}
                            type="number"
                            isEditing={activeCellId === `${entry.id}:amount`}
                            onStartEdit={() => setActiveCellId(`${entry.id}:amount`)}
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(val) => {
                              const clean = Number(String(val).replace(/,/g, '').trim());
                              if (updateEntry) {
                                updateEntry(entry.id, { amount: Number.isNaN(clean) ? 0 : clean });
                              }
                            }}
                            onNavigate={(dir) => handleCellNavigate(`${entry.id}:amount`, dir)}
                            displayFormatter={(v) => `${formatN(Number(v))}원`}
                            className="whitespace-nowrap"
                            inputClassName="w-28 text-right"
                          />
                        </td>

                        <td className="py-2 px-2 align-middle text-right">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => onEditEntry(entry)}
                              className="p-1 rounded-[2px] hover:bg-[#eaedf2] text-[#748396] hover:text-[#253242] cursor-pointer"
                              title="수정"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm('지출 내역 삭제 진행')) {
                                  onDeleteEntry(entry.id);
                                }
                              }}
                              className="p-1 rounded-[2px] hover:bg-[#f9eaec] text-[#748396] hover:text-[#b2313f] cursor-pointer"
                              title="삭제"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}

          {/* Isolated Collapsible Issuance History Drawer (prevents mixing fund transfers with actual expenditures) */}
          {methodFilter === 'all' && issuanceEntries.length > 0 && (
            <div
              data-testid="issuance-history-panel"
              className="border border-[#e6d1ae] bg-[#fdfaf3]/70 rounded-[2px] overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={showIssuanceDrawer}
                onClick={() => setShowIssuanceDrawer((prev) => !prev)}
                className="w-full px-3 py-2 flex items-center justify-between flex-wrap gap-2 text-left hover:bg-[#f8f2e6] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  {showIssuanceDrawer ? (
                    <ChevronUp size={14} className="text-[#9a5a12]" />
                  ) : (
                    <ChevronDown size={14} className="text-[#9a5a12]" />
                  )}
                  <span className="text-xs font-extrabold text-[#9a5a12]">일상경비 교부 이력</span>
                  <span className="font-mono tabular-nums text-xs font-bold text-[#253242]">
                    {issuanceEntries.length}건 · {formatN(issuanceTotalAmount)}원
                  </span>
                </div>
                <span className="px-1.5 py-0.5 rounded-[2px] bg-white border border-[#e6d1ae] text-[#9a5a12] text-[11px] font-bold">
                  재원 교부 · 실지출 합계 제외
                </span>
              </button>

              {showIssuanceDrawer && (
                <div className="border-t border-[#e6d1ae] bg-white overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="bg-[#fdfaf3] border-b border-[#e6d1ae] text-[11.5px] font-extrabold text-[#9a5a12]">
                        <th className="py-1.5 px-2.5 whitespace-nowrap w-[104px]">구분</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap w-[90px]">일자</th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap hidden xl:table-cell w-px">
                          문서번호
                        </th>
                        <th className="py-1.5 px-2.5 whitespace-nowrap w-px">집행자</th>
                        <th className="py-1.5 px-2.5">교부 내역</th>
                        <th className="py-1.5 px-2.5 text-right whitespace-nowrap w-[132px]">교부액</th>
                        <th className="py-1.5 px-2 text-right whitespace-nowrap w-[64px]">관리</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-amber-100/70 text-[12.5px]">
                      {issuanceEntries.map((entry) => {
                        const parentCat = catLookup.get(entry.categoryId);
                        return (
                          <tr key={entry.id} className="hover:bg-[#fdfaf3]">
                            <td className="py-2 px-2.5 align-middle">
                              <button
                                type="button"
                                onClick={() => onEditEntry(entry)}
                                className="cursor-pointer hover:opacity-80"
                                title="상세 수정"
                              >
                                {renderMethodBadge(entry)}
                              </button>
                            </td>
                            <td className="py-2 px-2.5 align-middle font-mono tabular-nums text-[12px] text-[#536275]">
                              <InlineEditCell
                                cellId={`${entry.id}:date`}
                                value={entry.date}
                                type="date"
                                isEditing={activeCellId === `${entry.id}:date`}
                                onStartEdit={() => setActiveCellId(`${entry.id}:date`)}
                                onCancelEdit={() => setActiveCellId(null)}
                                onSave={(val) =>
                                  updateEntry && updateEntry(entry.id, { date: String(val) })
                                }
                                onNavigate={(dir) => handleCellNavigate(`${entry.id}:date`, dir)}
                                displayFormatter={(v) => String(v).replace(/-/g, '.')}
                                className="whitespace-nowrap"
                              />
                            </td>
                            <td className="py-2 px-2.5 align-middle hidden xl:table-cell font-mono text-[11.5px] text-[#536275] whitespace-nowrap">
                              <InlineEditCell
                                cellId={`${entry.id}:docRegNum`}
                                value={entry.docRegNum || ''}
                                type="text"
                                placeholder="문서번호"
                                isEditing={activeCellId === `${entry.id}:docRegNum`}
                                onStartEdit={() => setActiveCellId(`${entry.id}:docRegNum`)}
                                onCancelEdit={() => setActiveCellId(null)}
                                onSave={(val) =>
                                  updateEntry && updateEntry(entry.id, { docRegNum: String(val) })
                                }
                                onNavigate={(dir) => handleCellNavigate(`${entry.id}:docRegNum`, dir)}
                                className="inline-block whitespace-nowrap"
                                inputClassName="w-36"
                                displayFormatter={(v) =>
                                  v ? (
                                    <span className="inline-block whitespace-nowrap px-1.5 py-0.5 bg-[#f2f4f7] rounded-[2px] text-[#536275]">
                                      {String(v)}
                                    </span>
                                  ) : (
                                    <span className="text-[#cbd2da]">-</span>
                                  )
                                }
                              />
                            </td>
                            <td className="py-2 px-2.5 align-middle whitespace-nowrap text-[12px]">
                              <InlineEditCell
                                cellId={`${entry.id}:executor`}
                                value={entry.executor || ''}
                                type="text"
                                placeholder="집행자"
                                isEditing={activeCellId === `${entry.id}:executor`}
                                onStartEdit={() => setActiveCellId(`${entry.id}:executor`)}
                                onCancelEdit={() => setActiveCellId(null)}
                                onSave={(val) =>
                                  updateEntry &&
                                  updateEntry(entry.id, { executor: String(val).trim() || undefined })
                                }
                                onNavigate={(dir) => handleCellNavigate(`${entry.id}:executor`, dir)}
                                className="inline-block whitespace-nowrap"
                                inputClassName="w-24"
                                displayFormatter={(v) =>
                                  v ? (
                                    <span className="inline-block whitespace-nowrap px-1.5 py-0.5 rounded-[2px] bg-[#fdfaf3] border border-[#e6d1ae] font-bold text-[#9a5a12] text-[11.5px]">
                                      {String(v)}
                                    </span>
                                  ) : (
                                    <span className="text-[#cbd2da]">-</span>
                                  )
                                }
                              />
                            </td>
                            <td className="py-2 px-2.5 align-middle min-w-[160px]">
                              <InlineEditCell
                                cellId={`${entry.id}:purpose`}
                                value={entry.purpose || ''}
                                type="text"
                                isEditing={activeCellId === `${entry.id}:purpose`}
                                onStartEdit={() => setActiveCellId(`${entry.id}:purpose`)}
                                onCancelEdit={() => setActiveCellId(null)}
                                onSave={(val) =>
                                  updateEntry && updateEntry(entry.id, { purpose: String(val) })
                                }
                                onNavigate={(dir) => handleCellNavigate(`${entry.id}:purpose`, dir)}
                                className="font-bold text-[#9a5a12]"
                              />
                              {resolved.level !== 'CATEGORY' && parentCat && (
                                <div className="text-[11px] text-[#748396] truncate">
                                  {parentCat.detailedProject} · {parentCat.statItem || parentCat.name}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-2.5 align-middle text-right font-mono tabular-nums font-extrabold text-[#9a5a12]">
                              <InlineEditCell
                                cellId={`${entry.id}:amount`}
                                value={entry.amount}
                                type="number"
                                isEditing={activeCellId === `${entry.id}:amount`}
                                onStartEdit={() => setActiveCellId(`${entry.id}:amount`)}
                                onCancelEdit={() => setActiveCellId(null)}
                                onSave={(val) => {
                                  const clean = Number(String(val).replace(/,/g, '').trim());
                                  if (updateEntry) {
                                    updateEntry(entry.id, { amount: Number.isNaN(clean) ? 0 : clean });
                                  }
                                }}
                                onNavigate={(dir) => handleCellNavigate(`${entry.id}:amount`, dir)}
                                displayFormatter={(v) => `${formatN(Number(v))}원`}
                                className="whitespace-nowrap"
                                inputClassName="w-28 text-right"
                              />
                            </td>
                            <td className="py-2 px-2 align-middle text-right">
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => onEditEntry(entry)}
                                  className="p-1 rounded-[2px] hover:bg-[#f8f2e6] text-[#9a5a12] cursor-pointer"
                                  title="수정"
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (window.confirm('교부 내역 삭제 진행')) {
                                      onDeleteEntry(entry.id);
                                    }
                                  }}
                                  className="p-1 rounded-[2px] hover:bg-[#f9eaec] text-[#9a5a12] hover:text-[#b2313f] cursor-pointer"
                                  title="삭제"
                                >
                                  <Trash2 size={12} />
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
            </div>
          )}
        </div>
      )}

      {/* Tab Content 2: 산출기초 · 재원 (CATEGORY scope) */}
      {effectiveTab === 'basis' && activeCat && (
        <div className="mt-3 space-y-3">
          {basisCount === 0 ? (
            <div className="py-8 px-4 bg-[#fafafa] border border-dashed border-[#cbd2da] rounded-[2px] text-center text-xs font-bold text-[#748396]">
              등록 산출기초 · 재원 없음
            </div>
          ) : (
            <>
              {activeCat.subItems && activeCat.subItems.length > 0 && (
                <div className="border border-[#dfe3e8] rounded-[2px] overflow-hidden">
                  <div className="px-3 py-2 bg-[#f3f5f8] border-b border-[#dfe3e8] text-xs font-extrabold text-[#536275]">
                    산출기초 세부 항목
                  </div>
                  <div className="divide-y divide-slate-100 p-3 space-y-2.5">
                    {activeCat.subItems.map((sub, subIdx) => (
                      <div key={sub.id || subIdx} className="pt-2.5 first:pt-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {sub.prefix && (
                              <span className="px-1.5 py-0.5 rounded-[2px] bg-[#f2f4f7] border border-[#dfe3e8] text-xs font-bold text-[#536275] shrink-0">
                                {sub.prefix}
                              </span>
                            )}
                            <InlineEditCell
                              cellId={`${activeCat.id}:sub:${subIdx}:name`}
                              value={sub.name}
                              type="text"
                              isEditing={activeCellId === `${activeCat.id}:sub:${subIdx}:name`}
                              onStartEdit={() =>
                                setActiveCellId(`${activeCat.id}:sub:${subIdx}:name`)
                              }
                              onCancelEdit={() => setActiveCellId(null)}
                              onSave={(val) => handleSubItemUpdate(activeCat, subIdx, 'name', val)}
                              className="text-[14px] font-extrabold text-[#253242]"
                            />
                            {sub.isLocked && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[2px] bg-[#efedf7] text-[#534982] text-[10.5px] font-bold">
                                <Lock size={9} /> 잠금
                              </span>
                            )}
                          </div>

                          <InlineEditCell
                            cellId={`${activeCat.id}:sub:${subIdx}:amount`}
                            value={sub.amount}
                            type="number"
                            isEditing={activeCellId === `${activeCat.id}:sub:${subIdx}:amount`}
                            onStartEdit={() =>
                              setActiveCellId(`${activeCat.id}:sub:${subIdx}:amount`)
                            }
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(val) =>
                              handleSubItemUpdate(activeCat, subIdx, 'amount', val)
                            }
                            displayFormatter={(v) =>
                              Number(v) > 0 ? `${formatN(Number(v))}원` : '-'
                            }
                            className="font-extrabold font-mono tabular-nums text-[14px] text-[#253242] shrink-0"
                            inputClassName="w-32 text-right"
                          />
                        </div>

                        {(!sub.calculations || sub.calculations.length === 0) && sub.calculation && (
                          <div className="mt-1 text-xs font-mono text-[#536275]">
                            {sub.calculation}
                          </div>
                        )}

                        {sub.calculations && sub.calculations.length > 0 && (
                          <div className="mt-2 ml-2 pl-3 border-l-2 border-[#cbd2da] space-y-1.5">
                            {sub.calculations.map((calc, cIdx) => (
                              <div
                                key={calc.id || cIdx}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {calc.name && (
                                    <span className="font-bold text-[#253242] truncate">
                                      {calc.name}
                                    </span>
                                  )}
                                  {calc.calculation && (
                                    <span className="font-mono text-[#748396] truncate">
                                      ({calc.calculation})
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono tabular-nums font-bold text-[#253242] shrink-0">
                                  {formatN(calc.amount)}원
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {sub.isCustomFunding && sub.fundingSplits && sub.fundingSplits.length > 0 && (
                          <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] bg-[#fafafa] border border-[#dfe3e8] text-[11px] font-mono tabular-nums">
                            <span className="font-bold text-[#536275]">개별재원</span>
                            {sub.fundingSplits.map((fs, fsIdx) => (
                              <span key={fsIdx} className="text-[#253242]">
                                {fs.source.replace('구비(자체)', '구비')} {formatN(fs.amount)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeCat.fundingSplits && activeCat.fundingSplits.length > 0 && (
                <div className="border border-[#dfe3e8] rounded-[2px] overflow-hidden">
                  <div className="px-3 py-2 bg-[#f3f5f8] border-b border-[#dfe3e8] text-xs font-extrabold text-[#536275] inline-flex items-center gap-1.5 w-full">
                    <FileCheck size={13} /> 재원 분할 내역
                  </div>
                  <div className="divide-y divide-slate-100 p-3">
                    {activeCat.fundingSplits.map((split, idx) => {
                      const ratio =
                        activeCat.totalBudget > 0
                          ? (split.amount / activeCat.totalBudget) * 100
                          : 0;
                      return (
                        <div
                          key={idx}
                          className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[#253242]">
                              {split.source.replace('구비(자체)', '구비')}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-[2px] bg-[#f2f4f7] font-mono tabular-nums text-[11px] text-[#536275]">
                              {ratio.toFixed(1)}%
                            </span>
                          </div>
                          <span className="font-mono tabular-nums font-extrabold text-[#253242]">
                            {formatN(split.amount)}원
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};

export const BudgetAccountingPanel = React.memo(BudgetAccountingPanelComponent);
BudgetAccountingPanel.displayName = 'BudgetAccountingPanel';
