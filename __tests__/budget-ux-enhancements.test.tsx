import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BudgetDashboard } from '@/components/budget/BudgetDashboard';
import { ExpenseEntryModal } from '@/components/budget/ui/ExpenseEntryModal';
import { PortfolioDashboardView } from '@/components/dashboard/PortfolioDashboardView';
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
    if (fnStr.includes('ExpenseEntryModal')) {
      const { ExpenseEntryModal: RealExpenseModal } = jest.requireActual(
        '@/components/budget/ui/ExpenseEntryModal'
      );
      return RealExpenseModal;
    }
    if (fnStr.includes('SimulationResultTable')) {
      return function MockResultTable(props: any) {
        return <div data-testid="mock-sim-table">entries:{props.entries?.length ?? 0}</div>;
      };
    }
    return function MockDynamic() {
      return null;
    };
  };
});

describe('Budget Management UX Enhancements (0-Click Entry, Deep-Link, Quick Chips & Rule R Guide)', () => {
  const categories: BudgetCategory[] = [
    {
      id: 'cat-1',
      name: '사무관리비',
      policyProject: '건강도시 조성',
      unitProject: '건강생활 실천사업',
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      formationItem: '사무관리비',
      totalBudget: 20000000,
      color: '#3b5ba5',
      sortOrder: 0,
      subItems: [
        { id: 'sub-1', name: '홍보물 인쇄', amount: 12000000, calculation: '10,000원 × 1,200부' },
      ],
      fundingSplits: [{ source: '구비', amount: 20000000 }],
    },
    {
      id: 'cat-2',
      name: '자산및물품취득비',
      policyProject: '건강도시 조성',
      unitProject: '건강증진사업관리',
      detailedProject: '강남체력인증센터 운영',
      statItem: '405-01 자산및물품취득비',
      formationItem: '자산취득비',
      totalBudget: 32000000,
      color: '#2b7674',
      sortOrder: 1,
      subItems: [
        { id: 'sub-2', name: '찾아가는 AI 체력측정 장비', amount: 22000000, calculation: '22,000,000원 × 1식' },
      ],
    },
  ];

  const entries: BudgetEntry[] = [
    {
      id: 'be-1',
      categoryId: 'cat-1',
      amount: 4000000,
      date: '2026-04-10',
      purpose: '사무용품 구매',
      actionType: 'general',
      isPlanned: false,
      isSettled: true,
    },
    {
      id: 'be-2',
      categoryId: 'cat-1',
      amount: 3000000,
      date: '2026-04-15',
      purpose: '일상경비 교부',
      actionType: 'issuance',
      isPlanned: false,
      isSettled: true,
    },
    {
      id: 'be-3',
      categoryId: 'cat-1',
      amount: 1000000,
      date: '2026-04-20',
      purpose: '현장 소모품',
      actionType: 'daily_expense',
      isPlanned: false,
      isSettled: true,
    },
  ];

  const simEntries: SimulationEntry[] = [
    {
      id: 'sim-1',
      categoryId: 'cat-2',
      detailedProject: '강남체력인증센터 운영',
      statItem: '405-01 자산및물품취득비',
      name: 'AI 체력측정 장비 구매 예정',
      unitPrice: 22000000,
      quantity: 1,
      amount: 22000000,
      actionType: 'general',
      status: 'PLANNED',
      createdAt: '2026-11-10T00:00:00.000Z',
    },
  ];

  const statItemSummaries: StatItemSimulationSummary[] = [
    {
      detailedProject: '건강증진지원실 운영',
      statItem: '201-01 사무관리비',
      totalBudget: 20000000,
      currentSpent: 7000000,
      currentRemaining: 13000000,
      simulatedExpenditure: 0,
      simulatedGeneralExpenditure: 0,
      simulatedDailyExpenditure: 0,
      finalExpectedBalance: 13000000,
      finalDailyExpenseRemaining: 2000000,
      dailyExpenseShortfall: 0,
      needsAdditionalIssuance: false,
      isDeficit: false,
      dailyExpenseIssued: 3000000,
      dailyExpenseSpent: 1000000,
      dailyExpenseRemaining: 2000000,
    },
    {
      detailedProject: '강남체력인증센터 운영',
      statItem: '405-01 자산및물품취득비',
      totalBudget: 32000000,
      currentSpent: 0,
      currentRemaining: 32000000,
      simulatedExpenditure: 22000000,
      simulatedGeneralExpenditure: 22000000,
      simulatedDailyExpenditure: 0,
      finalExpectedBalance: 10000000,
      finalDailyExpenseRemaining: 0,
      dailyExpenseShortfall: 0,
      needsAdditionalIssuance: false,
      isDeficit: false,
      dailyExpenseIssued: 0,
      dailyExpenseSpent: 0,
      dailyExpenseRemaining: 0,
    },
  ];

  const projectSummaries: ProjectSimulationSummary[] = [
    {
      detailedProject: '건강증진지원실 운영',
      totalBudget: 20000000,
      currentSpent: 7000000,
      currentRemaining: 13000000,
      simulatedExpenditure: 0,
      finalExpectedBalance: 13000000,
      isDeficit: false,
      executionRate: 35,
      dailyExpenseIssued: 3000000,
      dailyExpenseSpent: 1000000,
      dailyExpenseRemaining: 2000000,
    },
    {
      detailedProject: '강남체력인증센터 운영',
      totalBudget: 32000000,
      currentSpent: 0,
      currentRemaining: 32000000,
      simulatedExpenditure: 22000000,
      finalExpectedBalance: 10000000,
      isDeficit: false,
      executionRate: 68.75,
      dailyExpenseIssued: 0,
      dailyExpenseSpent: 0,
      dailyExpenseRemaining: 0,
    },
  ];

  const getCategoryStats = jest.fn((id: string): CategoryStats | null => {
    if (id === 'cat-1') {
      return {
        totalBudget: 20000000,
        spent: 7000000,
        planned: 0,
        locked: 0,
        remaining: 13000000,
        usageRate: 35,
        generalSpent: 4000000,
        dailyExpenseIssued: 3000000,
        dailyExpenseSpent: 1000000,
        dailyExpenseRemaining: 2000000,
      };
    }
    if (id === 'cat-2') {
      return {
        totalBudget: 32000000,
        spent: 0,
        planned: 0,
        locked: 0,
        remaining: 32000000,
        usageRate: 0,
        generalSpent: 0,
        dailyExpenseIssued: 0,
        dailyExpenseSpent: 0,
        dailyExpenseRemaining: 0,
      };
    }
    return null;
  });

  function createMockSimHook(): UseBudgetSimulatorReturn {
    return {
      categories,
      budgetEntries: entries,
      entries: simEntries,
      isLoading: false,
      selectedDetailedProject: '',
      selectedStatItem: '',
      availableDetailedProjects: ['건강증진지원실 운영', '강남체력인증센터 운영'],
      availableStatItems: ['201-01 사무관리비', '405-01 자산및물품취득비'],
      getDetailedProjects: () => ['건강증진지원실 운영', '강남체력인증센터 운영'],
      getStatItemsForProject: (dp) =>
        dp === '강남체력인증센터 운영' ? ['405-01 자산및물품취득비'] : ['201-01 사무관리비'],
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
      resolveCategoryId: (dp) => (dp === '강남체력인증센터 운영' ? 'cat-2' : 'cat-1'),
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  test('collapses project groups by default, supports single/all expand-collapse toggles, auto-expands on quick filters/search, and saves filters via non-blocking toast without window.alert', () => {
    const alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {});
    const simHook = createMockSimHook();

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    // Default collapsed: project headers visible with aria-expanded=false, child stat items hidden
    const proj1 = screen.getByTestId('budget-scope-project-건강증진지원실 운영');
    const proj2 = screen.getByTestId('budget-scope-project-강남체력인증센터 운영');
    expect(proj1).toHaveAttribute('aria-expanded', 'false');
    expect(proj2).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('budget-category-card-cat-2')).not.toBeInTheDocument();

    // Dedicated chevron toggle expands/collapses a single project without affecting siblings
    fireEvent.click(screen.getByTestId('budget-scope-project-toggle-건강증진지원실 운영'));
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();
    expect(screen.queryByTestId('budget-category-card-cat-2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('budget-scope-project-toggle-건강증진지원실 운영'));
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();

    // Project header click expands + selects project, repeat click collapses it
    fireEvent.click(proj1);
    expect(proj1).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();
    fireEvent.click(proj1);
    expect(proj1).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();

    // Search input auto-expands matching groups and restores collapsed default when cleared
    const searchInput = screen.getByPlaceholderText('사업명 · 통계목 · 문서번호 · 집행자 검색');
    fireEvent.change(searchInput, { target: { value: '사무관리비' } });
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();

    // Toggle all button expands and collapses every project group
    const toggleAllBtn = screen.getByTestId('budget-scope-toggle-all');
    expect(toggleAllBtn).toHaveTextContent('전체 펼치기');
    fireEvent.click(toggleAllBtn);
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();
    expect(screen.getByTestId('budget-category-card-cat-2')).toBeInTheDocument();
    expect(toggleAllBtn).toHaveTextContent('전체 접기');
    fireEvent.click(toggleAllBtn);
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('budget-category-card-cat-2')).not.toBeInTheDocument();

    // Quick status chip: '예정 보유 1' auto-expands matching group and shows cat-2 only
    fireEvent.click(screen.getByTestId('quick-filter-planned'));
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('budget-category-card-cat-2')).toBeInTheDocument();

    // Switch to '일상경비 1' -> auto-expands matching group and shows cat-1 only
    fireEvent.click(screen.getByTestId('quick-filter-daily'));
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();
    expect(screen.queryByTestId('budget-category-card-cat-2')).not.toBeInTheDocument();

    // Clearing quick filter restores collapsed default state
    fireEvent.click(screen.getByTestId('quick-filter-daily'));
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('budget-category-card-cat-2')).not.toBeInTheDocument();

    // Save filters -> non-blocking inline toast, zero browser alert()
    fireEvent.click(screen.getByRole('button', { name: '필터 저장' }));
    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('budget-filter-toast')).toHaveTextContent('필터 저장 완료');

    alertSpy.mockRestore();
  });

  test('deep-link focusTarget auto-expands only target project, keeps sibling projects visible & collapsed, and switches internal ledger/basis tabs', () => {
    const simHook = createMockSimHook();

    render(
      <BudgetDashboard
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
        focusSeq={1}
        focusTarget={{
          detailedProject: '강남체력인증센터 운영',
          statItem: '405-01 자산및물품취득비',
          subView: 'categories',
        }}
      />
    );

    // Sibling project stays visible (collapsed) while target project auto-expands with highlighted category
    const siblingProject = screen.getByTestId('budget-scope-project-건강증진지원실 운영');
    expect(siblingProject).toBeInTheDocument();
    expect(siblingProject).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();

    const focusedCard = screen.getByTestId('budget-category-card-cat-2');
    expect(focusedCard).toHaveAttribute('data-focused', 'true');
    expect(screen.getByText('AI 체력측정 장비 구매 예정')).toBeInTheDocument();

    // Switch internal tab to '산출기초 · 재원' -> shows sub-item calculation basis
    fireEvent.click(screen.getByRole('button', { name: /산출기초 · 재원/ }));
    expect(screen.getByText('찾아가는 AI 체력측정 장비')).toBeInTheDocument();
  });

  test('B-1 navigator ignores legacy hidden hierarchy keys in localStorage and filters ledger rows by selected month', () => {
    localStorage.setItem(
      'hchps-budget-filters-v2',
      JSON.stringify({
        policy: ['존재하지않는정책'],
        detail: ['존재하지않는사업'],
        month: '4월',
        quickFilter: 'all',
        sortMode: 'remaining',
        includePlanned: true,
      })
    );
    const simHook = createMockSimHook();

    render(
      <BudgetDashboard
        categories={categories}
        entries={[
          ...entries,
          {
            id: 'be-may',
            categoryId: 'cat-1',
            amount: 500000,
            date: '2026-05-10',
            purpose: '5월 별도 소모품',
            actionType: 'general',
            isPlanned: false,
            isSettled: true,
          },
        ]}
        getCategoryStats={getCategoryStats}
        simHook={simHook}
      />
    );

    // Legacy policy/detail keys MUST NOT hide cat-1; month '4월' keeps cat-1 and filters ledger to April entries only
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();
    expect(screen.getByText('사무용품 구매')).toBeInTheDocument();
    expect(screen.queryByText('5월 별도 소모품')).not.toBeInTheDocument();
  });

  test('category card always-visible 품의+ preselects category and ExpenseEntryModal renders live balance preview + Rule R 405-01 procurement guide', () => {
    const onSave = jest.fn();
    render(
      <ExpenseEntryModal
        isOpen={true}
        onClose={jest.fn()}
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        initialData={{ categoryId: 'cat-2', actionType: 'general', isPlanned: false }}
        onSave={onSave}
      />
    );

    // Live balance preview starts at 32,000,000원 for cat-2
    const preview = screen.getByTestId('expense-balance-preview');
    expect(preview).toHaveTextContent('일반 가용 잔액');
    expect(preview).toHaveTextContent('32,000,000원');

    // Enter 22,000,000원 on 405-01 -> live remaining 10,000,000원 + exact Rule R estimated price 20,000,000원 & VAT 2,000,000원
    const amountInput = screen.getByPlaceholderText('0');
    fireEvent.change(amountInput, { target: { value: '22000000' } });

    expect(screen.getByTestId('expense-balance-preview')).toHaveTextContent('10,000,000원');
    const guide = screen.getByTestId('expense-procurement-guide');
    expect(guide).toHaveTextContent('405-01 추정가격 · 계약절차');
    expect(guide).toHaveTextContent('추정가격 20,000,000원 · 부가세 2,000,000원');
    expect(guide).toHaveTextContent('재정합의 · 발주계획 3일 공개');
    expect(guide).toHaveTextContent('일상감사 · 계약심사 · 14일 전말보고');
    expect(guide).toHaveTextContent('1인 견적 수의계약 대상');

    // Quick amount chip '+100만' adds 1,000,000 -> 23,000,000원 (remaining 9,000,000원)
    fireEvent.click(screen.getByRole('button', { name: '+100만' }));
    expect(screen.getByTestId('expense-balance-preview')).toHaveTextContent('9,000,000원');

    // Exceeding limit shows proactive overrun alert before submit
    fireEvent.change(amountInput, { target: { value: '35000000' } });
    expect(screen.getByTestId('expense-balance-preview')).toHaveTextContent('한도 초과 3,000,000원');
  });

  test('ExpenseEntryModal supports both inline bidSavingAmount (with reverse base calc) and standalone bid_saving action type', () => {
    const onSave = jest.fn();
    const onClose = jest.fn();

    // 1. Editing a general expenditure -> enter planned base amount to auto-calculate bidSavingAmount
    const { rerender } = render(
      <ExpenseEntryModal
        isOpen={true}
        onClose={onClose}
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        initialData={{
          id: 'e-edit-contract',
          categoryId: 'cat-2',
          actionType: 'general',
          isPlanned: false,
          amount: 20_000_000,
          date: '2026-10-13',
          purpose: '행사시설 설치 용역 계약',
        }}
        onSave={onSave}
      />
    );

    const plannedBaseInput = screen.getByTestId('expense-planned-base-input');
    const bidSavingInput = screen.getByTestId('expense-bid-saving-input');

    // Type base 20,498,000 -> auto-computes 498,000 bid saving
    fireEvent.change(plannedBaseInput, { target: { value: '20498000' } });
    expect(bidSavingInput).toHaveValue('498,000');
    expect(screen.getByTestId('expense-balance-preview')).toHaveTextContent('낙찰차액 -498,000원 포함');
    expect(screen.getByTestId('expense-balance-preview')).toHaveTextContent('11,502,000원');

    fireEvent.click(screen.getByRole('button', { name: '지출 내역 저장' }));
    expect(onSave).toHaveBeenCalledWith(
      true,
      'e-edit-contract',
      expect.objectContaining({
        actionType: 'general',
        amount: 20_000_000,
        bidSavingAmount: 498_000,
        isPlanned: false,
      })
    );

    // 2. Switching to standalone bid_saving action type hides inline section & procurement guide and saves as bid_saving
    onSave.mockClear();
    rerender(
      <ExpenseEntryModal
        isOpen={true}
        onClose={onClose}
        categories={categories}
        entries={entries}
        getCategoryStats={getCategoryStats}
        initialData={{ categoryId: 'cat-2', actionType: 'general', isPlanned: false }}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByTestId('expense-action-type-bid_saving'));
    expect(screen.queryByTestId('expense-inline-bid-saving-section')).not.toBeInTheDocument();
    expect(screen.getByTestId('expense-balance-preview')).toHaveTextContent('낙찰차액 유보 후 잔액');

    fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '498000' } });
    fireEvent.change(screen.getByPlaceholderText('예: 양재천 페스티벌 용역 낙찰차액'), {
      target: { value: '페스티벌 용역 낙찰차액' },
    });
    fireEvent.click(screen.getByRole('button', { name: '낙찰차액 등록' }));

    expect(onSave).toHaveBeenCalledWith(
      false,
      null,
      expect.objectContaining({
        actionType: 'bid_saving',
        amount: 498_000,
        bidSavingAmount: undefined,
        isPlanned: false,
        purpose: '페스티벌 용역 낙찰차액',
      })
    );
  });

  test('PortfolioDashboardView backlog 예산관리 → emits structured BudgetFocusTarget when onNavigateBudget is provided', () => {
    const onNavigateBudget = jest.fn();
    render(
      <PortfolioDashboardView
        budgetCategories={categories}
        budgetEntries={[
          ...entries,
          {
            id: 'be-plan-1',
            categoryId: 'cat-2',
            amount: 22000000,
            date: '2026-11-10',
            purpose: 'AI 장비 구매',
            actionType: 'general',
            isPlanned: true,
            isSettled: false,
          },
        ]}
        appMode="VITAL"
        onNavigateBudget={onNavigateBudget}
      />
    );

    // Drill down Level 1 -> Level 2 -> expand stat item -> click '예산관리 →'
    fireEvent.click(screen.getByTestId('backlog-project-row-0').querySelector('button')!);
    fireEvent.click(screen.getByTestId('backlog-stat-row-0').querySelector('button')!);
    fireEvent.click(screen.getByTestId('backlog-goto-workspace'));

    expect(onNavigateBudget).toHaveBeenCalledWith({
      detailedProject: '강남체력인증센터 운영',
      statItem: '405-01 자산및물품취득비',
      subView: 'categories',
    });
  });
});
