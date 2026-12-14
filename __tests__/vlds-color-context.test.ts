import fs from 'fs';
import path from 'path';
import {
  VLDS_COLOR_CONTEXT,
  VLDS_COLOR_META,
  VLDS_GOV_CHROME,
  VLDS_FIELD_STATIC_TOKENS,
  VLDS_SURFACE_COLORS,
  VLDS_SLATE_SCALE,
  VLDS_BRAND_COLORS,
  VLDS_SEMANTIC_COLORS,
  VLDS_CHART_PALETTE,
  VLDS_ONTOLOGY_STAGE_HEX,
  getContrastRatio,
} from '@/lib/vlds-colors';

describe('VLDS Gangnam Public Admin Color Context (Saeol · e-Hojo+ Balanced Low-Glare SSOT)', () => {
  const rootDir = process.cwd();
  const card = VLDS_SURFACE_COLORS.card;
  const canvas = VLDS_SURFACE_COLORS.canvas;

  describe('1. Anti-Halation Ceiling & WCAG AA/AAA Contrast Bounds', () => {
    test('primary deep slate ink stays within anti-halation AAA sweet spot (10.0 <= CR <= 13.5)', () => {
      const crOnCard = getContrastRatio(VLDS_SLATE_SCALE[900], card);
      const crOnCanvas = getContrastRatio(VLDS_SLATE_SCALE[900], canvas);

      expect(crOnCard).toBeGreaterThanOrEqual(VLDS_COLOR_META.contrastTarget.minPrimaryInkOnCard);
      expect(crOnCard).toBeLessThanOrEqual(VLDS_COLOR_META.contrastTarget.maxInkOnCard);
      expect(crOnCanvas).toBeGreaterThanOrEqual(VLDS_COLOR_META.contrastTarget.minPrimaryInkOnCard);
    });

    test('body and secondary ink levels (slate-500 ~ slate-800) satisfy WCAG AA (>= 4.5:1) on card & canvas', () => {
      const levels = [500, 600, 700, 800] as const;
      for (const lvl of levels) {
        expect(getContrastRatio(VLDS_SLATE_SCALE[lvl], card)).toBeGreaterThanOrEqual(
          VLDS_COLOR_META.contrastTarget.minBodyOnCard
        );
        expect(getContrastRatio(VLDS_SLATE_SCALE[lvl], canvas)).toBeGreaterThanOrEqual(
          VLDS_COLOR_META.contrastTarget.minBodyOnCard
        );
      }
    });

    test('muted metadata/unit ink (slate-400) satisfies WCAG Large/UI floor (>= 3.0:1) on card', () => {
      const cr = getContrastRatio(VLDS_SLATE_SCALE[400], card);
      expect(cr).toBeGreaterThanOrEqual(VLDS_COLOR_META.contrastTarget.minMutedUiOnCard);
    });

    test('brand and domain semantic tokens pass WCAG AA (>= 4.5:1) on card and with white text', () => {
      const semanticKeys = [
        VLDS_BRAND_COLORS.primary,
        VLDS_BRAND_COLORS.primaryDark,
        VLDS_GOV_CHROME.saeolTealDeep,
        VLDS_SEMANTIC_COLORS.budgetActual,
        VLDS_SEMANTIC_COLORS.budgetPlanned,
        VLDS_SEMANTIC_COLORS.budgetDaily,
        VLDS_SEMANTIC_COLORS.budgetReserve,
        VLDS_SEMANTIC_COLORS.success,
        VLDS_SEMANTIC_COLORS.warning,
        VLDS_SEMANTIC_COLORS.danger,
      ];

      for (const hex of semanticKeys) {
        expect(getContrastRatio(hex, card)).toBeGreaterThanOrEqual(4.5);
        expect(getContrastRatio(card, hex)).toBeGreaterThanOrEqual(4.5);
      }
    });

    test('chart palettes exclude harsh jet-black (#0f172a / #000000) and neon spikes (#2563eb / #e11d48 / #ff0044)', () => {
      const forbiddenHighGlare = new Set(['#0f172a', '#000000', '#2563eb', '#e11d48', '#ff0044', '#0055ff', '#00cc44']);
      const allChartHexes = [
        ...VLDS_CHART_PALETTE.backlogVital,
        ...VLDS_CHART_PALETTE.backlogHchps,
        VLDS_CHART_PALETTE.trendActualVital,
        VLDS_CHART_PALETTE.trendActualHchps,
        VLDS_CHART_PALETTE.trendSimActual,
        VLDS_CHART_PALETTE.trendSimProjected,
        VLDS_CHART_PALETTE.trendDeadline,
        ...Object.values(VLDS_ONTOLOGY_STAGE_HEX),
      ];

      for (const hex of allChartHexes) {
        expect(forbiddenHighGlare.has(hex.toLowerCase())).toBe(false);
      }
    });
  });

  describe('2. Cross-Layer SSOT Parity (globals.css, layout, manifest, isolated static festival template)', () => {
    test('globals.css @theme variables match VLDS_COLOR_CONTEXT public-admin tokens exactly', () => {
      const css = fs.readFileSync(path.join(rootDir, 'src/app/globals.css'), 'utf-8');

      expect(css).toContain(`--color-white: ${VLDS_SURFACE_COLORS.card};`);
      expect(css).toContain(`--surface-canvas: ${VLDS_SURFACE_COLORS.canvas};`);
      expect(css).toContain(`--surface-card: ${VLDS_SURFACE_COLORS.card};`);
      expect(css).toContain(`--surface-subtle: ${VLDS_SURFACE_COLORS.subtle};`);
      expect(css).toContain(`--gov-saeol-teal: ${VLDS_GOV_CHROME.saeolTealBand};`);
      expect(css).toContain(`--gov-gnb-bg: ${VLDS_GOV_CHROME.gangnamBlue};`);
      expect(css).toContain(`--gov-table-header: ${VLDS_GOV_CHROME.tableHeaderBg};`);
      expect(css).toContain(`--color-slate-900: ${VLDS_SLATE_SCALE[900]};`);
      expect(css).toContain(`--color-slate-500: ${VLDS_SLATE_SCALE[500]};`);
      expect(css).toContain(`--color-slate-400: ${VLDS_SLATE_SCALE[400]};`);
      expect(css).toContain(`--text-ink: ${VLDS_SLATE_SCALE[900]};`);
      expect(css).toContain(`--color-primary: ${VLDS_BRAND_COLORS.primary};`);
      expect(css).toContain(`--color-success: ${VLDS_SEMANTIC_COLORS.success};`);
      expect(css).toContain(`--color-warning: ${VLDS_SEMANTIC_COLORS.warning};`);
      expect(css).toContain(`--color-danger: ${VLDS_SEMANTIC_COLORS.danger};`);
      expect(css).toContain(`--color-daily: ${VLDS_SEMANTIC_COLORS.budgetDaily};`);
      expect(css).toContain(`--color-reserve: ${VLDS_SEMANTIC_COLORS.budgetReserve};`);
    });

    test('layout.tsx & manifest.json mirror Gangnam Public Admin SSOT while external festival static template remains isolated', () => {
      const layoutSrc = fs.readFileSync(path.join(rootDir, 'src/app/layout.tsx'), 'utf-8');
      const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'public/manifest.json'), 'utf-8'));
      const pagesTemplate = fs.readFileSync(path.join(rootDir, 'scripts/pages-template.html'), 'utf-8');

      expect(layoutSrc).toContain(`themeColor: "${VLDS_GOV_CHROME.gangnamBlue}"`);
      expect(layoutSrc).toContain('title: "통합업무지원시스템"');
      expect(manifest.name).toBe('통합업무지원시스템');
      expect(manifest.background_color).toBe(VLDS_SURFACE_COLORS.canvas);
      expect(manifest.theme_color).toBe(VLDS_GOV_CHROME.gangnamBlue);

      // External mobile Yangjae Festival static replica stays isolated on its field-verified tokens
      expect(pagesTemplate).toContain(`--bg: ${VLDS_FIELD_STATIC_TOKENS.canvas};`);
      expect(pagesTemplate).toContain(`900: '${VLDS_FIELD_STATIC_TOKENS.ink}'`);
      expect(VLDS_COLOR_CONTEXT.objectivePolicy.J_Security.singleLightOnly).toBe(true);
    });
  });
});
