'use client';

import React, { useMemo, useState, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Check,
  ShieldAlert,
  Lock,
  CalendarClock,
  ChevronRight,
  ChevronDown,
  ChevronsUpDown,
  ChevronsDownUp,
} from 'lucide-react';
import {
  BudgetEquationModel,
  CategoryEquationMetrics,
  EquationMetrics,
  ProjectEquationGroup,
} from '@/lib/budget/budget-equation';
import { BudgetQuickFilter, BudgetSortMode } from '@/hooks/useBudgetFilters';

export type BudgetScopeSelection =
  | { level: 'ALL' }
  | { level: 'PROJECT'; detailedProject: string }
  | { level: 'CATEGORY'; categoryId: string };

export interface BudgetScopeNavigatorProps {
  model: BudgetEquationModel;
  totalCategoriesCount: number;
  selection: BudgetScopeSelection;
  onSelect: (next: BudgetScopeSelection) => void;
  focusedCategoryId: string | null;
  searchTerm: string;
  onSearchChange: (value: string) => void;
  filterMonth: string;
  onFilterMonthChange: (value: string) => void;
  quickFilter: BudgetQuickFilter;
  onQuickFilterChange: (next: BudgetQuickFilter) => void;
  sortMode: BudgetSortMode;
  onSortModeChange: (next: BudgetSortMode) => void;
  plannedCatCount: number;
  dailyCatCount: number;
  hasActiveFilters: boolean;
  savedFilterNotice: string | null;
  onSaveFilters: () => void;
  onResetFilters: () => void;
}

function formatN(n: number): string {
  return Math.round(n).toLocaleString('ko-KR');
}

export function ProportionalStackBar({
  metrics,
  size = 'sm',
}: {
  metrics: EquationMetrics;
  size?: 'xs' | 'sm' | 'lg';
}) {
  const heightClass = size === 'lg' ? 'h-3.5' : size === 'sm' ? 'h-2' : 'h-1.5';
  const genW = Math.max(0, Math.min(100, metrics.actualGeneralPct));
  const dailyW = Math.max(0, Math.min(100 - genW, metrics.actualDailyPct));
  const plannedW = Math.max(0, Math.min(100 - genW - dailyW, metrics.appliedPlannedPct));
  const reserveW = Math.max(0, Math.min(100 - genW - dailyW - plannedW, metrics.reservePct));

  return (
    <div
      className={`w-full ${heightClass} bg-[#e9edf2] rounded-[2px] overflow-hidden flex`}
      title={`일반지출 ${metrics.generalPct.toFixed(1)}% · 일상경비지급 ${metrics.dailyPct.toFixed(1)}%${
        metrics.reserveTotal > 0 ? ` · 유보 ${metrics.reservePct.toFixed(1)}%` : ''
      } · 잔액 ${metrics.remainingPct.toFixed(1)}%`}
    >
      {genW > 0 && <div className="h-full bg-[#0d4e9c]" style={{ width: `${genW}%` }} />}
      {dailyW > 0 && <div className="h-full bg-[#04b4ae]" style={{ width: `${dailyW}%` }} />}
      {plannedW > 0 && (
        <div
          className="h-full"
          style={{
            width: `${plannedW}%`,
            backgroundImage:
              'repeating-linear-gradient(-45deg, #2a68b3, #2a68b3 3px, #a8c7ec 3px, #a8c7ec 6px)',
          }}
        />
      )}
      {reserveW > 0 && <div className="h-full bg-[#534982]" style={{ width: `${reserveW}%` }} />}
    </div>
  );
}

const BudgetScopeNavigatorComponent: React.FC<BudgetScopeNavigatorProps> = ({
  model,
  totalCategoriesCount,
  selection,
  onSelect,
  focusedCategoryId,
  searchTerm,
  onSearchChange,
  filterMonth,
  onFilterMonthChange,
  quickFilter,
  onQuickFilterChange,
  sortMode,
  onSortModeChange,
  plannedCatCount,
  dailyCatCount,
  hasActiveFilters,
  savedFilterNotice,
  onSaveFilters,
  onResetFilters,
}) => {
  const distinctPolicies = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < model.projectList.length; i++) {
      set.add(model.projectList[i].policyProject);
    }
    return Array.from(set);
  }, [model.projectList]);

  const sortedFlatCategories = useMemo<CategoryEquationMetrics[]>(() => {
    if (sortMode === 'project') return [];
    const copy = [...model.categoryList];
    if (sortMode === 'remaining') {
      copy.sort((a, b) => b.totalRemaining - a.totalRemaining);
    } else {
      copy.sort((a, b) => a.executionRate - b.executionRate);
    }
    return copy;
  }, [model.categoryList, sortMode]);

  const projectsByPolicy = useMemo(() => {
    const map = new Map<string, ProjectEquationGroup[]>();
    for (let i = 0; i < model.projectList.length; i++) {
      const p = model.projectList[i];
      let arr = map.get(p.policyProject);
      if (!arr) {
        arr = [];
        map.set(p.policyProject, arr);
      }
      arr.push(p);
    }
    return Array.from(map.entries());
  }, [model.projectList]);

  const isAllSelected = selection.level === 'ALL';

  const selectedProjectName = useMemo(() => {
    if (selection.level === 'CATEGORY') {
      return model.categoryMap.get(selection.categoryId)?.detailedProject ?? null;
    }
    if (selection.level === 'PROJECT') {
      return selection.detailedProject;
    }
    return null;
  }, [selection, model.categoryMap]);

  // Collapse detailed project groups by default; auto-expand only an explicitly targeted project on initial deep-link
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    if (selectedProjectName) {
      initial.add(selectedProjectName);
    }
    return initial;
  });
  const [filterCollapsedProjects, setFilterCollapsedProjects] = useState<Set<string>>(
    () => new Set()
  );

  const selectionSyncKey = `${selection.level}:${
    selection.level === 'CATEGORY'
      ? selection.categoryId
      : selection.level === 'PROJECT'
        ? selection.detailedProject
        : ''
  }:${selectedProjectName ?? ''}`;
  const [prevSelectionSyncKey, setPrevSelectionSyncKey] = useState<string>(selectionSyncKey);
  if (selectionSyncKey !== prevSelectionSyncKey) {
    setPrevSelectionSyncKey(selectionSyncKey);
    if (selectedProjectName) {
      if (!expandedProjects.has(selectedProjectName)) {
        const next = new Set(expandedProjects);
        next.add(selectedProjectName);
        setExpandedProjects(next);
      }
      if (filterCollapsedProjects.has(selectedProjectName)) {
        const next = new Set(filterCollapsedProjects);
        next.delete(selectedProjectName);
        setFilterCollapsedProjects(next);
      }
    }
  }

  const isFilterAutoExpanded = searchTerm.trim().length > 0 || quickFilter !== 'all';
  const filterAutoKey = `${searchTerm.trim()}::${quickFilter}`;
  const [prevFilterAutoKey, setPrevFilterAutoKey] = useState<string>(filterAutoKey);
  if (filterAutoKey !== prevFilterAutoKey) {
    setPrevFilterAutoKey(filterAutoKey);
    if (filterCollapsedProjects.size > 0) {
      setFilterCollapsedProjects(new Set());
    }
  }

  const isProjectExpanded = useCallback(
    (detailedProject: string) =>
      isFilterAutoExpanded
        ? !filterCollapsedProjects.has(detailedProject)
        : expandedProjects.has(detailedProject),
    [isFilterAutoExpanded, filterCollapsedProjects, expandedProjects]
  );

  const setProjectExpanded = useCallback(
    (detailedProject: string, nextOpen: boolean) => {
      if (isFilterAutoExpanded) {
        setFilterCollapsedProjects((prev) => {
          const next = new Set(prev);
          if (nextOpen) next.delete(detailedProject);
          else next.add(detailedProject);
          return next;
        });
      } else {
        setExpandedProjects((prev) => {
          const next = new Set(prev);
          if (nextOpen) next.add(detailedProject);
          else next.delete(detailedProject);
          return next;
        });
      }
    },
    [isFilterAutoExpanded]
  );

  const allExpanded = useMemo(
    () =>
      model.projectList.length > 0 &&
      model.projectList.every((g) => isProjectExpanded(g.detailedProject)),
    [model.projectList, isProjectExpanded]
  );

  const handleToggleAllProjects = useCallback(() => {
    if (allExpanded) {
      if (isFilterAutoExpanded) {
        setFilterCollapsedProjects(new Set(model.projectList.map((g) => g.detailedProject)));
      } else {
        setExpandedProjects(new Set());
      }
    } else if (isFilterAutoExpanded) {
      setFilterCollapsedProjects(new Set());
    } else {
      setExpandedProjects(new Set(model.projectList.map((g) => g.detailedProject)));
    }
  }, [allExpanded, isFilterAutoExpanded, model.projectList]);

  const handleProjectHeaderClick = useCallback(
    (detailedProject: string, isProjSelected: boolean, isExpanded: boolean) => {
      if (isProjSelected && isExpanded) {
        setProjectExpanded(detailedProject, false);
        return;
      }
      if (!isExpanded) {
        setProjectExpanded(detailedProject, true);
      }
      if (!isProjSelected) {
        onSelect({ level: 'PROJECT', detailedProject });
      }
    },
    [onSelect, setProjectExpanded]
  );

  const renderCategoryRow = (item: CategoryEquationMetrics, showProjectPrefix: boolean) => {
    const isSelected = selection.level === 'CATEGORY' && selection.categoryId === item.categoryId;
    const isFocused = focusedCategoryId === item.categoryId;

    return (
      <button
        key={item.categoryId}
        type="button"
        data-testid={`budget-category-card-${item.categoryId}`}
        data-focused={isFocused ? 'true' : undefined}
        aria-current={isSelected ? 'true' : undefined}
        onClick={() => onSelect({ level: 'CATEGORY', categoryId: item.categoryId })}
        className={`w-full text-left px-3 py-2 pl-4 border-b border-slate-100 border-l-[3px] transition-colors cursor-pointer grid grid-cols-[minmax(0,1fr)_88px] gap-2 items-center ${
          isSelected
            ? 'bg-[#e6eff9]/80 border-l-[#0d4e9c]'
            : isFocused
              ? 'bg-[#e6eff9]/50 border-l-[#0d4e9c]'
              : 'bg-white hover:bg-[#f5f7fa] border-l-transparent'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[12.5px] font-bold text-[#253242] truncate">
              {showProjectPrefix ? `${item.detailedProject} · ${item.statItem}` : item.statItem}
            </span>
            {item.isDeficit && (
              <ShieldAlert size={12} className="text-[#b2313f] shrink-0" aria-label="초과 경고" />
            )}
            {item.hasPlanned && (
              <CalendarClock size={11} className="text-[#0d4e9c] shrink-0" aria-label="예정 보유" />
            )}
            {item.reserveTotal > 0 && (
              <Lock size={11} className="text-[#534982] shrink-0" aria-label="유보 보유" />
            )}
          </div>
          <div className="mt-1.5">
            <ProportionalStackBar metrics={item} size="xs" />
          </div>
        </div>

        <div className="text-right font-mono tabular-nums shrink-0">
          <div
            className={`text-[12px] font-extrabold leading-tight ${
              item.isDeficit
                ? 'text-[#b2313f]'
                : item.executionRate < 70 && item.totalRemaining > 0
                  ? 'text-[#9a5a12]'
                  : 'text-[#253242]'
            }`}
          >
            {item.executionRate.toFixed(1)}%
          </div>
          <div
            className={`text-[11px] font-bold leading-tight mt-0.5 ${
              item.totalRemaining < 0
                ? 'text-[#b2313f]'
                : item.totalRemaining > 0
                  ? 'text-[#1b6950]'
                  : 'text-[#748396]'
            }`}
          >
            {item.totalRemaining === 0 ? '완료' : `${formatN(item.totalRemaining)}원`}
          </div>
        </div>
      </button>
    );
  };

  return (
    <aside
      aria-label="예산 과목 목록"
      data-testid="budget-scope-navigator"
      className="bg-white border border-[#dfe3e8] border-t-2 border-t-[#253242] rounded-[2px] lg:sticky lg:top-[104px] lg:max-h-[calc(100vh-124px)] flex flex-col"
    >
      {/* Top Filter & Sort Control Box */}
      <div className="p-3 bg-[#f3f5f8] border-b border-[#dfe3e8] space-y-2 shrink-0">
        {/* Search Input */}
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-[#748396]">
            <Search size={14} />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="사업명 · 통계목 · 문서번호 · 집행자 검색"
            className="w-full pl-8 pr-7 py-1.5 bg-white border border-[#cbd2da] rounded-[2px] text-xs text-[#253242] placeholder-[#748396] focus:outline-none focus:border-[#0d4e9c]"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="검색어 지우기"
              className="absolute inset-y-0 right-0 pr-2 flex items-center text-[#748396] hover:text-[#253242] text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>

        {/* Row 2: Month + Quick Status Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 bg-white border border-[#cbd2da] rounded-[2px] px-2 py-1 text-[11.5px]">
            <span className="text-[#748396] font-bold">월별</span>
            <select
              aria-label="월별 필터"
              value={filterMonth}
              onChange={(e) => onFilterMonthChange(e.target.value)}
              className="bg-transparent font-bold text-[#253242] focus:outline-none cursor-pointer"
            >
              <option value="전체">전체</option>
              {Array.from({ length: 12 }, (_, i) => `${i + 1}월`).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            data-testid="quick-filter-planned"
            onClick={() => onQuickFilterChange(quickFilter === 'has_planned' ? 'all' : 'has_planned')}
            className={`px-2 py-1 rounded-[2px] text-[11.5px] font-bold border font-mono tabular-nums cursor-pointer transition-colors ${
              quickFilter === 'has_planned'
                ? 'bg-[#e6eff9] text-[#0a3b78] border-[#b3cae6]'
                : 'bg-white hover:bg-slate-50 text-[#536275] border-[#cbd2da]'
            }`}
          >
            예정 보유 {plannedCatCount}
          </button>

          <button
            type="button"
            data-testid="quick-filter-daily"
            onClick={() => onQuickFilterChange(quickFilter === 'has_daily' ? 'all' : 'has_daily')}
            className={`px-2 py-1 rounded-[2px] text-[11.5px] font-bold border font-mono tabular-nums cursor-pointer transition-colors ${
              quickFilter === 'has_daily'
                ? 'bg-[#e6f5f4] text-[#0a7672] border-[#a7dfd9]'
                : 'bg-white hover:bg-slate-50 text-[#536275] border-[#cbd2da]'
            }`}
          >
            일상경비 {dailyCatCount}
          </button>
        </div>

        {/* Row 3: Sort Modes + Save / Reset */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="inline-flex items-center gap-1" role="group" aria-label="목록 정렬">
            {(
              [
                { id: 'project', label: '세부사업별' },
                { id: 'remaining', label: '잔액순' },
                { id: 'rate', label: '집행률순' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`sort-mode-${opt.id}`}
                aria-pressed={sortMode === opt.id}
                onClick={() => onSortModeChange(opt.id)}
                className={`px-2 py-1 rounded-[2px] text-[11px] font-bold border cursor-pointer transition-colors ${
                  sortMode === opt.id
                    ? 'bg-[#253242] text-white border-[#253242]'
                    : 'bg-white hover:bg-slate-50 text-[#536275] border-[#cbd2da]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onSaveFilters}
              className="px-2 py-1 rounded-[2px] text-[11px] font-bold bg-white hover:bg-slate-50 text-[#253242] border border-[#cbd2da] cursor-pointer transition-colors"
            >
              필터 저장
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setExpandedProjects(new Set());
                  setFilterCollapsedProjects(new Set());
                  onResetFilters();
                }}
                className="px-2 py-1 rounded-[2px] text-[11px] font-bold bg-white hover:bg-slate-50 text-[#536275] border border-[#cbd2da] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RefreshCw size={10} /> 초기화
              </button>
            )}
          </div>
        </div>

        {savedFilterNotice && (
          <div
            role="status"
            data-testid="budget-filter-toast"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] bg-[#e8f4ef] border border-[#b7dccd] text-[#1b6950] text-[11px] font-bold"
          >
            <Check size={11} /> {savedFilterNotice}
          </div>
        )}
      </div>

      {/* Scrollable 3-Tier Scope List */}
      <div className="custom-scrollbar overflow-y-auto flex-1">
        {/* Pinned ALL / Filtered Summary Row */}
        <button
          type="button"
          data-testid="budget-scope-all"
          aria-current={isAllSelected ? 'true' : undefined}
          onClick={() => onSelect({ level: 'ALL' })}
          className={`w-full text-left px-3 py-2.5 border-b border-[#cbd2da] border-l-[3px] transition-colors cursor-pointer ${
            isAllSelected
              ? 'bg-[#e6eff9] border-l-[#0d4e9c]'
              : 'bg-[#f8f9fa] hover:bg-[#f2f4f7] border-l-transparent'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] font-extrabold text-[#253242]">
              {hasActiveFilters ? `필터 합계 (${model.categoryList.length})` : '전체 예산'}
            </span>
            <span
              className={`font-mono tabular-nums text-[12.5px] font-extrabold ${
                model.all.totalRemaining < 0 ? 'text-[#b2313f]' : 'text-[#1b6950]'
              }`}
            >
              잔액 {formatN(model.all.totalRemaining)}원
            </span>
          </div>
          <div className="my-1.5">
            <ProportionalStackBar metrics={model.all} size="xs" />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#536275]">
            <span>예산 {formatN(model.all.budget)}원</span>
            <span>
              집행 {model.all.executionRate.toFixed(1)}% · 미집행 {model.all.remainingPct.toFixed(1)}%
            </span>
          </div>
        </button>

        {/* Empty States */}
        {totalCategoriesCount === 0 ? (
          <div className="px-4 py-8 text-center text-xs font-bold text-[#748396]">
            등록 예산 과목 없음
          </div>
        ) : model.categoryList.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs font-bold text-[#748396]">
            조건 일치 예산 과목 없음
          </div>
        ) : sortMode === 'project' ? (
          <div>
            {model.projectList.length > 0 && (
              <div className="px-3 py-1.5 bg-[#f8f9fa] border-b border-[#dfe3e8] flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#748396] font-mono tabular-nums">
                  세부사업 {model.projectList.length}
                </span>
                <button
                  type="button"
                  data-testid="budget-scope-toggle-all"
                  onClick={handleToggleAllProjects}
                  className="inline-flex items-center gap-1 font-bold text-[#536275] hover:text-[#0d4e9c] cursor-pointer transition-colors"
                >
                  {allExpanded ? (
                    <>
                      <ChevronsDownUp size={12} /> 전체 접기
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown size={12} /> 전체 펼치기
                    </>
                  )}
                </button>
              </div>
            )}
            {projectsByPolicy.map(([policyName, projects]) => (
              <div key={policyName}>
                {distinctPolicies.length > 1 && (
                  <div className="px-3 py-1 bg-[#edf0f4] border-b border-[#dfe3e8] text-[11px] font-extrabold text-[#536275]">
                    {policyName}
                  </div>
                )}
                {projects.map((group) => {
                  const isProjSelected =
                    selection.level === 'PROJECT' &&
                    selection.detailedProject === group.detailedProject;
                  const isExpanded = isProjectExpanded(group.detailedProject);
                  const hasSelectedChild =
                    selection.level === 'CATEGORY' &&
                    group.categories.some((c) => c.categoryId === selection.categoryId);

                  return (
                    <div key={group.detailedProject}>
                      <div
                        className={`w-full border-b border-[#dfe3e8] border-l-[3px] flex items-stretch transition-colors ${
                          isProjSelected
                            ? 'bg-[#e6eff9] border-l-[#0d4e9c]'
                            : !isExpanded && hasSelectedChild
                              ? 'bg-[#e6eff9]/55 border-l-[#0d4e9c]/60'
                              : 'bg-[#f3f5f8] hover:bg-[#eaedf2] border-l-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          data-testid={`budget-scope-project-toggle-${group.detailedProject}`}
                          aria-expanded={isExpanded}
                          aria-label={`${group.detailedProject} ${isExpanded ? '접기' : '펼치기'}`}
                          onClick={() => setProjectExpanded(group.detailedProject, !isExpanded)}
                          className="pl-2 pr-1 py-2 flex items-center justify-center text-[#536275] hover:text-[#253242] cursor-pointer shrink-0"
                        >
                          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                        <button
                          type="button"
                          data-testid={`budget-scope-project-${group.detailedProject}`}
                          aria-current={isProjSelected ? 'true' : undefined}
                          aria-expanded={isExpanded}
                          onClick={() =>
                            handleProjectHeaderClick(
                              group.detailedProject,
                              isProjSelected,
                              isExpanded
                            )
                          }
                          className="flex-1 min-w-0 text-left pr-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[12px] font-extrabold text-[#253242] truncate">
                              {group.detailedProject}
                            </span>
                            <span className="text-[10.5px] font-mono tabular-nums font-bold text-[#748396] shrink-0">
                              {group.categories.length}
                            </span>
                            {group.metrics.isDeficit && (
                              <ShieldAlert
                                size={12}
                                className="text-[#b2313f] shrink-0"
                                aria-label="초과 경고"
                              />
                            )}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] font-bold shrink-0 text-[#536275]">
                            {group.metrics.executionRate.toFixed(1)}% ·{' '}
                            <span
                              className={
                                group.metrics.totalRemaining < 0
                                  ? 'text-[#b2313f]'
                                  : group.metrics.totalRemaining > 0
                                    ? 'text-[#0a7672]'
                                    : 'text-[#748396]'
                              }
                            >
                              {formatN(group.metrics.totalRemaining)}원
                            </span>
                          </span>
                        </button>
                      </div>
                      {isExpanded && group.categories.map((catEq) => renderCategoryRow(catEq, false))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div>{sortedFlatCategories.map((catEq) => renderCategoryRow(catEq, true))}</div>
        )}
      </div>
    </aside>
  );
};

export const BudgetScopeNavigator = React.memo(BudgetScopeNavigatorComponent);
BudgetScopeNavigator.displayName = 'BudgetScopeNavigator';
