'use client';

import React from 'react';
import { VitalLogo } from '@/components/ui/VitalLogo';

export function SplashView() {
  return (
    <div
      className="relative w-full min-h-screen bg-[var(--surface-canvas)] flex flex-col items-center justify-center pointer-events-none select-none p-4"
      suppressHydrationWarning
    >
      <div className="bg-white border border-slate-200 rounded-[2px] max-w-xs w-full overflow-hidden shadow-sm">
        <div className="bg-[#0d4e9c] text-white px-4 py-2.5 flex items-center gap-2 border-b-2 border-[#04b4ae]">
          <VitalLogo className="w-4 h-4 text-white shrink-0" />
          <h1 className="text-[13px] font-bold tracking-tight">통합업무지원시스템</h1>
        </div>
        <div className="p-5 flex flex-col items-center gap-2.5 text-center">
          <div className="w-5 h-5 border-2 border-slate-200 border-t-[#0d4e9c] rounded-full animate-spin" />
          <p className="text-xs text-slate-600 font-semibold">
            로컬 데이터 연결 중
          </p>
        </div>
      </div>
    </div>
  );
}

export default SplashView;
