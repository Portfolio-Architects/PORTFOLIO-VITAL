import fs from 'fs';
import path from 'path';
import { acquireBodyScrollLock, resetBodyScrollLockForTests } from '@/lib/scroll-lock';

describe('VLDS Scrollbar Gutter & Zero-Shift Scroll Lock Stability', () => {
  const rootDir = process.cwd();

  beforeEach(() => {
    resetBodyScrollLockForTests();
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  });

  afterEach(() => {
    resetBodyScrollLockForTests();
    document.body.style.overflow = '';
    document.body.style.paddingRight = '';
  });

  test('globals.css reserves stable root and vertical inner scrollbar gutters to prevent tab horizontal shift', () => {
    const css = fs.readFileSync(path.join(rootDir, 'src/app/globals.css'), 'utf-8');
    const protectedApp = fs.readFileSync(path.join(rootDir, 'src/components/ProtectedApp.tsx'), 'utf-8');

    expect(css).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable;/);
    expect(css).toMatch(/html\s*\{[^}]*background-color:\s*var\(--surface-canvas\);/);
    expect(css).toMatch(/\.custom-scrollbar\.overflow-y-auto[\s\S]*?scrollbar-gutter:\s*stable;/);
    // Main container delegates document scrolling to root html so header & main widths stay 1:1 aligned
    expect(protectedApp).toContain('<main id="main-scroll-container" className="flex-1 pb-20 sm:pb-8">');
  });

  test('acquireBodyScrollLock sets overflow hidden without double padding when scrollbar-gutter holds clientWidth steady', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      get: () => 1905,
    });

    try {
      const release = acquireBodyScrollLock();
      expect(document.body.style.overflow).toBe('hidden');
      expect(document.body.style.paddingRight).toBe('');

      release();
      expect(document.body.style.overflow).toBe('');
      expect(document.body.style.paddingRight).toBe('');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(document.documentElement, 'clientWidth', originalDescriptor);
      } else {
        delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
      }
    }
  });

  test('acquireBodyScrollLock compensates paddingRight when a browser collapses scrollbar gutter on overflow hidden', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      get: () => (document.body.style.overflow === 'hidden' ? 1920 : 1903),
    });

    try {
      const release = acquireBodyScrollLock();
      expect(document.body.style.overflow).toBe('hidden');
      expect(document.body.style.paddingRight).toBe('17px');

      release();
      expect(document.body.style.overflow).toBe('');
      expect(document.body.style.paddingRight).toBe('');
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(document.documentElement, 'clientWidth', originalDescriptor);
      } else {
        delete (document.documentElement as unknown as Record<string, unknown>).clientWidth;
      }
    }
  });

  test('acquireBodyScrollLock reference-counts nested overlays and ignores duplicate release calls', () => {
    const releaseA = acquireBodyScrollLock();
    const releaseB = acquireBodyScrollLock();
    expect(document.body.style.overflow).toBe('hidden');

    releaseA();
    releaseA(); // idempotent duplicate release
    expect(document.body.style.overflow).toBe('hidden');

    releaseB();
    expect(document.body.style.overflow).toBe('');
  });

  test('all overlay components delegate body scroll locking to acquireBodyScrollLock', () => {
    const overlayFiles = [
      'src/components/ui/modal.tsx',
      'src/components/dashboard/ContactsSideSheet.tsx',
      'src/components/dashboard/MonthlyExecutionSideSheet.tsx',
      'src/components/memory/StickyNotesPanel.tsx',
      'src/components/modals/CommandPalette.tsx',
    ];

    for (const relPath of overlayFiles) {
      const src = fs.readFileSync(path.join(rootDir, relPath), 'utf-8');
      expect(src).toContain('acquireBodyScrollLock');
      expect(src).not.toContain("document.body.style.overflow = 'hidden'");
    }
  });
});
