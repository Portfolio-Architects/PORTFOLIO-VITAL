'use client';

import { useState, useCallback, useMemo, useSyncExternalStore, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { readSheet, replaceAll } from '@/lib/sheets-api';
import { useBudget } from '@/hooks/useBudget';
import { SimulationEntry, ProjectSimulationSummary, StatItemSimulationSummary, generateId, BudgetCategory, BudgetEntry } from '@/types';
import { FESTIVAL_PRESET_SIMULATION_ENTRIES } from '@/lib/presets/festival5DomainPreset';

const SIMULATION_STORAGE_KEY = 'hchps-budget-simulations';

export const FESTIVAL_PRESET_ENTRIES = FESTIVAL_PRESET_SIMULATION_ENTRIES;

// Realistic Test Preset Data (8 Health Center / AI Medihealth Project Expenditures)
export const TEST_PRESET_ENTRIES: Omit<SimulationEntry, 'id' | 'createdAt'>[] = [
  {
    name: 'AI 헬스체크업 결과 분석 키오스크 구매',
    detailedProject: '건강증진지원실 운영',
    statItem: '201-01 사무관리비',
    unitPrice: 3500000,
    quantity: 2,
    amount: 7000000,
    memo: '건강증진지원실 AI 메디헬스 결과지 자동 출력 및 분석 키오스크 2대',
  },
  {
    name: '스마트 짐 근골격계 측정 장비 교정 소모품',
    detailedProject: '건강증진지원실 운영',
    statItem: '201-01 사무관리비',
    unitPrice: 250000,
    quantity: 4,
    amount: 1000000,
    memo: 'AI 신체측정 센서 정밀 교정용 센서 패키지',
  },
  {
    name: 'AI 메디헬스 센터 안내 리플릿 2차 인쇄',
    detailedProject: '건강증진지원실 운영',
    statItem: '201-01 사무관리비',
    unitPrice: 1200,
    quantity: 2500,
    amount: 3000000,
    memo: '주민 배포용 AI 운동처방 가이드북 2,500부',
  },
  {
    name: '체력측정 전담요원 하반기 피복비',
    detailedProject: '강남체력인증센터 운영',
    statItem: '201-01 사무관리비',
    unitPrice: 150000,
    quantity: 6,
    amount: 900000,
    memo: '체력측정 전담요원 하반기 지자체 유니폼 지원',
  },
  {
    name: '야외 건강체험관 공공전기료 및 수수료',
    detailedProject: '건강증진지원실 운영',
    statItem: '201-02 공공운영비',
    unitPrice: 120000,
    quantity: 3,
    amount: 360000,
    memo: '체험관 시설 운영을 위한 공공요금 분납액',
  },
  {
    name: '주민 참여 AI 헬스케어 강좌 강사수당',
    detailedProject: '건강증진지원실 운영',
    statItem: '201-03 행사운영비',
    unitPrice: 250000,
    quantity: 8,
    amount: 2000000,
    memo: '외부 운동처방 전문의 특강 수당 (총 8회)',
  },
  {
    name: '바른자세 개선사업 관내 학교 현장 출장 여비',
    detailedProject: '건강증진지원실 운영',
    statItem: '202-01 국내여비',
    unitPrice: 20000,
    quantity: 15,
    amount: 300000,
    memo: '초중고 출장 검진 관리자 현장 출장여비',
  },
  {
    name: '건강생활실천 프로그램 홍보 물품 구매',
    detailedProject: '건강생활실천사업(건강증진)',
    statItem: '201-01 사무관리비',
    unitPrice: 4500,
    quantity: 1000,
    amount: 4500000,
    memo: '캠페인용 하반기 건강 밴드 및 텀블러',
  },
];

export interface UseBudgetSimulatorReturn {
  // Budget Core State
  categories: BudgetCategory[];
  budgetEntries: BudgetEntry[];

  // Data State
  entries: SimulationEntry[];
  isLoading: boolean;

  // Filter States
  selectedDetailedProject: string;
  selectedStatItem: string;

  // Dynamic Options & Helpers
  availableDetailedProjects: string[];
  availableStatItems: string[];
  getDetailedProjects: () => string[];
  getStatItemsForProject: (detailedProject: string) => string[];
  setSelectedDetailedProject: (dp: string) => void;
  setSelectedStatItem: (st: string) => void;

  // CRUD Actions
  addEntry: (entry: Omit<SimulationEntry, 'id' | 'createdAt' | 'amount'> & { amount?: number }) => SimulationEntry;
  updateEntry: (id: string, partial: Partial<SimulationEntry>) => void;
  deleteEntry: (id: string) => void;
  resetEntries: () => void;
  loadTestPreset: () => void;
  loadFestivalPreset: () => void;

  // Real Expenditure Lifecycle Action (정산 전환)
  settleEntry: (simId: string, actualAmount?: number, actualDate?: string) => Promise<boolean | void>;

  // Aggregated Summaries
  projectSummaries: ProjectSimulationSummary[];
  statItemSummaries: StatItemSimulationSummary[];

  // Utilities
  resolveCategoryId: (detailedProject: string, statItem: string) => string | undefined;
}

const emptySimEntries: SimulationEntry[] = [];
let cachedSimJson = '';
let cachedSimList: SimulationEntry[] = emptySimEntries;

const subscribeSimStorage = (callback: () => void) => {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: StorageEvent) => {
    if (e.key === SIMULATION_STORAGE_KEY || !e.key) callback();
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
};

const getSimSnapshot = (): SimulationEntry[] => {
  if (typeof window === 'undefined') return emptySimEntries;
  const saved = localStorage.getItem(SIMULATION_STORAGE_KEY) || '';
  if (saved === cachedSimJson) return cachedSimList;
  cachedSimJson = saved;
  if (!saved) {
    cachedSimList = emptySimEntries;
    return emptySimEntries;
  }
  try {
    const parsed = JSON.parse(saved);
    if (Array.isArray(parsed)) {
      cachedSimList = parsed as SimulationEntry[];
      return cachedSimList;
    }
  } catch {}
  cachedSimList = emptySimEntries;
  return emptySimEntries;
};

const getSimServerSnapshot = () => emptySimEntries;
const EMPTY_BUDGET_CATEGORIES: BudgetCategory[] = [];
const EMPTY_BUDGET_ENTRIES: BudgetEntry[] = [];

export function useBudgetSimulator(): UseBudgetSimulatorReturn {
  const budget = useBudget();
  const categories = budget?.categories ?? EMPTY_BUDGET_CATEGORIES;
  const budgetEntries = budget?.entries ?? EMPTY_BUDGET_ENTRIES;
  const addBudgetEntry = budget?.addEntry;
  const updateBudgetEntry = budget?.updateEntry;
  const deleteBudgetEntry = budget?.deleteEntry;
  const batchDeleteBudgetEntries = budget?.batchDeleteEntries;
  const getCategoryStats = budget?.getCategoryStats;
  const budgetLoading = budget?.isLoading || false;

  const queryClient = useQueryClient();

  const { data: diskSimEntries = [], isLoading: simLoading } = useQuery({
    queryKey: ['BUDGET_SIMULATIONS'],
    queryFn: () => readSheet<SimulationEntry>('BUDGET_SIMULATIONS'),
    staleTime: 1000,
    refetchOnWindowFocus: true,
    refetchIntervalInBackground: false,
  });

  const saveSimulationsMut = useMutation({
    mutationFn: (nextEntries: SimulationEntry[]) => replaceAll('BUDGET_SIMULATIONS', nextEntries),
    onMutate: async (nextEntries) => {
      await queryClient.cancelQueries({ queryKey: ['BUDGET_SIMULATIONS'] });
      const previous = queryClient.getQueryData<SimulationEntry[]>(['BUDGET_SIMULATIONS']);
      queryClient.setQueryData<SimulationEntry[]>(['BUDGET_SIMULATIONS'], nextEntries);
      return { previous };
    },
    onError: (err, nextEntries, context) => {
      if (context?.previous) queryClient.setQueryData(['BUDGET_SIMULATIONS'], context.previous);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['BUDGET_SIMULATIONS'] });
    },
  });

  // Filter States
  const [selectedDetailedProject, setSelectedDetailedProject] = useState<string>('');
  const [selectedStatItem, setSelectedStatItem] = useState<string>('');

  // Simulation Entries State with SSR-safe useSyncExternalStore
  const storedEntries = useSyncExternalStore(subscribeSimStorage, getSimSnapshot, getSimServerSnapshot);
  const [entriesOverride, setEntriesOverride] = useState<SimulationEntry[] | null>(null);

  // If disk entries are loaded and available, prefer them; otherwise fallback to storedEntries
  const effectiveStored = diskSimEntries.length > 0 ? diskSimEntries : storedEntries;
  const entries = entriesOverride ?? effectiveStored;
  const entriesRef = useRef<SimulationEntry[]>(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  // Single-run auto-sync between disk SSOT and localStorage cache to prevent infinite render loops
  const hasSyncedRef = useRef(false);
  useEffect(() => {
    if (hasSyncedRef.current || simLoading) return;

    if (diskSimEntries && diskSimEntries.length > 0) {
      hasSyncedRef.current = true;
      try {
        const local = getSimSnapshot();
        if (JSON.stringify(diskSimEntries) !== JSON.stringify(local)) {
          localStorage.setItem(SIMULATION_STORAGE_KEY, JSON.stringify(diskSimEntries));
        }
      } catch {}
    } else if (diskSimEntries && diskSimEntries.length === 0 && storedEntries.length > 0) {
      hasSyncedRef.current = true;
      saveSimulationsMut.mutate(storedEntries);
    }
  }, [diskSimEntries, simLoading, storedEntries, saveSimulationsMut]);

  const setEntries = useCallback((updater: SimulationEntry[] | ((prev: SimulationEntry[]) => SimulationEntry[])) => {
    hasSyncedRef.current = true;
    const current = entriesRef.current ?? (diskSimEntries.length > 0 ? diskSimEntries : getSimSnapshot());
    const next = typeof updater === 'function' ? updater(current) : updater;
    entriesRef.current = next;
    setEntriesOverride(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(SIMULATION_STORAGE_KEY, JSON.stringify(next));
      } catch (err) {
        console.warn('[useBudgetSimulator] Failed to save simulation entries:', err);
      }
    }
    saveSimulationsMut.mutate(next);
  }, [diskSimEntries, saveSimulationsMut]);

  // Combine storedEntries with any SSOT budgetEntries that are planned (isPlanned: true)
  const mergedEntries = useMemo<SimulationEntry[]>(() => {
    const list: SimulationEntry[] = [];
    const seenSimIds = new Set<string>();
    const existingBudgetEntryIds = new Set<string>();

    // 1. Ingest local entries, deduplicating any accidental duplicates in storage
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e || !e.id) continue;
      if (seenSimIds.has(e.id)) continue;
      seenSimIds.add(e.id);
      if (e.budgetEntryId) {
        existingBudgetEntryIds.add(e.budgetEntryId);
      }
      list.push({ ...e });
    }

    // 2. Ingest or sync with SSOT planned budget entries
    if (budgetEntries) {
      for (let i = 0; i < budgetEntries.length; i++) {
        const be = budgetEntries[i];
        if (!be.isPlanned) continue;

        // Check if this budget entry already matches an entry in list
        let matchedIdx = -1;
        if (be.simulationEntryId && seenSimIds.has(be.simulationEntryId)) {
          matchedIdx = list.findIndex(e => e.id === be.simulationEntryId);
        } else if (be.id && existingBudgetEntryIds.has(be.id)) {
          matchedIdx = list.findIndex(e => e.budgetEntryId === be.id);
        }

        if (matchedIdx >= 0) {
          // Already present in list: ensure budgetEntryId, status, and actionType are aligned
          const current = list[matchedIdx];
          const needsBudgetEntryId = !current.budgetEntryId && be.id;
          const needsSettled = be.isSettled && current.status !== 'SETTLED';
          const needsActionType = !current.actionType && be.actionType;
          if (needsBudgetEntryId || needsSettled || needsActionType) {
            list[matchedIdx] = {
              ...current,
              budgetEntryId: current.budgetEntryId || be.id,
              status: be.isSettled ? 'SETTLED' : current.status,
              actionType: current.actionType || be.actionType || 'general',
            };
          }
          if (be.id) existingBudgetEntryIds.add(be.id);
          continue;
        }

        // Not present in list: create a new simulation entry representing this SSOT planned budget entry
        let targetSimId = be.simulationEntryId || `sim-be-${be.id}`;
        if (seenSimIds.has(targetSimId)) {
          targetSimId = `sim-be-${be.id}-${targetSimId}`;
        }
        seenSimIds.add(targetSimId);
        if (be.id) existingBudgetEntryIds.add(be.id);

        const cat = categories?.find(c => c.id === be.categoryId);
        list.push({
          id: targetSimId,
          name: be.purpose,
          detailedProject: cat?.detailedProject || '기타사업',
          statItem: cat?.statItem || cat?.name || '일반운영비',
          categoryId: be.categoryId,
          actionType: be.actionType || 'general',
          unitPrice: be.amount,
          quantity: 1,
          amount: be.amount,
          memo: be.memo,
          createdAt: be.date || new Date().toISOString(),
          status: be.isSettled ? 'SETTLED' : 'PLANNED',
          budgetEntryId: be.id,
        });
      }
    }

    // 3. Final safety pass: guarantee 100% unique IDs across all items
    const finalSeenIds = new Set<string>();
    const sanitizedList: SimulationEntry[] = [];
    for (let i = 0; i < list.length; i++) {
      let item = list[i];
      if (finalSeenIds.has(item.id)) {
        item = { ...item, id: `${item.id}-${i}` };
      }
      finalSeenIds.add(item.id);
      sanitizedList.push(item);
    }

    return sanitizedList;
  }, [entries, budgetEntries, categories]);

  // Pre-indexed O(1) lookup Map for category resolution by detailedProject + statItem
  const projectStatItemToCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    if (categories) {
      for (const c of categories) {
        if (c.detailedProject && c.statItem) {
          map.set(`${c.detailedProject}|||${c.statItem}`, c.id);
        }
      }
    }
    return map;
  }, [categories]);

  // 1. Resolve categoryId from detailedProject + statItem in O(1)
  const resolveCategoryId = useCallback((detailedProject: string, statItem: string): string | undefined => {
    if (!detailedProject || !statItem || !categories) return undefined;
    return projectStatItemToCategoryMap.get(`${detailedProject}|||${statItem}`);
  }, [categories, projectStatItemToCategoryMap]);

  // 2. Extract Available Detailed Projects (Unique Set)
  const availableDetailedProjects = useMemo(() => {
    if (!categories) return [];
    const set = new Set<string>();
    categories.forEach(c => {
      if (c.detailedProject && c.detailedProject.trim()) {
        set.add(c.detailedProject.trim());
      }
    });
    return Array.from(set).sort();
  }, [categories]);

  // Helper: getDetailedProjects
  const getDetailedProjects = useCallback(() => {
    return availableDetailedProjects;
  }, [availableDetailedProjects]);

  // Helper: getStatItemsForProject
  const getStatItemsForProject = useCallback((dp: string) => {
    if (!categories) return [];
    const set = new Set<string>();
    categories.forEach(c => {
      if ((!dp || c.detailedProject === dp) && c.statItem && c.statItem.trim()) {
        set.add(c.statItem.trim());
      }
    });
    return Array.from(set).sort();
  }, [categories]);

  // 3. Extract Available Stat Items (Filtered by selectedDetailedProject)
  const availableStatItems = useMemo(() => {
    return getStatItemsForProject(selectedDetailedProject);
  }, [getStatItemsForProject, selectedDetailedProject]);

  // 4. CRUD Operations
  const addEntry = useCallback((
    rawInput: Omit<SimulationEntry, 'id' | 'createdAt' | 'amount'> & { amount?: number }
  ): SimulationEntry => {
    const unitPrice = rawInput.unitPrice || 0;
    const quantity = rawInput.quantity || 1;
    const computedAmount = rawInput.amount !== undefined 
      ? rawInput.amount 
      : unitPrice * quantity;
    
    const categoryId = rawInput.categoryId || resolveCategoryId(rawInput.detailedProject, rawInput.statItem);
    const newSimId = generateId();
    const actionType = rawInput.actionType || 'general';

    const newEntry: SimulationEntry = {
      ...rawInput,
      id: newSimId,
      actionType,
      unitPrice,
      quantity,
      amount: computedAmount,
      categoryId,
      createdAt: new Date().toISOString(),
      status: 'PLANNED',
    };

    // Auto-sync as BudgetEntry (isPlanned: true) to data/BUDGET_ENTRIES.json SSOT
    if (categoryId) {
      try {
        const prefix =
          actionType === 'daily_expense'
            ? '[일상경비 시뮬레이션]'
            : actionType === 'bid_saving'
              ? '[낙찰차액·집행유보]'
              : '[시뮬레이션]';
        const created = addBudgetEntry({
          categoryId,
          amount: computedAmount,
          date: new Date().toISOString().split('T')[0],
          purpose: rawInput.name,
          memo: rawInput.memo ? `${prefix} ${rawInput.memo}` : `${prefix} 단가 ₩${unitPrice.toLocaleString('ko-KR')} × ${quantity}개`,
          isPlanned: true,
          isSettled: false,
          actionType,
          simulationEntryId: newSimId,
        });
        if (created && created.id) {
          newEntry.budgetEntryId = created.id;
        }
      } catch (err) {
        console.warn('[useBudgetSimulator] Failed to sync to BudgetEntry:', err);
      }
    }

    setEntries(prev => [newEntry, ...prev]);
    return newEntry;
  }, [resolveCategoryId, addBudgetEntry, setEntries]);

  const updateEntry = useCallback((id: string, partial: Partial<SimulationEntry>) => {
    const existing = mergedEntries.find(item => item.id === id);
    const budgetEntryId = partial.budgetEntryId || existing?.budgetEntryId;

    let computedAmount: number | undefined;
    if (partial.amount !== undefined) {
      computedAmount = partial.amount;
    } else if (partial.unitPrice !== undefined || partial.quantity !== undefined) {
      const u = partial.unitPrice !== undefined ? partial.unitPrice : (existing?.unitPrice || 0);
      const q = partial.quantity !== undefined ? partial.quantity : (existing?.quantity || 1);
      computedAmount = u * q;
    }

    const nextDetailedProject = partial.detailedProject !== undefined ? partial.detailedProject : existing?.detailedProject;
    const nextStatItem = partial.statItem !== undefined ? partial.statItem : existing?.statItem;
    const targetCategoryId = partial.categoryId || (nextDetailedProject && nextStatItem ? resolveCategoryId(nextDetailedProject, nextStatItem) : undefined) || existing?.categoryId;

    if (budgetEntryId && budgetEntries.some(be => be.id === budgetEntryId)) {
      const budgetUpdate: Partial<BudgetEntry> = {};
      if (computedAmount !== undefined) budgetUpdate.amount = computedAmount;
      if (partial.name !== undefined) budgetUpdate.purpose = partial.name;
      const categoryChanged =
        partial.categoryId !== undefined ||
        partial.detailedProject !== undefined ||
        partial.statItem !== undefined;
      if (categoryChanged && targetCategoryId) {
        budgetUpdate.categoryId = targetCategoryId;
      }
      if (partial.actionType !== undefined) budgetUpdate.actionType = partial.actionType;
      const effectiveActionType = partial.actionType ?? existing?.actionType ?? 'general';
      const memoPrefix =
        effectiveActionType === 'daily_expense'
          ? '[일상경비 시뮬레이션]'
          : effectiveActionType === 'bid_saving'
            ? '[낙찰차액·집행유보]'
            : '[시뮬레이션]';
      if (partial.memo !== undefined) {
        budgetUpdate.memo = partial.memo ? `${memoPrefix} ${partial.memo}` : `${memoPrefix} 단가 ₩${(partial.unitPrice ?? existing?.unitPrice ?? 0).toLocaleString('ko-KR')} × ${partial.quantity ?? existing?.quantity ?? 1}개`;
      } else if (computedAmount !== undefined || partial.actionType !== undefined) {
        const u = partial.unitPrice !== undefined ? partial.unitPrice : (existing?.unitPrice || 0);
        const q = partial.quantity !== undefined ? partial.quantity : (existing?.quantity || 1);
        budgetUpdate.memo = existing?.memo
          ? `${memoPrefix} ${existing.memo}`
          : `${memoPrefix} 단가 ₩${u.toLocaleString('ko-KR')} × ${q}개`;
      }

      if (Object.keys(budgetUpdate).length > 0) {
        try {
          updateBudgetEntry(budgetEntryId, budgetUpdate);
        } catch (err) {
          console.warn('[useBudgetSimulator] Failed to sync update to BudgetEntry:', err);
        }
      }
    }

    setEntries(prev => prev.map(item => {
      if (item.id !== id) return item;
      
      const updated = { ...item, ...partial };
      if (computedAmount !== undefined) {
        updated.amount = computedAmount;
      }
      if (targetCategoryId) {
        updated.categoryId = targetCategoryId;
      }
      return updated;
    }));
  }, [mergedEntries, budgetEntries, resolveCategoryId, updateBudgetEntry, setEntries]);

  const deleteEntry = useCallback((id: string) => {
    const target = mergedEntries.find(item => item.id === id);
    if (target?.budgetEntryId && budgetEntries.some(be => be.id === target.budgetEntryId)) {
      deleteBudgetEntry(target.budgetEntryId);
    }
    setEntries(prev => prev.filter(item => item.id !== id));
  }, [mergedEntries, budgetEntries, deleteBudgetEntry, setEntries]);

  // Real Expenditure Lifecycle Action (정산 전환)
  const settleEntry = useCallback(async (simId: string, actualAmount?: number, actualDate?: string): Promise<boolean> => {
    const sim = mergedEntries.find(e => e.id === simId);
    if (!sim || sim.status === 'SETTLED' || sim.actionType === 'bid_saving') return false;
    const finalAmount = actualAmount !== undefined ? actualAmount : sim.amount;
    const finalDate = actualDate || new Date().toISOString().split('T')[0];
    const targetActionType = sim.actionType || 'general';
    const targetCategoryId = sim.categoryId || resolveCategoryId(sim.detailedProject, sim.statItem);

    if (!targetCategoryId) {
      console.warn('[useBudgetSimulator] Cannot settle entry without a valid categoryId:', simId);
      return false;
    }

    // 1. Add real expenditure entry to SSOT (isPlanned: false) FIRST so checkLimit failure aborts safely
    //    without marking the planned entry as settled (prevents silent loss of budget usage records).
    const actualEntry = await addBudgetEntry({
      categoryId: targetCategoryId,
      amount: finalAmount,
      date: finalDate,
      purpose: `${sim.name} (${targetActionType === 'daily_expense' ? '일상경비 실지출' : '실지출 집행'})`,
      memo: sim.memo ? `${sim.memo} [시뮬레이션 정산 완료]` : `[시뮬레이션 정산 완료: ${sim.name}]`,
      isPlanned: false,
      isSettled: false,
      relatedPlanId: sim.budgetEntryId,
      actionType: targetActionType,
    });

    if (!actualEntry) {
      return false;
    }

    // 2. Mark planned budget entry as settled if linked
    if (sim.budgetEntryId && budgetEntries.some(be => be.id === sim.budgetEntryId)) {
      await updateBudgetEntry(sim.budgetEntryId, { isSettled: true });
    }

    // 3. Mark sim entry as SETTLED in local/disk simulation state
    updateEntry(simId, {
      status: 'SETTLED',
      settledEntryId: actualEntry && 'id' in actualEntry ? (actualEntry.id as string) : undefined,
      settledDate: finalDate,
    });

    return true;
  }, [mergedEntries, budgetEntries, updateBudgetEntry, addBudgetEntry, resolveCategoryId, updateEntry]);

  const resetEntries = useCallback(() => {
    // Only remove unsettled mirrored planned entries from BUDGET_ENTRIES; never touch real (!isPlanned) or settled history
    const unsettledPlannedBudgetIds: string[] = [];
    for (let i = 0; i < mergedEntries.length; i++) {
      const sim = mergedEntries[i];
      if (sim.status === 'SETTLED' || !sim.budgetEntryId) continue;
      const linked = budgetEntries.find((be) => be.id === sim.budgetEntryId);
      if (linked && linked.isPlanned && !linked.isSettled) {
        unsettledPlannedBudgetIds.push(linked.id);
      }
    }
    if (unsettledPlannedBudgetIds.length > 0) {
      if (batchDeleteBudgetEntries) {
        batchDeleteBudgetEntries(unsettledPlannedBudgetIds);
      } else if (deleteBudgetEntry) {
        unsettledPlannedBudgetIds.forEach((id) => deleteBudgetEntry(id));
      }
    }
    setEntries([]);
  }, [mergedEntries, budgetEntries, batchDeleteBudgetEntries, deleteBudgetEntry, setEntries]);

  const loadTestPreset = useCallback(() => {
    const now = new Date().toISOString();
    const presetEntriesWithIds: SimulationEntry[] = new Array(TEST_PRESET_ENTRIES.length);
    for (let i = 0; i < TEST_PRESET_ENTRIES.length; i++) {
      const item = TEST_PRESET_ENTRIES[i];
      presetEntriesWithIds[i] = {
        ...item,
        id: generateId(),
        categoryId: resolveCategoryId(item.detailedProject, item.statItem),
        createdAt: now,
      };
    }
    setEntries(presetEntriesWithIds);
  }, [resolveCategoryId, setEntries]);

  const loadFestivalPreset = useCallback(() => {
    const now = new Date().toISOString();
    const presetEntriesWithIds: SimulationEntry[] = new Array(FESTIVAL_PRESET_SIMULATION_ENTRIES.length);
    for (let i = 0; i < FESTIVAL_PRESET_SIMULATION_ENTRIES.length; i++) {
      const item = FESTIVAL_PRESET_SIMULATION_ENTRIES[i];
      presetEntriesWithIds[i] = {
        ...item,
        id: generateId(),
        categoryId: resolveCategoryId(item.detailedProject, item.statItem),
        createdAt: now,
      };
    }
    setEntries(presetEntriesWithIds);
  }, [resolveCategoryId, setEntries]);

  // 5. Calculate Real-Time Memoized Summaries (projectSummaries & statItemSummaries)
  const statItemSummaries = useMemo<StatItemSimulationSummary[]>(() => {
    if (!categories) return [];

    const map = new Map<string, {
      statItem: string;
      detailedProject: string;
      totalBudget: number;
      currentSpent: number;
      simulatedExpenditure: number;
      simulatedGeneralExpenditure: number;
      simulatedDailyExpenditure: number;
      simulatedBidSaving: number;
      dailyExpenseIssued: number;
      dailyExpenseSpent: number;
      dailyExpenseRemaining: number;
      lockedAmount: number;
    }>();

    // Key format: `${dp}::${st}`
    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      const dp = cat.detailedProject || '기타';
      const st = cat.statItem || '일반';
      const key = `${dp}::${st}`;

      let target = map.get(key);
      if (!target) {
        target = {
          statItem: st,
          detailedProject: dp,
          totalBudget: 0,
          currentSpent: 0,
          simulatedExpenditure: 0,
          simulatedGeneralExpenditure: 0,
          simulatedDailyExpenditure: 0,
          simulatedBidSaving: 0,
          dailyExpenseIssued: 0,
          dailyExpenseSpent: 0,
          dailyExpenseRemaining: 0,
          lockedAmount: 0,
        };
        map.set(key, target);
      }
      const stats = getCategoryStats(cat.id, true);
      target.totalBudget += cat.totalBudget || 0;
      target.currentSpent += stats?.spent || 0;
      target.simulatedBidSaving += stats?.bidSaving || 0;
      target.dailyExpenseIssued += stats?.dailyExpenseIssued || 0;
      target.dailyExpenseSpent += stats?.dailyExpenseSpent || 0;
      target.dailyExpenseRemaining += stats?.dailyExpenseRemaining || 0;
      target.lockedAmount += stats?.locked || 0;
    }

    // Add simulation entries (excluding settled ones)
    for (let i = 0; i < mergedEntries.length; i++) {
      const entry = mergedEntries[i];
      if (entry.status === 'SETTLED') continue;
      const dp = entry.detailedProject || '기타';
      const st = entry.statItem || '일반';
      const key = `${dp}::${st}`;

      let target = map.get(key);
      if (!target) {
        target = {
          statItem: st,
          detailedProject: dp,
          totalBudget: 0,
          currentSpent: 0,
          simulatedExpenditure: 0,
          simulatedGeneralExpenditure: 0,
          simulatedDailyExpenditure: 0,
          simulatedBidSaving: 0,
          dailyExpenseIssued: 0,
          dailyExpenseSpent: 0,
          dailyExpenseRemaining: 0,
          lockedAmount: 0,
        };
        map.set(key, target);
      }
      const amt = entry.amount || 0;
      if (entry.actionType === 'bid_saving') {
        // 낙찰차액(집행유보·불용): 가용 잔액에서 차감하되 지출 예정액·예상 집행률에는 미포함
        target.simulatedBidSaving += amt;
      } else if (entry.actionType === 'daily_expense') {
        target.simulatedExpenditure += amt;
        target.simulatedDailyExpenditure += amt;
      } else {
        target.simulatedExpenditure += amt;
        target.simulatedGeneralExpenditure += amt;
      }
    }

    // Include inline bidSavingAmount attached to planned (unsettled) general BudgetEntries without double-counting
    if (budgetEntries && budgetEntries.length > 0) {
      const catById = new Map<string, BudgetCategory>();
      for (let i = 0; i < categories.length; i++) {
        catById.set(categories[i].id, categories[i]);
      }
      for (let i = 0; i < budgetEntries.length; i++) {
        const be = budgetEntries[i];
        if (!be.isPlanned || be.isSettled) continue;
        if (be.actionType && be.actionType !== 'general') continue;
        const inlineSaving = Math.max(0, be.bidSavingAmount || 0);
        if (inlineSaving <= 0) continue;
        const cat = catById.get(be.categoryId);
        const dp = cat?.detailedProject || '기타';
        const st = cat?.statItem || '일반';
        const target = map.get(`${dp}::${st}`);
        if (target) {
          target.simulatedBidSaving += inlineSaving;
        }
      }
    }

    // Convert map to summary objects
    const results: StatItemSimulationSummary[] = [];
    for (const val of map.values()) {
      const currentRemaining = val.totalBudget - val.currentSpent;
      const actualDailyRemaining = Math.max(0, val.dailyExpenseIssued - val.dailyExpenseSpent);
      const shortfall = Math.max(0, val.simulatedDailyExpenditure - actualDailyRemaining);
      const finalDailyExpenseRemaining = Math.max(0, actualDailyRemaining - val.simulatedDailyExpenditure);
      const finalExpectedBalance = currentRemaining - val.simulatedGeneralExpenditure - val.simulatedBidSaving - shortfall;

      results.push({
        statItem: val.statItem,
        detailedProject: val.detailedProject,
        totalBudget: val.totalBudget,
        currentSpent: val.currentSpent,
        currentRemaining,
        simulatedExpenditure: val.simulatedExpenditure,
        simulatedGeneralExpenditure: val.simulatedGeneralExpenditure,
        simulatedDailyExpenditure: val.simulatedDailyExpenditure,
        simulatedBidSaving: val.simulatedBidSaving,
        finalExpectedBalance,
        finalDailyExpenseRemaining,
        dailyExpenseShortfall: shortfall,
        needsAdditionalIssuance: shortfall > 0,
        isDeficit: finalExpectedBalance < 0,
        dailyExpenseIssued: val.dailyExpenseIssued,
        dailyExpenseSpent: val.dailyExpenseSpent,
        dailyExpenseRemaining: actualDailyRemaining,
        lockedAmount: val.lockedAmount,
      });
    }

    return results.sort((a, b) => {
      const dpComp = a.detailedProject.localeCompare(b.detailedProject);
      if (dpComp !== 0) return dpComp;
      return a.statItem.localeCompare(b.statItem);
    });
  }, [categories, budgetEntries, getCategoryStats, mergedEntries]);

  const projectSummaries = useMemo<ProjectSimulationSummary[]>(() => {
    if (!statItemSummaries || statItemSummaries.length === 0) return [];

    const map = new Map<string, ProjectSimulationSummary>();

    for (const item of statItemSummaries) {
      const dp = item.detailedProject;
      let target = map.get(dp);
      if (!target) {
        target = {
          detailedProject: dp,
          totalBudget: 0,
          currentSpent: 0,
          currentRemaining: 0,
          simulatedExpenditure: 0,
          simulatedGeneralExpenditure: 0,
          simulatedDailyExpenditure: 0,
          simulatedBidSaving: 0,
          finalExpectedBalance: 0,
          finalDailyExpenseRemaining: 0,
          executionRate: 0,
          isDeficit: false,
          dailyExpenseIssued: 0,
          dailyExpenseSpent: 0,
          dailyExpenseRemaining: 0,
          dailyExpenseShortfall: 0,
          needsAdditionalIssuance: false,
          lockedAmount: 0,
        };
        map.set(dp, target);
      }

      target.totalBudget += item.totalBudget;
      target.currentSpent += item.currentSpent;
      target.currentRemaining += item.currentRemaining;
      target.simulatedExpenditure += item.simulatedExpenditure;
      target.simulatedGeneralExpenditure = (target.simulatedGeneralExpenditure || 0) + (item.simulatedGeneralExpenditure || 0);
      target.simulatedDailyExpenditure = (target.simulatedDailyExpenditure || 0) + (item.simulatedDailyExpenditure || 0);
      target.simulatedBidSaving = (target.simulatedBidSaving || 0) + (item.simulatedBidSaving || 0);
      target.dailyExpenseIssued = (target.dailyExpenseIssued || 0) + (item.dailyExpenseIssued || 0);
      target.dailyExpenseSpent = (target.dailyExpenseSpent || 0) + (item.dailyExpenseSpent || 0);
      target.dailyExpenseRemaining = (target.dailyExpenseRemaining || 0) + (item.dailyExpenseRemaining || 0);
      target.dailyExpenseShortfall = (target.dailyExpenseShortfall || 0) + (item.dailyExpenseShortfall || 0);
      target.finalDailyExpenseRemaining = (target.finalDailyExpenseRemaining || 0) + (item.finalDailyExpenseRemaining || 0);
      target.finalExpectedBalance += item.finalExpectedBalance;
      target.lockedAmount = (target.lockedAmount || 0) + (item.lockedAmount || 0);
    }

    const results: ProjectSimulationSummary[] = [];
    for (const target of map.values()) {
      target.executionRate = target.totalBudget > 0
        ? ((target.currentSpent + target.simulatedExpenditure) / target.totalBudget) * 100
        : 0;
      target.isDeficit = target.finalExpectedBalance < 0;
      target.needsAdditionalIssuance = (target.dailyExpenseShortfall || 0) > 0;
      results.push(target);
    }

    return results.sort((a, b) => a.detailedProject.localeCompare(b.detailedProject));
  }, [statItemSummaries]);

  return {
    categories,
    budgetEntries,
    entries: mergedEntries,
    isLoading: budgetLoading || simLoading,
    selectedDetailedProject,
    selectedStatItem,
    availableDetailedProjects,
    availableStatItems,
    getDetailedProjects,
    getStatItemsForProject,
    setSelectedDetailedProject,
    setSelectedStatItem,
    addEntry,
    updateEntry,
    deleteEntry,
    resetEntries,
    loadTestPreset,
    loadFestivalPreset,
    settleEntry,
    projectSummaries,
    statItemSummaries,
    resolveCategoryId,
  };
}
