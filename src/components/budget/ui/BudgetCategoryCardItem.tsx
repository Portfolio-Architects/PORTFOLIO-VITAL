'use client';

import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { BudgetCategory, BudgetEntry, SimulationEntry } from '@/types';
import { CategoryStats } from '@/hooks/useBudget';
import { ChevronDown, Pencil, Trash2, ArrowUp, ArrowDown, FileCheck, CheckCircle2, CalendarClock, Plus, Lock, FilePlus2 } from 'lucide-react';
import { InlineEditCell } from './InlineEditCell';

function formatN(n: number) { return n.toLocaleString('ko-KR'); }

export interface BudgetCategoryCardItemProps {
  cat: BudgetCategory;
  stats: CategoryStats | null;
  catEntries: BudgetEntry[];
  isFirst: boolean;
  isLast: boolean;
  isFocused?: boolean;
  expandAllSignal?: { seq: number; open: boolean } | null;
  onSwapCat?: (catId: string, dir: -1 | 1) => void;
  onEditCat: (cat: BudgetCategory) => void;
  onDeleteCat: (id: string) => void;
  onEditEntry: (entry: BudgetEntry) => void;
  onAddEntryForCategory?: (cat: BudgetCategory) => void;
  updateCategory?: (id: string, updates: Partial<BudgetCategory>) => void;
  updateEntry?: (id: string, updates: Partial<BudgetEntry>) => void;
  catSimEntries?: SimulationEntry[];
  onEditSimEntry?: (entry: SimulationEntry) => void;
  onDeleteSimEntry?: (id: string) => void;
  onSettleSimEntry?: (simId: string) => void;
  onAddSimEntryForCategory?: (cat: BudgetCategory) => void;
}

function areBudgetCategoryCardItemPropsEqual(
  prevProps: BudgetCategoryCardItemProps,
  nextProps: BudgetCategoryCardItemProps
): boolean {
  if (prevProps.isFirst !== nextProps.isFirst) return false;
  if (prevProps.isLast !== nextProps.isLast) return false;
  if (prevProps.isFocused !== nextProps.isFocused) return false;
  if (prevProps.expandAllSignal !== nextProps.expandAllSignal) return false;
  if (prevProps.onSwapCat !== nextProps.onSwapCat) return false;
  if (prevProps.onEditCat !== nextProps.onEditCat) return false;
  if (prevProps.onDeleteCat !== nextProps.onDeleteCat) return false;
  if (prevProps.onEditEntry !== nextProps.onEditEntry) return false;
  if (prevProps.onAddEntryForCategory !== nextProps.onAddEntryForCategory) return false;
  if (prevProps.updateCategory !== nextProps.updateCategory) return false;
  if (prevProps.updateEntry !== nextProps.updateEntry) return false;
  if (prevProps.onEditSimEntry !== nextProps.onEditSimEntry) return false;
  if (prevProps.onDeleteSimEntry !== nextProps.onDeleteSimEntry) return false;
  if (prevProps.onSettleSimEntry !== nextProps.onSettleSimEntry) return false;
  if (prevProps.onAddSimEntryForCategory !== nextProps.onAddSimEntryForCategory) return false;

  const pCat = prevProps.cat;
  const nCat = nextProps.cat;
  if (
    pCat.id !== nCat.id ||
    pCat.name !== nCat.name ||
    pCat.totalBudget !== nCat.totalBudget ||
    pCat.sortOrder !== nCat.sortOrder ||
    pCat.budgetType !== nCat.budgetType ||
    pCat.fundingSource !== nCat.fundingSource ||
    pCat.color !== nCat.color ||
    pCat.formationItem !== nCat.formationItem ||
    pCat.statItem !== nCat.statItem ||
    pCat.managementProject !== nCat.managementProject ||
    pCat.policyProject !== nCat.policyProject ||
    pCat.unitProject !== nCat.unitProject ||
    pCat.detailedProject !== nCat.detailedProject
  ) {
    return false;
  }

  const pSub = pCat.subItems || [];
  const nSub = nCat.subItems || [];
  if (pSub.length !== nSub.length) return false;
  for (let i = 0; i < pSub.length; i++) {
    if (pSub[i].name !== nSub[i].name || pSub[i].amount !== nSub[i].amount) return false;
  }

  const pSplits = pCat.fundingSplits || [];
  const nSplits = nCat.fundingSplits || [];
  if (pSplits.length !== nSplits.length) return false;
  for (let i = 0; i < pSplits.length; i++) {
    if (pSplits[i].source !== nSplits[i].source || pSplits[i].amount !== nSplits[i].amount) return false;
  }

  const pStats = prevProps.stats;
  const nStats = nextProps.stats;
  if (pStats === null && nStats !== null) return false;
  if (pStats !== null && nStats === null) return false;
  if (pStats && nStats) {
    if (
      pStats.totalBudget !== nStats.totalBudget ||
      pStats.spent !== nStats.spent ||
      pStats.planned !== nStats.planned ||
      pStats.bidSaving !== nStats.bidSaving ||
      pStats.remaining !== nStats.remaining ||
      pStats.usageRate !== nStats.usageRate ||
      pStats.generalSpent !== nStats.generalSpent ||
      pStats.dailyExpenseIssued !== nStats.dailyExpenseIssued ||
      pStats.dailyExpenseSpent !== nStats.dailyExpenseSpent ||
      pStats.dailyExpenseRemaining !== nStats.dailyExpenseRemaining
    ) {
      return false;
    }
  }

  const pEntries = prevProps.catEntries;
  const nEntries = nextProps.catEntries;
  if (pEntries.length !== nEntries.length) return false;
  for (let i = 0; i < pEntries.length; i++) {
    if (
      pEntries[i].id !== nEntries[i].id ||
      pEntries[i].amount !== nEntries[i].amount ||
      pEntries[i].date !== nEntries[i].date ||
      pEntries[i].purpose !== nEntries[i].purpose ||
      pEntries[i].isPlanned !== nEntries[i].isPlanned ||
      pEntries[i].isSettled !== nEntries[i].isSettled ||
      pEntries[i].actionType !== nEntries[i].actionType ||
      pEntries[i].bidSavingAmount !== nEntries[i].bidSavingAmount
    ) {
      return false;
    }
  }

  const pSimEntries = prevProps.catSimEntries || [];
  const nSimEntries = nextProps.catSimEntries || [];
  if (pSimEntries.length !== nSimEntries.length) return false;
  for (let i = 0; i < pSimEntries.length; i++) {
    if (
      pSimEntries[i].id !== nSimEntries[i].id ||
      pSimEntries[i].name !== nSimEntries[i].name ||
      pSimEntries[i].amount !== nSimEntries[i].amount ||
      pSimEntries[i].status !== nSimEntries[i].status ||
      pSimEntries[i].actionType !== nSimEntries[i].actionType ||
      pSimEntries[i].memo !== nSimEntries[i].memo
    ) {
      return false;
    }
  }

  return true;
}

const BudgetCategoryCardItemComponent = ({
  cat,
  stats,
  catEntries,
  isFirst,
  isLast,
  isFocused = false,
  expandAllSignal = null,
  onSwapCat,
  onEditCat,
  onDeleteCat,
  onEditEntry,
  onAddEntryForCategory,
  updateCategory,
  updateEntry,
  catSimEntries,
  onEditSimEntry,
  onDeleteSimEntry,
  onSettleSimEntry,
  onAddSimEntryForCategory,
}: BudgetCategoryCardItemProps) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(isFocused);
  const [detailTab, setDetailTab] = useState<'ledger' | 'basis'>(() => {
    const hasLedger = (catEntries?.length || 0) > 0 || (catSimEntries?.length || 0) > 0;
    return hasLedger ? 'ledger' : 'basis';
  });
  const [activeCellId, setActiveCellId] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const [prevIsFocused, setPrevIsFocused] = useState<boolean>(isFocused);
  if (isFocused !== prevIsFocused) {
    setPrevIsFocused(isFocused);
    if (isFocused) {
      setIsExpanded(true);
      setDetailTab('ledger');
    }
  }

  const [prevExpandSeq, setPrevExpandSeq] = useState<number>(expandAllSignal?.seq ?? 0);
  if (expandAllSignal && expandAllSignal.seq !== prevExpandSeq) {
    setPrevExpandSeq(expandAllSignal.seq);
    setIsExpanded(expandAllSignal.open);
  }

  useEffect(() => {
    if (isFocused && cardRef.current && typeof cardRef.current.scrollIntoView === 'function') {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isFocused]);

  const { activeSimEntries, activeSimTotal, activeSimDailyTotal, activeBidSavingEntries, activeBidSavingTotal, totalBidSavingCount, totalBidSavingAmount } = useMemo(() => {
    const list = catSimEntries || [];
    const active: SimulationEntry[] = [];
    const bidSavings: SimulationEntry[] = [];
    let total = 0;
    let daily = 0;
    let bidTotal = 0;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.status !== 'SETTLED') {
        if (s.actionType === 'bid_saving') {
          bidSavings.push(s);
          bidTotal += s.amount || 0;
        } else {
          active.push(s);
          total += s.amount || 0;
          if (s.actionType === 'daily_expense') {
            daily += s.amount || 0;
          }
        }
      }
    }
    let entryBidCount = 0;
    let entryBidTotal = 0;
    for (let i = 0; i < catEntries.length; i++) {
      const e = catEntries[i];
      if (e.isPlanned) continue;
      if (e.actionType === 'bid_saving') {
        entryBidCount += 1;
        entryBidTotal += e.amount || 0;
      } else if ((!e.actionType || e.actionType === 'general') && (e.bidSavingAmount || 0) > 0) {
        entryBidCount += 1;
        entryBidTotal += e.bidSavingAmount || 0;
      }
    }
    return {
      activeSimEntries: active,
      activeSimTotal: total,
      activeSimDailyTotal: daily,
      activeBidSavingEntries: bidSavings,
      activeBidSavingTotal: bidTotal,
      totalBidSavingCount: bidSavings.length + entryBidCount,
      totalBidSavingAmount: bidTotal + entryBidTotal,
    };
  }, [catSimEntries, catEntries]);

  const { generalEntries, dailyExpenseEntries, totalIssuance, totalDailyExpense, dailyRemaining } = useMemo(() => {
    const gen: BudgetEntry[] = [];
    const combinedDaily: BudgetEntry[] = [];
    let totIssuance = 0;
    let totDailyExp = 0;

    for (let i = 0; i < catEntries.length; i++) {
      const e = catEntries[i];
      if (e.actionType === 'issuance') {
        combinedDaily.push(e);
        totIssuance += e.amount;
      } else if (e.actionType === 'daily_expense') {
        combinedDaily.push(e);
        totDailyExp += e.amount;
      } else {
        gen.push(e);
      }
    }

    const sortByDateDesc = (a: BudgetEntry, b: BudgetEntry) => {
      const tsA = Date.parse(a.date) || 0;
      const tsB = Date.parse(b.date) || 0;
      return tsB - tsA;
    };

    gen.sort(sortByDateDesc);
    combinedDaily.sort(sortByDateDesc);

    return {
      generalEntries: gen,
      dailyExpenseEntries: combinedDaily,
      totalIssuance: totIssuance,
      totalDailyExpense: totDailyExp,
      dailyRemaining: totIssuance - totDailyExp
    };
  }, [catEntries]);

  const { cellIdList, cellIdIndexMap } = useMemo(() => {
    const list: string[] = [`${cat.id}:statItem`];
    if (isExpanded) {
      list.push(`${cat.id}:totalBudget`);
      if (cat.subItems) {
        for (let idx = 0; idx < cat.subItems.length; idx++) {
          list.push(`${cat.id}:sub:${idx}:name`);
          list.push(`${cat.id}:sub:${idx}:amount`);
        }
      }
      for (let i = 0; i < generalEntries.length; i++) {
        list.push(`${generalEntries[i].id}:cat_purpose`);
        list.push(`${generalEntries[i].id}:cat_amount`);
      }
      for (let i = 0; i < dailyExpenseEntries.length; i++) {
        list.push(`${dailyExpenseEntries[i].id}:cat_daily_purpose`);
        list.push(`${dailyExpenseEntries[i].id}:cat_daily_amount`);
      }
    }
    const map = new Map<string, number>();
    for (let i = 0; i < list.length; i++) {
      map.set(list[i], i);
    }
    return { cellIdList: list, cellIdIndexMap: map };
  }, [cat.id, cat.subItems, isExpanded, generalEntries, dailyExpenseEntries]);

  const handleCellNavigate = useCallback((currentCellId: string, direction: 'next' | 'prev') => {
    const index = cellIdIndexMap.get(currentCellId) ?? -1;
    if (index === -1) return;
    let targetIndex = direction === 'next' ? index + 1 : index - 1;
    if (targetIndex >= cellIdList.length) targetIndex = 0;
    if (targetIndex < 0) targetIndex = cellIdList.length - 1;
    setActiveCellId(cellIdList[targetIndex]);
  }, [cellIdList, cellIdIndexMap]);

  const handleSubItemUpdate = useCallback((subIdx: number, field: 'name' | 'amount', newValue: string | number) => {
    if (!updateCategory || !cat.subItems) return;
    const newSubItems = [];
    for (let i = 0; i < cat.subItems.length; i++) {
      const sub = cat.subItems[i];
      if (i !== subIdx) {
        newSubItems.push(sub);
      } else if (field === 'amount') {
        const cleaned = String(newValue).replace(/,/g, '').replace(/원/g, '').trim();
        const numAmt = isNaN(Number(cleaned)) ? 0 : Number(cleaned);
        newSubItems.push({ ...sub, amount: numAmt });
      } else {
        newSubItems.push({ ...sub, name: String(newValue) });
      }
    }
    updateCategory(cat.id, { subItems: newSubItems });
  }, [cat.id, cat.subItems, updateCategory]);

  if (!stats) return null;

  const ledgerCount = generalEntries.length + dailyExpenseEntries.length + (catSimEntries?.length || 0);
  const basisCount = (cat.subItems?.length || 0) + (cat.fundingSplits?.length || 0);
  const remainingRate = cat.totalBudget > 0 ? (stats.remaining / cat.totalBudget) * 100 : 0;

  return (
    <div
      ref={cardRef}
      data-testid={`budget-category-card-${cat.id}`}
      data-focused={isFocused ? 'true' : undefined}
      className={`vlds-cv-card group/item relative bg-white rounded-xl p-4 transition-colors border ${
        isFocused
          ? 'border-[var(--color-primary-border)] ring-2 ring-[var(--color-primary)]/25'
          : 'border-slate-200/80 hover:border-slate-300'
      }`}
    >
      {/* 2-Column Aligned Category Header (Left: Identity & Badges | Right: Metrics & Always-Visible Quick Actions) */}
      <div className={`flex flex-col xl:flex-row xl:items-center justify-between gap-3 ${isExpanded ? 'mb-3' : 'mb-0'}`}>
        <div
          className="text-[15px] font-bold flex items-center gap-2.5 text-slate-800 cursor-pointer hover:text-indigo-600 transition-colors select-none min-w-0 flex-1"
          onClick={() => setIsExpanded(prev => !prev)}
        >
          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: cat.color || 'var(--color-primary)' }} />
          <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
            {cat.formationItem && <span className="text-slate-400 font-mono text-[13px]">[{cat.formationItem}]</span>}
            <InlineEditCell
              cellId={`${cat.id}:statItem`}
              value={cat.statItem || cat.name}
              type="text"
              isEditing={activeCellId === `${cat.id}:statItem`}
              onStartEdit={() => setActiveCellId(`${cat.id}:statItem`)}
              onCancelEdit={() => setActiveCellId(null)}
              onSave={(newVal) => updateCategory && updateCategory(cat.id, { statItem: String(newVal) })}
              onNavigate={(dir) => handleCellNavigate(`${cat.id}:statItem`, dir)}
              className="font-bold text-slate-800 hover:text-indigo-600 text-[15px]"
            />
            {cat.managementProject && <span className="text-slate-500 font-semibold text-[13px]">({cat.managementProject})</span>}

            {cat.budgetType && cat.budgetType !== '본예산' && (
              <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded flex-shrink-0 border ${cat.budgetType === '간주예산' ? 'bg-purple-50/70 text-purple-700 border-purple-200/60' : 'bg-rose-50/70 text-rose-700 border-rose-200/60'}`}>
                {cat.budgetType}
              </span>
            )}
            {cat.fundingSource && cat.fundingSource.replace(/구비\(자체\)/g, '구비') !== '구비' && (
              <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded flex-shrink-0 border bg-slate-50 text-slate-600 border-slate-200/80">
                {cat.fundingSource.replace(/구비\(자체\)/g, '구비')}
              </span>
            )}

            {activeSimEntries.length > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50/80 border border-indigo-200/70 text-indigo-700 text-xs font-mono tabular-nums font-bold"
                title={`미정산 지출 예정 ${activeSimEntries.length}건 · 총 ${formatN(activeSimTotal)}원`}
              >
                <CalendarClock size={12} className="shrink-0" />
                <span>예정 {activeSimEntries.length}건 · {formatN(activeSimTotal)}원</span>
                {activeSimDailyTotal > 0 && (
                  <span className="text-amber-700 font-semibold">(일상 {formatN(activeSimDailyTotal)}원)</span>
                )}
              </span>
            )}
            {totalBidSavingCount > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200/70 text-violet-800 text-xs font-mono tabular-nums font-bold"
                title={`낙찰차액(집행유보) ${totalBidSavingCount}건 · 총 ${formatN(totalBidSavingAmount)}원`}
              >
                <Lock size={11} className="shrink-0 text-violet-600" />
                <span>낙찰차액 {totalBidSavingCount}건 · {formatN(totalBidSavingAmount)}원</span>
              </span>
            )}

            <div className={`text-slate-400 transition-transform ml-0.5 ${isExpanded ? 'rotate-180' : ''}`}>
              <ChevronDown size={15} />
            </div>
          </div>
        </div>

        {/* Right Column: Fixed Tabular Metrics Strip + Always-Visible Quick Actions */}
        <div className="flex items-center justify-between xl:justify-end gap-2 flex-wrap shrink-0">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50/90 border border-slate-200/80 text-slate-600 text-xs sm:text-[13px] font-mono tabular-nums flex-wrap"
            title="예산 총액 / 집행률 / 미집행률 / 잔여액"
          >
            <span>예산 {formatN(cat.totalBudget)}원</span>
            <span className="text-slate-300">|</span>
            <span className="font-bold text-indigo-600">집행 {(stats.usageRate || 0).toFixed(1)}%</span>
            <span className="text-slate-300">|</span>
            <span className="font-bold text-emerald-700">미집행 {remainingRate.toFixed(1)}%</span>
            <span className="text-slate-300">|</span>
            <span className={`font-black ${stats.remaining < 0 ? 'text-rose-600' : 'text-slate-900'}`}>잔여 {formatN(stats.remaining)}원</span>
          </span>

          <div className="flex items-center gap-1 shrink-0">
            {onAddEntryForCategory && (
              <button
                type="button"
                data-testid={`cat-quick-add-entry-${cat.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddEntryForCategory(cat);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200/80 text-slate-700 hover:text-slate-900 text-xs font-bold transition-colors cursor-pointer"
                title="이 통계목 지출 품의 등록"
              >
                <FilePlus2 size={12} />
                <span>품의+</span>
              </button>
            )}
            {onAddSimEntryForCategory && (
              <button
                type="button"
                data-testid={`cat-quick-add-sim-${cat.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddSimEntryForCategory(cat);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--color-primary-soft)] hover:bg-indigo-100 border border-[var(--color-primary-border)] text-[var(--color-primary-dark)] text-xs font-bold transition-colors cursor-pointer"
                title="이 통계목 지출 예정 등록"
              >
                <Plus size={12} />
                <span>예정+</span>
              </button>
            )}

            <div className="flex items-center gap-0.5 pl-1 ml-0.5 border-l border-slate-200/80">
              {onSwapCat && !isFirst && (
                <button type="button" onClick={(e) => { e.stopPropagation(); onSwapCat(cat.id, -1); }} className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer" title="위로 이동"><ArrowUp size={13} /></button>
              )}
              {onSwapCat && !isLast && (
                <button type="button" onClick={(e) => { e.stopPropagation(); onSwapCat(cat.id, 1); }} className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer" title="아래로 이동"><ArrowDown size={13} /></button>
              )}
              <button type="button" onClick={(e) => { e.stopPropagation(); onEditCat(cat); }} className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer" title="수정"><Pencil size={13} /></button>
              <button type="button" onClick={(e) => { e.stopPropagation(); onDeleteCat(cat.id); }} className="p-1.5 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer" title="삭제"><Trash2 size={13} /></button>
            </div>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="mt-3 space-y-3 pt-3 border-t border-slate-100">
          {/* Minimalist Execution & Remaining Summary Strip */}
          <div className="bg-slate-50/70 rounded-lg p-3 border border-slate-200/60 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-slate-500 font-semibold text-[13px]">사용 (집행+품의)</span>
                  <span className="text-xs font-bold font-mono tabular-nums px-2 py-0.5 rounded bg-white border border-slate-200/80 text-indigo-600" title="통계목 집행률">
                    집행 {(stats.usageRate || 0).toFixed(1)}%
                  </span>
                </div>
                <span className="text-slate-800 font-bold tracking-tight text-base font-mono tabular-nums">
                  {formatN(stats.spent + stats.planned)} <span className="text-slate-300 font-normal mx-0.5">/</span>{' '}
                  <InlineEditCell
                    cellId={`${cat.id}:totalBudget`}
                    value={cat.totalBudget}
                    type="number"
                    isEditing={activeCellId === `${cat.id}:totalBudget`}
                    onStartEdit={() => setActiveCellId(`${cat.id}:totalBudget`)}
                    onCancelEdit={() => setActiveCellId(null)}
                    onSave={(newVal) => {
                      const cleanNum = Number(String(newVal).replace(/,/g, '').trim());
                      if (updateCategory) updateCategory(cat.id, { totalBudget: isNaN(cleanNum) ? 0 : cleanNum });
                    }}
                    onNavigate={(dir) => handleCellNavigate(`${cat.id}:totalBudget`, dir)}
                    displayFormatter={(v) => formatN(Number(v))}
                    className="inline-block text-slate-900 font-bold font-mono tabular-nums"
                    inputClassName="w-32 text-right"
                  />
                </span>
              </div>
              <div className="flex flex-col items-end">
                <div className="flex items-center gap-1.5 mb-0.5 flex-wrap justify-end">
                  {(stats.bidSaving || 0) > 0 && (
                    <span
                      className="text-xs font-bold font-mono tabular-nums px-2 py-0.5 rounded bg-violet-50 border border-violet-200/80 text-violet-800 inline-flex items-center gap-1"
                      title={`낙찰차액 유보 ${formatN(stats.bidSaving || 0)}원`}
                    >
                      <Lock size={10} className="text-violet-600" />
                      유보 {(cat.totalBudget > 0 ? ((stats.bidSaving || 0) / cat.totalBudget) * 100 : 0).toFixed(1)}%
                    </span>
                  )}
                  <span className="text-xs font-bold font-mono tabular-nums px-2 py-0.5 rounded bg-white border border-slate-200/80 text-emerald-700" title="통계목 미집행률(잔여율)">
                    미집행 {remainingRate.toFixed(1)}%
                  </span>
                  <span className="text-slate-500 font-semibold text-[13px]">잔여금액</span>
                </div>
                <span className={`font-black tracking-tight text-[17px] font-mono tabular-nums ${stats.remaining < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                  {formatN(stats.remaining)}원
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="flex-1 h-2 bg-slate-200/70 rounded-full overflow-hidden flex" title={`집행률: ${(stats.usageRate || 0).toFixed(1)}%${(stats.bidSaving || 0) > 0 ? ` | 유보율: ${(cat.totalBudget > 0 ? ((stats.bidSaving || 0) / cat.totalBudget) * 100 : 0).toFixed(1)}%` : ''} | 미집행률: ${remainingRate.toFixed(1)}%`}>
                <div 
                  className={`h-full progress-fill ${(stats.usageRate || 0) >= 95 ? 'bg-rose-500' : (stats.usageRate || 0) >= 80 ? 'bg-amber-500' : 'bg-slate-700'}`} 
                  style={{ width: `${Math.min(100, stats.usageRate || 0)}%` }} 
                />
                {(stats.bidSaving || 0) > 0 && cat.totalBudget > 0 && (
                  <div
                    className="h-full progress-fill bg-violet-500/80"
                    style={{ width: `${Math.max(0, Math.min(100 - Math.min(100, stats.usageRate || 0), ((stats.bidSaving || 0) / cat.totalBudget) * 100))}%` }}
                  />
                )}
                <div 
                  className="h-full progress-fill bg-emerald-500/60" 
                  style={{ width: `${Math.max(0, Math.min(100 - Math.min(100, stats.usageRate || 0) - (cat.totalBudget > 0 ? ((stats.bidSaving || 0) / cat.totalBudget) * 100 : 0), remainingRate))}%` }} 
                />
              </div>
              <span className="text-[12.5px] font-bold text-slate-600 w-12 text-right font-mono tabular-nums">{(stats.usageRate || 0).toFixed(1)}%</span>
            </div>
          </div>

          {/* Internal 2-Tab Switcher: 지출 · 예정 (Default) vs 산출기초 · 재원 */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1 bg-slate-100/90 p-1 rounded-lg border border-slate-200/70">
              <button
                type="button"
                onClick={() => setDetailTab('ledger')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  detailTab === 'ledger'
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                지출 · 예정 <span className="font-mono tabular-nums text-slate-400 ml-0.5">{ledgerCount}</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTab('basis')}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  detailTab === 'basis'
                    ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
                    : 'text-slate-600 hover:text-slate-900 border border-transparent'
                }`}
              >
                산출기초 · 재원 <span className="font-mono tabular-nums text-slate-400 ml-0.5">{basisCount}</span>
              </button>
            </div>
          </div>

          {/* Calculation Basis (Sub-Items — Basis Tab) */}
          {detailTab === 'basis' && cat.subItems && cat.subItems.length > 0 && (
            <div className="bg-white border border-slate-200/70 rounded-xl p-4">
              <div className="text-[15px] font-bold text-slate-600 mb-2.5 flex items-center gap-2">
                <div className="w-1.5 h-4 bg-slate-400 rounded-full"/> 산출 기초 (세부 항목)
              </div>
              <div className="divide-y divide-slate-100">
                {cat.subItems.map((sub, subIdx) => (
                  <div key={subIdx} className="py-2.5 first:pt-0 last:pb-0 flex flex-col gap-1.5">
                    <div className="flex flex-col">
                      <div className="flex justify-between items-baseline gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {sub.prefix && <span className="text-[15px] bg-slate-100 border border-slate-200/80 text-slate-700 font-bold px-2 py-0.5 rounded shrink-0">{sub.prefix}</span>}
                          <InlineEditCell
                            cellId={`${cat.id}:sub:${subIdx}:name`}
                            value={sub.name}
                            type="text"
                            isEditing={activeCellId === `${cat.id}:sub:${subIdx}:name`}
                            onStartEdit={() => setActiveCellId(`${cat.id}:sub:${subIdx}:name`)}
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(newVal) => handleSubItemUpdate(subIdx, 'name', newVal)}
                            onNavigate={(dir) => handleCellNavigate(`${cat.id}:sub:${subIdx}:name`, dir)}
                            className="text-[18px] text-slate-800 font-black tracking-tight"
                          />
                        </div>
                        <div className="flex flex-col items-end shrink-0">
                          <InlineEditCell
                            cellId={`${cat.id}:sub:${subIdx}:amount`}
                            value={sub.amount}
                            type="number"
                            isEditing={activeCellId === `${cat.id}:sub:${subIdx}:amount`}
                            onStartEdit={() => setActiveCellId(`${cat.id}:sub:${subIdx}:amount`)}
                            onCancelEdit={() => setActiveCellId(null)}
                            onSave={(newVal) => handleSubItemUpdate(subIdx, 'amount', newVal)}
                            onNavigate={(dir) => handleCellNavigate(`${cat.id}:sub:${subIdx}:amount`, dir)}
                            displayFormatter={(v) => Number(v) > 0 ? `${formatN(Number(v))}원` : '-'}
                            className="font-black text-slate-900 tracking-tight text-[17px] font-mono tabular-nums"
                            inputClassName="w-32 text-right"
                          />
                        </div>
                      </div>
                      
                      {!sub.calculations || sub.calculations.length === 0 ? (
                        sub.calculation && <div className="text-[13px] text-slate-500 font-mono tracking-tight mt-1 pl-0.5">{sub.calculation}</div>
                      ) : (
                        <div className="mt-2 bg-slate-50/70 border-l-2 border-slate-300 rounded-r-lg py-2 flex flex-col gap-1.5 ml-1 text-[13px] text-slate-600">
                          {sub.calculations.map((calc, cIdx) => (
                            <div key={cIdx} className="flex flex-col px-3 py-1 border-b border-slate-200/40 last:border-0 last:pb-0">
                              <div className="flex justify-between items-center gap-2">
                                <div className="flex gap-2 items-center flex-1 min-w-0">
                                  {calc.name && <span className="font-semibold text-slate-700 truncate">{calc.name}</span>}
                                  {calc.calculation && <span className="font-mono text-[12px] text-slate-400 truncate">({calc.calculation})</span>}
                                </div>
                                <span className="font-mono font-bold text-slate-700 tabular-nums shrink-0">{formatN(calc.amount)}원</span>
                              </div>
                              {calc.isCustomFunding && calc.fundingSplits && calc.fundingSplits.length > 0 && (
                                <div className="inline-flex w-fit items-center gap-1.5 mt-1 bg-white px-2 py-0.5 rounded border border-slate-200/80 whitespace-nowrap text-xs">
                                  <span className="text-slate-500 font-semibold">개별재원</span>
                                  {calc.fundingSplits.map((fs, fsIdx) => (
                                    <span key={fsIdx} className="text-slate-700 font-medium flex items-center gap-1 border-r border-slate-200 last:border-0 pr-1.5 last:pr-0">
                                      <span className="text-slate-500">{fs.source.replace('구비(자체)', '구비')}</span>
                                      <span className="font-mono font-semibold tabular-nums">{formatN(fs.amount)}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {sub.isCustomFunding && sub.fundingSplits && sub.fundingSplits.length > 0 && (
                      <div className="inline-flex w-fit items-center gap-1.5 mt-1 bg-slate-50 px-2.5 py-1 rounded border border-slate-200/80 whitespace-nowrap text-xs">
                        <span className="text-slate-500 font-semibold">개별재원</span>
                        {sub.fundingSplits.map((fs, fsIdx) => (
                          <span key={fsIdx} className="text-slate-700 font-medium flex items-center gap-1 border-r border-slate-200 last:border-0 pr-1.5 last:pr-0">
                            <span className="text-slate-500">{fs.source.replace('구비(자체)', '구비')}</span>
                            <span className="font-mono font-semibold tabular-nums">{formatN(fs.amount)}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* General Expenditure Entries (Ledger Tab) */}
          {detailTab === 'ledger' && ledgerCount === 0 && (
            <div className="py-5 px-4 bg-slate-50/70 border border-slate-200/70 rounded-xl text-center text-xs font-semibold text-slate-400">
              등록 지출 · 예정 내역 없음
            </div>
          )}

          {detailTab === 'ledger' && generalEntries.length > 0 && (
            <div className="bg-slate-50/50 border border-slate-200/70 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-2.5 pb-2 border-b border-slate-200/60">
                <div className="text-[14px] sm:text-[15px] font-bold text-slate-700 flex items-center gap-2">
                  <div className="w-2 h-2 bg-indigo-500 rounded-full"/> 일반 지출 (품의 및 집행) 현황
                </div>
                <div className="flex bg-white px-2.5 py-1 rounded border border-slate-200/80 text-[13px] gap-2 items-center flex-wrap font-mono tabular-nums">
                  <span className="text-slate-600">진행중 품의: <strong className="text-slate-900">{formatN(stats.planned)}</strong></span>
                  <span className="text-slate-300">|</span>
                  <span className="text-slate-600">완료된 지출: <strong className="text-indigo-600">{formatN(stats.generalSpent)}</strong></span>
                  {(stats.bidSaving || 0) > 0 && (
                    <>
                      <span className="text-slate-300">|</span>
                      <span className="text-violet-700">낙찰차액: <strong className="text-violet-800">{formatN(stats.bidSaving || 0)}</strong></span>
                    </>
                  )}
                  <span className="text-slate-300">|</span>
                  <span className="text-slate-700">일반 잔액: <strong className="text-slate-900">{formatN(stats.remaining)}</strong></span>
                </div>
              </div>
              
              <div className="space-y-1.5">
                {generalEntries.map(e => {
                  const isBidSavingEntry = e.actionType === 'bid_saving';
                  const inlineBidSaving =
                    (!e.actionType || e.actionType === 'general') && (e.bidSavingAmount || 0) > 0
                      ? e.bidSavingAmount!
                      : 0;
                  return (
                  <div key={e.id} className="flex justify-between items-center text-[15.5px] hover:bg-white py-2 px-2.5 rounded-md transition-colors border border-transparent hover:border-slate-200/80 gap-2">
                    <div className="flex gap-2.5 items-center truncate pr-2 min-w-0 flex-1">
                      <span
                        onClick={() => onEditEntry(e)}
                        title="상세 모달 수정"
                        className={`font-bold px-2 py-0.5 rounded text-xs cursor-pointer hover:opacity-80 shrink-0 ${
                          isBidSavingEntry
                            ? 'bg-violet-50 text-violet-800 border border-violet-200/80 inline-flex items-center gap-1'
                            : e.isPlanned && !e.isSettled
                              ? 'bg-amber-50 text-amber-700 border border-amber-200/80'
                              : 'bg-slate-100 text-slate-700 border border-slate-200/80'
                        }`}
                      >
                        {isBidSavingEntry && <Lock size={10} className="text-violet-600 shrink-0" />}
                        {isBidSavingEntry ? '낙찰차액' : e.isPlanned && !e.isSettled ? '품의(원인행위)' : '실지출'}
                      </span>
                      <span className="text-slate-400 font-mono text-[13px] shrink-0">{e.date.replace(/-/g, '.')}</span>
                      <InlineEditCell
                        cellId={`${e.id}:cat_purpose`}
                        value={e.purpose || ''}
                        type="text"
                        isEditing={activeCellId === `${e.id}:cat_purpose`}
                        onStartEdit={() => setActiveCellId(`${e.id}:cat_purpose`)}
                        onCancelEdit={() => setActiveCellId(null)}
                        onSave={(newVal) => updateEntry && updateEntry(e.id, { purpose: String(newVal) })}
                        onNavigate={(dir) => handleCellNavigate(`${e.id}:cat_purpose`, dir)}
                        className={`${e.purpose?.includes('(일상경비 교부)') ? 'text-amber-700 font-bold' : 'text-slate-800 font-semibold'} truncate`}
                      />
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {inlineBidSaving > 0 && (
                        <button
                          type="button"
                          onClick={() => onEditEntry(e)}
                          title={`연계 낙찰차액 ${formatN(inlineBidSaving)}원`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-50 hover:bg-violet-100 border border-violet-200/80 text-violet-800 text-[11px] font-mono tabular-nums font-bold shrink-0 cursor-pointer transition-colors"
                        >
                          <Lock size={10} className="text-violet-600 shrink-0" />
                          <span>낙찰차액 {formatN(inlineBidSaving)}원</span>
                        </button>
                      )}
                      <InlineEditCell
                        cellId={`${e.id}:cat_amount`}
                        value={e.amount}
                        type="number"
                        isEditing={activeCellId === `${e.id}:cat_amount`}
                        onStartEdit={() => setActiveCellId(`${e.id}:cat_amount`)}
                        onCancelEdit={() => setActiveCellId(null)}
                        onSave={(newVal) => {
                          const cleanNum = Number(String(newVal).replace(/,/g, '').trim());
                          if (updateEntry) updateEntry(e.id, { amount: isNaN(cleanNum) ? 0 : cleanNum });
                        }}
                        onNavigate={(dir) => handleCellNavigate(`${e.id}:cat_amount`, dir)}
                        displayFormatter={(v) => `${formatN(Number(v))}원`}
                        className={`font-bold tabular-nums shrink-0 font-mono ${isBidSavingEntry ? 'text-violet-700' : 'text-slate-900'}`}
                        inputClassName="w-32 text-right"
                      />
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Daily Expense Entries (Ledger Tab) */}
          {detailTab === 'ledger' && (totalIssuance > 0 || totalDailyExpense > 0) && (
            <div className="bg-slate-50/50 border border-slate-200/70 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-2.5 pb-2 border-b border-slate-200/60">
                <div className="text-[14px] sm:text-[15px] font-bold text-slate-700 flex items-center gap-2">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full"/> 일상경비 (교부액) 집행 현황
                </div>
                <div className="flex bg-white px-2.5 py-1 rounded border border-slate-200/80 text-[13px] gap-2 items-center flex-wrap font-mono tabular-nums">
                  <span className="text-slate-600">총 교부액: <strong className="text-slate-900">{formatN(totalIssuance)}</strong></span>
                  <span className="text-slate-300">|</span>
                  <span className="text-slate-600">집행액: <strong className="text-rose-600">{formatN(totalDailyExpense)}</strong></span>
                  <span className="text-slate-300">|</span>
                  <span className="text-slate-700">교부잔액: <strong className="text-emerald-700">{formatN(dailyRemaining)}</strong></span>
                </div>
              </div>
              
              <div className="space-y-1.5">
                {dailyExpenseEntries.map(e => (
                  <div key={e.id} className="flex justify-between items-center text-[15px] hover:bg-white py-2 px-2.5 rounded-md transition-colors border border-transparent hover:border-slate-200/80">
                    <div className="flex gap-2.5 items-center truncate pr-2 min-w-0 flex-1">
                      <span onClick={() => onEditEntry(e)} title="상세 모달 수정" className={`font-bold px-2 py-0.5 rounded text-xs cursor-pointer hover:opacity-80 shrink-0 ${e.actionType === 'issuance' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80' : 'bg-rose-50/70 text-rose-700 border border-rose-200/70'}`}>
                        {e.actionType === 'issuance' ? '교부' : '지출'}
                      </span>
                      <span className="text-slate-400 font-mono text-[13px] shrink-0">{e.date.replace(/-/g, '.')}</span>
                      <InlineEditCell
                        cellId={`${e.id}:cat_daily_purpose`}
                        value={e.purpose || ''}
                        type="text"
                        isEditing={activeCellId === `${e.id}:cat_daily_purpose`}
                        onStartEdit={() => setActiveCellId(`${e.id}:cat_daily_purpose`)}
                        onCancelEdit={() => setActiveCellId(null)}
                        onSave={(newVal) => updateEntry && updateEntry(e.id, { purpose: String(newVal) })}
                        onNavigate={(dir) => handleCellNavigate(`${e.id}:cat_daily_purpose`, dir)}
                        className={`${e.purpose?.includes('(일상경비 교부)') ? 'text-amber-700 font-bold' : 'text-slate-800 font-semibold'} truncate`}
                      />
                    </div>
                    <InlineEditCell
                      cellId={`${e.id}:cat_daily_amount`}
                      value={e.amount}
                      type="number"
                      isEditing={activeCellId === `${e.id}:cat_daily_amount`}
                      onStartEdit={() => setActiveCellId(`${e.id}:cat_daily_amount`)}
                      onCancelEdit={() => setActiveCellId(null)}
                      onSave={(newVal) => {
                        const cleanNum = Number(String(newVal).replace(/,/g, '').trim());
                        if (updateEntry) updateEntry(e.id, { amount: isNaN(cleanNum) ? 0 : cleanNum });
                      }}
                      onNavigate={(dir) => handleCellNavigate(`${e.id}:cat_daily_amount`, dir)}
                      displayFormatter={(v) => `${formatN(Number(v))}원`}
                      className="font-bold text-slate-900 tabular-nums shrink-0 font-mono"
                      inputClassName="w-32 text-right"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Planned Simulation Entries Section (Ledger Tab) */}
          {detailTab === 'ledger' && catSimEntries && catSimEntries.length > 0 && (
            <div className="bg-indigo-50/40 border border-indigo-200/70 rounded-xl p-4">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-2.5 pb-2 border-b border-indigo-200/60">
                <div className="text-[14px] sm:text-[15px] font-bold text-indigo-950 flex items-center gap-2 flex-wrap">
                  <CalendarClock size={15} className="text-indigo-600 shrink-0" />
                  <span>지출 예정 (시뮬레이션)</span>
                  {activeSimEntries.length > 0 && (
                    <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-white border border-indigo-200/80 text-indigo-700">
                      미정산 {activeSimEntries.length}건 · {formatN(activeSimTotal)}원
                    </span>
                  )}
                  {activeBidSavingEntries.length > 0 && (
                    <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-violet-50 border border-violet-200/80 text-violet-800 inline-flex items-center gap-1">
                      <Lock size={11} className="text-violet-600" />
                      낙찰차액 {activeBidSavingEntries.length}건 · {formatN(activeBidSavingTotal)}원
                    </span>
                  )}
                </div>
                {onAddSimEntryForCategory && (
                  <button
                    type="button"
                    onClick={() => onAddSimEntryForCategory(cat)}
                    className="text-xs font-bold px-2.5 py-1 rounded-md bg-white hover:bg-indigo-50 border border-indigo-200/80 text-indigo-700 flex items-center gap-1 transition-colors cursor-pointer w-fit"
                  >
                    <Plus size={12} /> 예정 추가
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {catSimEntries.map((sim) => {
                  const isSettled = sim.status === 'SETTLED';
                  const isDaily = sim.actionType === 'daily_expense';
                  const isBidSaving = sim.actionType === 'bid_saving';
                  return (
                    <div
                      key={sim.id}
                      className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 px-3 rounded-lg border transition-colors ${
                        isSettled
                          ? 'bg-slate-50/80 border-slate-200/70 opacity-75'
                          : isBidSaving
                            ? 'bg-white border-violet-200/80 hover:border-violet-300'
                            : 'bg-white border-indigo-100 hover:border-indigo-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border shrink-0 ${
                            isSettled
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                              : isDaily
                                ? 'bg-amber-50 text-amber-800 border-amber-200/80'
                                : isBidSaving
                                  ? 'bg-violet-50 text-violet-800 border-violet-200/80'
                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
                          }`}
                        >
                          {isSettled ? '정산완료' : isDaily ? '일상경비 예정' : isBidSaving ? '낙찰차액 · 유보' : '일반 예정'}
                        </span>
                        <span className={`text-sm font-bold truncate ${isSettled ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                          {sim.name}
                        </span>
                        <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                          {formatN(sim.unitPrice)} × {sim.quantity}
                        </span>
                        {sim.memo && (
                          <span className="text-xs text-slate-500 truncate max-w-[260px]" title={sim.memo}>
                            · {sim.memo}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-2 shrink-0">
                        <span className={`text-sm font-black font-mono tabular-nums ${isBidSaving ? 'text-violet-700' : 'text-slate-900'}`}>
                          {formatN(sim.amount)}원
                        </span>
                        {!isSettled && (
                          <div className="flex items-center gap-1">
                            {!isBidSaving && onSettleSimEntry && (
                              <button
                                type="button"
                                onClick={() => onSettleSimEntry(sim.id)}
                                className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 text-emerald-800 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                title="실지출 정산 전환"
                              >
                                <CheckCircle2 size={12} /> 실지출 전환
                              </button>
                            )}
                            {onEditSimEntry && (
                              <button
                                type="button"
                                onClick={() => onEditSimEntry(sim)}
                                className="p-1.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                                title="예정 항목 수정"
                              >
                                <Pencil size={13} />
                              </button>
                            )}
                            {onDeleteSimEntry && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`'${sim.name}' 지출 예정 항목을 삭제할까요?`)) {
                                    onDeleteSimEntry(sim.id);
                                  }
                                }}
                                className="p-1.5 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                                title="예정 항목 삭제"
                              >
                                <Trash2 size={13} />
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

          {/* Funding Splits (Basis Tab) */}
          {detailTab === 'basis' && basisCount === 0 && (
            <div className="py-5 px-4 bg-slate-50/70 border border-slate-200/70 rounded-xl text-center text-xs font-semibold text-slate-400">
              등록 산출기초 · 재원 내역 없음
            </div>
          )}

          {detailTab === 'basis' && cat.fundingSplits && cat.fundingSplits.length > 0 && (
            <div className="bg-slate-50/50 border border-slate-200/70 rounded-xl p-4">
              <div className="text-[14px] font-bold text-slate-600 mb-2 flex items-center gap-1.5"><FileCheck size={14} className="text-slate-400"/> 재원 분할 내역</div>
              <div className="divide-y divide-slate-200/50">
                {cat.fundingSplits.map((split, splitIdx) => {
                  const splitRatio = cat.totalBudget > 0 ? (split.amount / cat.totalBudget) * 100 : 0;
                  return (
                    <div key={splitIdx} className="flex justify-between items-center text-[13px] py-1.5 first:pt-0 last:pb-0">
                      <div className="flex items-center gap-2">
                        <div className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                        <span className="font-semibold text-slate-700">{split.source.replace('구비(자체)', '구비')}</span>
                        <span className="text-xs bg-white border border-slate-200/80 text-slate-500 px-2 py-0.5 rounded font-mono tabular-nums">{splitRatio.toFixed(1)}%</span>
                      </div>
                      <span className="font-bold text-slate-900 font-mono tabular-nums">{formatN(split.amount)}원</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const BudgetCategoryCardItem = React.memo<BudgetCategoryCardItemProps>(
  BudgetCategoryCardItemComponent,
  areBudgetCategoryCardItemPropsEqual
);

BudgetCategoryCardItem.displayName = 'BudgetCategoryCardItem';
