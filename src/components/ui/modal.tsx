'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { acquireBodyScrollLock } from '@/lib/scroll-lock';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl' | 'full';
  footer?: React.ReactNode;
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-2xl',
  lg: 'max-w-3xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
  '3xl': 'max-w-6xl',
  '4xl': 'max-w-7xl',
  '5xl': 'max-w-[90vw]',
  full: 'max-w-[95vw]',
};

export function Modal({ isOpen, onClose, title, children, size = 'md', footer }: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const releaseScrollLock = acquireBodyScrollLock();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      releaseScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 modal-backdrop"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bg-white border border-slate-400 rounded-[2px] shadow-lg w-full ${sizeClasses[size]} max-h-[85vh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-[#0d4e9c] text-white border-b-2 border-[#04b4ae]">
          <h2 className="text-sm font-bold text-white tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="모달 창 닫기"
            className="p-1 rounded-[2px] hover:bg-[#0a3b78] text-white/85 hover:text-white transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto custom-scrollbar flex-1">{children}</div>
        {footer && (
          <div className="px-4 py-3 border-t border-slate-200 bg-[var(--gov-panel-header)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
