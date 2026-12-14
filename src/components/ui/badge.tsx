import React from 'react';

export type BadgeVariant =
  | 'default'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'general'
  | 'daily'
  | 'directive'
  | 'audit';

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-slate-100 text-slate-700 border border-slate-300',
  primary: 'bg-[#e6eff9] text-[#0a3b78] border border-[#b3cae6]',
  success: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border border-amber-200',
  danger: 'bg-rose-50 text-rose-700 border border-rose-200',
  general: 'bg-slate-100 text-slate-800 border border-slate-300',
  daily: 'bg-teal-50 text-teal-700 border border-teal-200',
  directive: 'bg-rose-50 text-rose-800 border border-rose-200',
  audit: 'bg-blue-50 text-blue-700 border border-blue-200',
};

export interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export const Badge = React.memo(function Badge({
  children,
  variant = 'default',
  className = '',
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-[2px] leading-tight ${variantClasses[variant]} ${className}`}
    >
      {children}
    </span>
  );
});
