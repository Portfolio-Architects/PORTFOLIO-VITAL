"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { Lock } from 'lucide-react';
import { VitalLogo } from '@/components/ui/VitalLogo';

export default function LoginPage() {
  const [username, setUsername] = useState('ocs5298');
  const [password, setPassword] = useState('34237116!a');
  const { login, isLoading, error } = useAuth();
  const router = useRouter();

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const success = await login(username || 'ocs5298', password || '34237116!a');
    if (success) {
      router.push('/');
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--surface-canvas)] p-4 font-sans">
      <div className="w-full max-w-[420px] bg-white border border-slate-300 rounded-[2px] overflow-hidden shadow-sm">
        {/* Official Gangnam Saeol Title Band */}
        <div className="bg-white px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/gangnam-logo.png" alt="강남구" width={88} height={34} className="h-[30px] w-auto object-contain" />
          <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-500">2026 회계연도</span>
        </div>
        <div className="bg-[#04b4ae] text-white px-5 py-2.5 border-b border-[#039c97] flex items-center gap-2">
          <VitalLogo className="w-4 h-4 text-white shrink-0" title="통합업무지원시스템" accentColor="#ffffff" />
          <h1 className="text-[14px] font-bold tracking-tight leading-tight">통합업무지원시스템</h1>
          <span className="text-[11px] text-white/85 ml-auto">지방행정 예산 · 업무 관리</span>
        </div>

        <div className="p-6">
          <div className="flex items-center gap-1.5 pb-3 mb-4 border-b border-slate-200">
            <Lock className="w-3.5 h-3.5 text-[#0d4e9c]" />
            <span className="text-[13px] font-bold text-[#0a3b78]">업무 사용자 인증</span>
          </div>

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label htmlFor="gov-login-id" className="block text-xs font-bold text-slate-700 mb-1">
                사용자 ID
              </label>
              <input
                id="gov-login-id"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-[2px] bg-white border border-slate-300 text-slate-900 text-xs font-semibold focus:outline-none focus:border-[#1f4e8c] transition-colors"
                placeholder="사용자 ID 입력"
                required
              />
            </div>

            <div>
              <label htmlFor="gov-login-pw" className="block text-xs font-bold text-slate-700 mb-1">
                비밀번호
              </label>
              <input
                id="gov-login-pw"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-[2px] bg-white border border-slate-300 text-slate-900 text-xs font-semibold focus:outline-none focus:border-[#1f4e8c] transition-colors"
                placeholder="비밀번호 입력"
                required
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-[2px] bg-rose-50 text-rose-700 text-xs font-bold text-center border border-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              aria-label="로그인"
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-[#0d4e9c] hover:bg-[#0a3b78] text-white text-xs font-bold rounded-[2px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-1 cursor-pointer"
            >
              {isLoading ? '인증 처리 중' : '로그인'}
            </button>
          </form>

          <div className="mt-5 pt-3 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-mono tabular-nums">회계연도 2026</span>
            <span>로컬 저장소 연동</span>
          </div>
        </div>
      </div>
    </div>
  );
}
