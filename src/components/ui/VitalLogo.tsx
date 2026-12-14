import React from 'react';

export interface VitalLogoProps {
  className?: string;
  size?: number;
  title?: string;
  /** Optional tone override ('blue' | 'white'); auto-detects 'white' when className contains text-white */
  variant?: 'blue' | 'white';
  /** Legacy prop preserved for backward compatibility */
  accentColor?: string;
}

/**
 * 강남구 공식 시그니처 심볼 마크 (텍스트 제외 순수 CI 심볼)
 * 통합업무지원시스템 타이틀 · 로그인 · 로딩 화면에 공용 적용.
 */
export function VitalLogo({
  className = 'w-5 h-5 text-[#0d4e9c]',
  size,
  title,
  variant,
  accentColor,
}: VitalLogoProps) {
  const isWhite =
    variant === 'white' ||
    className.includes('text-white') ||
    accentColor?.toLowerCase() === '#ffffff' ||
    accentColor?.toLowerCase() === '#fff';

  const src = isWhite ? '/gangnam-symbol-white.png' : '/gangnam-symbol.png';
  const dim = size ?? 28;

  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={src}
      alt={title ?? ''}
      width={dim}
      height={dim}
      aria-hidden={title ? undefined : true}
      data-testid="vital-logo-mark"
      className={`${className} object-contain select-none`}
    />
  );
}
