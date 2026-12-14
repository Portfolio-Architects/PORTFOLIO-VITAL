'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import { BudgetCategory, BudgetEntry, BudgetFocusTarget } from '@/types';
import { acquireBodyScrollLock } from '@/lib/scroll-lock';

const MONTH_KEYS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const MONTH_LABEL_MAP: Record<string, string> = {
  Jan: '1월', Feb: '2월', Mar: '3월', Apr: '4월', May: '5월', Jun: '6월',
  Jul: '7월', Aug: '8월', Sep: '9월', Oct: '10월', Nov: '11월', Dec: '12월',
};

type SheetMode = 'actual' | 'planned';
type ActionFilter = 'all' | 'general' | 'daily_expense' | 'other';

export interface MonthlyExecutionRowSummary {
  name: string;
  monthly?: number;
  cumulative?: number;
  cumulativeRate?: number;
  planMonthly?: number;
}

export interface MonthlyExecutionSideSheetProps {
  monthKey: string | null;
  initialMode?: SheetMode;
  selectedProject: string;
  filteredCategories: BudgetCategory[];
  budgetEntries: BudgetEntry[];
  monthlyExecutionData: MonthlyExecutionRowSummary[];
  onSelectMonth: (nextMonthKey: string, mode?: SheetMode) => void;
  onClose: () => void;
  onNavigateBudget?: (target: BudgetFocusTarget) => void;
}

interface EnrichedMonthlyEntry {
  entry: BudgetEntry;
  category?: BudgetCategory;
  detailedProject: string;
  statItem: string;
  signedAmount: number;
  actionLabel: string;
  actionBucket: 'general' | 'daily_expense' | 'other';
  actionBadgeClass: string;
}

function parseMonthIndex(dateStr?: string): number {
  if (!dateStr || dateStr.length < 7 || dateStr.charCodeAt(4) !== 45) return -1;
  return (dateStr.charCodeAt(5) - 48) * 10 + (dateStr.charCodeAt(6) - 48) - 1;
}

function formatShortDate(dateStr?: string): string {
  if (!dateStr || dateStr.length < 10) return '-';
  return `${dateStr.slice(5, 7)}.${dateStr.slice(8, 10)}`;
}

function resolveProjectLabel(cat?: BudgetCategory): string {
  if (!cat) return '기타 사업';
  return (
    cat.detailedProject?.trim() ||
    cat.unitProject?.trim() ||
    cat.policyProject?.trim() ||
    cat.name?.trim() ||
    '기타 사업'
  );
}

function resolveStatLabel(cat?: BudgetCategory): string {
  if (!cat) return '기타 통계목';
  return (
    cat.statItem?.trim() ||
    cat.name?.trim() ||
    cat.formationItem?.trim() ||
    '기타 통계목'
  );
}

function getActionMeta(entry: BudgetEntry): {
  label: string;
  bucket: 'general' | 'daily_expense' | 'other';
  badgeClass: string;
} {
  if (entry.isPlanned) {
    return {
      label: entry.actionType === 'daily_expense' ? '일상예정' : '지출예정',
      bucket: entry.actionType === 'daily_expense' ? 'daily_expense' : 'general',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  switch (entry.actionType) {
    case 'daily_expense':
      return {
        label: '일상경비',
        bucket: 'daily_expense',
        badgeClass: 'bg-teal-50 text-[#0a7672] border-teal-200',
      };
    case 'transfer':
      return {
        label: entry.transferDirection === 'out' ? '전용출' : '전용입',
        bucket: 'other',
        badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
      };
    case 'correction':
      return {
        label: '정정',
        bucket: 'other',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      };
    case 'bid_saving':
      return {
        label: '낙찰유보',
        bucket: 'other',
        badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
      };
    default:
      return {
        label: '일반지출',
        bucket: 'general',
        badgeClass: 'bg-[#e8f0f9] text-[#0a3b78] border-[#b8cce4]',
      };
  }
}

export function MonthlyExecutionSideSheet({
  monthKey,
  initialMode = 'actual',
  selectedProject,
  filteredCategories,
  budgetEntries,
  monthlyExecutionData,
  onSelectMonth,
  onClose,
  onNavigateBudget,
}: MonthlyExecutionSideSheetProps) {
  const [sheetMode, setSheetMode] = useState<SheetMode>(initialMode);
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});

  // Reset local filters cleanly when target month or requested mode changes
  const resetKey = `${monthKey ?? ''}:${initialMode}`;
  const [prevResetKey, setPrevResetKey] = useState(resetKey);
  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    setSheetMode(initialMode);
    setActionFilter('all');
    setSearchTerm('');
    setCollapsedProjects({});
  }

  const isOpen = monthKey !== null;

  useEffect(() => {
    if (!isOpen) return;

    const releaseScrollLock = acquireBodyScrollLock();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const monthIdx = monthKey ? MONTH_KEYS.indexOf(monthKey as (typeof MONTH_KEYS)[number]) : -1;

  const { actualEntries, plannedEntries, actualTotal, plannedTotal, generalCount, dailyCount } = useMemo(() => {
    if (monthIdx < 0) {
      return {
        actualEntries: [] as EnrichedMonthlyEntry[],
        plannedEntries: [] as EnrichedMonthlyEntry[],
        actualTotal: 0,
        plannedTotal: 0,
        generalCount: 0,
        dailyCount: 0,
      };
    }

    const categoryMap = new Map<string, BudgetCategory>();
    for (let i = 0; i < filteredCategories.length; i++) {
      categoryMap.set(filteredCategories[i].id, filteredCategories[i]);
    }

    const actuals: EnrichedMonthlyEntry[] = [];
    const planneds: EnrichedMonthlyEntry[] = [];
    let sumActual = 0;
    let sumPlanned = 0;
    let cntGeneral = 0;
    let cntDaily = 0;

    for (let i = 0; i < budgetEntries.length; i++) {
      const e = budgetEntries[i];
      const cat = categoryMap.get(e.categoryId);
      if (!cat) continue;
      if (parseMonthIndex(e.date) !== monthIdx) continue;

      if (!e.isPlanned && e.actionType !== 'settle' && e.actionType !== 'issuance' && e.actionType !== 'bid_saving') {
        const signedAmount =
          e.actionType === 'transfer'
            ? e.transferDirection === 'out'
              ? e.amount
              : -e.amount
            : e.amount;
        const meta = getActionMeta(e);
        if (meta.bucket === 'general') cntGeneral += 1;
        else if (meta.bucket === 'daily_expense') cntDaily += 1;
        sumActual += signedAmount;
        actuals.push({
          entry: e,
          category: cat,
          detailedProject: resolveProjectLabel(cat),
          statItem: resolveStatLabel(cat),
          signedAmount,
          actionLabel: meta.label,
          actionBucket: meta.bucket,
          actionBadgeClass: meta.badgeClass,
        });
      } else if (e.isPlanned && !e.isSettled && e.actionType !== 'bid_saving') {
        const meta = getActionMeta(e);
        sumPlanned += e.amount;
        planneds.push({
          entry: e,
          category: cat,
          detailedProject: resolveProjectLabel(cat),
          statItem: resolveStatLabel(cat),
          signedAmount: e.amount,
          actionLabel: meta.label,
          actionBucket: meta.bucket,
          actionBadgeClass: meta.badgeClass,
        });
      }
    }

    const byProjectDateAmount = (a: EnrichedMonthlyEntry, b: EnrichedMonthlyEntry) => {
      // 1순위: 세부사업명 가나다순
      const projectCmp = a.detailedProject.localeCompare(b.detailedProject, 'ko-KR');
      if (projectCmp !== 0) return projectCmp;
      // 2순위: 집행일자 최신순
      const dateCmp = (b.entry.date || '').localeCompare(a.entry.date || '');
      if (dateCmp !== 0) return dateCmp;
      // 3순위: 금액 고액순
      const absAmtCmp = Math.abs(b.signedAmount) - Math.abs(a.signedAmount);
      if (absAmtCmp !== 0) return absAmtCmp;
      return b.signedAmount - a.signedAmount;
    };
    actuals.sort(byProjectDateAmount);
    planneds.sort(byProjectDateAmount);

    return {
      actualEntries: actuals,
      plannedEntries: planneds,
      actualTotal: sumActual,
      plannedTotal: sumPlanned,
      generalCount: cntGeneral,
      dailyCount: cntDaily,
    };
  }, [filteredCategories, budgetEntries, monthIdx]);

  const activeBaseList = sheetMode === 'planned' ? plannedEntries : actualEntries;

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeBaseList.filter((item) => {
      if (actionFilter !== 'all' && item.actionBucket !== actionFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = `${item.entry.purpose || ''} ${item.detailedProject} ${item.statItem} ${item.entry.docRegNum || ''} ${item.entry.memo || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [activeBaseList, actionFilter, searchTerm]);

  const { groupedByProject, filteredTotal } = useMemo(() => {
    const groups: Array<{
      detailedProject: string;
      items: EnrichedMonthlyEntry[];
      subtotal: number;
    }> = [];
    let total = 0;

    for (let i = 0; i < filteredList.length; i++) {
      const item = filteredList[i];
      total += item.signedAmount;
      const lastGroup = groups[groups.length - 1];
      if (lastGroup && lastGroup.detailedProject === item.detailedProject) {
        lastGroup.items.push(item);
        lastGroup.subtotal += item.signedAmount;
      } else {
        groups.push({
          detailedProject: item.detailedProject,
          items: [item],
          subtotal: item.signedAmount,
        });
      }
    }

    return { groupedByProject: groups, filteredTotal: total };
  }, [filteredList]);

  const toggleProjectGroup = (projectName: string) => {
    setCollapsedProjects((prev) => ({
      ...prev,
      [projectName]: !prev[projectName],
    }));
  };

  if (!isOpen || monthIdx < 0) return null;

  const monthLabel = MONTH_LABEL_MAP[monthKey] || monthKey;
  const rowMeta = monthlyExecutionData.find((r) => r.name === monthKey);
  const canPrev = monthIdx > 0;
  const canNext = monthIdx < MONTH_KEYS.length - 1;

  const handleStepMonth = (delta: -1 | 1) => {
    const nextIdx = monthIdx + delta;
    if (nextIdx < 0 || nextIdx >= MONTH_KEYS.length) return;
    const nextKey = MONTH_KEYS[nextIdx];
    const nextRow = monthlyExecutionData.find((r) => r.name === nextKey);
    const nextMode: SheetMode =
      nextRow && nextRow.cumulativeRate === undefined && (nextRow.planMonthly || 0) > 0
        ? 'planned'
        : 'actual';
    onSelectMonth(nextKey, nextMode);
  };

  const hasOtherAction = activeBaseList.some((item) => item.actionBucket === 'other');

  return (
    <div
      data-testid="monthly-detail-backdrop"
      className="fixed inset-0 z-[100] flex justify-end modal-backdrop"
      onClick={onClose}
    >
      <aside
        id="monthly-execution-side-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${monthLabel} 예산 사용내역`}
        data-testid="monthly-execution-side-sheet"
        className="w-full sm:w-[560px] md:w-[640px] max-w-full h-full bg-white border-l border-slate-300 shadow-lg flex flex-col text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Official Gangnam Blue Header Bar */}
        <div className="px-4 py-2.5 bg-[#0d4e9c] text-white border-b-2 border-[#04b4ae] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-[#04b4ae] shrink-0" />
            <h2 className="text-sm font-bold text-white tracking-tight truncate">
              {monthLabel} 예산 사용내역
            </h2>
            <span className="px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[#0a3b78] text-white border border-white/20 truncate max-w-[180px]">
              {selectedProject === 'ALL' ? '전체 사업' : selectedProject}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="monthly-sheet-prev"
              onClick={() => handleStepMonth(-1)}
              disabled={!canPrev}
              aria-label="이전 월"
              title="이전 월"
              className="inline-flex items-center justify-center w-7 h-7 rounded-[2px] bg-[#0a3b78] hover:bg-[#082e5e] text-white border border-white/20 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="monthly-sheet-next"
              onClick={() => handleStepMonth(1)}
              disabled={!canNext}
              aria-label="다음 월"
              title="다음 월"
              className="inline-flex items-center justify-center w-7 h-7 rounded-[2px] bg-[#0a3b78] hover:bg-[#082e5e] text-white border border-white/20 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="monthly-sheet-close"
              onClick={onClose}
              aria-label="사용내역 닫기"
              title="닫기 (Esc)"
              className="inline-flex items-center gap-1 px-2.5 h-7 ml-1 rounded-[2px] bg-[#0a3b78] hover:bg-[#082e5e] text-white border border-white/20 text-xs font-bold transition-colors cursor-pointer"
            >
              <span>닫기</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* e-Hojo+ Monthly Summary Strip */}
        <div className="px-4 py-3 bg-[var(--gov-panel-header)] border-b border-slate-200 shrink-0">
          <table className="gov-table">
            <thead>
              <tr>
                <th scope="col" className="w-1/3 text-center text-[11px]">
                  {sheetMode === 'planned' ? '당월 예정액' : '당월 집행액'}
                </th>
                <th scope="col" className="w-1/3 text-center text-[11px]">집행 건수</th>
                <th scope="col" className="w-1/3 text-center text-[11px]">누적 소진율</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="bg-white text-right py-1.5 px-2.5">
                  <span
                    data-testid="monthly-sheet-total"
                    className="text-[14px] font-bold font-mono tabular-nums text-[#0a3b78]"
                  >
                    {(sheetMode === 'planned' ? plannedTotal : actualTotal).toLocaleString()}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500 ml-0.5">원</span>
                </td>
                <td className="bg-white text-center py-1.5 px-2">
                  <span
                    data-testid="monthly-sheet-count"
                    className="text-[13px] font-bold font-mono tabular-nums text-slate-900"
                  >
                    {activeBaseList.length}건
                  </span>
                  {sheetMode === 'actual' && (generalCount > 0 || dailyCount > 0) && (
                    <span className="block text-[10.5px] font-mono tabular-nums text-slate-500">
                      일반 {generalCount} · 일상 {dailyCount}
                    </span>
                  )}
                </td>
                <td className="bg-white text-right py-1.5 px-2.5">
                  <span className="text-[13.5px] font-bold font-mono tabular-nums text-slate-900">
                    {rowMeta?.cumulativeRate !== undefined ? `${Number(rowMeta.cumulativeRate).toFixed(1)}%` : '-'}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Mode Tabs + Filter & Search Toolbar */}
        <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-col gap-2 shrink-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-[2px] border border-slate-300 overflow-hidden">
              <button
                type="button"
                data-testid="monthly-sheet-mode-actual"
                aria-pressed={sheetMode === 'actual'}
                onClick={() => {
                  setSheetMode('actual');
                  setActionFilter('all');
                }}
                className={`px-2.5 py-1 text-[11.5px] font-bold cursor-pointer transition-colors ${
                  sheetMode === 'actual'
                    ? 'bg-[#0d4e9c] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                실집행 ({actualEntries.length})
              </button>
              <button
                type="button"
                data-testid="monthly-sheet-mode-planned"
                aria-pressed={sheetMode === 'planned'}
                onClick={() => {
                  setSheetMode('planned');
                  setActionFilter('all');
                }}
                className={`px-2.5 py-1 text-[11.5px] font-bold border-l border-slate-300 cursor-pointer transition-colors ${
                  sheetMode === 'planned'
                    ? 'bg-[#0d4e9c] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                예정 ({plannedEntries.length})
              </button>
            </div>

            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: 'general', label: '일반지출' },
                  { id: 'daily_expense', label: '일상경비' },
                  ...(hasOtherAction ? [{ id: 'other', label: '전용·정정' }] : []),
                ] as Array<{ id: ActionFilter; label: string }>
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={actionFilter === chip.id}
                  onClick={() => setActionFilter(chip.id)}
                  className={`px-2 py-0.5 text-[11px] font-bold rounded-[2px] border cursor-pointer transition-colors ${
                    actionFilter === chip.id
                      ? 'bg-[#e8f0f9] text-[#0a3b78] border-[#0d4e9c]'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="지출내역 · 사업 · 통계목 · 문서번호 검색"
              aria-label="월별 예산 사용내역 검색"
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-[2px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0d4e9c]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="검색어 지우기"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Entry Ledger */}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 bg-white">
          {filteredList.length === 0 ? (
            <div
              data-testid="monthly-sheet-empty"
              className="h-44 flex flex-col items-center justify-center border border-slate-200 bg-[var(--gov-panel-header)] text-slate-500 text-xs font-semibold"
            >
              {monthLabel} {sheetMode === 'planned' ? '예정 내역' : '집행 내역'} 없음
            </div>
          ) : (
            <table data-testid="monthly-sheet-table" className="gov-table">
              <thead>
                <tr>
                  <th scope="col" className="w-[54px] text-center">일자</th>
                  <th scope="col" className="text-left">내역 · 통계목</th>
                  <th scope="col" className="w-[62px] text-center">구분</th>
                  <th scope="col" className="w-[106px] text-right">금액(원)</th>
                </tr>
              </thead>
              <tbody>
                {groupedByProject.map((group, groupIdx) => {
                  const isCollapsed = Boolean(collapsedProjects[group.detailedProject]);
                  return (
                    <React.Fragment key={group.detailedProject}>
                      {/* 세부사업 분류 헤더 행 */}
                      <tr
                        data-testid="monthly-sheet-group-header"
                        className={`!bg-[var(--gov-panel-header)] ${groupIdx > 0 ? 'border-t-2 border-t-slate-300' : ''}`}
                      >
                        <td colSpan={4} className="!p-0">
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            onClick={() => toggleProjectGroup(group.detailedProject)}
                            className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[var(--gov-table-hover)] transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 min-w-0">
                              {isCollapsed ? (
                                <ChevronRight className="w-3.5 h-3.5 text-[#0d4e9c] shrink-0" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-[#0d4e9c] shrink-0" />
                              )}
                              <span className="w-1.5 h-1.5 bg-[#0d4e9c] shrink-0" aria-hidden="true" />
                              <span className="text-[12px] font-extrabold text-[#0a3b78] truncate">
                                {group.detailedProject}
                              </span>
                              <span className="px-1.5 py-0.5 text-[10px] font-bold font-mono tabular-nums rounded-[2px] bg-white text-[#0a3b78] border border-[#b8cce4] shrink-0">
                                {group.items.length}건
                              </span>
                            </span>
                            <span className="text-[12px] font-extrabold font-mono tabular-nums text-[#0a3b78] whitespace-nowrap shrink-0">
                              소계 {group.subtotal.toLocaleString()}원
                            </span>
                          </button>
                        </td>
                      </tr>

                      {/* 소속 집행 내역 행 */}
                      {!isCollapsed &&
                        group.items.map((item) => {
                          const { entry } = item;
                          return (
                            <tr key={entry.id} data-testid="monthly-sheet-entry-row">
                              <td className="text-center font-mono tabular-nums text-[11.5px] text-slate-600 align-top">
                                {formatShortDate(entry.date)}
                              </td>
                              <td className="align-top">
                                <div className="flex items-start justify-between gap-1.5">
                                  <span className="text-[12.5px] font-bold text-slate-900 break-words leading-snug">
                                    {entry.purpose || '내역 미기재'}
                                  </span>
                                  {onNavigateBudget && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onNavigateBudget({
                                          detailedProject: item.detailedProject,
                                          statItem: item.statItem,
                                          categoryId: entry.categoryId,
                                          subView: entry.isPlanned ? 'plan' : 'categories',
                                        });
                                      }}
                                      title="예산관리 과목 이동"
                                      aria-label={`${item.statItem} 예산관리 이동`}
                                      className="p-0.5 text-slate-400 hover:text-[#0d4e9c] shrink-0 cursor-pointer"
                                    >
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                  <span>{item.statItem}</span>
                                  {entry.docRegNum && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono tabular-nums text-slate-500">{entry.docRegNum}</span>
                                    </>
                                  )}
                                </div>
                                {entry.memo && (
                                  <div className="mt-0.5 text-[10.5px] text-slate-400 truncate max-w-[320px]" title={entry.memo}>
                                    {entry.memo}
                                  </div>
                                )}
                              </td>
                              <td className="text-center align-top">
                                <span
                                  className={`inline-block px-1.5 py-0.5 text-[10px] font-bold rounded-[2px] border whitespace-nowrap ${item.actionBadgeClass}`}
                                >
                                  {item.actionLabel}
                                </span>
                              </td>
                              <td
                                className={`text-right font-mono tabular-nums font-bold text-[12.5px] align-top whitespace-nowrap ${
                                  item.signedAmount < 0 ? 'text-emerald-700' : 'text-slate-900'
                                }`}
                              >
                                {item.signedAmount.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[var(--gov-table-header)] font-bold border-t-2 border-slate-300">
                  <td colSpan={2} className="text-left text-[#0a3b78]">
                    합계 ({groupedByProject.length}개 사업 · {filteredList.length}건)
                  </td>
                  <td colSpan={2} className="text-right font-mono tabular-nums text-[#0a3b78]">
                    {filteredTotal.toLocaleString()}원
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </aside>
    </div>
  );
}

export default MonthlyExecutionSideSheet;
