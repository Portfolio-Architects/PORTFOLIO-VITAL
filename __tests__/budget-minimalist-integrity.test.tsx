import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { BudgetDashboard } from '@/components/budget/BudgetDashboard';
import { BudgetCategory, BudgetEntry } from '@/types';
import { CategoryStats } from '@/hooks/useBudget';

jest.mock('next/dynamic', () => {
  return () => {
    return function MockModal() {
      return <div data-testid="mock-modal" />;
    };
  };
});

describe('BudgetDashboard B-1 Accounting Equation Redesign & Data Preservation Verification', () => {
  const sampleCategories: BudgetCategory[] = [
    {
      id: 'cat-1',
      name: '건강증진 홍보물 제작',
      statItem: '201-01 일반운영비',
      formationItem: '사무관리비',
      managementProject: '주민건강지원',
      policyProject: '지역사회 통합건강증진',
      unitProject: '건강생활실천',
      detailedProject: '신체활동 활성화 사업',
      totalBudget: 10000000,
      budgetType: '추경',
      fundingSource: '시비, 구비',
      color: '#4f46e5',
      sortOrder: 0,
      fundingSplits: [
        { source: '시비', amount: 5000000 },
        { source: '구비(자체)', amount: 5000000 },
      ],
      subItems: [
        {
          prefix: '1)',
          name: '홍보 리플렛 인쇄',
          amount: 6000000,
          calculation: '1,000원 * 6,000부',
          isCustomFunding: true,
          fundingSplits: [{ source: '시비', amount: 6000000 }],
          calculations: [
            {
              name: '1차 인쇄',
              calculation: '1,000원 * 3,000부',
              amount: 3000000,
              isCustomFunding: true,
              fundingSplits: [{ source: '시비', amount: 3000000 }],
            },
          ],
        },
      ],
    },
  ];

  const sampleEntries: BudgetEntry[] = [
    {
      id: 'e-gen-1',
      categoryId: 'cat-1',
      amount: 2000000,
      date: '2026-10-01',
      purpose: '리플렛 1차 인쇄 집행',
      docRegNum: '건강증진과-1001',
      actionType: 'general',
      isPlanned: false,
      isSettled: true,
    },
    {
      id: 'e-plan-1',
      categoryId: 'cat-1',
      amount: 1000000,
      date: '2026-10-05',
      purpose: '리플렛 2차 인쇄 품의',
      actionType: 'general',
      isPlanned: true,
      isSettled: false,
    },
    {
      id: 'e-iss-1',
      categoryId: 'cat-1',
      amount: 3000000,
      date: '2026-10-02',
      purpose: '일상경비 10월분 (일상경비 교부)',
      actionType: 'issuance',
      isPlanned: false,
      isSettled: true,
    },
    {
      id: 'e-daily-1',
      categoryId: 'cat-1',
      amount: 1200000,
      date: '2026-10-10',
      purpose: '현장 행사 소모품 구입',
      actionType: 'daily_expense',
      isPlanned: false,
      isSettled: true,
    },
  ];

  const mockStats: CategoryStats = {
    totalBudget: 10000000,
    spent: 5000000,
    planned: 1000000,
    locked: 0,
    remaining: 4000000,
    usageRate: 60,
    generalSpent: 2000000,
    dailyExpenseIssued: 3000000,
    dailyExpenseSpent: 1200000,
    dailyExpenseRemaining: 1800000,
  };

  const mockGetCategoryStats = jest.fn((_id: string, excludePlanned?: boolean): CategoryStats | null => {
    if (excludePlanned) {
      return {
        ...mockStats,
        planned: 0,
        remaining: 5000000,
        usageRate: 50,
      };
    }
    return mockStats;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it('handles empty state (0 categories, 0 budget) without division-by-zero or crash', () => {
    render(
      <BudgetDashboard
        categories={[]}
        entries={[]}
        addCategory={jest.fn()}
        updateCategory={jest.fn()}
        deleteCategory={jest.fn()}
        addEntry={jest.fn()}
        updateEntry={jest.fn()}
        deleteEntry={jest.fn()}
        getCategoryStats={() => null}
      />
    );

    expect(screen.getByText('등록 예산 과목 없음')).toBeInTheDocument();
    const proposalBtn = screen.getByRole('button', { name: /지출 품의/ });
    expect(proposalBtn).toBeDisabled();
    expect(screen.getByTestId('eq-box-budget')).toHaveTextContent('0원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('미집행 0.0%');
  });

  it('renders B-1 0-won equation strip with official 일반지출/일상경비지급 terminology and drills down into ledger + basis tabs', () => {
    render(
      <BudgetDashboard
        categories={sampleCategories}
        entries={sampleEntries}
        addCategory={jest.fn()}
        updateCategory={jest.fn()}
        deleteCategory={jest.fn()}
        addEntry={jest.fn()}
        updateEntry={jest.fn()}
        deleteEntry={jest.fn()}
        getCategoryStats={mockGetCategoryStats}
      />
    );

    // 1. Official terminology only — no made-up legacy labels
    expect(screen.queryByText(/본청 일반지출/)).not.toBeInTheDocument();
    expect(screen.queryByText(/일반 계좌/)).not.toBeInTheDocument();
    expect(screen.queryByText(/일상 통장/)).not.toBeInTheDocument();

    // 2. Verify B-1 0-won accounting equation strip on ALL scope:
    // Budget 10,000,000 = 일반지출 (2M actual + 1M legacy planned = 3M) + 일상경비지급 (1.2M) + 남은 잔액 (일반 4M + 일상 1.8M = 5.8M)
    expect(screen.getByTestId('eq-box-budget')).toHaveTextContent('10,000,000원');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('일반지출');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('3,000,000원');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('확정 2,000,000원');
    expect(screen.getByTestId('eq-box-general')).toHaveTextContent('품의 1,000,000원');

    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('일상경비지급');
    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('1,200,000원');
    expect(screen.getByTestId('eq-box-daily')).toHaveTextContent('교부 3,000,000원');

    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('5,800,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일반 4,000,000원');
    expect(screen.getByTestId('eq-box-remaining')).toHaveTextContent('일상 1,800,000원');

    // 3. Project starts collapsed by default; click project row -> expands & shows 비율 일괄 설정
    expect(screen.queryByTestId('budget-category-card-cat-1')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('budget-scope-project-신체활동 활성화 사업'));
    expect(screen.getByRole('button', { name: /비율 일괄 설정/ })).toBeInTheDocument();
    expect(screen.getByTestId('budget-category-card-cat-1')).toBeInTheDocument();

    // 4. Click category row in left navigator -> opens CATEGORY scope with ledger + basis tabs
    fireEvent.click(screen.getByTestId('budget-category-card-cat-1'));
    expect(screen.getByText('[사무관리비]')).toBeInTheDocument();
    expect(screen.getByText('(주민건강지원)')).toBeInTheDocument();
    expect(screen.getByText('리플렛 1차 인쇄 집행')).toBeInTheDocument();
    expect(screen.getByText('현장 행사 소모품 구입')).toBeInTheDocument();

    // Filter ledger by 일상경비지급 only
    fireEvent.click(screen.getByTestId('ledger-filter-daily_expense'));
    expect(screen.getByText('현장 행사 소모품 구입')).toBeInTheDocument();
    expect(screen.queryByText('리플렛 1차 인쇄 집행')).not.toBeInTheDocument();

    // Switch to 산출기초 · 재원 tab
    fireEvent.click(screen.getByRole('button', { name: /산출기초 · 재원/ }));
    expect(screen.getByText('산출기초 세부 항목')).toBeInTheDocument();
    expect(screen.getByText('홍보 리플렛 인쇄')).toBeInTheDocument();
    expect(screen.getByText('1차 인쇄')).toBeInTheDocument();
    expect(screen.getByText('(1,000원 * 3,000부)')).toBeInTheDocument();
    expect(screen.getByText('재원 분할 내역')).toBeInTheDocument();
  });

  it('re-renders B-1 panels immediately when statItem, subItems, fundingSplits, or entry status changes', () => {
    const { rerender } = render(
      <BudgetDashboard
        categories={sampleCategories}
        entries={sampleEntries}
        addCategory={jest.fn()}
        updateCategory={jest.fn()}
        deleteCategory={jest.fn()}
        addEntry={jest.fn()}
        updateEntry={jest.fn()}
        deleteEntry={jest.fn()}
        getCategoryStats={mockGetCategoryStats}
      />
    );

    fireEvent.click(screen.getByTestId('budget-scope-project-신체활동 활성화 사업'));
    fireEvent.click(screen.getByTestId('budget-category-card-cat-1'));
    fireEvent.click(screen.getByRole('button', { name: /산출기초 · 재원/ }));

    expect(screen.getAllByText('201-01 일반운영비').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('홍보 리플렛 인쇄')).toBeInTheDocument();

    const updatedCategories: BudgetCategory[] = [
      {
        ...sampleCategories[0],
        statItem: '201-02 공공운영비',
        fundingSplits: [
          { source: '시비', amount: 7000000 },
          { source: '구비(자체)', amount: 3000000 },
        ],
        subItems: [
          {
            ...sampleCategories[0].subItems![0],
            name: '개편된 배너 인쇄',
          },
        ],
      },
    ];
    const updatedEntries: BudgetEntry[] = sampleEntries.map((e) =>
      e.id === 'e-plan-1' ? { ...e, isPlanned: false, isSettled: true } : e
    );

    rerender(
      <BudgetDashboard
        categories={updatedCategories}
        entries={updatedEntries}
        addCategory={jest.fn()}
        updateCategory={jest.fn()}
        deleteCategory={jest.fn()}
        addEntry={jest.fn()}
        updateEntry={jest.fn()}
        deleteEntry={jest.fn()}
        getCategoryStats={mockGetCategoryStats}
      />
    );

    expect(screen.getAllByText('201-02 공공운영비').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('개편된 배너 인쇄')).toBeInTheDocument();
    expect(screen.getByText('7,000,000원')).toBeInTheDocument();
  });

  it('supports InlineEditCell editing, Escape cancellation, and Tab navigation across ledger cells', () => {
    const updateCategory = jest.fn();
    const updateEntry = jest.fn();

    const { container } = render(
      <BudgetDashboard
        categories={sampleCategories}
        entries={sampleEntries}
        addCategory={jest.fn()}
        updateCategory={updateCategory}
        deleteCategory={jest.fn()}
        addEntry={jest.fn()}
        updateEntry={updateEntry}
        deleteEntry={jest.fn()}
        getCategoryStats={mockGetCategoryStats}
      />
    );

    fireEvent.click(screen.getByTestId('budget-scope-project-신체활동 활성화 사업'));
    fireEvent.click(screen.getByTestId('budget-category-card-cat-1'));

    // Double click statItem in header to enter inline edit mode
    const headerStatItem = container.querySelector('[data-cell-id="cat-1:statItem"]') as HTMLElement;
    expect(headerStatItem).toBeInTheDocument();
    fireEvent.doubleClick(headerStatItem);

    const activeInput = screen.getByDisplayValue('201-01 일반운영비');
    expect(activeInput).toBeInTheDocument();

    fireEvent.change(activeInput, { target: { value: '임시변경값' } });
    fireEvent.keyDown(activeInput, { key: 'Escape' });
    expect(updateCategory).not.toHaveBeenCalled();

    // Double click entry purpose cell and press Tab -> moves to amount cell
    const entryPurpose = container.querySelector('[data-cell-id="e-gen-1:purpose"]') as HTMLElement;
    expect(entryPurpose).toBeInTheDocument();
    fireEvent.doubleClick(entryPurpose);
    const purposeInput = screen.getByDisplayValue('리플렛 1차 인쇄 집행');
    fireEvent.keyDown(purposeInput, { key: 'Tab' });

    expect(screen.getByDisplayValue('2000000')).toBeInTheDocument();
  });

  it('shows all expenditure rows by default (>25 rows without truncation) and isolates 일상경비 교부 from actual spending rows', () => {
    const manyEntries: BudgetEntry[] = [
      ...Array.from({ length: 30 }, (_, idx) => ({
        id: `e-many-${idx + 1}`,
        categoryId: 'cat-1',
        amount: 100000,
        date: `2026-06-${String((idx % 28) + 1).padStart(2, '0')}`,
        purpose: `대량 실집행 내역 #${idx + 1}`,
        actionType: (idx % 2 === 0 ? 'general' : 'daily_expense') as 'general' | 'daily_expense',
        isPlanned: false,
        isSettled: true,
      })),
      {
        id: 'e-iss-isolated',
        categoryId: 'cat-1',
        amount: 3000000,
        date: '2026-06-01',
        purpose: '일상경비 6월분 교부 이체',
        actionType: 'issuance',
        isPlanned: false,
        isSettled: true,
      },
    ];

    render(
      <BudgetDashboard
        categories={sampleCategories}
        entries={manyEntries}
        getCategoryStats={mockGetCategoryStats}
      />
    );

    // 1. All 30 expenditure rows render immediately without 25-row truncation
    const spendingTable = screen.getByTestId('spending-ledger-table');
    expect(spendingTable).toHaveTextContent('대량 실집행 내역 #1');
    expect(spendingTable).toHaveTextContent('대량 실집행 내역 #30');
    expect(screen.queryByRole('button', { name: /전체 .*건 보기/ })).not.toBeInTheDocument();

    // 2. Issuance row is excluded from main spending table and placed inside collapsed issuance history panel
    expect(spendingTable).not.toHaveTextContent('일상경비 6월분 교부 이체');
    const issuancePanel = screen.getByTestId('issuance-history-panel');
    expect(issuancePanel).toHaveTextContent('일상경비 교부 이력');
    expect(issuancePanel).toHaveTextContent('1건 · 3,000,000원');
    expect(issuancePanel).toHaveTextContent('실지출 합계 제외');
    expect(screen.queryByText('일상경비 6월분 교부 이체')).not.toBeInTheDocument();

    // Expand issuance drawer -> shows issuance row
    fireEvent.click(issuancePanel.querySelector('button')!);
    expect(screen.getByText('일상경비 6월분 교부 이체')).toBeInTheDocument();

    // Clicking dedicated '일상경비 교부' filter chip shows issuance-only table
    fireEvent.click(screen.getByTestId('ledger-filter-issuance'));
    expect(screen.getByTestId('issuance-ledger-table')).toHaveTextContent('일상경비 6월분 교부 이체');
    expect(screen.queryByTestId('spending-ledger-table')).not.toBeInTheDocument();
  });

  it('displays 집행자 inline-editable column and per-executor summary filter strip', () => {
    const updateEntry = jest.fn();
    const entriesWithExecutor: BudgetEntry[] = [
      { ...sampleEntries[0], executor: '담당A' },
      { ...sampleEntries[3], executor: '담당B' },
    ];

    const { container } = render(
      <BudgetDashboard
        categories={sampleCategories}
        entries={entriesWithExecutor}
        updateEntry={updateEntry}
        getCategoryStats={mockGetCategoryStats}
      />
    );

    // Per-executor summary strip shows totals and filters table on click
    const strip = screen.getByTestId('executor-summary-strip');
    expect(strip).toHaveTextContent('담당A 1건 · 2,000,000원');
    expect(strip).toHaveTextContent('담당B 1건 · 1,200,000원');

    fireEvent.click(screen.getByTestId('executor-filter-담당A'));
    expect(screen.getByText('리플렛 1차 인쇄 집행')).toBeInTheDocument();
    expect(screen.queryByText('현장 행사 소모품 구입')).not.toBeInTheDocument();

    // Reset filter to ALL -> inline edit executor cell directly
    fireEvent.click(screen.getByTestId('executor-filter-ALL'));
    const execCell = container.querySelector('[data-cell-id="e-gen-1:executor"]') as HTMLElement;
    expect(execCell).toBeInTheDocument();
    fireEvent.doubleClick(execCell);
    const input = screen.getByDisplayValue('담당A');
    fireEvent.change(input, { target: { value: '담당C' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(updateEntry).toHaveBeenCalledWith('e-gen-1', { executor: '담당C' });
  });
});
