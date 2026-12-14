import React, { useState, useEffect, useCallback } from 'react';
import { Lock, Unlock } from 'lucide-react';

interface Props {
  hasSetupPIN: boolean;
  failCount: number;
  onVerify: (pin: string) => Promise<boolean>;
  onSetup: (pin: string) => void;
  appMode?: 'HCHPS' | 'VITAL';
}

const PIN_LENGTH = 4;
const PIN_INDICES = [0, 1, 2, 3];
const NUM_PAD_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

const SecurityLockScreenComponent: React.FC<Props> = ({ hasSetupPIN, onVerify, onSetup }) => {
  const [pin, setPin] = useState<string>('');
  const [setupStep, setSetupStep] = useState<1 | 2>(1);
  const [firstPin, setFirstPin] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isShaking, setIsShaking] = useState(false);

  const triggerError = useCallback((msg: string) => {
    setErrorMsg(msg);
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 500);
    setPin('');
  }, []);

  const handlePinComplete = useCallback(async (currentPin: string) => {
    if (hasSetupPIN) {
      const isValid = await onVerify(currentPin);
      if (!isValid) {
        triggerError('PIN 불일치 · 재입력 필요');
      }
    } else {
      if (setupStep === 1) {
        setFirstPin(currentPin);
        setSetupStep(2);
        setPin('');
      } else {
        if (currentPin === firstPin) {
          onSetup(currentPin);
        } else {
          setSetupStep(1);
          setFirstPin('');
          triggerError('PIN 불일치 · 처음부터 재설정');
        }
      }
    }
  }, [hasSetupPIN, onVerify, setupStep, firstPin, onSetup, triggerError]);

  const processDigit = useCallback((digit: string) => {
    if (pin.length < PIN_LENGTH) {
      const nextPin = pin + digit;
      setPin(nextPin);
      setErrorMsg('');
      if (nextPin.length === PIN_LENGTH) {
        handlePinComplete(nextPin);
      }
    }
  }, [pin, handlePinComplete]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key >= '0' && e.key <= '9') {
      processDigit(e.key);
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      setPin(prev => prev.slice(0, -1));
      setErrorMsg('');
    }
  }, [processDigit]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleNumberClick = (n: number) => {
    processDigit(n.toString());
  };

  const handleDelete = () => {
    setPin(prev => prev.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-[9999] bg-[var(--surface-canvas)] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-[340px] bg-white border border-slate-300 rounded-[2px] overflow-hidden shadow-md">
        <div className="bg-[#0d4e9c] text-white px-4 py-3 flex items-center gap-2 border-b-2 border-[#04b4ae]">
          {hasSetupPIN ? (
            <Lock size={16} className="text-[#c8daf2]" />
          ) : (
            <Unlock size={16} className="text-[#c8daf2]" />
          )}
          <h2 className="text-sm font-bold tracking-tight">
            {hasSetupPIN
              ? '시스템 잠금 해제'
              : setupStep === 1 ? '접근 PIN 설정' : '접근 PIN 확인'}
          </h2>
        </div>

        <div className="p-6 flex flex-col items-center">
          <p className={`text-xs font-semibold mb-4 ${errorMsg ? 'text-rose-600' : 'text-slate-600'}`}>
            {errorMsg || (hasSetupPIN ? '4자리 PIN 입력' : '4자리 숫자 PIN 선택')}
          </p>

          <div className={`flex gap-3 mb-6 ${isShaking ? 'animate-[shake_0.5s_ease-in-out]' : ''}`}>
            {PIN_INDICES.map((i) => (
              <div
                key={i}
                className={`w-3.5 h-3.5 rounded-[2px] border transition-colors ${
                  i < pin.length
                    ? 'bg-[#0d4e9c] border-[#0d4e9c]'
                    : 'bg-slate-50 border-slate-300'
                }`}
              />
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2 w-full max-w-[230px]">
            {NUM_PAD_DIGITS.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleNumberClick(n)}
                className="h-11 rounded-[2px] border border-slate-200 bg-slate-50 hover:bg-[#e8f0f9] hover:border-[#1f4e8c] text-base font-mono font-bold text-slate-900 transition-colors cursor-pointer"
              >
                {n}
              </button>
            ))}
            <div />
            <button
              type="button"
              onClick={() => handleNumberClick(0)}
              className="h-11 rounded-[2px] border border-slate-200 bg-slate-50 hover:bg-[#e8f0f9] hover:border-[#1f4e8c] text-base font-mono font-bold text-slate-900 transition-colors cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="h-11 rounded-[2px] border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-600 transition-colors cursor-pointer"
            >
              지우기
            </button>
          </div>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-8px); }
          40% { transform: translateX(8px); }
          60% { transform: translateX(-8px); }
          80% { transform: translateX(8px); }
        }
      `}} />
    </div>
  );
};

SecurityLockScreenComponent.displayName = 'SecurityLockScreen';
export const SecurityLockScreen = React.memo(SecurityLockScreenComponent);
