import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BudgetDashboard } from '@/components/budget/BudgetDashboard';
import { SimulationSettleModal } from '@/components/budget/ui/SimulationSettleModal';
import { SimulationInputModal } from '@/components/budget/ui/SimulationInputModal';
import {
  BudgetCategory,
  BudgetEntry,
  SimulationEntry,
  ProjectSimulationSummary,
  StatItemSimulationSummary,
} from '@/types';
import { CategoryStats } from '@/hooks/useBudget';
import { UseBudgetSimulatorReturn } from '@/hooks/useBudgetSimulator';

jest.mock('next/dynamic', () => {
  return (loader: any) => {
    const fnStr = loader.toString();
    if (fnStr.includes('SimulationBurnUpChart')) {
      return function MockBurnUpChart() {
        return <div data-testid="unified-burnup-chart">Mock BurnUp Chart</div>;
      };
    }
    if (fnStr.includes('SimulationResultTable')) {
      return function MockResultTable(props: any) {
        return (
          <div data-testid="unified-result-table">
            <span>예정 항목 {props.entries?.length ?? 0}건</span>
            <button type="button" onClick={() => props.onSettleEntry?.(props.entries?.[0]?.id)}>
              표에서 정산 전환
            </button>
            <button type="button" onClick={() => props.onDeleteEntry?.(props.entries?.[0]?.id)}>
              표에서 예정 삭제
            </button>
          </div>
        );
      };
    }
    if (fnStr.includes('SimulationInputModal')) {
      const { SimulationInputModal: RealInputModal } = jest.requireActual(
        '@/components/budget/ui/SimulationInputModal'
      );
      return RealInputModal;
    }
    if (fnStr.includes('SimulationSettleModal')) {
      const { SimulationSettleModal: RealSettleModal } = jest.requireActual(
        '@/components/budget/ui/SimulationSettleModal'
      );
      return RealSettleModal;
    }
    return function MockDynamicModal() {
      return <div data-testid="mock-dynamic-modal" />;
    };
  };
});

describe('Unified Budget Control Board B-1 Integration & Data-Loss Safeguards', () => {
  const categories: BudgetCategory[] = [
    {
      id: 'cat-1',
      name: '사무관리비',
      policyProject: '지역사회 통합건강증진',
      unitProject: '건강생활실천',
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      formationItem: '사무관리비',
      totalBudget: 20000000,
      color: '#4f46e5',
      sortOrder: 0,
    },
  ];

  const entries: BudgetEntry[] = [
    {
      id: 'be-1',
      categoryId: 'cat-1',
      amount: 4000000,
      date: '2026-04-10',
      purpose: '사무용품 1차 구매',
      actionType: 'general',
      isPlanned: false,
      isSettled: true,
    },
    {
      id: 'be-2',
      categoryId: 'cat-1',
      amount: 4000000,
      date: '2026-04-15',
      purpose: '일상경비 교부',
      actionType: 'issuance',
      isPlanned: false,
      isSettled: true,
    },
    {
      id: 'be-3',
      categoryId: 'cat-1',
      amount: 1500000,
      date: '2026-04-20',
      purpose: '현장 소모품 집행',
      actionType: 'daily_expense',
      isPlanned: false,
      isSettled: true,
    },
  ];

  const simEntries: SimulationEntry[] = [
    {
      id: 'sim-1',
      categoryId: 'cat-1',
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      name: '리플릿 2차 인쇄 예정',
      unitPrice: 1000000,
      quantity: 2,
      amount: 2000000,
      memo: '하반기 캠페인 배포용',
      actionType: 'general',
      status: 'PLANNED',
      createdAt: '2026-10-01T00:00:00.000Z',
    },
    {
      id: 'sim-2',
      categoryId: 'cat-1',
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      name: '행사 다과 구입 예정',
      unitPrice: 5000,
      quantity: 100,
      amount: 500000,
      actionType: 'daily_expense',
      status: 'PLANNED',
      createdAt: '2026-10-02T00:00:00.000Z',
    },
  ];

  const statItemSummaries: StatItemSimulationSummary[] = [
    {
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      totalBudget: 20000000,
      currentSpent: 8000000,
      currentRemaining: 12000000,
      simulatedExpenditure: 2500000,
      simulatedGeneralExpenditure: 2000000,
      simulatedDailyExpenditure: 500000,
      finalExpectedBalance: 10000000,
      finalDailyExpenseRemaining: 2000000,
      dailyExpenseShortfall: 0,
      needsAdditionalIssuance: false,
      isDeficit: false,
      dailyExpenseIssued: 4000000,
      dailyExpenseSpent: 1500000,
      dailyExpenseRemaining: 2500000,
    },
  ];

  const projectSummaries: ProjectSimulationSummary[] = [
    {
      detailedProject: '건강증진지원실 운영',
      totalBudget: 20000000,
      currentSpent: 8000000,
      currentRemaining: 12000000,
      simulatedExpenditure: 2500000,
      simulatedGeneralExpenditure: 2000000,
      simulatedDailyExpenditure: 500000,
      finalExpectedBalance: 10000000,
      finalDailyExpenseRemaining: 2000000,
      dailyExpenseShortfall: 0,
      needsAdditionalIssuance: false,
      isDeficit: false,
      executionRate: 52.5,
      dailyExpenseIssued: 4000000,
      dailyExpenseSpent: 1500000,
      dailyExpenseRemaining: 2500000,
    },
  ];

  const getCategoryStats = jest.fn((_id: string, excludePlanned?: boolean): CategoryStats => {
    if (excludePlanned) {
      return {
        totalBudget: 20000000,
        spent: 8000000,
        planned: 0,
        locked: 0,
        remaining: 12000000,
        usageRate: 40,
        generalSpent: 4000000,
        dailyExpenseIssued: 4000000,
        dailyExpenseSpent: 1500000,
        dailyExpenseRemaining: 2500000,
      };
    }
    return {
      totalBudget: 20000000,
      spent: 8000000,
      planned: 2000000,
      locked: 0,
      remaining: 10000000,
      usageRate: 50,
      generalSpent: 4000000,
      dailyExpenseIssued: 4000000,
      dailyExpenseSpent: 1500000,
      dailyExpensePlanned: 500000,
      dailyExpenseRemaining: 2000000,
    };
  });

  function createMockSimHook(overrides: Partial<UseBudgetSimulatorReturn> = {}): UseBudgetSimulatorReturn {
    return {
      categories,
      budgetEntries: entries,
      entries: simEntries,
      isLoading: false,
      selectedDetailedProject: '',
      selectedStatItem: '',
      availableDetailedProjects: ['건강증진지원실 운영'],
      availableStatItems: ['201-01 사무관리비'],
      getDetailedProjects: () => ['건강증진지원실 운영'],
      getStatItemsForProject: () => ['201-01 사무관리비'],
      setSelectedDetailedProject: jest.fn(),
      setSelectedStatItem: jest.fn(),
      addEntry: jest.fn(),
      updateEntry: jest.fn(),
      deleteEntry: jest.fn(),
      resetEntries: jest.fn(),
      loadTestPreset: jest.fn(),
      loadFestivalPreset: jest.fn(),
      settleEntry: jest.fn().mockResolvedValue(undefined),
      projectSummaries,
      statItemSummaries,
      resolveCategoryId: () => 'cat-1',
      ...overrides,
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('displays B-1 dual-pipeline 0-won equation and toggles 지출 예정 반영 ON/OFF cleanly without double-deduction', () => {
    const simHook = createMockSimHook();

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    expect(screen.getByText('예산 현황')).toBeInTheDocument();

    // Default toggle ON:
    // Budget 20M = 일반지출 (4M + 2M = 6M, 30.0%) + 일상경비지급 (1.5M + 0.5M = 2M, 10.0%) + 남은 잔액 (일반 10M + 일상 2M = 12M, 60.0%)
    expect(screen.getByTestId('eq-box-budget')).toHaveTextContent('20,000,000원');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('6,000,000원');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('확정 4,000,000원');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('예정 +2,000,000원');

    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('2,000,000원');
    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('교부 4,000,000원');
    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('예정 +500,000원');

    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('12,000,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일반 10,000,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일상 2,000,000원');

    // Toggle OFF -> switches to pure actuals (4M general + 1.5M daily + 14.5M remaining = 20M)
    const toggleCheckbox = screen
      .getByTestId('budget-include-planned-toggle')
      .querySelector('input') as HTMLInputElement;
    fireEvent.click(toggleCheckbox);

    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('4,000,000원');
    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('1,500,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('14,500,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일반 12,000,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일상 2,500,000원');
  });

  it('surfaces inline planned entries inside B-1 accounting panel and triggers settle/delete with confirm guard', async () => {
    const settleEntry = jest.fn().mockResolvedValue(undefined);
    const deleteEntry = jest.fn();
    const simHook = createMockSimHook({ settleEntry, deleteEntry });
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    // Expand project & select category -> planned items appear in ledger tab
    fireEvent.click(screen.getByTestId('budget-scope-project-건강증진지원실 운영'));
    fireEvent.click(screen.getByTestId('budget-category-card-cat-1'));
    expect(screen.getByText('리플릿 2차 인쇄 예정')).toBeInTheDocument();
    expect(screen.getByText('행사 다과 구입 예정')).toBeInTheDocument();

    // Click '실지출 전환' on first planned entry (sorted newest first -> sim-2 or sim-1)
    const settleButtons = screen.getAllByRole('button', { name: /실지출 전환/ });
    expect(settleButtons).toHaveLength(2);
    fireEvent.click(settleButtons[0]);

    expect(screen.getByText('실제 지출 정산')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /실지출 집행 완료/ }));

    await waitFor(() => {
      expect(settleEntry).toHaveBeenCalledTimes(1);
    });

    // Delete planned item with confirm guard
    const deleteButtons = screen.getAllByTitle('예정 항목 삭제');
    fireEvent.click(deleteButtons[0]);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(deleteEntry).toHaveBeenCalledTimes(1);

    confirmSpy.mockRestore();
  });

  it('switches to full-width 예정 · 소진 표 (hiding left navigator) and opens Risk Chip prefill modal', () => {
    const addEntry = jest.fn();
    const simHook = createMockSimHook({ addEntry });

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    // Left navigator visible on categories sub-view
    expect(screen.getByTestId('budget-scope-navigator')).toBeInTheDocument();

    // Risk chip (executionRate 40.0% < 70%) opens SimulationInputModal in creation mode
    const riskChip = screen.getByTestId('risk-chip-건강증진지원실 운영');
    expect(riskChip).toHaveTextContent('40.0%');
    fireEvent.click(riskChip);
    expect(screen.getByText('지출 예정 내역 등록')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /항목 추가/ }));
    expect(addEntry).toHaveBeenCalledTimes(1);

    // Switch to '예정 · 소진 표' -> renders full-width SimulationResultTable & hides left navigator
    fireEvent.click(screen.getByRole('button', { name: /예정 · 소진 표/ }));
    expect(screen.queryByTestId('budget-scope-navigator')).not.toBeInTheDocument();
    expect(screen.getByTestId('unified-result-table')).toBeInTheDocument();
    expect(screen.getByText('예정 항목 2건')).toBeInTheDocument();
  });

  it('protects destructive preset/reset actions in SimulationInputModal and guards SimulationSettleModal against double-submit', async () => {
    const onResetAll = jest.fn();
    const onLoadTestPreset = jest.fn();
    const onClose = jest.fn();
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);

    render(
      <SimulationInputModal
        isOpen={true}
        onClose={onClose}
        detailedProjects={['건강증진지원실 운영']}
        getStatItemsForProject={() => ['201-01 사무관리비']}
        statItemSummaries={statItemSummaries}
        editingEntry={null}
        onAddEntry={jest.fn()}
        onUpdateEntry={jest.fn()}
        onResetAll={onResetAll}
        onLoadTestPreset={onLoadTestPreset}
      />
    );

    expect(screen.queryByRole('button', { name: /예정 전체 초기화/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /보조 도구/ }));

    fireEvent.click(screen.getByRole('button', { name: /예정 전체 초기화/ }));
    fireEvent.click(screen.getByRole('button', { name: /프리셋 로드/ }));
    expect(onResetAll).not.toHaveBeenCalled();
    expect(onLoadTestPreset).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: /예정 전체 초기화/ }));
    expect(onResetAll).toHaveBeenCalledTimes(1);

    confirmSpy.mockRestore();

    let resolveConfirm!: () => void;
    const slowConfirm = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        })
    );

    render(
      <SimulationSettleModal
        item={simEntries[0]}
        onClose={jest.fn()}
        onConfirm={slowConfirm}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /실지출 집행 완료/ });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(slowConfirm).toHaveBeenCalledTimes(1);

    resolveConfirm();
    await waitFor(() => {
      expect(slowConfirm).toHaveBeenCalledTimes(1);
    });
  });

  it('displays deficit warning and daily expense additional issuance shortfall badge when planned amounts exceed limits', () => {
    const deficitSimEntries: SimulationEntry[] = [
      {
        ...simEntries[0],
        amount: 13000000,
        unitPrice: 13000000,
        quantity: 1,
      },
      {
        ...simEntries[1],
        amount: 3000000,
        unitPrice: 3000000,
        quantity: 1,
      },
    ];

    const simHook = createMockSimHook({
      entries: deficitSimEntries,
    });

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    // dailyRemBase = 2.5M, planned daily = 3M -> additionalIssuance = +500,000원
    // generalRemBase = 12M, general planned 13M + additionalIssuance 0.5M -> generalRem = -1,500,000원 (deficit!)
    expect(screen.getByText('1개 사업 초과 경고')).toBeInTheDocument();
    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('추가교부 +500,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('-1,500,000원');
  });

  it('re-applies simulator focus on repeated focusSeq navigation even after manual sub-view switches', () => {
    const simHook = createMockSimHook();

    const { rerender } = render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
        initialSubView="plan"
        initialShowBurnUp={true}
        focusSeq={1}
      />
    );

    expect(screen.getByTestId('unified-result-table')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /과목별 대조/ }));
    expect(screen.queryByTestId('unified-result-table')).not.toBeInTheDocument();

    rerender(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
        initialSubView="plan"
        initialShowBurnUp={true}
        focusSeq={2}
      />
    );

    expect(screen.getByTestId('unified-result-table')).toBeInTheDocument();
  });

  it('guards planned deletion inside SimulationResultTable with window.confirm and keeps SimulationSettleModal open when aborted', async () => {
    const deleteEntry = jest.fn();
    const settleEntry = jest.fn().mockResolvedValue(false);
    const simHook = createMockSimHook({ deleteEntry, settleEntry });
    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
        initialSubView="plan"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '표에서 예정 삭제' }));
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(deleteEntry).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: '표에서 예정 삭제' }));
    expect(deleteEntry).toHaveBeenCalledWith('sim-1');
    confirmSpy.mockRestore();

    fireEvent.click(screen.getByRole('button', { name: '표에서 정산 전환' }));
    expect(screen.getByText('실제 지출 정산')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /실지출 집행 완료/ }));
    await waitFor(() => {
      expect(settleEntry).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText('실제 지출 정산')).toBeInTheDocument();
  });

  it('keeps filter scope consistent between B-1 navigator and 예정·소진 표 with an active-filter reset banner', async () => {
    const secondCat: BudgetCategory = {
      id: 'cat-2',
      name: '국내여비',
      policyProject: '감염병 예방관리',
      unitProject: '방역관리',
      detailedProject: '방역현장 점검',
      statItem: '202-01 국내여비',
      formationItem: '여비',
      totalBudget: 10000000,
      color: '#10b981',
      sortOrder: 1,
    };
    const thirdSim: SimulationEntry = {
      id: 'sim-3',
      categoryId: 'cat-2',
      detailedProject: '방역현장 점검',
      statItem: '202-01 국내여비',
      name: '현장 점검 여비',
      unitPrice: 100000,
      quantity: 3,
      amount: 300000,
      actionType: 'general',
      status: 'PLANNED',
      createdAt: '2026-10-03T00:00:00.000Z',
    };
    const twoStatSummaries: StatItemSimulationSummary[] = [
      ...statItemSummaries,
      {
        detailedProject: '방역현장 점검',
        statItem: '202-01 국내여비',
        totalBudget: 10000000,
        currentSpent: 2000000,
        currentRemaining: 8000000,
        simulatedExpenditure: 300000,
        simulatedGeneralExpenditure: 300000,
        simulatedDailyExpenditure: 0,
        finalExpectedBalance: 7700000,
        finalDailyExpenseRemaining: 0,
        dailyExpenseShortfall: 0,
        needsAdditionalIssuance: false,
        isDeficit: false,
        dailyExpenseIssued: 0,
        dailyExpenseSpent: 0,
        dailyExpenseRemaining: 0,
      },
    ];
    const simHook = createMockSimHook({
      categories: [...categories, secondCat],
      entries: [...simEntries, thirdSim],
      statItemSummaries: twoStatSummaries,
    });

    render(
      <BudgetDashboard
        categories={[...categories, secondCat]}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    const searchInput = screen.getByPlaceholderText('사업명 · 통계목 · 문서번호 · 집행자 검색');
    fireEvent.change(searchInput, { target: { value: '방역현장' } });

    await waitFor(() => {
      expect(screen.getAllByText(/1개 통계목/).length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /예정 · 소진 표/ }));
    expect(screen.getByText('예정 항목 1건')).toBeInTheDocument();
    expect(screen.getByText(/필터 적용 중/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /필터 해제/ }));
    expect(screen.getByText('예정 항목 3건')).toBeInTheDocument();
  });

  it('shows conditional 유보 box in B-1 equation without inflating execution rate and omits settle button on bid_saving', () => {
    const addEntry = jest.fn();
    const bidSavingEntry: SimulationEntry = {
      id: 'sim-bid-1',
      categoryId: 'cat-1',
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      name: '양재천 페스티벌 용역 낙찰차액',
      unitPrice: 498000,
      quantity: 1,
      amount: 498000,
      actionType: 'bid_saving',
      status: 'PLANNED',
      createdAt: '2026-11-19T00:00:00.000Z',
    };

    const simHook = createMockSimHook({
      entries: [...simEntries, bidSavingEntry],
      addEntry,
    });

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    // Budget 20M = 일반 6M (30.0%) + 일상 2M (10.0%) + 유보 498,000 (2.5%) + 남은 잔액 11,502,000 (일반 9,502,000 + 일상 2,000,000)
    expect(screen.getByTestId('eq-box-reserve')).toHaveTextContent('498,000원');
    expect(screen.getByTestId('eq-box-reserve')).toHaveTextContent('2.5%');
    expect(screen.getByTestId('eq-box-budget')).toHaveTextContent('집행 40.0%');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('11,502,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일반 9,502,000원');

    // Only 2 planned expenditures get '실지출 전환', NOT bid_saving
    expect(screen.getByText('양재천 페스티벌 용역 낙찰차액')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /실지출 전환/ })).toHaveLength(2);
  });

  it('displays inline bidSavingAmount on real BudgetEntry rows and reflects it in conditional 유보 box', () => {
    const entriesWithInlineBidSaving: BudgetEntry[] = [
      {
        ...entries[0],
        amount: 5_000_000,
        bidSavingAmount: 498_000,
      },
      ...entries.slice(1),
    ];

    const simHook = createMockSimHook({
      entries: [],
    });

    render(
      <BudgetDashboard
        categories={categories}
        entries={entriesWithInlineBidSaving}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    expect(screen.getByTestId('eq-box-reserve')).toHaveTextContent('498,000원');
    expect(screen.getByRole('button', { name: /낙찰차액 498,000원/ })).toBeInTheDocument();
  });
});
