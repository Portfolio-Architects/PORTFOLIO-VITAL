/* eslint-disable react-hooks/set-state-in-effect */
import React, { useState, useEffect, useMemo } from 'react';
import { BudgetCategory, BudgetEntry, BudgetActionType, BudgetSubItem, BudgetCalculation } from '@/types';
import { Modal } from '@/components/ui/modal';
import { CategoryStats } from '@/hooks/useBudget';
import { AlertTriangle, Building2, Coins, FilePlus2, Lock, Scale } from 'lucide-react';

interface ExpenseEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: BudgetCategory[];
  entries: BudgetEntry[];
  getCategoryStats: (id: string, excludePlanned?: boolean) => CategoryStats | null;
  initialData: Partial<BudgetEntry> | null;
  preselectedCategoryId?: string;
  onSave: (isEdit: boolean, id: string | null, data: Partial<BudgetEntry>) => void;
  onOpenCategoryModal?: () => void;
}

const inputClass = "w-full px-3 py-2 rounded-lg border border-[var(--color-border)] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] transition-colors";

function ExpenseEntryModalComponent({
  isOpen,
  onClose,
  categories,
  entries,
  getCategoryStats,
  initialData,
  preselectedCategoryId,
  onSave,
  onOpenCategoryModal
}: ExpenseEntryModalProps) {
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [entryAmount, setEntryAmount] = useState('');
  const [bidSavingAmount, setBidSavingAmount] = useState('');
  const [plannedBaseAmount, setPlannedBaseAmount] = useState('');
  const [entryPurpose, setEntryPurpose] = useState('');
  const [entryDocNum, setEntryDocNum] = useState('');
  const [entryExecutor, setEntryExecutor] = useState('');
  const [entryMemo, setEntryMemo] = useState('');
  const [entryDate, setEntryDate] = useState(new Date().toISOString().split('T')[0]);
  const [actionType, setActionType] = useState<BudgetActionType>('general');
  const [entryLinkedSubItemId, setEntryLinkedSubItemId] = useState('');
  const [fundingSource, setFundingSource] = useState<string>('');
  const [transferDirection, setTransferDirection] = useState<'in' | 'out'>('in');
  const [isPlanned, setIsPlanned] = useState<boolean>(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  const isEdit = initialData && 'id' in initialData && !!initialData.id;
  const editEntryId = isEdit ? (initialData as BudgetEntry).id : null;

  useEffect(() => {
    if (!isOpen) {
      setEntryError(null);
      return;
    }

    if (initialData) {
      const initAmt = initialData.amount || 0;
      const initBidSaving = initialData.bidSavingAmount && initialData.bidSavingAmount > 0 ? initialData.bidSavingAmount : 0;
      setSelectedCatId(initialData.categoryId || preselectedCategoryId || '');
      setEntryAmount(initAmt ? initAmt.toLocaleString('ko-KR') : '');
      setBidSavingAmount(initBidSaving > 0 ? initBidSaving.toLocaleString('ko-KR') : '');
      setPlannedBaseAmount(initBidSaving > 0 && initAmt > 0 ? (initAmt + initBidSaving).toLocaleString('ko-KR') : '');
      setEntryPurpose(initialData.purpose || '');
      setEntryMemo(initialData.memo || '');
      setEntryDocNum(initialData.docRegNum || '');
      setEntryExecutor(initialData.executor || '');
      setEntryLinkedSubItemId(initialData.linkedSubItemId || '');
      setActionType(initialData.actionType || 'general');
      setFundingSource(initialData.fundingSource || '');
      setTransferDirection(initialData.transferDirection || 'in');
      setIsPlanned(initialData.isPlanned || false);
      if (initialData.date) setEntryDate(initialData.date);
    } else {
      setSelectedCatId(preselectedCategoryId || '');
      setEntryAmount('');
      setBidSavingAmount('');
      setPlannedBaseAmount('');
      setEntryPurpose('');
      setEntryMemo('');
      setEntryDocNum('');
      setEntryExecutor('');
      setEntryLinkedSubItemId('');
      setActionType('general');
      setFundingSource('');
      setTransferDirection('in');
      setIsPlanned(false);
      setEntryDate(new Date().toISOString().split('T')[0]);
    }
  }, [isOpen, initialData, preselectedCategoryId]);

  const categoriesMap = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
  const entriesMap = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);

  const selectedCategory = useMemo(() => {
    return (selectedCatId ? categoriesMap.get(selectedCatId) : undefined) || null;
  }, [categoriesMap, selectedCatId]);

  const { subItemMap, parentSubItemMap } = useMemo(() => {
    const subMap = new Map<string, BudgetSubItem | BudgetCalculation>();
    const parentMap = new Map<string, BudgetSubItem>();
    if (selectedCategory?.subItems) {
      for (const sub of selectedCategory.subItems) {
        if (sub.id) subMap.set(sub.id, sub);
        if (sub.calculations) {
          for (const calc of sub.calculations) {
            if (calc.id) {
              subMap.set(calc.id, calc);
              parentMap.set(calc.id, sub);
            }
          }
        }
      }
    }
    return { subItemMap: subMap, parentSubItemMap: parentMap };
  }, [selectedCategory]);

  const knownExecutors = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < entries.length; i++) {
      const ex = (entries[i].executor || '').trim();
      if (ex) set.add(ex);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [entries]);

  const parsedAmount = useMemo(() => {
    const clean = entryAmount.replace(/[^0-9]/g, '');
    if (!clean) return 0;
    const num = Number(clean);
    return Number.isFinite(num) ? num : 0;
  }, [entryAmount]);

  const parsedBidSaving = useMemo(() => {
    if (actionType !== 'general') return 0;
    const clean = bidSavingAmount.replace(/[^0-9]/g, '');
    if (!clean) return 0;
    const num = Number(clean);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [actionType, bidSavingAmount]);

  const effectiveIsPlanned = actionType === 'bid_saving'
    ? Boolean(initialData?.isPlanned && initialData?.actionType === 'bid_saving')
    : isPlanned;

  // Proactive real-time balance impact preview (mirrors exact handleSave Rule R accounting math)
  const balancePreview = useMemo(() => {
    if (!selectedCategory) return null;
    const stats = effectiveIsPlanned
      ? getCategoryStats(selectedCatId)
      : (getCategoryStats(selectedCatId, true) ?? getCategoryStats(selectedCatId));
    if (!stats) return null;

    const oldEntry = editEntryId ? entriesMap.get(editEntryId) : undefined;

    if (actionType === 'settle') {
      return {
        label: '정산 대상',
        before: stats.remaining,
        after: stats.remaining,
        delta: 0,
        isOverLimit: false,
        canFillFull: false,
      };
    }

    if (actionType === 'daily_expense') {
      let available = stats.dailyExpenseRemaining;
      if (oldEntry && oldEntry.categoryId === selectedCatId && oldEntry.actionType === 'daily_expense') {
        if (effectiveIsPlanned || !oldEntry.isPlanned) {
          available += oldEntry.amount;
        }
      }
      const after = available - parsedAmount;
      return {
        label: '일상경비 잔액',
        before: available,
        after,
        delta: -parsedAmount,
        isOverLimit: parsedAmount > available,
        canFillFull: available > 0,
      };
    }

    const baseAvailable = effectiveIsPlanned
      ? selectedCategory.totalBudget - stats.spent - stats.planned - stats.locked - (stats.bidSaving || 0)
      : selectedCategory.totalBudget - stats.spent - stats.locked - (stats.bidSaving || 0);

    let restoredOld = 0;
    if (oldEntry && oldEntry.categoryId === selectedCatId) {
      const wasCountedInBase = effectiveIsPlanned
        ? (!oldEntry.isPlanned || !oldEntry.isSettled)
        : !oldEntry.isPlanned;
      if (wasCountedInBase) {
        if (oldEntry.actionType === 'transfer' && oldEntry.transferDirection !== 'out') {
          restoredOld = -oldEntry.amount;
        } else if (oldEntry.actionType === 'settle' || oldEntry.actionType === 'daily_expense') {
          restoredOld = 0;
        } else if (oldEntry.actionType === 'bid_saving') {
          restoredOld = oldEntry.amount;
        } else if (!oldEntry.actionType || oldEntry.actionType === 'general') {
          restoredOld = oldEntry.amount + Math.max(0, oldEntry.bidSavingAmount || 0);
        } else {
          restoredOld = oldEntry.amount;
        }
      }
    }

    const available = baseAvailable + restoredOld;
    const totalOutflow = actionType === 'general' ? parsedAmount + parsedBidSaving : parsedAmount;
    const delta = actionType === 'transfer' && transferDirection === 'in' ? parsedAmount : -totalOutflow;
    const after = available + delta;
    const isOverLimit = selectedCategory.totalBudget > 0 && after < 0;

    return {
      label:
        actionType === 'issuance'
          ? '교부 가능 일반 잔액'
          : actionType === 'bid_saving'
            ? '낙찰차액 유보 후 잔액'
            : '일반 가용 잔액',
      before: available,
      after,
      delta,
      isOverLimit,
      canFillFull: available > 0 && !(actionType === 'transfer' && transferDirection === 'in'),
    };
  }, [selectedCategory, selectedCatId, getCategoryStats, editEntryId, entriesMap, actionType, effectiveIsPlanned, transferDirection, parsedAmount, parsedBidSaving]);

  // Rule R: 405-01 & >10M KRW statutory contract pre-procedure calculator
  const procurementGuide = useMemo(() => {
    if (parsedAmount <= 0 || actionType === 'settle' || actionType === 'transfer' || actionType === 'bid_saving') return null;
    const isAssetPurchase = Boolean(selectedCategory?.statItem?.includes('405-01'));
    if (!isAssetPurchase && parsedAmount <= 10_000_000) return null;

    const estimatedPrice = Math.floor(parsedAmount / 1.1);
    const vat = parsedAmount - estimatedPrice;
    const chips: string[] = [];

    if (parsedAmount > 10_000_000) {
      chips.push('재정합의 · 발주계획 3일 공개');
    }
    if (estimatedPrice >= 20_000_000) {
      chips.push('일상감사 · 계약심사 · 14일 전말보고');
    }
    if (estimatedPrice <= 20_000_000) {
      chips.push('1인 견적 수의계약 대상');
    }

    return {
      isAssetPurchase,
      estimatedPrice,
      vat,
      chips,
    };
  }, [parsedAmount, actionType, selectedCategory]);

  const handleAmountChange = (rawValue: string) => {
    const val = rawValue.replace(/[^0-9]/g, '');
    const num = val ? Number(val) : 0;
    setEntryAmount(val ? num.toLocaleString('ko-KR') : '');
    if (actionType === 'general' && parsedBidSaving > 0) {
      setPlannedBaseAmount(num > 0 ? (num + parsedBidSaving).toLocaleString('ko-KR') : '');
    }
    setEntryError(null);
  };

  const handleBidSavingChange = (rawValue: string) => {
    const val = rawValue.replace(/[^0-9]/g, '');
    const num = val ? Number(val) : 0;
    setBidSavingAmount(val && num > 0 ? num.toLocaleString('ko-KR') : '');
    setPlannedBaseAmount(num > 0 && parsedAmount > 0 ? (parsedAmount + num).toLocaleString('ko-KR') : '');
    setEntryError(null);
  };

  const handlePlannedBaseChange = (rawValue: string) => {
    const val = rawValue.replace(/[^0-9]/g, '');
    const baseNum = val ? Number(val) : 0;
    setPlannedBaseAmount(val && baseNum > 0 ? baseNum.toLocaleString('ko-KR') : '');
    if (baseNum > parsedAmount && parsedAmount > 0) {
      setBidSavingAmount((baseNum - parsedAmount).toLocaleString('ko-KR'));
    } else {
      setBidSavingAmount('');
    }
    setEntryError(null);
  };

  const handleQuickAddAmount = (delta: number) => {
    const next = Math.max(0, parsedAmount + delta);
    setEntryAmount(next > 0 ? next.toLocaleString('ko-KR') : '');
    if (actionType === 'general' && parsedBidSaving > 0) {
      setPlannedBaseAmount(next > 0 ? (next + parsedBidSaving).toLocaleString('ko-KR') : '');
    }
    setEntryError(null);
  };

  const handleFillRemaining = () => {
    if (!balancePreview || balancePreview.before <= 0) return;
    const fillAmt = actionType === 'general' && parsedBidSaving > 0
      ? Math.max(0, balancePreview.before - parsedBidSaving)
      : balancePreview.before;
    setEntryAmount(fillAmt > 0 ? fillAmt.toLocaleString('ko-KR') : '');
    if (actionType === 'general' && parsedBidSaving > 0) {
      setPlannedBaseAmount(fillAmt > 0 ? (fillAmt + parsedBidSaving).toLocaleString('ko-KR') : '');
    }
    setEntryError(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCatId || !entryAmount || !entryDate || !entryPurpose) {
      setEntryError('모든 필수 항목을 입력해주세요.');
      return;
    }
    const cat = categoriesMap.get(selectedCatId);
    if (!cat) {
      setEntryError('유효하지 않은 예산 과목입니다.');
      return;
    }

    if (actionType === 'transfer' || actionType === 'correction') {
      if (!entryLinkedSubItemId) {
         setEntryError(`${actionType === 'transfer' ? '이용/전용' : '정정'} 대상 산출내역을 반드시 지정해야 합니다.`);
         return;
      }
    }

    if (actionType === 'settle') {
      if (!entryLinkedSubItemId) {
        setEntryError('정산(결산) 대상 산출내역을 선택해야 합니다.');
        return;
      }
      let hasExistingSettlement = false;
      for (let i = 0; i < entries.length; i++) {
        const en = entries[i];
        if (en.categoryId === selectedCatId && en.linkedSubItemId === entryLinkedSubItemId && en.actionType === 'settle' && en.id !== editEntryId) {
          hasExistingSettlement = true;
          break;
        }
      }
      if (hasExistingSettlement) {
        setEntryError('해당 산출내역에 이미 정산(결산) 항목이 존재합니다. 하나의 산출내역당 하나의 정산만 가능합니다.');
        return;
      }
    }

    const amt = Number(entryAmount.replace(/,/g, ''));
    if (isNaN(amt)) {
      setEntryError('올바른 금액 형식이 아닙니다.');
      return;
    }
    if (amt <= 0) {
      setEntryError('[입력 금액 오류] 지출 금액은 0원보다 커야 합니다.');
      return;
    }

    // -- VALIDATION START --
    if (entryLinkedSubItemId && actionType !== 'settle') {
      const targetSubItem: BudgetSubItem | BudgetCalculation | undefined = subItemMap.get(entryLinkedSubItemId);
      
      if (targetSubItem) {
        const linkedEntries = entries.filter(en => en.categoryId === selectedCatId && en.linkedSubItemId === entryLinkedSubItemId && en.id !== editEntryId && en.actionType !== 'settle');
        
        const currentUsage = linkedEntries.reduce((sum, en) => {
          const inlineSaving =
            !en.actionType || en.actionType === 'general'
              ? Math.max(0, en.bidSavingAmount || 0)
              : 0;
          if (en.actionType === 'correction') return sum + en.amount;
          if (en.actionType === 'transfer') {
            if (en.transferDirection === 'out') return sum + en.amount;
            return sum - en.amount;
          }
          return sum + en.amount + inlineSaving;
        }, 0);

        const isTransferIn = actionType === 'transfer' && transferDirection === 'in';
        const incomingInlineSaving = actionType === 'general' ? parsedBidSaving : 0;
        const newUsage = isTransferIn ? currentUsage - amt : currentUsage + amt + incomingInlineSaving;
        const subLimit = targetSubItem.amount;

        if (subLimit > 0 && newUsage > subLimit) {
          setEntryError(`[산출내역 한도 초과] 선택한 산출내역('${targetSubItem.name || targetSubItem.calculation}')의 한도(${subLimit.toLocaleString()}원)를 초과하여 등록을 차단합니다. (현재 누적: ${currentUsage.toLocaleString()}원 / 신규: ${(amt + incomingInlineSaving).toLocaleString()}원)`);
          return;
        }

        const isSelfLocked = targetSubItem.isLocked;
        let isParentLocked = false;
        const parentSub = parentSubItemMap.get(entryLinkedSubItemId);
        if (parentSub && parentSub.isLocked) isParentLocked = true;

        if (isSelfLocked || isParentLocked) {
          setEntryError(`[잠금 상태] 선택한 산출내역('${targetSubItem.name || targetSubItem.calculation}')은 예산 지출이 방지(잠금)되어 있습니다.`);
          return;
        }
      }
    }

    if (actionType === 'daily_expense') {
      const stats = getCategoryStats(selectedCatId);
      const dailyRemaining = stats ? stats.dailyExpenseRemaining : 0;
      let adjustment = amt;
      if (editEntryId) {
        const oldEntry = entriesMap.get(editEntryId);
        if (oldEntry && oldEntry.categoryId === selectedCatId && oldEntry.actionType === 'daily_expense') {
          adjustment = amt - oldEntry.amount;
        }
      }
      if (adjustment > dailyRemaining) {
        setEntryError(`[일상경비 한도 초과] 일상경비 교부 잔액(${dailyRemaining.toLocaleString()}원)을 초과하여 등록을 차단합니다. (초과 금액: ${(adjustment - dailyRemaining).toLocaleString()}원)`);
        return;
      }
    }

    if (actionType !== 'settle' && actionType !== 'daily_expense') {
      const stats = effectiveIsPlanned
        ? getCategoryStats(selectedCatId)
        : (getCategoryStats(selectedCatId, true) ?? getCategoryStats(selectedCatId));
      const spent = stats ? stats.spent : 0;
      const planned = stats ? stats.planned : 0;
      const locked = stats ? stats.locked : 0;
      const bidSaving = stats ? (stats.bidSaving || 0) : 0;
      
      const incomingInlineSaving = actionType === 'general' ? parsedBidSaving : 0;
      let adjustment = amt + incomingInlineSaving;
      if (actionType === 'transfer' && transferDirection === 'in') {
        adjustment = -amt;
      }
      
      if (editEntryId) {
        const oldEntry = entriesMap.get(editEntryId);
        if (oldEntry && oldEntry.categoryId === selectedCatId) {
          const wasCountedInBase = effectiveIsPlanned
            ? (!oldEntry.isPlanned || !oldEntry.isSettled)
            : !oldEntry.isPlanned;
          if (wasCountedInBase) {
            let oldAmountEffect = oldEntry.amount;
            if (oldEntry.actionType === 'transfer' && oldEntry.transferDirection !== 'out') {
              oldAmountEffect = -oldEntry.amount;
            } else if (oldEntry.actionType === 'settle' || oldEntry.actionType === 'daily_expense') {
              oldAmountEffect = 0;
            } else if (!oldEntry.actionType || oldEntry.actionType === 'general') {
              oldAmountEffect = oldEntry.amount + Math.max(0, oldEntry.bidSavingAmount || 0);
            }
            adjustment = adjustment - oldAmountEffect;
          }
        }
      }
      
      const totalUsage = effectiveIsPlanned
        ? spent + planned + locked + bidSaving + adjustment
        : spent + locked + bidSaving + adjustment;
      
      if (cat.totalBudget > 0 && totalUsage > cat.totalBudget) {
        const availableBudget = effectiveIsPlanned
          ? cat.totalBudget - spent - planned - locked - bidSaving
          : cat.totalBudget - spent - locked - bidSaving;
        setEntryError(`[예산 한도 초과] 등록하려는 금액이 해당 예산 과목의 잔액(가용 예산: ${availableBudget.toLocaleString()}원)을 초과하여 등록을 차단합니다. (누적 예정액: ${totalUsage.toLocaleString()}원 / 총예산: ${cat.totalBudget.toLocaleString()}원)`);
        return;
      }
    }
    // -- VALIDATION END --

    onSave(isEdit || false, editEntryId, {
      categoryId: selectedCatId,
      amount: amt,
      date: entryDate,
      purpose: entryPurpose,
      memo: entryMemo,
      docRegNum: entryDocNum,
      executor: entryExecutor.trim() || undefined,
      linkedSubItemId: entryLinkedSubItemId || undefined,
      actionType,
      isPlanned: effectiveIsPlanned,
      bidSavingAmount: actionType === 'general' && parsedBidSaving > 0 ? parsedBidSaving : undefined,
      fundingSource: fundingSource || undefined,
      transferDirection: actionType === 'transfer' ? transferDirection : undefined
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? '지출/집행 내역 수정' : '새 지출/집행 내역 등록'}>
      <form onSubmit={handleSave} className="space-y-4">
        {entryError && <div className="p-3 bg-rose-50 text-rose-700 rounded-lg text-sm border border-rose-200/80 font-bold">{entryError}</div>}

        {/* 2-Tier Action Type Selector (Tier 1: Frequent 4 | Tier 2: Special Accounting 3) */}
        <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/80 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-bold text-slate-700">항목 유형</label>
            <span className="text-[11px] font-medium text-slate-400">주력 4종 · 특수 회계 3종</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'general' as const, label: '일반지출', desc: '일반 잔액 차감', icon: Building2, isViolet: false },
              { id: 'daily_expense' as const, label: '일상경비지급', desc: '교부 잔액 지급', icon: Coins, isViolet: false },
              { id: 'issuance' as const, label: '일상경비 교부', desc: '일상경비 교부', icon: FilePlus2, isViolet: false },
              { id: 'bid_saving' as const, label: '낙찰차액', desc: '집행유보 · 불용', icon: Lock, isViolet: true },
            ].map((type) => {
              const Icon = type.icon;
              const isSelected = actionType === type.id;
              return (
                <button
                  key={type.id}
                  type="button"
                  data-testid={`expense-action-type-${type.id}`}
                  onClick={() => {
                    setActionType(type.id);
                    setEntryError(null);
                  }}
                  className={`flex items-start gap-2 p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? type.isViolet
                        ? 'border-violet-500 bg-violet-50/70 shadow-2xs'
                        : 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] shadow-2xs'
                      : type.isViolet
                        ? 'border-slate-200/90 bg-white hover:border-violet-300'
                        : 'border-slate-200/90 bg-white hover:border-slate-300'
                  }`}
                >
                  <Icon
                    size={15}
                    className={`mt-0.5 shrink-0 ${
                      isSelected
                        ? type.isViolet
                          ? 'text-violet-700'
                          : 'text-[var(--color-primary-dark)]'
                        : type.isViolet
                          ? 'text-violet-400'
                          : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className={`font-bold text-xs ${
                      isSelected
                        ? type.isViolet
                          ? 'text-violet-900'
                          : 'text-[var(--color-primary-dark)]'
                        : 'text-slate-700'
                    }`}>
                      {type.label}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{type.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex items-center flex-wrap gap-1.5 pt-2 border-t border-slate-200/70">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">특수 회계:</span>
            {[
              { id: 'correction' as const, label: '정정' },
              { id: 'transfer' as const, label: '이용/전용' },
              { id: 'settle' as const, label: '정산(결산)' },
            ].map((type) => {
              const isSelected = actionType === type.id;
              return (
                <button
                  key={type.id}
                  type="button"
                  onClick={() => {
                    setActionType(type.id);
                    setEntryError(null);
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)] border-[var(--color-primary-border)]'
                      : 'bg-white text-slate-600 border-slate-200/80 hover:bg-slate-100'
                  }`}
                >
                  {type.label}
                </button>
              );
            })}
          </div>
        </div>

        {actionType === 'transfer' && (
          <div className="bg-violet-50/70 p-3.5 rounded-xl border border-violet-200/70">
            <label className="block text-xs font-bold text-violet-800 mb-2">이용/전용 방향</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input type="radio" name="transferDirection" value="in" checked={transferDirection === 'in'} onChange={() => setTransferDirection('in')} className="accent-[var(--color-primary)]" />
                <span>전입 (예산 증액)</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input type="radio" name="transferDirection" value="out" checked={transferDirection === 'out'} onChange={() => setTransferDirection('out')} className="accent-[var(--color-primary)]" />
                <span>전출 (예산 감액)</span>
              </label>
            </div>
          </div>
        )}

        {/* 지출 성격 구분 (실지출 vs 품의 | 낙찰차액은 집행유보 고정) */}
        {actionType === 'bid_saving' ? (
          <div className="bg-violet-50/70 px-3.5 py-2.5 rounded-xl border border-violet-200/80 flex items-center justify-between flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-900">
              <Lock size={13} className="text-violet-600 shrink-0" />
              <span>유보 성격</span>
            </span>
            <span className="text-xs font-semibold text-violet-800">
              집행유보 · 불용 확정 (가용 잔액 차감 · 집행률 제외)
            </span>
          </div>
        ) : (
          <div className="bg-slate-50/70 px-3.5 py-2.5 rounded-xl border border-slate-200/80 flex items-center justify-between flex-wrap gap-2">
            <label className="text-xs font-bold text-slate-700">지출 성격</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input 
                  type="radio" 
                  name="isPlanned" 
                  checked={!isPlanned} 
                  onChange={() => setIsPlanned(false)} 
                  className="accent-[var(--color-primary)] w-3.5 h-3.5" 
                />
                <span>실제 지출 (집행 완료)</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input 
                  type="radio" 
                  name="isPlanned" 
                  checked={isPlanned} 
                  onChange={() => setIsPlanned(true)} 
                  className="accent-amber-600 w-3.5 h-3.5" 
                />
                <span>지출 품의 (가배정)</span>
              </label>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">대상 예산 과목</label>
          <div className="flex gap-2">
            <select value={selectedCatId} onChange={e => {
              setSelectedCatId(e.target.value);
              setEntryLinkedSubItemId('');
            }} className={inputClass} style={{ flex: 1 }} required>
              <option value="">과목 선택</option>
              {categories.map(cat => (
                <option key={cat.id} value={cat.id}>[{cat.detailedProject || '미지정 사업'}] {cat.statItem || cat.name} ({cat.totalBudget.toLocaleString()}원)</option>
              ))}
            </select>
            {onOpenCategoryModal && (
              <button type="button" onClick={onOpenCategoryModal} className="px-3 py-2 bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)] text-xs font-bold rounded-lg border border-[var(--color-primary-border)] hover:bg-indigo-100 transition-colors whitespace-nowrap cursor-pointer">
                + 새 과목
              </button>
            )}
          </div>
        </div>

        {/* Real-Time Balance Impact Preview Bar */}
        {balancePreview && (
          <div
            data-testid="expense-balance-preview"
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono tabular-nums flex items-center justify-between flex-wrap gap-2 ${
              balancePreview.isOverLimit
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : actionType === 'bid_saving'
                  ? 'bg-violet-50/70 border-violet-200/80 text-violet-900'
                  : 'bg-slate-50/90 border-slate-200/80 text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-sans font-bold text-slate-600">{balancePreview.label}</span>
              <span className="font-semibold text-slate-800">{balancePreview.before.toLocaleString('ko-KR')}원</span>
              {(parsedAmount > 0 || parsedBidSaving > 0) && actionType !== 'settle' && (
                <>
                  <span className="text-slate-400">→</span>
                  <span className={`font-black ${
                    balancePreview.isOverLimit
                      ? 'text-rose-700'
                      : actionType === 'bid_saving'
                        ? 'text-violet-700'
                        : 'text-[var(--color-primary-dark)]'
                  }`}>
                    {balancePreview.after.toLocaleString('ko-KR')}원
                  </span>
                </>
              )}
              {parsedBidSaving > 0 && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-violet-100/80 text-violet-800 font-sans font-bold text-[11px]">
                  <Lock size={10} className="text-violet-600" />
                  낙찰차액 -{parsedBidSaving.toLocaleString('ko-KR')}원 포함
                </span>
              )}
            </div>
            {balancePreview.isOverLimit && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[11px]">
                <AlertTriangle size={12} /> 한도 초과 {Math.abs(balancePreview.after).toLocaleString('ko-KR')}원
              </span>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">재원 출처</label>
          <select value={fundingSource} onChange={e => setFundingSource(e.target.value)} className={inputClass}>
            <option value="">선택 안함</option>
            <option value="국비">국비</option>
            <option value="시비">시비</option>
            <option value="구비">구비</option>
            <option value="기타">기타</option>
          </select>
        </div>

        {selectedCategory?.subItems && selectedCategory.subItems.length > 0 && (
          <div className="bg-slate-50/80 p-3 rounded-lg border border-slate-200/80">
             <label className="block text-xs font-bold text-slate-700 mb-1.5 flex justify-between items-center">
                <span>연결 대상 산출내역 {(actionType === 'transfer' || actionType === 'correction' || actionType === 'settle') && <span className="text-rose-600">* 필수</span>}</span>
             </label>
             <select value={entryLinkedSubItemId} onChange={e => setEntryLinkedSubItemId(e.target.value)} className={inputClass}>
               <option value="">-- 산출내역 연결 안함 (과목 포괄지출) --</option>
               {selectedCategory.subItems.flatMap((sub, sIdx) => {
                  const opts = [];
                  const subKey = sub.id || `sub-${sIdx}`;
                  const subVal = sub.id || sub.name || `sub-${sIdx}`;
                  if (!sub.calculations || sub.calculations.length === 0) {
                     opts.push(<option key={subKey} value={subVal}>[상위] {sub.name || sub.calculation} ({sub.amount.toLocaleString()}원) {sub.isLocked ? '🔒잠금' : ''}</option>);
                  } else {
                     opts.push(<option key={subKey} value={subVal} disabled className="font-bold bg-slate-100 text-slate-400">📁 {sub.name} (하위항목 선택) {sub.isLocked ? '🔒잠금' : ''}</option>);
                     sub.calculations.forEach((calc, cIdx) => {
                        const calcKey = calc.id || `calc-${sIdx}-${cIdx}`;
                        const calcVal = calc.id || calc.name || `calc-${sIdx}-${cIdx}`;
                        opts.push(<option key={calcKey} value={calcVal}>&nbsp;&nbsp;&nbsp;↳ {calc.name || calc.calculation} ({(calc.amount || 0).toLocaleString()}원) {calc.isLocked ? '🔒잠금' : ''}</option>);
                     });
                  }
                  return opts;
               })}
             </select>
             {entryLinkedSubItemId && (
               <div className="mt-2 text-[11px] text-slate-500 font-medium">
                 선택 산출내역 매핑 · 개별 잔액 자동 반영
               </div>
             )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              {actionType === 'bid_saving' ? '낙찰차액 (원)' : '금액 (원)'}
            </label>
            <input
              type="text"
              value={entryAmount}
              onChange={e => handleAmountChange(e.target.value)}
              className={`${inputClass} text-lg font-bold font-mono tabular-nums ${actionType === 'bid_saving' ? 'text-violet-900' : 'text-slate-900'}`}
              required
              placeholder="0"
            />
            <div className="flex items-center flex-wrap gap-1 mt-1.5">
              {[
                { label: '+10만', value: 100000 },
                { label: '+50만', value: 500000 },
                { label: '+100만', value: 1000000 },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => handleQuickAddAmount(chip.value)}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-[11px] font-mono tabular-nums font-semibold transition-colors cursor-pointer"
                >
                  {chip.label}
                </button>
              ))}
              {balancePreview?.canFillFull && (
                <button
                  type="button"
                  onClick={handleFillRemaining}
                  className="px-2 py-0.5 rounded bg-[var(--color-primary-soft)] hover:bg-indigo-100 text-[var(--color-primary-dark)] border border-[var(--color-primary-border)] text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  잔액 전액
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              {actionType === 'bid_saving' ? '유보 확정일' : '결제/집행일'}
            </label>
            <input type="date" value={entryDate} onChange={e => setEntryDate(e.target.value)} className={inputClass} required />
          </div>
        </div>

        {/* Inline Bid Saving (낙찰차액 연계 설정 — 일반 지출 내역 전용) */}
        {actionType === 'general' && (
          <div
            data-testid="expense-inline-bid-saving-section"
            className="p-3 rounded-xl bg-violet-50/60 border border-violet-200/80 space-y-2"
          >
            <div className="flex items-center justify-between flex-wrap gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-violet-900">
                <Lock size={13} className="text-violet-600 shrink-0" />
                <span>낙찰차액 설정 (선택)</span>
              </span>
              <div className="flex items-center gap-2">
                <span className="font-mono tabular-nums text-[11px] font-semibold text-violet-700">
                  {parsedBidSaving > 0
                    ? `배정 합계 ${(parsedAmount + parsedBidSaving).toLocaleString('ko-KR')}원`
                    : '가용 잔액 차감 · 집행률 제외'}
                </span>
                {parsedBidSaving > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBidSavingAmount('');
                      setPlannedBaseAmount('');
                      setEntryError(null);
                    }}
                    className="px-1.5 py-0.5 rounded bg-white hover:bg-violet-100 border border-violet-200 text-violet-700 text-[11px] font-bold cursor-pointer"
                  >
                    초기화
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-violet-800 mb-1">낙찰차액 (원)</label>
                <input
                  type="text"
                  data-testid="expense-bid-saving-input"
                  value={bidSavingAmount}
                  onChange={e => handleBidSavingChange(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums font-bold text-violet-900 border-violet-200/90 focus:ring-violet-500`}
                  placeholder="예: 498,000"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">기초/배정금액 (역산)</label>
                <input
                  type="text"
                  data-testid="expense-planned-base-input"
                  value={plannedBaseAmount}
                  onChange={e => handlePlannedBaseChange(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums text-slate-700 border-slate-200/90`}
                  placeholder="예: 49,800,000"
                />
              </div>
            </div>
          </div>
        )}

        {/* Rule R: 405-01 & High-Value Procurement Pre-Procedure Guide */}
        {procurementGuide && (
          <div
            data-testid="expense-procurement-guide"
            className="p-3 rounded-xl bg-[var(--color-primary-soft)]/80 border border-[var(--color-primary-border)] space-y-1.5"
          >
            <div className="flex items-center justify-between flex-wrap gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-bold text-[var(--color-primary-dark)]">
                <Scale size={13} className="shrink-0" />
                {procurementGuide.isAssetPurchase ? '405-01 추정가격 · 계약절차' : '고액 계약 사전절차'}
              </span>
              <span className="font-mono tabular-nums text-[11px] font-bold text-slate-700">
                추정가격 {procurementGuide.estimatedPrice.toLocaleString('ko-KR')}원 · 부가세 {procurementGuide.vat.toLocaleString('ko-KR')}원
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {procurementGuide.chips.map((chip) => (
                <span
                  key={chip}
                  className="px-2 py-0.5 rounded-md bg-white border border-[var(--color-primary-border)] text-[11px] font-bold text-[var(--color-primary-dark)]"
                >
                  {chip}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">품의/문서 번호 (선택)</label>
            <input type="text" value={entryDocNum} onChange={e => setEntryDocNum(e.target.value)} className={inputClass} placeholder="예: 보건행정과-1234" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">집행자 (선택)</label>
            <input
              type="text"
              list="budget-executor-suggestions"
              value={entryExecutor}
              onChange={e => setEntryExecutor(e.target.value)}
              className={inputClass}
              placeholder="담당자명 · 직위"
            />
            {knownExecutors.length > 0 && (
              <datalist id="budget-executor-suggestions">
                {knownExecutors.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1.5">
            {actionType === 'bid_saving' ? '낙찰차액 항목명' : '지출 목적/내용'}
          </label>
          <input
            type="text"
            value={entryPurpose}
            onChange={e => setEntryPurpose(e.target.value)}
            className={inputClass}
            required
            placeholder={actionType === 'bid_saving' ? '예: 양재천 페스티벌 용역 낙찰차액' : '예: 3월 찾아가는 보건소 물품 구입'}
          />
        </div>
        <div><label className="block text-xs font-semibold text-slate-600 mb-1.5">상세 메모/비고 (선택)</label><textarea value={entryMemo} onChange={e => setEntryMemo(e.target.value)} className={inputClass} rows={2} placeholder="추가 메모 · 특이사항 입력" /></div>
        
        <button type="submit" className={`px-5 py-2.5 text-white rounded-lg transition-colors font-bold w-full mt-2 cursor-pointer ${actionType === 'bid_saving' ? 'bg-violet-700 hover:bg-violet-800' : 'bg-[var(--color-primary)] hover:bg-[var(--color-primary-dark)]'}`}>
          {actionType === 'bid_saving'
            ? (editEntryId ? '낙찰차액 저장' : '낙찰차액 등록')
            : (editEntryId ? '지출 내역 저장' : '새 지출내역 등록')}
        </button>
      </form>
    </Modal>
  );
}

ExpenseEntryModalComponent.displayName = 'ExpenseEntryModal';
export const ExpenseEntryModal = React.memo(ExpenseEntryModalComponent);
