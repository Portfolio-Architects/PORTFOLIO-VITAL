import React from 'react';

export type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md';

const variantMap: Record<ButtonVariant, string> = {
  primary: 'bg-[#0d4e9c] text-white hover:bg-[#0a3b78] border border-[#0a3b78]',
  accent: 'bg-[#0a7672] text-white hover:bg-[#085f5c] border border-[#085f5c]',
  secondary: 'bg-white text-slate-800 hover:text-[#0d4e9c] hover:bg-[#e6eff9] border border-slate-300',
  ghost: 'bg-transparent text-slate-600 hover:text-[#0d4e9c] hover:bg-slate-100 border border-transparent',
  danger: 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-300',
};

const sizeMap: Record<ButtonSize, string> = {
  xs: 'px-2 py-1 text-[11px] rounded-[2px] gap-1',
  sm: 'px-2.5 py-1.5 text-xs rounded-[2px] gap-1.5',
  md: 'px-3.5 py-1.5 text-[12.5px] rounded-[2px] gap-1.5',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.memo(function Button({
  variant = 'secondary',
  size = 'sm',
  className = '',
  type = 'button',
  disabled,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center font-bold whitespace-nowrap transition-colors ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${variantMap[variant]} ${sizeMap[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
});
