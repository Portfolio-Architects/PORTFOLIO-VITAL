import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import fs from 'fs';
import path from 'path';

// Mock next/navigation
jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    prefetch: jest.fn(),
  }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

// Mock LocalhostStatusHUD so Sidebar unit test doesn't trigger background healthcheck timers
jest.mock('@/components/layout/LocalhostStatusHUD', () => ({
  LocalhostStatusHUD: () => <div data-testid="localhost-status-hud">HUD</div>,
}));

// Mock useContacts for ContactsBox tests
const mockAddContact = jest.fn();
const mockUpdateContact = jest.fn();
const mockDeleteContact = jest.fn();
let mockContactsList: any[] = [];

jest.mock('@/hooks/useContacts', () => ({
  useContacts: () => ({
    contacts: mockContactsList,
    loading: false,
    addContact: mockAddContact,
    updateContact: mockUpdateContact,
    deleteContact: mockDeleteContact,
  }),
}));

// Mock Recharts ResponsiveContainer for jsdom
jest.mock('recharts', () => {
  const OriginalModule = jest.requireActual('recharts');
  return {
    ...OriginalModule,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="recharts-responsive-container" style={{ width: 600, height: 300 }}>
        {children}
      </div>
    ),
  };
});

import { Sidebar } from '@/components/Sidebar';
import { SplashView } from '@/components/SplashView';
import { ContactsBox } from '@/components/dashboard/ContactsBox';
import { ContactsSideSheet } from '@/components/dashboard/ContactsSideSheet';
import { PortfolioDashboardView } from '@/components/dashboard/PortfolioDashboardView';
import { PortfolioDashboardViewSkeleton } from '@/components/ProtectedApp';
import { YangjaeFestivalSkeleton } from '@/components/skeletons/YangjaeFestivalSkeleton';
import { VLDS_CHART_PALETTE } from '@/lib/vlds-colors';

describe('Main Page & Yangjae Festival Minimalist Design Overhaul (Milestone 270)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockContactsList = [
      {
        id: 'c-1',
        name: '김행정',
        phone: '02-3423-7116',
        email: 'admin@gangnam.go.kr',
        notes: '부서: 보건행정과\n업무: 예산 총괄',
      },
      {
        id: 'c-2',
        name: '이건증',
        phone: '02-3423-7120',
        notes: '부서: 건강증진과\n업무: 신체활동 사업',
      },
    ];
  });

  describe('1. Sidebar Gangnam Saeol 2-Tier GNB, Mobile Bar & SplashView Public-Admin Styling', () => {
    it('renders Saeol 2-tier GNB without redundant top-left logo and switches tabs cleanly', () => {
      const onModuleChange = jest.fn();
      render(
        <Sidebar
          activeModule="dashboard"
          onModuleChange={onModuleChange}
          taskStats={{ total: 5, done: 3, overdue: 0 }}
          appMode="VITAL"
          onModeChange={jest.fn()}
        />
      );

      // Top-left redundant logo removed; Saeol signature teal sub-band preserved
      expect(screen.queryByTestId('gangnam-logo-button')).not.toBeInTheDocument();
      const saeolBand = screen.getByTestId('saeol-teal-band');
      expect(saeolBand).toHaveClass('bg-[#04b4ae]');
      // Dashboard module renders only its own 2 page sub-tabs in the Saeol teal sub-navigator
      expect(screen.getByTestId('saeol-subnav-backlog')).toHaveTextContent('예산 처리대기');
      expect(screen.getByTestId('saeol-subnav-board')).toHaveTextContent('행정 게시판');

      // Active primary nav button uses official Gangnam blue underline
      const navGroup = screen.getByTestId('gov-gnb-nav');
      const desktopDashboardBtn = navGroup.querySelector('button');
      expect(desktopDashboardBtn).toHaveClass('text-[#0d4e9c]', 'font-extrabold', 'border-b-[#0d4e9c]');

      // Clicking another tab triggers callback
      const budgetBtn = screen.getAllByText('예산관리')[0].closest('button');
      expect(budgetBtn).not.toBeNull();
      fireEvent.click(budgetBtn!);
      expect(onModuleChange).toHaveBeenCalledWith('workspace');

      // LocalhostStatusHUD capsule is absent; Business Contacts & Work Memo controls are present
      expect(screen.queryByTestId('localhost-status-hud')).not.toBeInTheDocument();
      const contactsBtn = screen.getByRole('button', { name: '업무 연락처' });
      expect(contactsBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByTestId('header-sticky-notes-toggle')).toHaveTextContent('업무메모');
    });

    it('triggers contacts side sheet toggle and preload from top-right navigation button', () => {
      const onToggleContacts = jest.fn();
      const onPreloadContacts = jest.fn();
      render(
        <Sidebar
          activeModule="dashboard"
          onModuleChange={jest.fn()}
          taskStats={{ total: 5, done: 3, overdue: 0 }}
          appMode="VITAL"
          onModeChange={jest.fn()}
          isContactsOpen={true}
          onToggleContacts={onToggleContacts}
          onPreloadContacts={onPreloadContacts}
        />
      );

      const contactsBtn = screen.getByRole('button', { name: '업무 연락처' });
      expect(contactsBtn).toHaveAttribute('aria-expanded', 'true');
      expect(contactsBtn).toHaveClass('bg-[#0d4e9c]', 'text-white');

      fireEvent.mouseEnter(contactsBtn);
      expect(onPreloadContacts).toHaveBeenCalledTimes(1);

      fireEvent.click(contactsBtn);
      expect(onToggleContacts).toHaveBeenCalledTimes(1);
    });

    it('renders SplashView with official Gangnam Public-Admin frame and zero legacy neon gradients', () => {
      const { container } = render(<SplashView />);
      const rootEl = container.firstElementChild as HTMLElement;
      expect(rootEl).toHaveClass('bg-[var(--surface-canvas)]');
      expect(container.textContent).toContain('통합업무지원시스템');
      expect(container.innerHTML).toContain('bg-[#0d4e9c]');
      expect(container.innerHTML).toContain('rounded-[2px]');
      expect(container.innerHTML).not.toContain('bg-slate-950');
      expect(container.innerHTML).not.toContain('from-blue-500');
    });
  });

  describe('2. ContactsBox Minimalist Surface, Search, & Form Edge Cases', () => {
    it('renders minimalist 1px border surface without legacy glass-panel or rounded-[2rem]', () => {
      const { container } = render(<ContactsBox />);

      const rootBox = container.firstElementChild as HTMLElement;
      expect(rootBox).toHaveClass('bg-white', 'rounded-xl', 'border', 'border-slate-200/80', 'shadow-2xs');
      expect(rootBox.className).not.toContain('glass-panel');
      expect(rootBox.className).not.toContain('rounded-[2rem]');

      // Verify contact names and phone numbers render with tabular-nums
      expect(screen.getByText('김행정')).toBeInTheDocument();
      expect(screen.getByText('02-3423-7116')).toBeInTheDocument();
    });

    it('handles empty contacts list and form submission cleanly', () => {
      mockContactsList = [];
      render(<ContactsBox />);

      expect(screen.getByText('등록 연락처 없음')).toBeInTheDocument();

      const nameInput = screen.getByPlaceholderText('예: 이성섭 상임이사, 최장미');
      const phoneInput = screen.getByPlaceholderText('예: 010-5284-3946');
      fireEvent.change(nameInput, { target: { value: '박신규' } });
      fireEvent.change(phoneInput, { target: { value: '01012345678' } });

      const saveBtn = screen.getByText('연락처 저장');
      fireEvent.click(saveBtn);

      expect(mockAddContact).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '박신규',
          phone: '010-1234-5678',
        })
      );
    });

    it('renders ContactsSideSheet with collapsible add form and closes via close button or Escape key', () => {
      const onClose = jest.fn();
      render(<ContactsSideSheet isOpen={true} onClose={onClose} />);

      const dialog = screen.getByRole('dialog', { name: '업무 연락처' });
      expect(dialog).toBeInTheDocument();
      expect(screen.getByText('김행정')).toBeInTheDocument();
      expect(screen.queryByText('초성 · 메모 검색')).not.toBeInTheDocument();
      expect(screen.queryByText('부서 · 유관기관 담당자 통합 조회')).not.toBeInTheDocument();

      // Add form is collapsed by default in sheet mode and expands on button click
      expect(screen.queryByPlaceholderText('예: 이성섭 상임이사, 최장미')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '연락처 추가' }));
      expect(screen.getByPlaceholderText('예: 이성섭 상임이사, 최장미')).toBeInTheDocument();

      // Close via Escape key and close button
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('button', { name: '사이드 시트 닫기' }));
      expect(onClose).toHaveBeenCalledTimes(2);
    });
  });

  describe('3. PortfolioDashboardView Minimalist Layout & Zero-Data Edge Cases', () => {
    const sampleCategories = [
      {
        id: 'cat-1',
        policyProject: '건강증진사업',
        unitProject: '신체활동 증진',
        detailedProject: '건강생활실천사업',
        managementProject: '양재천 걷기',
        formationItem: '행사운영비',
        statItem: '201-03 행사운영비',
        name: '양재천 페스티벌 운영',
        totalBudget: 100000000,
        allocated: 100000000,
        spent: 65400000,
        remaining: 34600000,
        color: '#0f172a',
      },
    ] as any[];

    const sampleEntries = [
      {
        id: 'ent-1',
        categoryId: 'cat-1',
        purpose: '행사 부스 임차',
        amount: 65400000,
        date: '2026-05-15',
        actionType: 'general',
      },
    ] as any[];

    it('renders minimalist 1px cards without legacy glass-panel, rounded-[2rem], or scale hover effects, and removes legacy tabs & sub-bar clutter', () => {
      const { container } = render(
        <PortfolioDashboardView
          budgetCategories={sampleCategories}
          budgetEntries={sampleEntries}
          appMode="VITAL"
        />
      );

      expect(container.innerHTML).not.toContain('glass-panel');
      expect(container.innerHTML).not.toContain('rounded-[2rem]');
      expect(container.innerHTML).not.toContain('rounded-[1.5rem]');
      expect(container.innerHTML).not.toContain('hover:scale-[1.01]');
      expect(container.innerHTML).not.toContain('hover:scale-[1.002]');

      // Verify legacy tabs and removed sub-header items are completely absent
      expect(screen.queryByTestId('donut-mode-performance')).not.toBeInTheDocument();
      expect(screen.queryByTestId('donut-mode-budget')).not.toBeInTheDocument();
      expect(screen.queryByTestId('execution-tab-overview')).not.toBeInTheDocument();
      expect(screen.queryByTestId('execution-tab-risk-drilldown')).not.toBeInTheDocument();
      expect(screen.queryByText('4대 단계 요약')).not.toBeInTheDocument();
      expect(screen.queryByText(/불용 위험 비목/)).not.toBeInTheDocument();
      expect(screen.queryByText('총 편성 예산')).not.toBeInTheDocument();

      // Verify Budget Backlog (예산 처리대기) donut figures render by default
      expect(screen.getByText('예산 처리대기')).toBeInTheDocument();
      expect(screen.getByTestId('backlog-pending-badge')).toHaveTextContent('대기 0건');
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent('34,600,000');
      expect(screen.getAllByText('65,400,000').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('34,600,000').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText(/65\.4%/).length).toBeGreaterThan(0);
    });

    it('gracefully handles zero budget categories and zero entries', () => {
      render(
        <PortfolioDashboardView
          budgetCategories={[]}
          budgetEntries={[]}
          appMode="HCHPS"
        />
      );

      expect(screen.getAllByText('0').length).toBeGreaterThan(0);
      expect(screen.getAllByText(/0\.0%/).length).toBeGreaterThan(0);
      expect(screen.getByTestId('backlog-empty-state')).toHaveTextContent('미집행 잔액 없음');
      expect(screen.getByTestId('monthly-execution-table')).toBeInTheDocument();
      expect(screen.queryByText('최대집행')).not.toBeInTheDocument();
    });

    it('replaces English ALL-CAPS clichés and KRW with Korean accounting terms and 원 units', () => {
      const { container } = render(
        <PortfolioDashboardView
          budgetCategories={sampleCategories}
          budgetEntries={sampleEntries}
          appMode="VITAL"
        />
      );

      // Verify Korean accounting headings and labels are present
      expect(screen.getByText('예산 처리대기')).toBeInTheDocument();
      expect(screen.getByText('예산 집행률')).toBeInTheDocument();
      expect(screen.getByText('예산 잔여율')).toBeInTheDocument();
      expect(screen.getByText('누적 집행액')).toBeInTheDocument();
      expect(screen.getByText('가용 잔액')).toBeInTheDocument();
      expect(screen.getByText('월별 집행현황')).toBeInTheDocument();
      expect(screen.queryByText('최대 집행월')).not.toBeInTheDocument();
      expect(screen.queryByText('월 권장 집행액')).not.toBeInTheDocument();
      expect(screen.queryByText('목표 대비 잔여액')).not.toBeInTheDocument();
      expect(screen.getAllByText('5월').length).toBeGreaterThanOrEqual(1);

      // Default right panel renders e-Hojo+ 1~12월 집계표, and toggles cleanly to 추이 그래프
      expect(screen.getByTestId('monthly-execution-table')).toBeInTheDocument();
      expect(screen.queryByTestId('monthly-execution-chart')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('monthly-view-chart'));
      expect(screen.getByTestId('monthly-execution-chart')).toBeInTheDocument();
      expect(screen.queryByTestId('monthly-execution-table')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('monthly-view-table'));
      expect(screen.getByTestId('monthly-execution-table')).toBeInTheDocument();

      // Verify legacy English ALL-CAPS clichés and KRW are completely removed
      const text = container.textContent || '';
      expect(text).not.toContain('Budget Allocation');
      expect(text).not.toContain('TOTAL BUDGET');
      expect(text).not.toContain('BUDGET EXECUTION');
      expect(text).not.toContain('REMAINING BUDGET');
      expect(text).not.toContain('EXECUTED AMOUNT');
      expect(text).not.toContain('REMAINING AMOUNT');
      expect(text).not.toContain('Monthly Budget Execution');
      expect(text).not.toContain('PEAK SPENDING');
      expect(text).not.toContain('REQ. SPEND / MO');
      expect(text).not.toContain('REMAINING TARGET');
      expect(text).not.toContain('KRW');
    });

    it('opens MonthlyExecutionSideSheet from 구분 badge button with 0-won parity, filtering, month stepping, and Escape close', () => {
      const onNavigateBudget = jest.fn();
      const testCategories = [
        {
          id: 'c-may-1',
          policyProject: '건강도시 조성',
          unitProject: '건강생활 실천',
          detailedProject: '건강증진지원실 운영',
          formationItem: '일반운영비',
          statItem: '201-01 사무관리비',
          name: '사무관리비',
          totalBudget: 50000000,
          color: '#0d4e9c',
        },
        {
          id: 'c-may-2',
          policyProject: '건강도시 조성',
          unitProject: '건강생활 실천',
          detailedProject: '강남체력인증센터 운영',
          formationItem: '일반운영비',
          statItem: '201-01 사무관리비',
          name: '사무관리비',
          totalBudget: 30000000,
          color: '#04b4ae',
        },
      ];
      const testEntries = [
        {
          id: 'e-gen-low',
          categoryId: 'c-may-1',
          amount: 400000,
          date: '2026-05-12',
          purpose: '사무용품 소액 구입',
          actionType: 'general' as const,
          isPlanned: false,
        },
        {
          id: 'e-gen',
          categoryId: 'c-may-1',
          amount: 1200000,
          date: '2026-05-12',
          purpose: '홍보물 인쇄 제작',
          actionType: 'general' as const,
          isPlanned: false,
          docRegNum: '보건행정과-1234',
        },
        {
          id: 'e-daily',
          categoryId: 'c-may-1',
          amount: 350000,
          date: '2026-05-18',
          purpose: '현장 소모품 구입',
          actionType: 'daily_expense' as const,
          isPlanned: false,
        },
        {
          id: 'e-center',
          categoryId: 'c-may-2',
          amount: 200000,
          date: '2026-05-05',
          purpose: '체력측정 소모품',
          actionType: 'general' as const,
          isPlanned: false,
        },
        {
          // Issuance must NOT be double-counted in monthly execution sum (Rule R)
          id: 'e-issuance',
          categoryId: 'c-may-1',
          amount: 5000000,
          date: '2026-05-02',
          purpose: '일상경비 교부',
          actionType: 'issuance' as const,
          isPlanned: false,
        },
        {
          id: 'e-planned',
          categoryId: 'c-may-1',
          amount: 800000,
          date: '2026-05-25',
          purpose: '하반기 배너 발주 예정',
          actionType: 'general' as const,
          isPlanned: true,
        },
      ];

      render(
        <PortfolioDashboardView
          budgetCategories={testCategories}
          budgetEntries={testEntries}
          appMode="VITAL"
          onNavigateBudget={onNavigateBudget}
        />
      );

      // Drawer is closed initially
      expect(screen.queryByTestId('monthly-execution-side-sheet')).not.toBeInTheDocument();

      // Click May's 구분 button ('최대집행')
      fireEvent.click(screen.getByTestId('monthly-detail-btn-May'));

      const sheet = screen.getByTestId('monthly-execution-side-sheet');
      expect(sheet).toBeInTheDocument();
      // Exact 0-won parity: 200,000 + 350,000 + 1,200,000 + 400,000 = 2,150,000 (excludes 5,000,000 issuance & 800,000 planned)
      expect(screen.getByTestId('monthly-sheet-total')).toHaveTextContent('2,150,000');
      expect(screen.getByTestId('monthly-sheet-count')).toHaveTextContent('4건');
      expect(screen.getByText('홍보물 인쇄 제작')).toBeInTheDocument();
      expect(screen.getByText('현장 소모품 구입')).toBeInTheDocument();
      expect(screen.queryByText('일상경비 교부')).not.toBeInTheDocument();

      // Verify 세부사업별 grouping with subtotals + 3-tier sort:
      // 1) 세부사업 가나다순 ('강남체력인증센터 운영' 200,000원, '건강증진지원실 운영' 1,950,000원)
      // 2) 날짜 최신순 ('05-18' before '05-12'), 3) 가격 고액순 (1,200,000 before 400,000)
      const groupHeaders = screen.getAllByTestId('monthly-sheet-group-header');
      expect(groupHeaders).toHaveLength(2);
      expect(groupHeaders[0]).toHaveTextContent('강남체력인증센터 운영');
      expect(groupHeaders[0]).toHaveTextContent('1건');
      expect(groupHeaders[0]).toHaveTextContent('소계 200,000원');
      expect(groupHeaders[1]).toHaveTextContent('건강증진지원실 운영');
      expect(groupHeaders[1]).toHaveTextContent('3건');
      expect(groupHeaders[1]).toHaveTextContent('소계 1,950,000원');

      const entryRows = screen.getAllByTestId('monthly-sheet-entry-row');
      expect(entryRows.map((row) => row.textContent)).toEqual([
        expect.stringContaining('체력측정 소모품'),
        expect.stringContaining('현장 소모품 구입'),
        expect.stringContaining('홍보물 인쇄 제작'),
        expect.stringContaining('사무용품 소액 구입'),
      ]);

      // Collapse & expand first 세부사업 group cleanly
      const firstGroupToggle = groupHeaders[0].querySelector('button')!;
      fireEvent.click(firstGroupToggle);
      expect(screen.queryByText('체력측정 소모품')).not.toBeInTheDocument();
      fireEvent.click(firstGroupToggle);
      expect(screen.getByText('체력측정 소모품')).toBeInTheDocument();

      // Switch to '예정' mode inside drawer
      fireEvent.click(screen.getByTestId('monthly-sheet-mode-planned'));
      expect(screen.getByTestId('monthly-sheet-total')).toHaveTextContent('800,000');
      expect(screen.getByText('하반기 배너 발주 예정')).toBeInTheDocument();

      // Step to previous month (April -> empty)
      fireEvent.click(screen.getByTestId('monthly-sheet-prev'));
      expect(screen.getByTestId('monthly-sheet-empty')).toHaveTextContent('4월 집행 내역 없음');

      // Step forward back to May and test Escape close
      fireEvent.click(screen.getByTestId('monthly-sheet-next'));
      expect(screen.getByText('홍보물 인쇄 제작')).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('monthly-execution-side-sheet')).not.toBeInTheDocument();

      // Re-open and test deep-link navigation to budget management (2nd row is 건강증진지원실 운영)
      fireEvent.click(screen.getByTestId('monthly-detail-btn-May'));
      const navButtons = screen.getAllByRole('button', { name: '201-01 사무관리비 예산관리 이동' });
      fireEvent.click(navButtons[1]);
      expect(onNavigateBudget).toHaveBeenCalledWith({
        detailedProject: '건강증진지원실 운영',
        statItem: '201-01 사무관리비',
        categoryId: 'c-may-1',
        subView: 'categories',
      });
      expect(screen.queryByTestId('monthly-execution-side-sheet')).not.toBeInTheDocument();
    });

    it('renders 2-level detailedProject -> statItem drilldown with 0-won exclusion and dynamic dropdown sync', () => {
      const multiCategories = [
        {
          id: 'cat-a',
          policyProject: '건강증진사업',
          unitProject: '신체활동 증진',
          detailedProject: '강남 AI 메디헬스센터 운영',
          formationItem: '기간제근로자등보수',
          statItem: '101-04 기간제근로자등보수',
          name: '운동사 인건비',
          totalBudget: 60000000,
        },
        {
          id: 'cat-b',
          policyProject: '건강증진사업',
          unitProject: '신체활동 증진',
          detailedProject: '건강생활실천사업',
          formationItem: '행사운영비',
          statItem: '201-03 행사운영비',
          name: '양재천 걷기 운영',
          totalBudget: 40000000,
        },
        {
          id: 'cat-c',
          policyProject: '건강증진사업',
          unitProject: '신체활동 증진',
          detailedProject: '건강생활실천사업',
          formationItem: '사무관리비',
          statItem: '201-01 사무관리비',
          name: '홍보물 인쇄',
          totalBudget: 10000000,
        },
      ] as any[];

      const multiEntries = [
        { id: 'e-1', categoryId: 'cat-a', purpose: '급여', amount: 60000000, date: '2026-06-10', actionType: 'general' },
        { id: 'e-2', categoryId: 'cat-c', purpose: '리플릿 제작', amount: 3000000, date: '2026-11-10', actionType: 'general', isPlanned: true, isSettled: false },
      ] as any[];

      render(
        <PortfolioDashboardView
          budgetCategories={multiCategories}
          budgetEntries={multiEntries}
          appMode="VITAL"
        />
      );

      // Level 1: Only projects with unexecutedRemaining > 0 appear ('강남 AI 메디헬스센터 운영' is 0원 executed out)
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent('50,000,000');
      expect(screen.getByTestId('backlog-pending-badge')).toHaveTextContent('대기 1건');
      const level1Row = screen.getByTestId('backlog-project-row-0');
      expect(level1Row).toHaveTextContent('건강생활실천사업');
      expect(level1Row).toHaveTextContent('50,000,000');
      expect(level1Row).toHaveTextContent('100.0% · 대기 1건');
      expect(screen.queryByTestId('backlog-project-row-1')).not.toBeInTheDocument();

      // Click Level 1 project row -> drills down to Level 2 (statItems) and shows back button
      fireEvent.click(level1Row.querySelector('button')!);
      expect(screen.getByTestId('backlog-back-all')).toBeInTheDocument();
      expect(screen.getByTestId('backlog-stat-row-0')).toHaveTextContent('201-03 행사운영비');
      expect(screen.getByTestId('backlog-stat-row-0')).toHaveTextContent('80.0% · 미계획');
      expect(screen.getByTestId('backlog-stat-row-1')).toHaveTextContent('201-01 사무관리비');
      expect(screen.getByTestId('backlog-stat-row-1')).toHaveTextContent('20.0% · 대기 1건');

      const swatches = screen.getAllByTestId('breakdown-color-swatch');
      expect(swatches).toHaveLength(2);
      expect(swatches[0]).toHaveStyle({ backgroundColor: VLDS_CHART_PALETTE.backlogVital[0] });
      expect(swatches[1]).toHaveStyle({ backgroundColor: VLDS_CHART_PALETTE.backlogVital[1] });

      // Filter by 100%-executed project via dropdown -> empty backlog state
      const select = screen.getByTestId('execution-project-select');
      fireEvent.change(select, { target: { value: '강남 AI 메디헬스센터 운영' } });
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent('0');
      expect(screen.getByText('전액 집행 완료')).toBeInTheDocument();
      expect(screen.getByTestId('backlog-empty-state')).toHaveTextContent('미집행 잔액 없음');
    });

    it('preserves 0-won mathematical parity when categories lack detailedProject and formats <0.1% positive shares cleanly', () => {
      const edgeCategories = [
        { id: 'c1', detailedProject: '사업1', statItem: '201-01 사무관리비', name: '항목1', totalBudget: 99970000 },
        { id: 'c2', detailedProject: '', unitProject: '미분류단위사업', statItem: '201-02 공공운영비', name: '소액항목', totalBudget: 30000 },
      ] as any[];
      const edgeEntries = [
        { id: 'ee1', categoryId: 'c1', purpose: '부분집행', amount: 0, date: '2026-04-01', actionType: 'general' },
      ] as any[];

      render(
        <PortfolioDashboardView
          budgetCategories={edgeCategories}
          budgetEntries={edgeEntries}
          appMode="VITAL"
        />
      );

      // Fallback project '미분류단위사업' appears in selector and 30,000원 / 100,000,000원 formats share as '<0.1%'
      expect(screen.getByRole('option', { name: '미분류단위사업' })).toBeInTheDocument();
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent('100,000,000');
      expect(screen.getByText(/<0\.1%/)).toBeInTheDocument();
    });

    it('renders live SSOT Budget Backlog 2-level drilldown with 0-won parity, inline pending detail, and workspace navigation', () => {
      const realCategories = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'data/BUDGET_CATEGORIES.json'), 'utf-8')
      );
      const realEntries = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'data/BUDGET_ENTRIES.json'), 'utf-8')
      );

      // Independently compute expected SSOT backlog from live JSON (Double-do 0-won parity check)
      const computeBacklog = (cats: any[], entries: any[]) => {
        let totalBudget = 0;
        let realExecuted = 0;
        let pendingAmount = 0;
        let pendingCount = 0;
        let unplannedAmount = 0;
        for (const cat of cats) {
          totalBudget += cat.totalBudget;
          const catEntries = entries.filter((e) => e.categoryId === cat.id);
          let gs = 0, di = 0, de = 0, gp = 0, dp = 0, locked = 0;
          for (const e of catEntries) {
            if (e.isPlanned) {
              if (!e.isSettled) {
                pendingCount += 1;
                if (e.actionType === 'daily_expense') dp += e.amount;
                else gp += e.amount;
              }
            } else if (e.actionType !== 'settle') {
              if (!e.actionType || e.actionType === 'general' || e.actionType === 'correction' || e.actionType === 'transfer') {
                if (e.actionType === 'transfer') gs += e.transferDirection === 'out' ? e.amount : -e.amount;
                else gs += e.amount;
              } else if (e.actionType === 'issuance') {
                di += e.amount;
              } else if (e.actionType === 'daily_expense') {
                de += e.amount;
              }
            }
          }
          for (const sub of cat.subItems || []) {
            if (sub.isLocked) locked += sub.amount;
            else for (const calc of sub.calculations || []) if (calc.isLocked) locked += calc.amount;
          }
          realExecuted += gs + de;
          pendingAmount += gp + dp + locked;
          unplannedAmount += (cat.totalBudget - gs - di - gp - locked) + (di - de - dp);
        }
        const unexecutedRemaining = totalBudget - realExecuted;
        const pendingShare = unexecutedRemaining > 0 ? (pendingAmount / unexecutedRemaining) * 100 : 0;
        return { totalBudget, realExecuted, unexecutedRemaining, pendingAmount, pendingCount, unplannedAmount, pendingShare };
      };

      const expectedAll = computeBacklog(realCategories, realEntries);
      expect(expectedAll.pendingAmount + expectedAll.unplannedAmount).toBe(expectedAll.unexecutedRemaining);

      const onNavigateModule = jest.fn();
      const { container } = render(
        <PortfolioDashboardView
          budgetCategories={realCategories}
          budgetEntries={realEntries}
          appMode="VITAL"
          onNavigateModule={onNavigateModule}
        />
      );

      // Verify Level 1 header, pending badge, and center unexecuted remaining match live SSOT with 0-won error
      expect(screen.getByText('예산 처리대기')).toBeInTheDocument();
      expect(screen.getByTestId('backlog-pending-badge')).toHaveTextContent(`대기 ${expectedAll.pendingCount}건`);
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent(
        expectedAll.unexecutedRemaining.toLocaleString()
      );
      // Verify 0-won real-execution parity between donut center and bottom 4 KPI cards (overall)
      expect(screen.getByTestId('kpi-remaining-amount')).toHaveTextContent(
        expectedAll.unexecutedRemaining.toLocaleString()
      );
      expect(screen.getByTestId('kpi-executed-amount')).toHaveTextContent(
        expectedAll.realExecuted.toLocaleString()
      );
      const expectedAllRate = (expectedAll.realExecuted / expectedAll.totalBudget) * 100;
      expect(screen.getByTestId('kpi-execution-rate')).toHaveTextContent(`${expectedAllRate.toFixed(1)}%`);
      expect(screen.getByTestId('kpi-remaining-rate')).toHaveTextContent(`${(100 - expectedAllRate).toFixed(1)}%`);
      expect(
        screen.getByText(`대기 ${expectedAll.pendingCount}건 · ${expectedAll.pendingShare.toFixed(1)}%`)
      ).toBeInTheDocument();
      expect(container.textContent || '').not.toContain('본청');

      // Verify enlarged 252x252 donut box, 5:5 graph-to-legend grid split, and z-index stacking hierarchy
      expect(screen.getByTestId('donut-legend-split')).toHaveClass('grid', 'grid-cols-1', 'sm:grid-cols-2');
      const centerOverlay = screen.getByTestId('donut-center-overlay');
      expect(centerOverlay).toHaveClass('z-0', 'pointer-events-none');
      expect(centerOverlay.parentElement).toHaveClass('w-[252px]', 'h-[252px]');

      // Verify 3 detailedProject rows sorted descending with Gangnam Public-Admin palette swatches
      const swatches = screen.getAllByTestId('breakdown-color-swatch');
      expect(swatches).toHaveLength(3);
      expect(swatches[0]).toHaveStyle({ backgroundColor: VLDS_CHART_PALETTE.backlogVital[0] });
      expect(swatches[1]).toHaveStyle({ backgroundColor: VLDS_CHART_PALETTE.backlogVital[1] });
      expect(swatches[2]).toHaveStyle({ backgroundColor: VLDS_CHART_PALETTE.backlogVital[2] });

      // Drill down into the largest unexecuted project by clicking the first project row
      const targetProject = '강남체력인증센터 운영';
      const targetProjectCats = realCategories.filter(
        (c: any) => (c.detailedProject || c.unitProject || '기타 사업') === targetProject
      );
      const expectedProject = computeBacklog(targetProjectCats, realEntries);
      const expectedStatRows = targetProjectCats
        .map((cat: any) => {
          const stats = computeBacklog([cat], realEntries);
          const pendingEntries = realEntries.filter(
            (e: any) => e.categoryId === cat.id && e.isPlanned && !e.isSettled
          );
          return {
            statItem: cat.statItem || cat.name || '기타 과목',
            unexecutedRemaining: stats.unexecutedRemaining,
            pendingEntries,
          };
        })
        .filter((row: any) => row.unexecutedRemaining > 0)
        .sort((a: any, b: any) => b.unexecutedRemaining - a.unexecutedRemaining);

      fireEvent.click(screen.getByTestId('backlog-project-row-0').querySelector('button')!);
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent(
        expectedProject.unexecutedRemaining.toLocaleString()
      );
      expect(screen.getByTestId('kpi-remaining-amount')).toHaveTextContent(
        expectedProject.unexecutedRemaining.toLocaleString()
      );
      expect(screen.getByTestId('kpi-executed-amount')).toHaveTextContent(
        expectedProject.realExecuted.toLocaleString()
      );
      expect(screen.getByTestId('backlog-pending-badge')).toHaveTextContent(`대기 ${expectedProject.pendingCount}건`);
      expect(screen.getByTestId('backlog-stat-row-0')).toHaveTextContent(expectedStatRows[0].statItem);

      // Expand the first statItem with pending entries to inspect inline pending detail and navigate to workspace
      const pendingRowIdx = Math.max(
        0,
        expectedStatRows.findIndex((row: any) => row.pendingEntries.length > 0)
      );
      const targetStatRow = expectedStatRows[pendingRowIdx];
      fireEvent.click(screen.getByTestId(`backlog-stat-row-${pendingRowIdx}`).querySelector('button')!);
      const detailDrawer = screen.getByTestId('backlog-stat-detail');
      expect(detailDrawer).toBeInTheDocument();
      if (targetStatRow.pendingEntries.length > 0) {
        expect(screen.getAllByTestId('backlog-pending-entry')).toHaveLength(
          targetStatRow.pendingEntries.length
        );
        for (const pe of targetStatRow.pendingEntries) {
          expect(detailDrawer).toHaveTextContent(pe.purpose);
        }
      }

      fireEvent.click(screen.getByTestId('backlog-goto-workspace'));
      expect(onNavigateModule).toHaveBeenCalledWith('workspace');

      // Click '← 전체' to return cleanly to Level 1
      fireEvent.click(screen.getByTestId('backlog-back-all'));
      expect(screen.getByTestId('donut-center-unexecuted')).toHaveTextContent(
        expectedAll.unexecutedRemaining.toLocaleString()
      );
      expect(screen.queryByTestId('backlog-back-all')).not.toBeInTheDocument();
    });

    it('renders 4 KPI cards in PortfolioDashboardViewSkeleton without inline ContactsBox and removes English clichés in ProtectedApp.tsx', () => {
      render(<PortfolioDashboardViewSkeleton />);
      const kpiSkeletons = screen.getAllByTestId('dashboard-skeleton-kpi-card');
      expect(kpiSkeletons).toHaveLength(4);
      expect(screen.queryByTestId('dashboard-skeleton-contacts')).not.toBeInTheDocument();

      const protectedAppSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/components/ProtectedApp.tsx'),
        'utf-8'
      );
      expect(protectedAppSrc).toContain('통합업무지원시스템');
      expect(protectedAppSrc).toContain('예산관리');
      expect(protectedAppSrc).toContain('로그아웃');
      expect(protectedAppSrc).not.toContain('Precision Operations Intelligence');
      expect(protectedAppSrc).not.toContain('>SECURE<');
      expect(protectedAppSrc).not.toContain('Vital Information & Task Architecture Ledger');
    });
  });

  describe('4. Yangjae Festival Minimalist Source & Static Replica Verification', () => {
    const getStaticReplicaHtml = () => {
      const outPath = path.join(process.cwd(), 'out/festival/yangjae/index.html');
      if (fs.existsSync(outPath)) {
        return fs.readFileSync(outPath, 'utf-8');
      }
      const template = fs.readFileSync(
        path.join(process.cwd(), 'scripts/pages-template.html'),
        'utf-8'
      );
      const festivalData = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), 'data/FESTIVAL_YANGJAE_2026.json'), 'utf-8')
      );
      return template.replace('__APP_DATA_JSON__', JSON.stringify(festivalData));
    };

    it('renders YangjaeFestivalSkeleton with minimalist 1px border, 4-KPI wide grid, and 5-tab segmented bar', () => {
      const { container } = render(<YangjaeFestivalSkeleton />);
      expect(container.innerHTML).not.toContain('border-2');
      expect(container.innerHTML).toContain('border-slate-200/80');
      expect(container.innerHTML).toContain('grid-cols-4');
      expect(container.innerHTML).toContain('grid-cols-5');
    });

    it('verifies YangjaeFestivalDashboard.tsx, LocalhostStatusHUD.tsx, and pages-template.html minimalist integrity', () => {
      const dashboardSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/components/festival/YangjaeFestivalDashboard.tsx'),
        'utf-8'
      );
      const hudSrc = fs.readFileSync(
        path.join(process.cwd(), 'src/components/layout/LocalhostStatusHUD.tsx'),
        'utf-8'
      );
      const templateSrc = fs.readFileSync(
        path.join(process.cwd(), 'scripts/pages-template.html'),
        'utf-8'
      );
      const outHtmlSrc = getStaticReplicaHtml();

      // Root container and segmented tabs use 1px border-slate-200/80 and white active pill
      expect(dashboardSrc).toContain('sm:rounded-xl sm:border sm:border-slate-200/80 sm:shadow-2xs');
      expect(dashboardSrc).toContain('bg-slate-100/90 p-1 rounded-xl border border-slate-200/80');
      expect(dashboardSrc).toContain('bg-white text-slate-900 shadow-2xs border-slate-200/80 font-extrabold');
      expect(dashboardSrc).not.toContain('border-2 border-slate-300');
      expect(dashboardSrc).not.toContain('border-b-2 border-slate-900');

      // Ensure only a single saveToast modal exists in YangjaeFestivalDashboard.tsx
      const saveToastMatches = dashboardSrc.match(/\{saveToast &&/g) || [];
      expect(saveToastMatches.length).toBe(1);

      // LocalhostStatusHUD dynamically renders status.toUpperCase() rather than hardcoding ONLINE
      expect(hudSrc).toContain('{status.toUpperCase()}');

      // Static template and generated out HTML match minimalist specifications and CSS variables
      expect(templateSrc).toContain('--bg: #f4f4f2;');
      expect(templateSrc).toContain('.shadow-2xs');
      expect(templateSrc).toContain('sm:rounded-xl sm:border sm:shadow-2xs');
      expect(templateSrc).toContain('bg-slate-100/90 p-1 rounded-xl border border-slate-200/80');
      expect(templateSrc).not.toContain('border-2 border-slate-300');
      expect(outHtmlSrc).toContain('--bg: #f4f4f2;');
      expect(outHtmlSrc).toContain('sm:rounded-xl sm:border sm:shadow-2xs');
      expect(outHtmlSrc).not.toContain('border-2 border-slate-300');
    });

    it('parses and executes the embedded JavaScript in out/festival/yangjae/index.html without SyntaxError and preserves is-large-font across tabs', () => {
      const outHtmlSrc = getStaticReplicaHtml();

      const scriptMatches = outHtmlSrc.match(/<script>([\s\S]*?)<\/script>/g);
      expect(scriptMatches).not.toBeNull();
      const mainScript = scriptMatches![scriptMatches!.length - 1].replace(/<\/?script>/g, '');

      // Verify script compiles without SyntaxError (e.g. no duplicate const DUTY_CATEGORIES)
      expect(() => new Function(mainScript)).not.toThrow();

      // Mount HTML body into jsdom and run the script (excluding remote fetch)
      const bodyMatch = outHtmlSrc.match(/<body[^>]*>([\s\S]*?)<script>/);
      expect(bodyMatch).not.toBeNull();
      document.body.innerHTML = bodyMatch![1];

      const safeScript = mainScript.replace('setInterval(pollLatestData, 3000);', '');
      new Function(safeScript)();

      const appRoot = document.getElementById('app-root')!;
      const fontBtn = document.getElementById('btn-toggle-font')!;
      const boothsTabBtn = document.getElementById('tab-booths')!;
      const dutiesTabBtn = document.getElementById('tab-duties')!;

      // Toggle large font ON
      fireEvent.click(fontBtn);
      expect(appRoot.classList.contains('is-large-font')).toBe(true);
      expect(fontBtn.className).toContain('bg-white text-slate-900 border-white shadow-2xs');

      // Switch to booths tab -> is-large-font must persist on #app-root and render 19 operating entities + 1 HQ
      fireEvent.click(boothsTabBtn);
      expect(appRoot.classList.contains('is-large-font')).toBe(true);
      expect(document.getElementById('booth-summary-banner')!.textContent).toContain('총 19개 기관');
      expect(document.getElementById('booth-summary-banner')!.textContent).toContain('본부 1');

      // Switch to duties tab -> is-large-font must persist and duties list must render
      fireEvent.click(dutiesTabBtn);
      expect(appRoot.classList.contains('is-large-font')).toBe(true);
      expect(document.getElementById('duties-table-container')!.textContent).toContain('역할:');
    });
  });
});

