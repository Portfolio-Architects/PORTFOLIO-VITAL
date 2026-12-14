import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { PieChart, Pie, Cell, Line, ReferenceLine, XAxis, YAxis, Tooltip as RechartsTooltip, Area, CartesianGrid, ComposedChart, ResponsiveContainer } from 'recharts';
import { ArrowLeft, ChevronDown, ChevronRight, Table2, TrendingUp } from 'lucide-react';
import { Task, BudgetCategory, BudgetEntry, ModuleType, BudgetFocusTarget } from '@/types';
import { usePortfolioAnalytics } from '@/hooks/usePortfolioAnalytics';
import { SectionHeader } from '@/components/ui';
import { VLDS_CHART_PALETTE } from '@/lib/vlds-colors';
import { IntegratedShowcaseSection } from './IntegratedShowcaseSection';
import { MonthlyExecutionSideSheet } from './MonthlyExecutionSideSheet';

function useDeferredChartMount() {
  const [shouldRender, setShouldRender] = useState(false);
  useEffect(() => {
    const animFrame = requestAnimationFrame(() => {
      setShouldRender(true);
    });
    return () => cancelAnimationFrame(animFrame);
  }, []);
  return shouldRender;
}

interface DashboardProps {
  tasks?: Task[];
  budgetCategories: BudgetCategory[];
  budgetEntries: BudgetEntry[];
  onLogout?: () => void;
  appMode?: 'HCHPS' | 'VITAL';
  onNavigateModule?: (module: ModuleType) => void;
  onNavigateBudget?: (target: BudgetFocusTarget) => void;
}

const MONTH_KO_MAP: Record<string, string> = {
  Jan: '1월',
  Feb: '2월',
  Mar: '3월',
  Apr: '4월',
  May: '5월',
  Jun: '6월',
  Jul: '7월',
  Aug: '8월',
  Sep: '9월',
  Oct: '10월',
  Nov: '11월',
  Dec: '12월',
  None: '집행 없음',
};

const BACKLOG_COLORS_VITAL = VLDS_CHART_PALETTE.backlogVital;
const BACKLOG_COLORS_HCHPS = VLDS_CHART_PALETTE.backlogHchps;

const CustomPieTooltip = React.memo(({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    if (data.isEmpty) return null;
    const formattedShare =
      typeof data.shareLabel === 'string'
        ? data.shareLabel
        : typeof data.share === 'number'
          ? `${data.share.toFixed(1)}%`
          : null;
    const unitLabel = data.unit || '원';
    return (
      <div className="relative z-50 bg-white p-2.5 rounded-[2px] shadow-md border border-slate-300 flex flex-col gap-1 text-xs font-semibold text-slate-900 min-w-[200px] max-w-[260px]">
        <div className="flex items-center gap-1.5 pb-1 border-b border-slate-200">
          <span className="w-2.5 h-2.5 rounded-[1px] shrink-0" style={{ backgroundColor: data.color }} />
          <span className="text-[#0a3b78] font-bold truncate">{data.name}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2 pt-0.5">
          <span className="text-[11px] font-medium text-slate-500">미집행 잔액</span>
          <div className="flex items-baseline gap-1">
            <span className="font-mono tabular-nums text-slate-900 font-bold">
              {Number(data.value).toLocaleString()}{unitLabel}
            </span>
            {formattedShare && (
              <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500">
                ({formattedShare})
              </span>
            )}
          </div>
        </div>
        {typeof data.pendingAmount === 'number' && (
          <div className="flex flex-col gap-1 pt-1 mt-0.5 border-t border-slate-100 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">처리대기 ({data.pendingCount || 0}건)</span>
              <span className="font-mono tabular-nums font-bold text-slate-800">
                {Number(data.pendingAmount).toLocaleString()}{unitLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-medium">미계획 잔액</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700">
                {Number(data.unplannedAmount || 0).toLocaleString()}{unitLabel}
              </span>
            </div>
            {Number(data.dailyCashRemaining || 0) > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-medium">일상경비 잔액</span>
                <span className="font-mono tabular-nums font-semibold text-blue-700">
                  {Number(data.dailyCashRemaining).toLocaleString()}{unitLabel}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }
  return null;
});
CustomPieTooltip.displayName = 'CustomPieTooltip';

const CustomComposedTooltip = React.memo(({ active, payload, label, isHchps }: any) => {
  if (active && payload && payload.length) {
    const itemData = payload[0]?.payload;
    const hasData = itemData && itemData.cumulativeRate !== undefined;
    const displayMonth = MONTH_KO_MAP[String(label)] || `${label}월`;

    return (
      <div className="bg-white p-3 rounded-[2px] shadow-md border border-slate-300 flex flex-col gap-1.5 text-xs min-w-[200px]">
        <div className="flex justify-between items-center border-b border-slate-200 pb-1.5 mb-0.5">
          <span className="font-bold text-[#0a3b78] text-[11px]">{displayMonth} 집행 분석</span>
          {hasData ? (
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-[2px] border ${isHchps ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-blue-50 text-blue-700 border-blue-200'}`}>
              실적반영
            </span>
          ) : (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[2px] bg-slate-50 text-slate-500 border border-slate-200">
              미집행
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {hasData ? (
            <>
              <div className="flex justify-between items-center gap-3">
                <span className="font-medium text-slate-500">누적 소진율</span>
                <span className="font-bold font-mono tabular-nums text-slate-900">
                  {itemData.cumulativeRate}%
                </span>
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="font-medium text-slate-500">당월 집행액</span>
                <span className="font-bold font-mono tabular-nums text-slate-800">
                  {Number(itemData.monthly || 0).toLocaleString()}원
                </span>
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="font-medium text-slate-500">누적 집행액</span>
                <span className="font-bold font-mono tabular-nums text-slate-800">
                  {Number(itemData.cumulative || 0).toLocaleString()}원
                </span>
              </div>
            </>
          ) : null}

          <div className="flex justify-between items-center gap-3 pt-1 border-t border-slate-100">
            <span className="font-medium text-slate-500">11월 목표 소진율</span>
            <span className="font-semibold font-mono tabular-nums text-slate-600">
              {itemData?.targetRate}%
            </span>
          </div>
        </div>
      </div>
    );
  }
  return null;
});
CustomComposedTooltip.displayName = 'CustomComposedTooltip';

function PortfolioDashboardViewComponent({ budgetCategories, budgetEntries, appMode = 'VITAL', onNavigateModule, onNavigateBudget }: DashboardProps) {
  const renderCharts = useDeferredChartMount();

  const {
    selectedProject, setSelectedProject,
    detailedProjects,
    filteredCategories,
    executedBudget,
    remainingBudget,
    executionRate,
    budgetBacklog,
    monthlyExecutionData,
    maxSpendMonth,
  } = usePortfolioAnalytics(budgetCategories, budgetEntries);

  const isHchps = appMode === 'HCHPS';
  const [expandedStatItemId, setExpandedStatItemId] = useState<string | null>(null);
  const [monthlyViewMode, setMonthlyViewMode] = useState<'table' | 'chart'>('table');
  const [monthlyDetailTarget, setMonthlyDetailTarget] = useState<{ monthKey: string; mode: 'actual' | 'planned' } | null>(null);

  const handleOpenMonthlyDetail = useCallback((monthKey: string, mode: 'actual' | 'planned') => {
    setMonthlyDetailTarget({ monthKey, mode });
  }, []);

  const handleCloseMonthlyDetail = useCallback(() => {
    setMonthlyDetailTarget(null);
  }, []);

  const handleSelectMonthlyDetail = useCallback((nextMonthKey: string, mode: 'actual' | 'planned' = 'actual') => {
    setMonthlyDetailTarget({ monthKey: nextMonthKey, mode });
  }, []);

  const palette = isHchps ? BACKLOG_COLORS_HCHPS : BACKLOG_COLORS_VITAL;

  const handleSelectProject = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedProject(e.target.value);
    setExpandedStatItemId(null);
  }, [setSelectedProject]);

  const handleDrillProject = useCallback((projectName: string) => {
    setSelectedProject(projectName);
    setExpandedStatItemId(null);
  }, [setSelectedProject]);

  const handleBackToAll = useCallback(() => {
    setSelectedProject('ALL');
    setExpandedStatItemId(null);
  }, [setSelectedProject]);

  const handleToggleStatItem = useCallback((statId: string) => {
    setExpandedStatItemId((prev) => (prev === statId ? null : statId));
  }, []);

  const backlogRows = useMemo(() => {
    if (budgetBacklog.level === 'project') {
      return budgetBacklog.projects.map((p, idx) => ({
        id: p.id,
        name: p.detailedProject,
        detailedProject: p.detailedProject,
        amount: p.unexecutedRemaining,
        share: p.share,
        shareLabel: p.shareLabel,
        pendingAmount: p.pendingAmount,
        pendingCount: p.pendingCount,
        unplannedAmount: p.unplannedAmount,
        dailyCashRemaining: p.dailyCashRemaining,
        dailyCashUnplanned: p.dailyCashUnplanned,
        color: palette[idx % palette.length],
        level: 'project' as const,
        pendingEntries: [] as typeof budgetBacklog.activeStatItems[number]['pendingEntries'],
      }));
    }

    return budgetBacklog.activeStatItems.map((s, idx) => ({
      id: s.id,
      name: s.statItem,
      detailedProject: s.detailedProject,
      amount: s.unexecutedRemaining,
      share: s.share,
      shareLabel: s.shareLabel,
      pendingAmount: s.pendingAmount,
      pendingCount: s.pendingCount,
      unplannedAmount: s.unplannedAmount,
      dailyCashRemaining: s.dailyCashRemaining,
      dailyCashUnplanned: s.dailyCashUnplanned,
      color: palette[idx % palette.length],
      level: 'statItem' as const,
      pendingEntries: s.pendingEntries,
    }));
  }, [budgetBacklog, palette]);

  const backlogPieData = useMemo(() => {
    if (backlogRows.length > 0 && budgetBacklog.unexecutedRemaining > 0) {
      return backlogRows.map((r) => ({
        id: r.id,
        name: r.name,
        detailedProject: r.detailedProject,
        value: Math.max(0, r.amount),
        unit: '원',
        share: r.share,
        shareLabel: r.shareLabel,
        pendingAmount: r.pendingAmount,
        pendingCount: r.pendingCount,
        unplannedAmount: r.unplannedAmount,
        dailyCashRemaining: r.dailyCashRemaining,
        dailyCashUnplanned: r.dailyCashUnplanned,
        color: r.color,
        level: r.level,
        isEmpty: false,
      }));
    }
    return [
      {
        id: 'empty',
        name: '미집행 잔액 없음',
        detailedProject: '',
        value: 1,
        unit: '원',
        share: 0,
        shareLabel: '0.0%',
        pendingAmount: 0,
        pendingCount: 0,
        unplannedAmount: 0,
        dailyCashRemaining: 0,
        dailyCashUnplanned: 0,
        color: VLDS_CHART_PALETTE.emptySlice,
        level: budgetBacklog.level,
        isEmpty: true,
      },
    ];
  }, [backlogRows, budgetBacklog.unexecutedRemaining, budgetBacklog.level]);

  const handlePieSliceClick = useCallback((entry: any) => {
    if (!entry || entry.isEmpty) return;
    if (entry.level === 'project' && entry.detailedProject) {
      handleDrillProject(entry.detailedProject);
    } else if (entry.level === 'statItem' && entry.id) {
      handleToggleStatItem(entry.id);
    }
  }, [handleDrillProject, handleToggleStatItem]);

  return (
    <div className="w-full flex flex-col gap-4 relative min-h-screen font-sans">
      {/* Main Panels (42:58 Split — Left Donut + KPI Grid Table / Right Monthly Execution Ledger Table) */}
      <div id="dashboard-section-backlog" className="grid grid-cols-1 xl:grid-cols-[minmax(0,42fr)_minmax(0,58fr)] gap-4 scroll-mt-24">

        {/* Left Column (42%) — Fixed Desktop Height Matched with Monthly Table Panel */}
        <div className="min-w-0 flex flex-col gap-3.5 xl:h-[560px]">
          {/* 세부사업 → 통계목 2단계 예산 처리대기 도넛 패널 (원형 보존) */}
          <div className="gov-panel flex-1 min-h-[388px] xl:min-h-0 flex flex-col overflow-hidden">
            {/* Official Panel Header Strip & Project Filter */}
            <div className="gov-panel-header flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 z-10">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="gov-square-bullet" aria-hidden="true" />
                <h2 className="text-[14px] sm:text-[15px] font-bold text-[#0a3b78] tracking-tight">
                  예산 처리대기
                </h2>
                <span
                  data-testid="backlog-pending-badge"
                  className="px-1.5 py-0.5 rounded-[2px] text-[11px] font-bold bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)] border border-[var(--color-primary-border)] font-mono tabular-nums"
                >
                  대기 {budgetBacklog.pendingCount}건
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {selectedProject !== 'ALL' && (
                  <button
                    type="button"
                    data-testid="backlog-back-all"
                    aria-label="세부사업 전체 복귀"
                    onClick={handleBackToAll}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[2px] text-xs font-bold text-[#0a3b78] bg-white hover:bg-slate-100 border border-slate-300 transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    전체
                  </button>
                )}

                <select
                  aria-label="예산 처리대기 세부사업 선택"
                  data-testid="execution-project-select"
                  value={selectedProject}
                  onChange={handleSelectProject}
                  className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-[2px] px-2.5 py-1 outline-none focus:border-[#1f4e8c] transition-colors cursor-pointer max-w-[200px] truncate shrink-0"
                >
                  <option value="ALL">세부사업명 전체</option>
                  {detailedProjects.map((dp) => (
                    <option key={dp} value={dp}>
                      {dp}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 sm:p-5 flex-1 min-h-0 flex flex-col">
              <div
                data-testid="donut-legend-split"
                className="relative z-20 flex-1 min-h-0 w-full grid grid-cols-1 sm:grid-cols-2 items-center gap-4"
              >
                <div className="w-full min-w-0 h-[264px] relative z-20 flex justify-center items-center">
                  <div className="w-[252px] h-[252px] relative flex-shrink-0">
                    {/* Center Text (z-0 + DOM 선행 배치: PieChart 및 툴팁 레이어 하단 고정) */}
                    <div
                      data-testid="donut-center-overlay"
                      className="absolute inset-0 z-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center"
                    >
                      <span className="text-[11px] font-bold text-slate-500 mb-1 truncate max-w-[156px]">
                        미집행 잔액
                      </span>
                      <div className="flex items-baseline gap-0.5">
                        <span
                          data-testid="donut-center-unexecuted"
                          className="text-xl sm:text-[21px] font-black font-mono tabular-nums leading-none tracking-tight text-slate-900"
                        >
                          {Math.max(0, budgetBacklog.unexecutedRemaining).toLocaleString()}
                        </span>
                        <span className="text-xs font-bold text-slate-400 leading-none">원</span>
                      </div>
                      <span className="mt-1.5 px-2 py-0.5 rounded-[2px] bg-slate-100 border border-slate-200 text-[10px] font-mono tabular-nums font-bold text-slate-600">
                        {budgetBacklog.unexecutedRemaining > 0
                          ? `대기 ${budgetBacklog.pendingCount}건 · ${budgetBacklog.pendingShareOfRemaining.toFixed(1)}%`
                          : '전액 집행 완료'}
                      </span>
                    </div>

                    {/* Donut SVG & Tooltip Layer (z-20: 항상 중앙 텍스트 위에 툴팁 렌더링) */}
                    {renderCharts && (
                      <div data-testid="donut-chart-layer" className="relative z-20 w-full h-full">
                        <PieChart width={252} height={252}>
                          <Pie
                            data={backlogPieData}
                            cx="50%"
                            cy="50%"
                            innerRadius={88}
                            outerRadius={118}
                            paddingAngle={backlogPieData.length > 1 ? 1.5 : 0}
                            minAngle={backlogPieData.length > 1 ? 2 : 0}
                            dataKey="value"
                            stroke="none"
                            cornerRadius={0}
                            isAnimationActive={false}
                            onClick={handlePieSliceClick}
                            style={{ outline: 'none', cursor: backlogPieData[0]?.isEmpty ? 'default' : 'pointer' }}
                          >
                            {backlogPieData.map((entry, index) => (
                              <Cell
                                key={`cell-${entry.id || index}`}
                                fill={entry.color}
                                style={{ outline: 'none', cursor: entry.isEmpty ? 'default' : 'pointer' }}
                              />
                            ))}
                          </Pie>
                          <RechartsTooltip
                            wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }}
                            content={<CustomPieTooltip />}
                          />
                        </PieChart>
                      </div>
                    )}
                  </div>
                </div>

                <div className="w-full min-w-0 min-h-0 relative z-10 flex justify-center sm:justify-start h-full items-center">
                  {backlogRows.length === 0 || budgetBacklog.unexecutedRemaining <= 0 ? (
                    <div
                      data-testid="backlog-empty-state"
                      className="w-full py-10 text-center text-xs font-semibold text-slate-400"
                    >
                      미집행 잔액 없음
                    </div>
                  ) : (
                    <div className="w-full xl:max-h-[332px] overflow-y-auto custom-scrollbar flex flex-col divide-y divide-slate-200/80 border-t border-b border-slate-200/80 justify-start min-w-0">
                      {backlogRows.map((item, idx) => {
                        const isProjectLevel = item.level === 'project';
                        const isExpanded = !isProjectLevel && expandedStatItemId === item.id;
                        const statusTag =
                          item.pendingCount > 0
                            ? `대기 ${item.pendingCount}건`
                            : item.dailyCashUnplanned > 0
                              ? '통장 미배정'
                              : '미계획';
                        const isDailyUnplannedAlert = item.pendingCount === 0 && item.dailyCashUnplanned > 0;

                        return (
                          <div
                            key={item.id}
                            data-testid={isProjectLevel ? `backlog-project-row-${idx}` : `backlog-stat-row-${idx}`}
                            className="w-full min-w-0"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                isProjectLevel
                                  ? handleDrillProject(item.detailedProject)
                                  : handleToggleStatItem(item.id)
                              }
                              aria-expanded={isProjectLevel ? undefined : isExpanded}
                              className="group flex items-center justify-between gap-2 w-full py-2.5 px-2 text-left hover:bg-[var(--gov-table-hover)] transition-colors cursor-pointer min-w-0"
                            >
                              <div className="flex items-center gap-2 min-w-0" title={item.name}>
                                <span
                                  data-testid="breakdown-color-swatch"
                                  className="w-2.5 h-2.5 rounded-[1px] shrink-0"
                                  style={{ backgroundColor: item.color }}
                                />
                                <span className="text-[12.5px] sm:text-[13px] font-bold truncate leading-tight text-slate-800">
                                  {item.name}
                                </span>
                                {isProjectLevel ? (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0a3b78] shrink-0 transition-colors" />
                                ) : (
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                                      isExpanded ? 'rotate-180 text-[#0a3b78]' : ''
                                    }`}
                                  />
                                )}
                              </div>

                              <div className="shrink-0 text-right ml-auto flex flex-col items-end gap-0.5">
                                <div className="flex items-baseline gap-0.5">
                                  <span className="text-[13px] sm:text-[14px] font-bold font-mono tabular-nums leading-none whitespace-nowrap text-slate-900">
                                    {item.amount.toLocaleString()}
                                  </span>
                                  <span className="text-[11px] font-semibold text-slate-400 leading-none">원</span>
                                </div>
                                <span
                                  className={`text-[11px] font-semibold font-mono tabular-nums leading-none whitespace-nowrap ${
                                    isDailyUnplannedAlert ? 'text-amber-700' : 'text-slate-500'
                                  }`}
                                >
                                  {item.shareLabel} · {statusTag}
                                </span>
                              </div>
                            </button>

                            {isExpanded && (
                              <div
                                data-testid="backlog-stat-detail"
                                className="mb-1.5 mx-1 px-2.5 py-2 rounded-[2px] bg-slate-50 border border-slate-200 flex flex-col gap-1.5"
                              >
                                {item.pendingEntries.length > 0 && (
                                  <div className="flex flex-col gap-1 max-h-[148px] overflow-y-auto">
                                    {item.pendingEntries.map((entry) => (
                                      <div
                                        key={entry.id}
                                        data-testid="backlog-pending-entry"
                                        className="flex items-center justify-between gap-2 text-[11px] leading-tight py-0.5"
                                      >
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <span
                                            className={`px-1.5 py-0.5 rounded-[2px] text-[10px] font-bold shrink-0 border ${
                                              entry.actionType === 'daily_expense'
                                                ? isHchps
                                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                                                : 'bg-slate-100 text-slate-700 border-slate-200'
                                            }`}
                                          >
                                            {entry.actionType === 'daily_expense' ? '일상' : '일반'}
                                          </span>
                                          <span className="font-semibold text-slate-800 truncate" title={entry.purpose}>
                                            {entry.purpose}
                                          </span>
                                        </div>
                                        <div className="flex items-baseline gap-1.5 shrink-0 font-mono tabular-nums">
                                          <span className="font-bold text-slate-900">
                                            {entry.amount.toLocaleString()}원
                                          </span>
                                          <span
                                            className={`text-[10px] font-bold ${
                                              entry.ageDays >= 30 ? 'text-rose-600' : 'text-slate-500'
                                            }`}
                                          >
                                            D+{entry.ageDays}
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div
                                  className={`flex items-center justify-between gap-2 text-[11px] ${
                                    item.pendingEntries.length > 0 ? 'pt-1.5 border-t border-slate-200' : ''
                                  }`}
                                >
                                  <span className="font-mono tabular-nums font-semibold text-slate-500 truncate">
                                    {item.unplannedAmount > 0
                                      ? item.dailyCashUnplanned > 0
                                        ? `미계획 ${item.unplannedAmount.toLocaleString()}원 · 통장 미배정 ${item.dailyCashUnplanned.toLocaleString()}원`
                                        : `미계획 ${item.unplannedAmount.toLocaleString()}원`
                                      : '전액 예정 배정'}
                                  </span>
                                  {(onNavigateBudget || onNavigateModule) && (
                                    <button
                                      type="button"
                                      data-testid="backlog-goto-workspace"
                                      onClick={() => {
                                        if (onNavigateBudget) {
                                          onNavigateBudget({
                                            detailedProject: item.detailedProject,
                                            statItem: item.name,
                                            subView: 'categories',
                                          });
                                        } else {
                                          onNavigateModule?.('workspace');
                                        }
                                      }}
                                      className="font-bold text-[#1f4e8c] hover:text-[#163b6d] shrink-0 cursor-pointer"
                                    >
                                      예산관리 →
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* e-Hojo+ 2×2 Budget Summary Grid Table (Raised Fixed Height to Match Monthly Ledger) */}
          <div className="gov-panel overflow-hidden shrink-0" data-testid="kpi-summary-grid">
            <table className="gov-table">
              <tbody>
                <tr>
                  <th scope="row" className="w-[22%] text-left text-[12px] !py-4 !px-3">예산 집행률</th>
                  <td className="w-[28%] bg-white text-right !py-4 !px-3.5">
                    <span
                      data-testid="kpi-execution-rate"
                      className="text-[17px] sm:text-[18px] font-bold font-mono tabular-nums text-[#0a3b78] leading-none"
                    >
                      {executionRate.toFixed(1)}%
                    </span>
                  </td>
                  <th scope="row" className="w-[22%] text-left text-[12px] !py-4 !px-3">예산 잔여율</th>
                  <td className="w-[28%] bg-white text-right !py-4 !px-3.5">
                    <span
                      data-testid="kpi-remaining-rate"
                      className="text-[17px] sm:text-[18px] font-bold font-mono tabular-nums text-slate-700 leading-none"
                    >
                      {(100 - executionRate).toFixed(1)}%
                    </span>
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="text-left text-[12px] !py-4 !px-3">누적 집행액</th>
                  <td className="bg-white text-right !py-4 !px-3.5" title={`${executedBudget.toLocaleString()}원`}>
                    <span
                      data-testid="kpi-executed-amount"
                      className="text-[16px] sm:text-[17px] font-bold font-mono tabular-nums text-slate-900 leading-none"
                    >
                      {executedBudget.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 ml-0.5">원</span>
                  </td>
                  <th scope="row" className="text-left text-[12px] !py-4 !px-3">가용 잔액</th>
                  <td className="bg-white text-right !py-4 !px-3.5" title={`${remainingBudget.toLocaleString()}원`}>
                    <span
                      data-testid="kpi-remaining-amount"
                      className="text-[16px] sm:text-[17px] font-bold font-mono tabular-nums text-slate-900 leading-none"
                    >
                      {remainingBudget.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 ml-0.5">원</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Panel (58%): e-Hojo+ 월별 집행현황 (Fixed Height Locked — Zero Reflow Across Drilldown & Mode Toggle) */}
        <div className="min-w-0 flex flex-col xl:h-[560px]">
          <div className="gov-panel h-full flex flex-col overflow-hidden">
            <div className="gov-panel-header px-4 py-2.5">
              <SectionHeader
                title="월별 집행현황"
                subtitle="11월 전액 집행 목표"
                noBorder
                icon={<span className="gov-square-bullet" aria-hidden="true" />}
                titleClassName="text-[14px] sm:text-[15px] font-bold text-[#0a3b78] tracking-tight"
                actions={
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 px-2.5 py-1 bg-white rounded-[2px] border border-slate-300 shrink-0">
                      <span className="w-2 h-2 bg-[var(--color-primary)] shrink-0" />
                      <span className="text-[11.5px] font-semibold text-slate-600">
                        누적 소진 <span className="font-mono tabular-nums font-bold text-[#0a3b78]">{executionRate.toFixed(1)}%</span>
                      </span>
                    </div>

                    <div
                      role="group"
                      aria-label="월별 현황 보기 전환"
                      className="inline-flex border border-slate-300 rounded-[2px] overflow-hidden shrink-0"
                    >
                      <button
                        type="button"
                        data-testid="monthly-view-table"
                        aria-pressed={monthlyViewMode === 'table'}
                        onClick={() => setMonthlyViewMode('table')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-bold cursor-pointer transition-colors ${
                          monthlyViewMode === 'table'
                            ? 'bg-[#0d4e9c] text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Table2 className="w-3.5 h-3.5 shrink-0" />
                        <span>집계표</span>
                      </button>
                      <button
                        type="button"
                        data-testid="monthly-view-chart"
                        aria-pressed={monthlyViewMode === 'chart'}
                        onClick={() => setMonthlyViewMode('chart')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11.5px] font-bold border-l border-slate-300 cursor-pointer transition-colors ${
                          monthlyViewMode === 'chart'
                            ? 'bg-[#0d4e9c] text-white'
                            : 'bg-white text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        <span>추이 그래프</span>
                      </button>
                    </div>
                  </div>
                }
              />
            </div>

            <div className="p-4 flex-1 min-h-0 flex flex-col">
              {/* Default: e-Hojo+ 1~12월 세출예산 집행 집계표 */}
              {monthlyViewMode === 'table' ? (
                <div className="flex-1 min-h-0 overflow-x-auto">
                  <table data-testid="monthly-execution-table" className="gov-table h-full">
                    <thead>
                      <tr>
                        <th scope="col" className="w-[54px] text-center">월</th>
                        <th scope="col" className="text-right">당월 집행액(원)</th>
                        <th scope="col" className="text-right">누적 집행액(원)</th>
                        <th scope="col" className="w-[82px] text-right">누적 소진율</th>
                        <th scope="col" className="w-[82px] text-right">목표 소진율</th>
                        <th scope="col" className="w-[74px] text-center">구분</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlyExecutionData.map((row) => {
                        const monthLabel = MONTH_KO_MAP[row.name] || row.name;
                        const hasActual = row.cumulativeRate !== undefined;
                        const isPeak = maxSpendMonth.month === row.name && maxSpendMonth.amount > 0;
                        const hasPlan = !hasActual && (row.planMonthly || 0) > 0;

                        return (
                          <tr
                            key={row.name}
                            className={isPeak ? '!bg-[#f3f7fc] font-semibold' : undefined}
                          >
                            <td className="text-center font-mono tabular-nums font-bold text-[#0a3b78]">
                              {monthLabel}
                            </td>
                            <td className="text-right font-mono tabular-nums">
                              {hasActual
                                ? Number(row.monthly || 0).toLocaleString()
                                : hasPlan
                                  ? `(${Number(row.planMonthly || 0).toLocaleString()})`
                                  : '-'}
                            </td>
                            <td className="text-right font-mono tabular-nums font-semibold">
                              {hasActual ? Number(row.cumulative || 0).toLocaleString() : '-'}
                            </td>
                            <td className="text-right font-mono tabular-nums font-bold text-[#0a3b78]">
                              {hasActual ? `${Number(row.cumulativeRate).toFixed(1)}%` : '-'}
                            </td>
                            <td className="text-right font-mono tabular-nums text-slate-600">
                              {Number(row.targetRate || 0).toFixed(1)}%
                            </td>
                            <td className="text-center">
                              {hasActual ? (
                                <button
                                  type="button"
                                  data-testid={`monthly-detail-btn-${row.name}`}
                                  onClick={() => handleOpenMonthlyDetail(row.name, 'actual')}
                                  title={`${monthLabel} 예산 사용내역 보기`}
                                  aria-label={`${monthLabel} 예산 사용내역 보기`}
                                  className={`inline-block px-1.5 py-0.5 text-[10px] font-bold rounded-[2px] border cursor-pointer transition-colors ${
                                    isPeak
                                      ? 'bg-[#0d4e9c] hover:bg-[#0a3b78] text-white border-[#0d4e9c]'
                                      : 'bg-[#e8f0f9] hover:bg-[#0d4e9c] text-[#163b6d] hover:text-white border-[#b8cce4] hover:border-[#0d4e9c]'
                                  }`}
                                >
                                  {isPeak ? '최대집행' : '실적반영'}
                                </button>
                              ) : hasPlan ? (
                                <button
                                  type="button"
                                  data-testid={`monthly-detail-btn-${row.name}`}
                                  onClick={() => handleOpenMonthlyDetail(row.name, 'planned')}
                                  title={`${monthLabel} 예산 예정내역 보기`}
                                  aria-label={`${monthLabel} 예산 예정내역 보기`}
                                  className="inline-block px-1.5 py-0.5 text-[10px] font-bold rounded-[2px] border bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border-amber-200 hover:border-amber-600 cursor-pointer transition-colors"
                                >
                                  예정
                                </button>
                              ) : (
                                <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded-[2px] border bg-slate-50 text-slate-400 border-slate-200">
                                  미도래
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[var(--gov-table-header)] font-bold border-t-2 border-slate-300">
                        <td className="text-center text-[#0a3b78]">합계</td>
                        <td className="text-right font-mono tabular-nums text-slate-900">
                          {executedBudget.toLocaleString()}
                        </td>
                        <td className="text-right font-mono tabular-nums text-slate-900">
                          {executedBudget.toLocaleString()}
                        </td>
                        <td className="text-right font-mono tabular-nums text-[#0a3b78]">
                          {executionRate.toFixed(1)}%
                        </td>
                        <td className="text-right font-mono tabular-nums text-slate-700">
                          100.0%
                        </td>
                        <td className="text-center text-[10.5px] text-[#0a3b78]">
                          11월 마감
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                /* Secondary: Optional Flattened Public-Admin Monthly Trend Chart */
                <div
                  data-testid="monthly-execution-chart"
                  className="flex-1 min-h-0 relative w-full h-[440px] xl:h-full border border-slate-200 bg-white p-2"
                >
                  {renderCharts && (
                    <ResponsiveContainer width="100%" height={446}>
                      <ComposedChart data={monthlyExecutionData} margin={{ top: 22, right: 15, left: -10, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="2 2" stroke={VLDS_CHART_PALETTE.gridStroke} />
                        <XAxis
                          dataKey="name"
                          axisLine={{ stroke: '#b5c0cf' }}
                          tickLine={{ stroke: '#b5c0cf' }}
                          tick={{ fontSize: 10, fill: VLDS_CHART_PALETTE.axisTick, fontWeight: 600 }}
                          tickFormatter={(val) => MONTH_KO_MAP[String(val)] || String(val)}
                          dy={6}
                        />
                        <YAxis
                          domain={[0, 100]}
                          ticks={[0, 20, 40, 60, 80, 100]}
                          axisLine={{ stroke: '#b5c0cf' }}
                          tickLine={{ stroke: '#b5c0cf' }}
                          tick={{ fontSize: 10, fill: VLDS_CHART_PALETTE.axisTick, fontWeight: 600 }}
                          tickFormatter={(val) => `${val}%`}
                        />
                        <RechartsTooltip content={<CustomComposedTooltip isHchps={isHchps} />} />

                        <ReferenceLine y={100} stroke={VLDS_CHART_PALETTE.trendLimitNeutral} strokeDasharray="3 3" strokeWidth={1} />

                        <ReferenceLine
                          x="Nov"
                          stroke={VLDS_CHART_PALETTE.trendDeadline}
                          strokeDasharray="4 4"
                          strokeWidth={1.3}
                          label={{ value: '11월 마감 (100%)', fill: VLDS_CHART_PALETTE.trendDeadline, fontSize: 9, fontWeight: 700, position: 'insideTop', offset: 12 }}
                        />

                        <Line
                          type="linear"
                          dataKey="targetRate"
                          stroke={VLDS_CHART_PALETTE.trendTarget}
                          strokeWidth={1.4}
                          strokeDasharray="4 4"
                          dot={false}
                          activeDot={false}
                          isAnimationActive={false}
                          name="11월 소진 목표"
                        />

                        <Area
                          type="linear"
                          dataKey="cumulativeRate"
                          stroke={isHchps ? VLDS_CHART_PALETTE.trendActualHchps : VLDS_CHART_PALETTE.trendActualVital}
                          strokeWidth={2}
                          fillOpacity={0.08}
                          fill={isHchps ? VLDS_CHART_PALETTE.trendActualHchps : VLDS_CHART_PALETTE.trendActualVital}
                          activeDot={{
                            r: 3.5,
                            fill: isHchps ? VLDS_CHART_PALETTE.trendActualHchps : VLDS_CHART_PALETTE.trendActualVital,
                            stroke: '#fbfcfd',
                            strokeWidth: 1.5,
                          }}
                          isAnimationActive={false}
                          name="누적 소진율"
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Administrative Board & Archive Ledger */}
      <div id="dashboard-section-board" className="vlds-cv-section scroll-mt-24">
        <IntegratedShowcaseSection onNavigateModule={onNavigateModule} />
      </div>

      {/* Monthly Budget Execution Detail Side Drawer Sheet */}
      {monthlyDetailTarget && (
        <MonthlyExecutionSideSheet
          monthKey={monthlyDetailTarget.monthKey}
          initialMode={monthlyDetailTarget.mode}
          selectedProject={selectedProject}
          filteredCategories={filteredCategories}
          budgetEntries={budgetEntries}
          monthlyExecutionData={monthlyExecutionData}
          onSelectMonth={handleSelectMonthlyDetail}
          onClose={handleCloseMonthlyDetail}
          onNavigateBudget={onNavigateBudget}
        />
      )}
    </div>
  );
}

export const PortfolioDashboardView = React.memo(PortfolioDashboardViewComponent);
PortfolioDashboardView.displayName = 'PortfolioDashboardView';
