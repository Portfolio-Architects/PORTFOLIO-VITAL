/**
 * Reference-counted zero-layout-shift document scroll lock.
 *
 * Keeps `document.body.style.overflow = 'hidden'` while one or more overlays
 * (modals, side sheets, command palette) are open, and only applies fallback
 * `paddingRight` compensation if the browser collapses the root scrollbar gutter
 * (`clientWidth` increases after hiding overflow).
 */

let activeLockCount = 0;
let savedBodyOverflow = '';
let savedBodyPaddingRight = '';

export function acquireBodyScrollLock(): () => void {
  if (typeof document === 'undefined' || !document.body) {
    return () => {};
  }

  let released = false;

  if (activeLockCount === 0) {
    const body = document.body;
    const docEl = document.documentElement;
    savedBodyOverflow = body.style.overflow;
    savedBodyPaddingRight = body.style.paddingRight;

    const widthBefore = docEl ? docEl.clientWidth : 0;
    body.style.overflow = 'hidden';
    const widthAfter = docEl ? docEl.clientWidth : 0;
    const gutterCollapseDelta = widthAfter - widthBefore;

    if (gutterCollapseDelta > 0) {
      const computedPaddingRight =
        typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
          ? parseFloat(window.getComputedStyle(body).paddingRight) || 0
          : 0;
      body.style.paddingRight = `${computedPaddingRight + gutterCollapseDelta}px`;
    }
  }

  activeLockCount += 1;

  return () => {
    if (released) return;
    released = true;

    activeLockCount = Math.max(0, activeLockCount - 1);
    if (activeLockCount === 0 && typeof document !== 'undefined' && document.body) {
      document.body.style.overflow = savedBodyOverflow;
      document.body.style.paddingRight = savedBodyPaddingRight;
    }
  };
}

/** Test-only helper to reset module state between isolated test cases. */
export function resetBodyScrollLockForTests(): void {
  activeLockCount = 0;
  savedBodyOverflow = '';
  savedBodyPaddingRight = '';
}
