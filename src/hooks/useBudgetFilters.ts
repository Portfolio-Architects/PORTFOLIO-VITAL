 
import { useState, useEffect, useMemo, useCallback, useSyncExternalStore } from 'react';
import { BudgetCategory, BudgetEntry } from '@/types';

function formatN(n: number) { return n.toLocaleString('ko-KR'); }

export type BudgetQuickFilter = 'all' | 'has_planned' | 'has_daily';
export type BudgetSortMode = 'project' | 'remaining' | 'rate';

interface SavedBudgetFilters {
  month: string;
  quickFilter: BudgetQuickFilter;
  sortMode: BudgetSortMode;
  includePlanned: boolean;
}

const DEFAULT_SAVED_FILTERS: SavedBudgetFilters = {
  month: '전체',
  quickFilter: 'all',
  sortMode: 'project',
  includePlanned: true,
};

const VALID_QUICK_FILTERS = new Set<BudgetQuickFilter>(['all', 'has_planned', 'has_daily']);
const VALID_SORT_MODES = new Set<BudgetSortMode>(['project', 'remaining', 'rate']);

let cachedFiltersJson = '';
let cachedFilters: SavedBudgetFilters = DEFAULT_SAVED_FILTERS;

const subscribeFiltersStorage = (callback: () => void) => {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: StorageEvent) => {
    if (e.key === 'hchps-budget-filters-v2' || !e.key) callback();
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
};

const getFiltersSnapshot = (): SavedBudgetFilters => {
  if (typeof window === 'undefined') return DEFAULT_SAVED_FILTERS;
  const saved = localStorage.getItem('hchps-budget-filters-v2') || '';
  if (saved === cachedFiltersJson) return cachedFilters;
  cachedFiltersJson = saved;
  if (!saved) {
    cachedFilters = DEFAULT_SAVED_FILTERS;
    return DEFAULT_SAVED_FILTERS;
  }
  try {
    const parsed = JSON.parse(saved);
    const qf = VALID_QUICK_FILTERS.has(parsed.quickFilter) ? parsed.quickFilter : 'all';
    const sm = VALID_SORT_MODES.has(parsed.sortMode) ? parsed.sortMode : 'project';
    cachedFilters = {
      month: typeof parsed.month === 'string' ? parsed.month : '전체',
      quickFilter: qf,
      sortMode: sm,
      includePlanned: typeof parsed.includePlanned === 'boolean' ? parsed.includePlanned : true,
    };
    return cachedFilters;
  } catch {
    cachedFilters = DEFAULT_SAVED_FILTERS;
    return DEFAULT_SAVED_FILTERS;
  }
};

const getFiltersServerSnapshot = () => DEFAULT_SAVED_FILTERS;

export function useBudgetFilters(
  categories: BudgetCategory[],
  entries: BudgetEntry[],
  getCategoryStats: (id: string, excludePlanned?: boolean) => any
) {
  const savedFilters = useSyncExternalStore(subscribeFiltersStorage, getFiltersSnapshot, getFiltersServerSnapshot);

  // Legacy in-memory hierarchy filters default to empty (orphaned localStorage keys ignored)
  const [filterPolicy, setFilterPolicy] = useState<string[]>([]);
  const [filterUnit, setFilterUnit] = useState<string[]>([]);
  const [filterDetail, setFilterDetail] = useState<string[]>([]);
  const [filterStat, setFilterStat] = useState<string[]>([]);

  const [filterMonthState, setFilterMonthState] = useState<string | null>(null);
  const [quickFilterState, setQuickFilterState] = useState<BudgetQuickFilter | null>(null);
  const [sortModeState, setSortModeState] = useState<BudgetSortMode | null>(null);
  const [includePlannedState, setIncludePlannedState] = useState<boolean | null>(null);

  const filterMonth = filterMonthState ?? savedFilters.month;
  const quickFilter = quickFilterState ?? savedFilters.quickFilter;
  const sortMode = sortModeState ?? savedFilters.sortMode;
  const includePlanned = includePlannedState ?? savedFilters.includePlanned;

  const setFilterMonth = useCallback((val: React.SetStateAction<string>) => {
    setFilterMonthState(prev => {
      const cur = prev ?? savedFilters.month;
      return typeof val === 'function' ? val(cur) : val;
    });
  }, [savedFilters.month]);

  const setQuickFilter = useCallback((val: React.SetStateAction<BudgetQuickFilter>) => {
    setQuickFilterState(prev => {
      const cur = prev ?? savedFilters.quickFilter;
      return typeof val === 'function' ? val(cur) : val;
    });
  }, [savedFilters.quickFilter]);

  const setSortMode = useCallback((val: React.SetStateAction<BudgetSortMode>) => {
    setSortModeState(prev => {
      const cur = prev ?? savedFilters.sortMode;
      return typeof val === 'function' ? val(cur) : val;
    });
  }, [savedFilters.sortMode]);

  const setIncludePlanned = useCallback((val: React.SetStateAction<boolean>) => {
    setIncludePlannedState(prev => {
      const cur = prev ?? savedFilters.includePlanned;
      return typeof val === 'function' ? val(cur) : val;
    });
  }, [savedFilters.includePlanned]);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState<string>('');
  const [savedFilterNotice, setSavedFilterNotice] = useState<string | null>(null);
  const isLoaded = true;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 120);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    if (!savedFilterNotice) return;
    const timer = setTimeout(() => setSavedFilterNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [savedFilterNotice]);

  const handleSaveFilters = useCallback(() => {
    try {
      const payload = JSON.stringify({
        month: filterMonth,
        quickFilter,
        sortMode,
        includePlanned,
      });
      localStorage.setItem('hchps-budget-filters-v2', payload);
      cachedFiltersJson = payload;
      cachedFilters = { month: filterMonth, quickFilter, sortMode, includePlanned };
    } catch {
      // Ignore storage quota errors in restricted environments
    }
    setSavedFilterNotice('필터 저장 완료');
  }, [filterMonth, quickFilter, sortMode, includePlanned]);

  const handleResetFilters = useCallback(() => {
    setFilterPolicy([]);
    setFilterUnit([]);
    setFilterDetail([]);
    setFilterStat([]);
    setFilterMonthState('전체');
    setQuickFilterState('all');
    setSortModeState('project');
    setIncludePlannedState(true);
    setSearchTerm('');
    setDebouncedSearchTerm('');
    setSavedFilterNotice(null);
    try {
      localStorage.removeItem('hchps-budget-filters-v2');
      cachedFiltersJson = '';
      cachedFilters = DEFAULT_SAVED_FILTERS;
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Hierarchical & Multi-Criteria Filter Calculation
  const policySet = useMemo(() => new Set(filterPolicy), [filterPolicy]);
  const unitSet = useMemo(() => new Set(filterUnit), [filterUnit]);
  const detailSet = useMemo(() => new Set(filterDetail), [filterDetail]);
  const statSet = useMemo(() => new Set(filterStat), [filterStat]);

  const monthNum = useMemo(() => {
    if (!filterMonth || filterMonth === '전체') return null;
    const matched = filterMonth.match(/\d+/);
    return matched ? parseInt(matched[0], 10) : null;
  }, [filterMonth]);

  const searchKeyword = useMemo(() => {
    return debouncedSearchTerm.trim().toLowerCase();
  }, [debouncedSearchTerm]);

  // Pre-index matching category IDs from entries in O(Entries) time for ultra-fast lookup
  const matchingCategoryIdsFromEntries = useMemo(() => {
    if (!searchKeyword) return null;
    const set = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (
        (e.docRegNum || '').toLowerCase().includes(searchKeyword) ||
        (e.executor || '').toLowerCase().includes(searchKeyword) ||
        (e.purpose || '').toLowerCase().includes(searchKeyword) ||
        (e.memo || '').toLowerCase().includes(searchKeyword)
      ) {
        set.add(e.categoryId);
      }
    }
    return set;
  }, [entries, searchKeyword]);

  // Pre-index category IDs matching selected month in O(Entries) time with zero Date allocation
  const categoryIdsMatchingMonth = useMemo(() => {
    if (monthNum === null) return null;
    const set = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.date) {
        const parts = e.date.split('-');
        if (parts.length >= 2) {
          const m = parseInt(parts[1], 10);
          if (m === monthNum) {
            set.add(e.categoryId);
          }
        }
      }
    }
    return set;
  }, [entries, monthNum]);

  const { uniquePolicies, unitOptions, detailOptions, statOptions, filteredCategoriesTree } = useMemo(() => {
    const policySums: Record<string, number> = {};
    const unitSums: Record<string, number> = {};
    const detailSums: Record<string, number> = {};
    const detailUsedSums: Record<string, number> = {};
    const statSums: Record<string, number> = {};
    const tree: BudgetCategory[] = [];

    const hasPolicy = policySet.size > 0;
    const hasUnit = unitSet.size > 0;
    const hasDetail = detailSet.size > 0;
    const hasStat = statSet.size > 0;

    for (let i = 0; i < categories.length; i++) {
      const c = categories[i];
      const pMatch = !hasPolicy || policySet.has(c.policyProject || '');
      const uMatch = !hasUnit || unitSet.has(c.unitProject || '');
      const dMatch = !hasDetail || detailSet.has(c.detailedProject || '');
      const sMatch = !hasStat || statSet.has(c.statItem || '');

      // Month filter check: O(1) pre-indexed set lookup
      const monthMatch = categoryIdsMatchingMonth ? categoryIdsMatchingMonth.has(c.id) : true;

      // Search keyword match check across policy, category, subItems, docRegNum, purpose
      let searchMatch = true;
      if (searchKeyword) {
        const inPolicy = (c.policyProject || '').toLowerCase().includes(searchKeyword);
        const inUnit = (c.unitProject || '').toLowerCase().includes(searchKeyword);
        const inDetail = (c.detailedProject || '').toLowerCase().includes(searchKeyword);
        const inName = (c.name || '').toLowerCase().includes(searchKeyword);
        const inStat = (c.statItem || '').toLowerCase().includes(searchKeyword);
        const inFormation = (c.formationItem || '').toLowerCase().includes(searchKeyword);
        const inManagement = (c.managementProject || '').toLowerCase().includes(searchKeyword);
        let inSubItems = false;
        if (c.subItems) {
          for (let j = 0; j < c.subItems.length; j++) {
            const s = c.subItems[j];
            if (
              (s.name || '').toLowerCase().includes(searchKeyword) ||
              (s.prefix || '').toLowerCase().includes(searchKeyword) ||
              (s.calculation || '').toLowerCase().includes(searchKeyword)
            ) {
              inSubItems = true;
              break;
            }
          }
        }
        const inEntries = matchingCategoryIdsFromEntries ? matchingCategoryIdsFromEntries.has(c.id) : false;
        searchMatch = inPolicy || inUnit || inDetail || inName || inStat || inFormation || inManagement || inSubItems || inEntries;
      }

      if (c.policyProject) {
        policySums[c.policyProject] = (policySums[c.policyProject] || 0) + c.totalBudget;
      }
      if (pMatch && c.unitProject) {
        unitSums[c.unitProject] = (unitSums[c.unitProject] || 0) + c.totalBudget;
      }
      if (pMatch && uMatch && c.detailedProject) {
        detailSums[c.detailedProject] = (detailSums[c.detailedProject] || 0) + c.totalBudget;
        const catStats = getCategoryStats(c.id);
        if (catStats) {
          detailUsedSums[c.detailedProject] = (detailUsedSums[c.detailedProject] || 0) + (catStats.spent + catStats.planned);
        }
      }
      if (pMatch && uMatch && dMatch && c.statItem) {
        statSums[c.statItem] = (statSums[c.statItem] || 0) + c.totalBudget;
      }

      if (pMatch && uMatch && dMatch && sMatch && monthMatch && searchMatch) {
        tree.push(c);
      }
    }

    const policyKeys = Object.keys(policySums);
    const uniquePolicies = new Array(policyKeys.length);
    for (let i = 0; i < policyKeys.length; i++) {
      const p = policyKeys[i];
      uniquePolicies[i] = { value: p, suffix: `${formatN(policySums[p])}원` };
    }

    const unitKeys = Object.keys(unitSums);
    const unitOptions = new Array(unitKeys.length);
    for (let i = 0; i < unitKeys.length; i++) {
      const u = unitKeys[i];
      unitOptions[i] = { value: u, suffix: `${formatN(unitSums[u])}원` };
    }

    const detailKeys = Object.keys(detailSums);
    const detailOptions = new Array(detailKeys.length);
    for (let i = 0; i < detailKeys.length; i++) {
      const d = detailKeys[i];
      const total = detailSums[d] || 0;
      const used = detailUsedSums[d] || 0;
      const rate = total > 0 ? ((used / total) * 100).toFixed(1) : '0.0';
      detailOptions[i] = { value: d, suffix: `${formatN(total)}원 (${rate}%)` };
    }

    const statKeys = Object.keys(statSums);
    const statOptions = new Array(statKeys.length);
    for (let i = 0; i < statKeys.length; i++) {
      const s = statKeys[i];
      statOptions[i] = { value: s, suffix: `${formatN(statSums[s])}원` };
    }

    return {
      uniquePolicies,
      unitOptions,
      detailOptions,
      statOptions,
      filteredCategoriesTree: tree
    };
  }, [categories, policySet, unitSet, detailSet, statSet, searchKeyword, matchingCategoryIdsFromEntries, categoryIdsMatchingMonth, getCategoryStats]);

  const groupedByPolicy = useMemo(() => {
    const groupsMap: Record<string, BudgetCategory[]> = {};
    filteredCategoriesTree.forEach(cat => {
      const policy = cat.policyProject || '분류되지 않음';
      if (!groupsMap[policy]) {
        groupsMap[policy] = [];
      }
      groupsMap[policy].push(cat);
    });
    return Object.keys(groupsMap).map(policy => ({
      policyName: policy,
      cats: groupsMap[policy]
    }));
  }, [filteredCategoriesTree]);

  // Dynamic stats based on selected filters
  const filteredStats = useMemo(() => {
    let totalBudget = 0;
    let remaining = 0;
    let totalSpent = 0;
    let totalPlanned = 0;

    let dailyExpenseIssued = 0;
    let dailyExpenseSpent = 0;
    let dailyExpenseRemaining = 0;

    filteredCategoriesTree.forEach(cat => {
      const catStats = getCategoryStats(cat.id);
      const pureStats = getCategoryStats(cat.id, true);
      if (catStats) {
        totalBudget += catStats.totalBudget;
        remaining += catStats.remaining;
        totalSpent += catStats.spent;
        totalPlanned += catStats.planned;
        dailyExpenseIssued += catStats.dailyExpenseIssued;
        dailyExpenseSpent += catStats.dailyExpenseSpent;
        dailyExpenseRemaining += pureStats ? pureStats.dailyExpenseRemaining : (catStats.dailyExpenseIssued - catStats.dailyExpenseSpent);
      }
    });

    return { totalBudget, remaining, totalSpent, totalPlanned, dailyExpenseIssued, dailyExpenseSpent, dailyExpenseRemaining };
  }, [filteredCategoriesTree, getCategoryStats]);

  return {
    filterPolicy, setFilterPolicy,
    filterUnit, setFilterUnit,
    filterDetail, setFilterDetail,
    filterStat, setFilterStat,
    filterMonth, setFilterMonth,
    selectedMonthNumber: monthNum,
    quickFilter, setQuickFilter,
    sortMode, setSortMode,
    includePlanned, setIncludePlanned,
    searchTerm, setSearchTerm,
    deferredSearchTerm: debouncedSearchTerm,
    savedFilterNotice,
    isLoaded,
    handleSaveFilters,
    handleResetFilters,
    uniquePolicies,
    unitOptions,
    detailOptions,
    statOptions,
    filteredCategoriesTree,
    groupedByPolicy,
    filteredStats
  };
}
