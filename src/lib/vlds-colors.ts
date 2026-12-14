/**
 * VITAL Localhost Design System (VLDS) — Color Context SSOT
 * Theme: Gangnam Public Admin Precision (Saeol · e-Hojo+ Official Light)
 *
 * Calibrated directly to Gangnam-gu Saeol Administrative System & e-Hojo+ Local Finance System:
 *   1. J_Budget    : Anti-halation deep slate ink (CR 13.01:1 <= 13.5:1) + 4 orthogonal budget hues
 *   2. J_FieldSync : Desktop AA/AAA readability + isolated external static festival replica parity
 *   3. J_DocAuto   : Crisp neutral white canvas (#fafafa), pure white panel (#ffffff), clean table header (#f3f5f8)
 *   4. J_Ontology  : Official Gangnam Blue (#0d4e9c) + Saeol Teal Band (#04b4ae / deep text #0a7672)
 *   5. J_Security  : Single-light zero-blur CSS-variable parity verified via automated WCAG unit tests
 */

export const VLDS_COLOR_META = {
  id: 'gangnam-public-admin-light',
  name: 'Gangnam Public Admin (Saeol · e-Hojo+)',
  mode: 'light',
  contrastTarget: {
    /** Ceiling to eliminate pure-black-on-pure-white halation during 8h+ accounting work */
    maxInkOnCard: 13.5,
    /** WCAG AAA floor for primary ink and numerical figures */
    minPrimaryInkOnCard: 10.0,
    /** WCAG AA floor for secondary/body copy and semantic text */
    minBodyOnCard: 4.5,
    /** WCAG AA large/UI floor for muted icons, units, and chart axes */
    minMutedUiOnCard: 3.0,
  },
} as const;

export const VLDS_GOV_CHROME = {
  /** Tier 1 Saeol pure white GNB bar surface */
  topBarBg: '#ffffff',
  /** Tier 2 Gangnam Saeol signature turquoise-teal band (sampled from live system) */
  saeolTealBand: '#04b4ae',
  /** Tier 2 hover state */
  saeolTealHover: '#039c97',
  /** WCAG AA text-safe deep teal on card (#ffffff CR 5.46:1) */
  saeolTealDeep: '#0a7672',
  /** Official Gangnam-gu CI Cobalt Blue (sampled from live system, CR 8.12:1 on card) */
  gangnamBlue: '#0d4e9c',
  /** Deep official navy-blue for modal/popup headers and active states (CR 11.00:1) */
  gangnamBlueDark: '#0a3b78',
  /** Alias for modal/drawer header bars */
  gnbBg: '#0d4e9c',
  gnbActive: '#0a3b78',
  gnbHover: '#165eb3',
  gnbBorder: '#0a3b78',
  gnbAccent: '#04b4ae',
  /** Panel top 2px official accent line */
  panelTopAccent: '#0d4e9c',
  /** Panel header strip surface (crisp neutral white-tint) */
  panelHeaderBg: '#f7f8fa',
  /** Clean administrative grid table header surface */
  tableHeaderBg: '#f3f5f8',
  /** Subtle table row hover surface */
  tableRowHover: '#f5f7fa',
} as const;

/** Preserved tokens for the external mobile Yangjae Festival static replica (scripts/pages-template.html) */
export const VLDS_FIELD_STATIC_TOKENS = {
  canvas: '#f4f4f2',
  card: '#fcfcfb',
  ink: '#27303e',
} as const;

export const VLDS_SURFACE_COLORS = {
  canvas: '#fafafa',
  card: '#ffffff',
  subtle: '#f2f4f7',
  hover: '#eaedf2',
  tableHeader: '#f3f5f8',
  borderSubtle: 'rgba(223, 227, 232, 0.94)',
  borderSolid: '#dfe3e8',
  borderStrong: '#cbd2da',
  backdrop: 'rgba(20, 32, 51, 0.45)',
} as const;

export const VLDS_SLATE_SCALE = {
  50: '#f8f9fa',
  100: '#f2f4f7',
  200: '#dfe3e8',
  300: '#cbd2da',
  400: '#748396',
  500: '#536275',
  600: '#3f4e61',
  700: '#303f52',
  800: '#2a3748',
  900: '#253242',
  950: '#182334',
} as const;

export const VLDS_BRAND_COLORS = {
  primary: '#0d4e9c',
  primaryLight: '#2a68b3',
  primaryDark: '#0a3b78',
  primarySoft: '#e6eff9',
  primaryBorder: '#b3cae6',
} as const;

export const VLDS_SEMANTIC_COLORS = {
  /** J_Budget: e-호조 실집행(본청 확정) */
  budgetActual: '#283b52',
  /** J_Budget: 일반 지출 예정(시뮬레이션) */
  budgetPlanned: '#0d4e9c',
  /** J_Budget: 일상경비(통장·교부·지출) 직교 축 (새올 딥 청록) */
  budgetDaily: '#0a7672',
  budgetDailySoft: '#e6f5f4',
  /** J_Budget: 낙찰차액(집행유보·불용 확정) 직교 축 */
  budgetReserve: '#534982',
  budgetReserveSoft: '#efedf7',
  /** Status & Alert Semantics (Official Administrative Muted Saturation) */
  success: '#1b6950',
  successSoft: '#e8f4ef',
  warning: '#9a5a12',
  warningFill: '#b5792b',
  warningSoft: '#f8f2e6',
  danger: '#b2313f',
  dangerSoft: '#f9eaec',
} as const;

export const VLDS_CHART_PALETTE = {
  /** Donut & categorical slices harmonized with Gangnam Blue + Saeol Teal + Official Slate */
  backlogVital: [
    '#0d4e9c', // Official Gangnam Blue (1st)
    '#0a7672', // Deep Saeol Teal (2nd)
    '#536275', // Official Cool Slate (3rd)
    '#b5792b', // Muted Ochre (4th)
    '#534982', // Muted Indigo Plum (5th)
    '#b2313f', // Official Crimson (6th)
  ],
  /** HCHPS mode donut/categorical slices */
  backlogHchps: [
    '#1b6950', // Official Sage Green (1st)
    '#0d4e9c', // Official Gangnam Blue (2nd)
    '#536275', // Official Cool Slate (3rd)
    '#b5792b', // Muted Ochre (4th)
    '#534982', // Muted Indigo Plum (5th)
    '#b2313f', // Official Crimson (6th)
  ],
  trendActualVital: '#0d4e9c',
  trendActualHchps: '#1b6950',
  trendSimActual: '#283b52',
  trendSimProjected: '#0d4e9c',
  trendTarget: '#8695a8',
  trendLimitNeutral: '#cbd2da',
  trendDeadline: '#b2313f',
  gridStroke: '#e5e8ed',
  axisTick: '#536275',
  emptySlice: '#dfe3e8',
} as const;

export const VLDS_ONTOLOGY_STAGE_HEX = {
  POLICY_DIRECTIVE: '#0d4e9c',
  OUTCOME_REPORT: '#1b6950',
  AUDIT_REVIEW: '#b2313f',
  BUDGET_PLAN: '#534982',
  WEEKLY_WORK: '#9a5a12',
} as const;

export const VLDS_OBJECTIVE_COLOR_POLICY = {
  J_Budget: {
    label: '예산 포렌식 정합성',
    inkCeilingCr: 13.01,
    orthogonalChannels: ['budgetActual', 'budgetPlanned', 'budgetDaily', 'budgetReserve', 'danger'],
  },
  J_FieldSync: {
    label: '행사 플레이북·24/7 엣지',
    sharedCanvasHex: VLDS_FIELD_STATIC_TOKENS.canvas,
    sharedHeaderHex: VLDS_FIELD_STATIC_TOKENS.ink,
  },
  J_DocAuto: {
    label: '법령·아카이브·문서 검토',
    canvasHex: VLDS_SURFACE_COLORS.canvas,
    cardHex: VLDS_SURFACE_COLORS.card,
  },
  J_Ontology: {
    label: '온톨로지·업무메모 환류',
    stagePalette: VLDS_ONTOLOGY_STAGE_HEX,
  },
  J_Security: {
    label: 'PIPA·Zero-Trust·성능',
    singleLightOnly: true,
    zeroBlur: true,
  },
} as const;

export const VLDS_COLOR_CONTEXT = {
  meta: VLDS_COLOR_META,
  govChrome: VLDS_GOV_CHROME,
  fieldStatic: VLDS_FIELD_STATIC_TOKENS,
  surface: VLDS_SURFACE_COLORS,
  slate: VLDS_SLATE_SCALE,
  brand: VLDS_BRAND_COLORS,
  semantic: VLDS_SEMANTIC_COLORS,
  charts: VLDS_CHART_PALETTE,
  ontologyStages: VLDS_ONTOLOGY_STAGE_HEX,
  objectivePolicy: VLDS_OBJECTIVE_COLOR_POLICY,
} as const;

/**
 * Computes WCAG 2.1 relative luminance for a 6-digit hex color (#RRGGBB).
 */
export function getRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error(`Invalid 6-digit hex color: ${hex}`);
  }
  const channels = [0, 2, 4].map((offset) => {
    const srgb = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/**
 * Computes WCAG 2.1 contrast ratio between two 6-digit hex colors (1.0 ~ 21.0).
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}
