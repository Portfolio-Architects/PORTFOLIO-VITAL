import fs from 'fs';
import path from 'path';
import {
  computeCategoryEquation,
  aggregateEquations,
  buildBudgetEquationModel,
} from '@/lib/budget/budget-equation';
import { BudgetCategory, BudgetEntry, SimulationEntry } from '@/types';

describe('budget-equation (Rule R 0-won identity & bottom-up e-Hojo isolation)', () => {
  const baseCat: BudgetCategory = {
    id: 'cat-1',
    name: '사무관리비',
    policyProject: '건강도시 조성',
    unitProject: '건강생활 실천사업',
    detailedProject: '건강증진지원실 운영',
    statItem: '201-01 사무관리비',
    totalBudget: 20_000_000,
    color: '#0d4e9c',
  };

  it('handles 0-budget empty state with 0.0% rates and zero NaN', () => {
    const emptyCat: BudgetCategory = { ...baseCat, totalBudget: 0 };
    const eq = computeCategoryEquation(emptyCat, [], [], true);

    expect(eq.budget).toBe(0);
    expect(eq.executionRate).toBe(0);
    expect(eq.remainingPct).toBe(0);
    expect(eq.generalPct).toBe(0);
    expect(eq.dailyPct).toBe(0);
    expect(Number.isNaN(eq.executionRate)).toBe(false);
    expect(eq.displayGeneralSpent + eq.displayDailySpent + eq.reserveTotal + eq.totalRemaining).toBe(0);
  });

  it('maintains 0-won equation identity with general, issuance, daily_expense, bid_saving, locked, and planned ON/OFF', () => {
    const catWithLock: BudgetCategory = {
      ...baseCat,
      subItems: [
        { id: 's1', name: '잠금 항목', amount: 1_000_000, isLocked: true },
        { id: 's2', name: '일반 항목', amount: 19_000_000 },
      ],
    };

    const entries: BudgetEntry[] = [
      { id: 'e1', categoryId: 'cat-1', amount: 4_000_000, date: '2026-04-01', purpose: '일반 집행', actionType: 'general', bidSavingAmount: 200_000, isPlanned: false, isSettled: true },
      { id: 'e2', categoryId: 'cat-1', amount: 4_000_000, date: '2026-04-02', purpose: '일상교부', actionType: 'issuance', isPlanned: false, isSettled: true },
      { id: 'e3', categoryId: 'cat-1', amount: 1_500_000, date: '2026-04-03', purpose: '일상지급', actionType: 'daily_expense', isPlanned: false, isSettled: true },
      // Mirrored planned entry that already exists in simEntries -> must NOT double-count
      { id: 'e4', categoryId: 'cat-1', amount: 2_000_000, date: '2026-05-01', purpose: '예정 미러', actionType: 'general', isPlanned: true, isSettled: false, simulationEntryId: 'sim-1' },
    ];

    const simEntries: SimulationEntry[] = [
      { id: 'sim-1', categoryId: 'cat-1', detailedProject: baseCat.detailedProject!, statItem: baseCat.statItem!, name: '일반 예정', actionType: 'general', unitPrice: 2_000_000, quantity: 1, amount: 2_000_000, status: 'PLANNED', createdAt: '2026-05-01', budgetEntryId: 'e4' },
      { id: 'sim-2', categoryId: 'cat-1', detailedProject: baseCat.detailedProject!, statItem: baseCat.statItem!, name: '일상 예정', actionType: 'daily_expense', unitPrice: 3_000_000, quantity: 1, amount: 3_000_000, status: 'PLANNED', createdAt: '2026-05-02' },
      { id: 'sim-3', categoryId: 'cat-1', detailedProject: baseCat.detailedProject!, statItem: baseCat.statItem!, name: '예정 유보', actionType: 'bid_saving', unitPrice: 300_000, quantity: 1, amount: 300_000, status: 'PLANNED', createdAt: '2026-05-03' },
    ];

    // 1. Toggle ON
    const on = computeCategoryEquation(catWithLock, entries, simEntries, true);
    // actualBidSaving 200k + locked 1M + plannedBidSaving 300k = 1.5M
    expect(on.reserveTotal).toBe(1_500_000);
    // generalRemBase = 20M - 4M - 4M - 1.5M = 10.5M
    // dailyRemBase = 4M - 1.5M = 2.5M
    // simDaily 3M exceeds 2.5M -> additionalIssuance = 500k, coveredDaily = 2.5M, dailyRem = 0
    expect(on.additionalIssuance).toBe(500_000);
    expect(on.dailyRemaining).toBe(0);
    // generalRem = 10.5M - 2M - 500k = 8M
    expect(on.generalRemaining).toBe(8_000_000);
    expect(on.totalRemaining).toBe(8_000_000);
    expect(on.displayGeneralSpent).toBe(6_000_000); // 4M actual + 2M planned
    expect(on.displayDailySpent).toBe(4_500_000);   // 1.5M actual + 3M planned
    // Exact 0-won identity: 6M + 4.5M + 1.5M + 8M = 20M
    expect(on.displayGeneralSpent + on.displayDailySpent + on.reserveTotal + on.totalRemaining).toBe(20_000_000);

    // 2. Toggle OFF
    const off = computeCategoryEquation(catWithLock, entries, simEntries, false);
    // Excludes plannedBidSaving (300k) and planned spending
    expect(off.reserveTotal).toBe(1_200_000); // 200k actual + 1M locked
    expect(off.additionalIssuance).toBe(0);
    expect(off.dailyRemaining).toBe(2_500_000);
    expect(off.generalRemaining).toBe(10_800_000); // 20M - 4M - 4M - 1.2M
    expect(off.totalRemaining).toBe(13_300_000);
    expect(off.displayGeneralSpent).toBe(4_000_000);
    expect(off.displayDailySpent).toBe(1_500_000);
    // Exact 0-won identity: 4M + 1.5M + 1.2M + 13.3M = 20M
    expect(off.displayGeneralSpent + off.displayDailySpent + off.reserveTotal + off.totalRemaining).toBe(20_000_000);
  });

  it('prevents cross-category daily expense offsetting (bottom-up rollup) and avoids phantom shortfall on negative daily balance', () => {
    const catA: BudgetCategory = { ...baseCat, id: 'cat-a', statItem: '201-01 사무관리비', totalBudget: 10_000_000 };
    const catB: BudgetCategory = { ...baseCat, id: 'cat-b', statItem: '201-03 행사운영비', totalBudget: 10_000_000 };

    // Cat A has 4M unused daily balance; Cat B has 0 daily issuance and 1M planned daily expense
    const entries: BudgetEntry[] = [
      { id: 'ea1', categoryId: 'cat-a', amount: 4_000_000, date: '2026-04-01', purpose: '교부', actionType: 'issuance', isPlanned: false, isSettled: true },
    ];
    const sims: SimulationEntry[] = [
      { id: 'sb1', categoryId: 'cat-b', detailedProject: catB.detailedProject!, statItem: catB.statItem!, name: '행사 일상 예정', actionType: 'daily_expense', unitPrice: 1_000_000, quantity: 1, amount: 1_000_000, status: 'PLANNED', createdAt: '2026-05-01' },
    ];

    const eqA = computeCategoryEquation(catA, entries, sims, true);
    const eqB = computeCategoryEquation(catB, entries, sims, true);
    const rollup = aggregateEquations([eqA, eqB], true);

    // Cat A's 4M daily cushion MUST NOT offset Cat B's 1M daily planned shortfall
    expect(eqB.additionalIssuance).toBe(1_000_000);
    expect(rollup.additionalIssuance).toBe(1_000_000);
    expect(rollup.dailyRemaining).toBe(4_000_000);
    expect(rollup.generalRemaining).toBe(15_000_000); // 6M (A) + 9M (B)
    expect(rollup.displayGeneralSpent + rollup.displayDailySpent + rollup.reserveTotal + rollup.totalRemaining).toBe(20_000_000);

    // Negative actual daily balance with 0 planned daily must NOT create phantom additionalIssuance
    const negEntries: BudgetEntry[] = [
      { id: 'n1', categoryId: 'cat-a', amount: 1_000_000, date: '2026-04-01', purpose: '교부', actionType: 'issuance', isPlanned: false, isSettled: true },
      { id: 'n2', categoryId: 'cat-a', amount: 1_200_000, date: '2026-04-02', purpose: '초과지급', actionType: 'daily_expense', isPlanned: false, isSettled: true },
    ];
    const eqNeg = computeCategoryEquation(catA, negEntries, [], true);
    expect(eqNeg.additionalIssuance).toBe(0);
    expect(eqNeg.dailyRemaining).toBe(-200_000);
    expect(eqNeg.displayGeneralSpent + eqNeg.displayDailySpent + eqNeg.reserveTotal + eqNeg.totalRemaining).toBe(10_000_000);
  });

  it('reconciles live 2026 SSOT budget JSON data to exact 0 KRW error across all scopes (ON and OFF)', () => {
    const dataDir = path.resolve(process.cwd(), 'data');
    const categories = JSON.parse(fs.readFileSync(path.join(dataDir, 'BUDGET_CATEGORIES.json'), 'utf8')) as BudgetCategory[];
    const entries = JSON.parse(fs.readFileSync(path.join(dataDir, 'BUDGET_ENTRIES.json'), 'utf8')) as BudgetEntry[];
    const sims = JSON.parse(fs.readFileSync(path.join(dataDir, 'BUDGET_SIMULATIONS.json'), 'utf8')) as SimulationEntry[];

    for (const includePlanned of [true, false]) {
      const model = buildBudgetEquationModel(categories, entries, sims, includePlanned);
      // Every category
      for (const catEq of model.categoryList) {
        expect(catEq.displayGeneralSpent + catEq.displayDailySpent + catEq.reserveTotal + catEq.totalRemaining).toBe(catEq.budget);
      }
      // Every project
      for (const proj of model.projectList) {
        const m = proj.metrics;
        expect(m.displayGeneralSpent + m.displayDailySpent + m.reserveTotal + m.totalRemaining).toBe(m.budget);
      }
      // Grand total
      const all = model.all;
      expect(all.displayGeneralSpent + all.displayDailySpent + all.reserveTotal + all.totalRemaining).toBe(all.budget);
    }
  });
});
