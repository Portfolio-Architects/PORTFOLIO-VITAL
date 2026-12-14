'use client';

import React from 'react';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: React.ElementType;
  badgeCount?: number | string;
  dotIndicator?: boolean;
}

export interface SegmentedTabsProps<T extends string> {
  items: ReadonlyArray<SegmentedTabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  onPreload?: (id: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

function SegmentedTabsInner<T extends string>({
  items,
  activeId,
  onChange,
  onPreload,
  size = 'md',
  className = '',
}: SegmentedTabsProps<T>) {
  const padClass = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-[12.5px]';

  return (
    <div
      className={`inline-flex items-center bg-slate-100 p-0.5 rounded-[2px] border border-slate-300 gap-0.5 overflow-x-auto no-scrollbar ${className}`}
    >
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(item.id)}
            onMouseEnter={onPreload ? () => onPreload(item.id) : undefined}
            onFocus={onPreload ? () => onPreload(item.id) : undefined}
            className={`flex items-center justify-center gap-1.5 ${padClass} rounded-[2px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
              isActive
                ? 'bg-[#0d4e9c] text-white border border-[#0a3b78]'
                : 'text-slate-700 hover:text-[#0d4e9c] hover:bg-white border border-transparent'
            }`}
            title={item.label}
          >
            {item.dotIndicator && (
              <span
                className={`w-1.5 h-1.5 shrink-0 ${
                  isActive ? 'bg-[#04b4ae]' : 'bg-slate-400'
                }`}
              />
            )}
            {Icon && (
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`}
                strokeWidth={isActive ? 2.0 : 1.75}
              />
            )}
            <span>{item.label}</span>
            {item.badgeCount !== undefined && (
              <span
                className={`ml-0.5 px-1 py-0 rounded-[2px] text-[10.5px] font-mono tabular-nums ${
                  isActive
                    ? 'bg-[#0a3b78] text-white border border-white/20'
                    : 'bg-white text-slate-700 border border-slate-300'
                }`}
              >
                {item.badgeCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export const SegmentedTabs = React.memo(SegmentedTabsInner) as typeof SegmentedTabsInner;
