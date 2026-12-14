'use client';

import React from 'react';
import { ModuleType } from '@/types';
import { Archive, BookOpen, LayoutDashboard, CalendarCheck2, FolderSearch, FileText, LogOut } from 'lucide-react';

export interface SubNavItem {
  id: string;
  label: string;
}

interface TopNavProps {
  activeModule: ModuleType;
  onModuleChange: (module: ModuleType) => void;
  taskStats: { total: number; done: number; overdue: number };
  appMode: 'HCHPS' | 'VITAL';
  onModeChange: (mode: 'HCHPS' | 'VITAL') => void;
  onPreloadModule?: (module: ModuleType) => void;
  onOpenLogs?: () => void;
  onLogout?: () => void;
  subNavItems?: ReadonlyArray<SubNavItem>;
  activeSubNavId?: string;
  onSubNavSelect?: (subId: string) => void;
  isContactsOpen?: boolean;
  onToggleContacts?: () => void;
  onPreloadContacts?: () => void;
  isStickyNotesOpen?: boolean;
  stickyNotesCount?: number;
  onToggleStickyNotes?: () => void;
  onPreloadStickyNotes?: () => void;
}

interface NavItemDef {
  id: ModuleType;
  label: string;
  icon: React.ElementType;
}

const navItems: ReadonlyArray<NavItemDef> = [
  { id: 'dashboard', label: '업무현황', icon: LayoutDashboard },
  { id: 'workspace', label: '예산관리', icon: Archive },
  { id: 'festival', label: '양재천 페스티벌', icon: CalendarCheck2 },
  { id: 'archive', label: '문서 보관함', icon: FolderSearch },
];

export const DEFAULT_SUB_NAV_MAP: Record<ModuleType, ReadonlyArray<SubNavItem>> = {
  dashboard: [
    { id: 'backlog', label: '예산 처리대기' },
    { id: 'board', label: '행정 게시판' },
  ],
  workspace: [
    { id: 'categories', label: '과목별 대조' },
    { id: 'plan', label: '예정 · 소진 표' },
  ],
  simulator: [
    { id: 'categories', label: '과목별 대조' },
    { id: 'plan', label: '예정 · 소진 표' },
  ],
  festival: [
    { id: 'playbook', label: '히스토리 · 체크리스트' },
    { id: 'milestones', label: '추진과제' },
    { id: 'booths', label: '부스현황' },
    { id: 'duties', label: '업무분장' },
    { id: 'schedule', label: '행사식순' },
  ],
  archive: [
    { id: 'archive', label: '문서 목록' },
    { id: 'ontology', label: '문서 관계도' },
    { id: 'weekly', label: '주간업무' },
  ],
  project: [
    { id: 'project', label: '사업 관리' },
  ],
  memory: [
    { id: 'memory', label: '업무메모' },
  ],
};

const NAV_ITEM_LABEL_MAP = new Map<ModuleType, string>(navItems.map((i) => [i.id, i.label]));

function SidebarComponent({
  activeModule,
  onModuleChange,
  onPreloadModule,
  onLogout,
  subNavItems,
  activeSubNavId,
  onSubNavSelect,
  isContactsOpen = false,
  onToggleContacts,
  onPreloadContacts,
  isStickyNotesOpen = false,
  stickyNotesCount = 0,
  onToggleStickyNotes,
  onPreloadStickyNotes,
}: TopNavProps) {
  const activeLabel = NAV_ITEM_LABEL_MAP.get(activeModule) || '업무현황';
  const resolvedSubNavItems = subNavItems ?? DEFAULT_SUB_NAV_MAP[activeModule] ?? DEFAULT_SUB_NAV_MAP.dashboard;
  const resolvedActiveSubId = activeSubNavId ?? resolvedSubNavItems[0]?.id ?? '';

  return (
    <>
      <header
        data-testid="gov-gnb-header"
        className="sticky top-0 left-0 right-0 z-50 pointer-events-auto"
      >
        {/* Tier 1: Gangnam-gu Official White Top GNB Bar (Mirrors Gangnam Saeol) */}
        <div className="bg-white border-b border-slate-200">
          <div className="w-full max-w-[2400px] mx-auto px-4 sm:px-8 xl:px-12 2xl:px-16">
            <div className="flex items-center justify-between h-[52px] gap-4">
              {/* Left: Primary Korean Text Menu */}
              <div className="flex items-center gap-4 min-w-0 h-full">
                {/* Mobile Active Menu Indicator */}
                <span className="sm:hidden text-[13px] font-bold text-[#0d4e9c] truncate">
                  {activeLabel}
                </span>

                {/* Desktop Primary Horizontal Text Menu (Saeol White Top Bar Style) */}
                <nav
                  aria-label="주 업무 메뉴"
                  data-testid="gov-gnb-nav"
                  className="hidden sm:flex items-stretch h-full gap-1"
                >
                  {navItems.map((item, idx) => {
                    const isActive = activeModule === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => onModuleChange(item.id)}
                        onMouseEnter={onPreloadModule ? () => onPreloadModule(item.id) : undefined}
                        onFocus={onPreloadModule ? () => onPreloadModule(item.id) : undefined}
                        className={`relative flex items-center ${idx === 0 ? 'pl-0.5 pr-3.5' : 'px-3.5'} text-[14px] whitespace-nowrap cursor-pointer border-b-2 transition-colors ${
                          isActive
                            ? 'text-[#0d4e9c] font-extrabold border-b-[#0d4e9c]'
                            : 'text-slate-900 hover:text-[#0d4e9c] font-bold border-b-transparent'
                        }`}
                      >
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              {/* Right: Quiet Administrative Utility Bar */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="header-sticky-notes-toggle"
                  onClick={() => onToggleStickyNotes?.()}
                  onMouseEnter={() => onPreloadStickyNotes?.()}
                  onFocus={() => onPreloadStickyNotes?.()}
                  aria-expanded={isStickyNotesOpen}
                  aria-controls="sticky-notes-sheet"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] text-[12px] font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                    isStickyNotesOpen
                      ? 'bg-[#0d4e9c] text-white border-[#0d4e9c]'
                      : 'bg-slate-50 hover:bg-[#e6eff9] text-slate-800 hover:text-[#0d4e9c] border-slate-300'
                  }`}
                  title="업무메모 (Alt+N)"
                >
                  <FileText
                    className={`w-3.5 h-3.5 shrink-0 ${isStickyNotesOpen ? 'text-white' : 'text-[#0d4e9c]'}`}
                    strokeWidth={2}
                  />
                  <span>업무메모</span>
                  {stickyNotesCount > 0 && (
                    <span
                      className={`px-1 py-0 rounded-[2px] text-[10.5px] font-bold font-mono tabular-nums ${
                        isStickyNotesOpen
                          ? 'bg-[#0a3b78] text-white'
                          : 'bg-[#e6eff9] text-[#0a3b78] border border-[#b3cae6]'
                      }`}
                    >
                      {stickyNotesCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleContacts?.()}
                  onMouseEnter={() => onPreloadContacts?.()}
                  onFocus={() => onPreloadContacts?.()}
                  aria-expanded={isContactsOpen}
                  aria-controls="contacts-side-sheet"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[2px] text-[12px] font-bold border whitespace-nowrap transition-colors cursor-pointer ${
                    isContactsOpen
                      ? 'bg-[#0d4e9c] text-white border-[#0d4e9c]'
                      : 'bg-slate-50 hover:bg-[#e6eff9] text-slate-800 hover:text-[#0d4e9c] border-slate-300'
                  }`}
                  title="업무 연락처"
                >
                  <BookOpen
                    className={`w-3.5 h-3.5 shrink-0 ${isContactsOpen ? 'text-white' : 'text-slate-600'}`}
                    strokeWidth={2}
                  />
                  <span>업무 연락처</span>
                </button>

                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[2px] text-[12px] font-semibold bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-300 whitespace-nowrap transition-colors cursor-pointer"
                    title="로그아웃"
                  >
                    <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                    <span>로그아웃</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Tier 2: Gangnam Saeol Signature Turquoise-Teal Sub-Navigation Band (#04b4ae) */}
        <div
          data-testid="saeol-teal-band"
          className="hidden sm:block bg-[#04b4ae] text-white border-b border-[#039c97]"
        >
          <div className="w-full max-w-[2400px] mx-auto px-4 sm:px-8 xl:px-12 2xl:px-16">
            <div className="flex items-center justify-between h-[38px] gap-4">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[13px]">
                {resolvedSubNavItems.map((sub, idx) => {
                  const isCurrent = resolvedActiveSubId === sub.id;
                  return (
                    <React.Fragment key={sub.id}>
                      {idx > 0 && (
                        <span className="text-white/60 px-1.5 select-none" aria-hidden="true">
                          ·
                        </span>
                      )}
                      <button
                        type="button"
                        aria-pressed={isCurrent}
                        data-testid={`saeol-subnav-${sub.id}`}
                        onClick={() => onSubNavSelect?.(sub.id)}
                        className={`px-1.5 py-1 whitespace-nowrap cursor-pointer transition-opacity ${
                          isCurrent
                            ? 'text-white font-extrabold underline underline-offset-4 decoration-2'
                            : 'text-white/85 hover:text-white font-bold hover:underline underline-offset-4'
                        }`}
                      >
                        {sub.label}
                      </button>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Bar (Sharp Public-Admin Footer Bar) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#0d4e9c] border-t border-[#0a3b78]">
        <nav className="grid grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onModuleChange(item.id)}
                onTouchStart={() => onPreloadModule?.(item.id)}
                className={`flex flex-col items-center justify-center h-12 border-r border-white/15 last:border-r-0 transition-colors ${
                  isActive
                    ? 'bg-[#0a3b78] text-white border-t-2 border-t-[#04b4ae]'
                    : 'text-white/85 hover:bg-[#165eb3] hover:text-white'
                }`}
                aria-label={item.label}
                title={item.label}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.1 : 1.75} />
              </button>
            );
          })}
        </nav>
      </div>
    </>
  );
}

export const Sidebar = React.memo(SidebarComponent);
Sidebar.displayName = 'Sidebar';
