/**
 * scripts/rsi_evaluator.js
 *
 * Recursive Self-Improvement (RSI) Deterministic Linguistic, Normative & Style Evaluator (RWSE v2.0)
 * Audits text against:
 * 1. Honorific & Non-plain syntax (L_ling)
 * 2. Normative, emotional & value-judgment markers (L_norm)
 * 3. Apology & cognitive disclaimer markers (L_apol)
 * 4. Middle-dot overuse (L_dot)
 * 5. Meaningless / filler & bureaucratic adverbs (L_adverb)
 * 6. Excessive sentence length (L_len)
 * 7. Multi-sentence packing violating 1-sentence-per-line (L_multi)
 * 8. Administrative redundancies & bureaucratic fluff (L_redundancy)
 * 9. AI cliché framing & excessive quote labeling (L_cliche)
 * 10. Dynamically learned replacements from user post-edit diffs (L_learned)
 * 11. AI tone / bureaucratic jargon normalization for official & chat modes (L_ai_tone)
 * 12. Unclosed style-ignore block guard (L_ignore_unclosed)
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const STYLE_PROFILE_PATH = path.join(ROOT_DIR, 'data', 'WRITING_STYLE_PROFILE.json');
const RWSE_BENCHMARK_PATH = path.resolve(__dirname, 'benchmark_rwse_dataset.json');

const VIOLATION_PATTERNS = {
  // 1. Non-plain honorifics & polite endings
  L_ling: [
    /(?:습니다|ㅂ니다|합니다|해요|세요|시오|하십시오|드립니다|바랍니다|보겠습니다|해보겠습니다|것\s*같(?:습니다|아요)|있겠습니다|하겠습니다|전해드립니다|안내드립니다|부탁드립니다|친절히)/g,
    /(?:^|[^\w가-힣])(?:네|아니오|예)(?:[,.\s]|$)/g,
    /(?:요\s*[.!?\n]|요$)/g,
  ],

  // 2. Normative prescriptions, emotional modifiers & value judgments
  L_norm: [
    /(?:바람직(?:하다|한|함|하며|한지)|해야\s*한다|좋은|나쁜|옳은|그른|훌륭(?:한|하게|함|하|하고|한지)|심각한|부적절한|당연히|마땅히|최선의|최고의|아름다운|속상하|우울하|기쁘게|생각(?:합|하|됩|되))/g,
  ],

  // 3. Apologies, regrets & cognitive disclaimers (speech acts)
  L_apol: [
    /(?:죄송(?:합니다|하오며|함)?|사과(?:드립니다|합니다|의\s*말씀|를\s*표|하오며)|유감(?:입니다|스럽|을\s*표|함)|인공지능으로서|AI로서|한계가\s*있(?:어|으며|어)?|확인하시기\s*바랍니다|주의하시기\s*바랍니다|양해\s*부탁|참고하시기\s*바랍니다)/g,
  ],
};

const CLICHE_PATTERNS = [
  {
    regex: /단순(?:히|한)\s+[^.\n]{1,40}?(?:이|가)?\s*아니라/g,
    suggestion: '"단순히 A가 아니라 B" 구문을 제거하고 핵심 결론을 바로 서술함',
  },
  {
    regex: /(?:을|를)\s*넘어(?:\s|,|$)|에\s*그치지\s*않고/g,
    suggestion: '"A를 넘어 B" 확장형 강조 구문을 제거하고 핵심 내용을 간결하게 서술함',
  },
  {
    regex: /(?:과거|기존)의\s+[^.\n]{1,30}?(?:였다면|이었다면|라면),?\s*(?:지금|현재|새로운)\s*/g,
    suggestion: '작위적인 대조 틀을 제거하고 대상의 특징을 바로 서술함',
  },
];

const DEFAULT_REDUNDANCY_MAP = {
  '기간 동안': '기간에',
  '기간중에': '기간 중',
  '일년동안': '1년간',
  '미리 예측': '예측',
  '새로 신설': '신설',
  '반드시 필요': '필요',
  '자문을 구하다': '자문하다',
  '자문을 구하여': '자문을 받아',
  '여러 가지 종류': '여러 종류',
  '새로 나온 신상품': '신상품',
  '피해를 입다': '해를 입다',
  '에 있어서': '에서',
  '함에 있어서': '할 때',
  '을 통하여': '으로',
  '를 통하여': '로',
  '에 만전을 기함': '을 점검함',
  '하는 바': '',
};

const DEFAULT_AI_TONE_MAP = {
  '폐쇄루프': '연계 체계',
  '결정론적': '기준 기반',
  '원스톱 일원화': '일원화',
  '실증 모델': '사업 모델',
  '운동실습 거점': '운동실습실',
  '실습 거점': '실습실',
  '통합 측정존': '측정 공간',
  '처방·상담존': '처방 및 상담 공간',
  '실습존': '실습실',
  '사후관리존': '사후관리 공간',
  '안정적 확보': '확보',
  '전면 배제': '배제',
  '최우선 추진': '우선 추진',
  '원천 차단': '차단',
  '기대효과 극대화': '효과 제고',
  '유기적 일원화': '일원화',
  '패러다임 전환': '방식 전환',
  '한계 극복': '보완',
};

const DEFAULT_ALLOWED_YO_ENDINGS = ['개요', '필요', '불필요', '소요', '수요', '주요', '중요', '강요'];
const COMPOUND_YO_SAFE_ROOTS = new Set(['개요', '필요', '불필요', '소요', '중요', '강요']);
const COMPOUND_YO_HEADS = [
  '사업', '추진', '운영', '행사', '계획', '시설', '센터', '검토', '예산', '비용', '재원',
  '인력', '시간', '기간', '사전', '행정', '교육', '신규', '민원', '지역', '건강', '이용',
  '조치', '보완', '개선', '확인', '점검', '협의', '지원', '정책', '현황', '업무', '과제',
];

function isAllowedYoNounMatch(lineText, matchIndex, allowedEndings = DEFAULT_ALLOWED_YO_ENDINGS) {
  if (!lineText || matchIndex < 1) return false;
  const prefix = lineText.slice(0, matchIndex + 1);
  const endings = Array.isArray(allowedEndings) && allowedEndings.length > 0
    ? allowedEndings
    : DEFAULT_ALLOWED_YO_ENDINGS;
  return endings.some((word) => {
    if (!word || typeof word !== 'string' || !word.endsWith('요') || !prefix.endsWith(word)) {
      return false;
    }
    const beforeIdx = prefix.length - word.length - 1;
    if (beforeIdx < 0) return true;
    if (!/[가-힣]/.test(prefix[beforeIdx])) return true;
    if (COMPOUND_YO_SAFE_ROOTS.has(word)) return true;
    const head = prefix.slice(0, prefix.length - word.length);
    return COMPOUND_YO_HEADS.some((h) => head.endsWith(h));
  });
}

/**
 * Guards Rule M plain-register endings (-함/-됨/-임) from global L_learned conflict
 * caused by table-cell nominal compressions (e.g., "적용함" -> "적용", "을 확인함" -> "확인").
 */
function isClauseEndingCompressionConflict(fromText, toText) {
  const from = String(fromText || '').trim().replace(/[.。]+$/, '');
  const to = String(toText || '').trim().replace(/[.。]+$/, '');
  if (!from || !/(?:함|됨|임)$/.test(from)) return false;
  if (/(?:함|됨|임)$/.test(to)) return false;

  const stripEnding = (s) => s.replace(/(?:함|됨|임)$/, '').trim();
  const normalizeNounPhrase = (s) =>
    stripEnding(s)
      .replace(/^(?:을|를|이|가)\s+/, '')
      .replace(/([가-힣]+)(?:을|를|이|가)(?=\s|$)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

  const fromNorm = normalizeNounPhrase(from);
  const toNorm = to
    .replace(/([가-힣]+)(?:을|를|이|가)(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (!fromNorm) return false;
  if (toNorm === '' || fromNorm === toNorm) return true;

  const fromLastStem = stripEnding(from.split(/\s+/).pop() || '');
  if (fromLastStem.length >= 2 && toNorm === fromLastStem) return true;

  return false;
}

const DEFAULT_STYLE_PROFILE = {
  version: '2.1.0',
  modes: {
    official: {
      maxSentenceLength: 55,
      maxMiddleDotsPerSentence: 0,
      maxMiddleDotsPerLine: 0,
      maxAdverbsPerLine: 0,
      maxSingleQuotePairsPerLine: 1,
      maxSentencesPerLine: 1,
      applyAiToneMap: true,
    },
    chat: {
      maxSentenceLength: 60,
      maxMiddleDotsPerSentence: 0,
      maxMiddleDotsPerLine: 0,
      maxAdverbsPerLine: 0,
      maxSingleQuotePairsPerLine: 1,
      maxSentencesPerLine: 1,
      applyAiToneMap: true,
    },
    tech: {
      maxSentenceLength: 75,
      maxMiddleDotsPerSentence: 1,
      maxMiddleDotsPerLine: 1,
      maxAdverbsPerLine: 0,
      maxSingleQuotePairsPerLine: 2,
      maxSentencesPerLine: 2,
      applyAiToneMap: false,
    },
  },
  allowedMiddleDotPairs: [
    '시·도', '구·동', '군·구', '시·군', '시·군·구', '국·시비', '시·구비', '국·도비',
    '1·2차', '2·3차', '1·2·3차', '상·하반기', '남·여', '초·중·고',
    '민·관', '산·학·연', '온·오프라인', '유·무선', '내·외부', '전·후', '사전·사후',
    '좌·우', '상·하', '상·하지', '신·구', '대·중·소',
  ],
  allowedYoEndings: [...DEFAULT_ALLOWED_YO_ENDINGS],
  forbiddenAdverbs: [
    '정확히', '실제로', '사실상', '근본적으로', '무비판적으로',
    '곧바로', '직접', '정작', '매우', '훨씬', '결국',
    '적극적으로', '효율적으로', '효과적으로', '체계적으로', '종합적으로',
    '안정적으로', '성공적으로', '전반적으로', '실질적으로', '본격적으로',
    '선제적으로', '집중적으로', '다각적으로', '탄력적으로',
    '원활하게', '원활히', '신속하게', '신속히', '지속적으로', '획기적으로',
    '긴밀하게', '긴밀히', '면밀하게', '면밀히', '원만하게', '유연하게',
    '대폭', '상당히', '다소', '더욱', '더욱더', '너무', '엄청', '정말', '진짜', '굉장히',
  ],
  redundancyMap: { ...DEFAULT_REDUNDANCY_MAP },
  aiToneMap: { ...DEFAULT_AI_TONE_MAP },
  learnedAdverbs: [],
  learnedReplacements: [],
  learnedExamples: [],
  dismissedCandidates: [],
  pendingGlobalSync: [],
  rejectedMutations: [],
  promotionThreshold: 3,
  promotionCandidates: [],
  lengthCalibrationQueue: [],
  topViolations: [],
  falsePositiveAlerts: [],
  rsi: {
    generation: 0,
    totalAutoApplied: 0,
    totalRollbacks: 0,
    consecutiveRollbacks: 0,
    lastEvolutionAt: null,
  },
};

// Approved sentence endings for Korean plain register (when punctuation is present)
const APPROVED_ENDINGS = /(?:다|한다|이다|임|함|됨|음|것|외|등|[0-9%건명원점])$/;

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadStyleProfile(profilePath = STYLE_PROFILE_PATH) {
  try {
    if (profilePath && fs.existsSync(profilePath)) {
      const raw = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
      return {
        ...DEFAULT_STYLE_PROFILE,
        ...raw,
        modes: {
          official: { ...DEFAULT_STYLE_PROFILE.modes.official, ...(raw.modes?.official || {}) },
          chat: { ...DEFAULT_STYLE_PROFILE.modes.chat, ...(raw.modes?.chat || {}) },
          tech: { ...DEFAULT_STYLE_PROFILE.modes.tech, ...(raw.modes?.tech || {}) },
        },
        allowedMiddleDotPairs: Array.isArray(raw.allowedMiddleDotPairs)
          ? raw.allowedMiddleDotPairs
          : DEFAULT_STYLE_PROFILE.allowedMiddleDotPairs,
        allowedYoEndings: Array.isArray(raw.allowedYoEndings)
          ? [...new Set([...DEFAULT_ALLOWED_YO_ENDINGS, ...raw.allowedYoEndings])]
          : [...DEFAULT_ALLOWED_YO_ENDINGS],
        forbiddenAdverbs: Array.isArray(raw.forbiddenAdverbs)
          ? raw.forbiddenAdverbs
          : DEFAULT_STYLE_PROFILE.forbiddenAdverbs,
        redundancyMap:
          raw.redundancyMap && typeof raw.redundancyMap === 'object'
            ? { ...DEFAULT_REDUNDANCY_MAP, ...raw.redundancyMap }
            : { ...DEFAULT_REDUNDANCY_MAP },
        aiToneMap:
          raw.aiToneMap && typeof raw.aiToneMap === 'object'
            ? { ...DEFAULT_AI_TONE_MAP, ...raw.aiToneMap }
            : { ...DEFAULT_AI_TONE_MAP },
        learnedAdverbs: Array.isArray(raw.learnedAdverbs) ? raw.learnedAdverbs : [],
        learnedReplacements: Array.isArray(raw.learnedReplacements) ? raw.learnedReplacements : [],
        learnedExamples: Array.isArray(raw.learnedExamples) ? raw.learnedExamples : [],
        dismissedCandidates: Array.isArray(raw.dismissedCandidates) ? raw.dismissedCandidates : [],
        pendingGlobalSync: Array.isArray(raw.pendingGlobalSync) ? raw.pendingGlobalSync : [],
        rejectedMutations: Array.isArray(raw.rejectedMutations) ? raw.rejectedMutations : [],
        lengthCalibrationQueue: Array.isArray(raw.lengthCalibrationQueue) ? raw.lengthCalibrationQueue : [],
        falsePositiveAlerts: Array.isArray(raw.falsePositiveAlerts) ? raw.falsePositiveAlerts : [],
        rsi: {
          ...DEFAULT_STYLE_PROFILE.rsi,
          ...(raw.rsi && typeof raw.rsi === 'object' ? raw.rsi : {}),
        },
      };
    }
  } catch (_err) {
    // Fallback to default profile if disk file is malformed
  }
  return JSON.parse(JSON.stringify(DEFAULT_STYLE_PROFILE));
}

function inferDocMode(filePath = '') {
  if (!filePath) return 'official';
  const norm = String(filePath).replace(/\\/g, '/').toLowerCase();
  if (norm.endsWith('.hwpx') || norm.endsWith('.xlsx')) return 'official';
  if (norm.includes('/scratch/') || norm.startsWith('scratch/')) return 'official';
  if (
    norm.endsWith('/agents.md') ||
    norm === 'agents.md' ||
    norm.endsWith('/skill.md') ||
    norm.endsWith('/readme.md') ||
    norm.endsWith('/schedule.md') ||
    norm.includes('/.agents/') ||
    norm.startsWith('.agents/') ||
    norm.includes('engineering report') ||
    norm.includes('engineering milestones') ||
    norm.endsWith('hwp_generation_guidelines.md') ||
    norm.endsWith('vlds_design_system.md') ||
    norm.endsWith('personal_info_protection_guide.md') ||
    norm.endsWith('implementation_plan.md') ||
    norm.endsWith('walkthrough.md') ||
    norm.endsWith('task.md')
  ) {
    return 'tech';
  }
  return 'official';
}

function stripNonProseMarkup(line) {
  let s = String(line || '');
  s = s.replace(/<!--[\s\S]*?-->/g, ' ');
  s = s.replace(/`[^`]*`/g, ' ');
  s = s.replace(/\$\$[^$]+\$\$/g, ' ');
  s = s.replace(/(?<!\\)\$[^$\n]+(?<!\\)\$/g, ' ');
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  s = s.replace(/https?:\/\/\S+/g, ' ');
  s = s.replace(/[A-Za-z]:\\[^\s),;]+/g, ' ');
  s = s.replace(/(?:src|scripts|data|docs|functions|public|scratch|\.agents|__tests__)\/[A-Za-z0-9_.\-\/]+/g, ' ');
  s = s.replace(/\*\*|__|~~/g, '');
  s = s.replace(/^\s*#{1,6}\s*/, '');
  s = s.replace(/^\s*>\s*/, '');
  s = s.replace(/^\s*[-*+]\s+(?:\[[ xX]\]\s+)?/, '');
  s = s.replace(/^\s*(?:[▣■▢❍○•※]|󰏚)\s+/, '');
  s = s.replace(/^\s*(?:\d+[.)]|[가-하][.)]|[①-⑮]|[⑴-⑸]|Phase\s+\d+\.?)\s+/, '');
  s = s.replace(/\s{2,}끝\.?\s*$/, '');
  return s.replace(/\s+/g, ' ').trim();
}

function splitIntoSentences(cleanLine) {
  if (!cleanLine) return [];
  const placeholders = [];
  let protectedStr = cleanLine
    .replace(/(?:'|’)?\d{2,4}\.\s*\d{1,2}\.\s*\d{1,2}\./g, (m) => {
      placeholders.push(m);
      return `__PH${placeholders.length - 1}__`;
    })
    .replace(/(?:'|’)?\d{2,4}\.\s*\d{1,2}\./g, (m) => {
      placeholders.push(m);
      return `__PH${placeholders.length - 1}__`;
    })
    .replace(/\d{1,2}\.\s*\d{1,2}\./g, (m) => {
      placeholders.push(m);
      return `__PH${placeholders.length - 1}__`;
    })
    .replace(/(?:e\.g\.|i\.e\.|vs\.|No\.|etc\.)/gi, (m) => {
      placeholders.push(m);
      return `__PH${placeholders.length - 1}__`;
    })
    .replace(/\d+\.\d+/g, (m) => {
      placeholders.push(m);
      return `__PH${placeholders.length - 1}__`;
    });

  const rawParts = protectedStr.split(/(?<=[가-힣a-zA-Z0-9)"'\]｣』%])[.!?](?=\s+|$)/);
  return rawParts
    .map((part) => part.replace(/__PH(\d+)__/g, (_, idx) => placeholders[Number(idx)] || '').trim())
    .filter((s) => s.length > 0);
}

function removeAllowedMiddleDotPairs(text, allowedPairs) {
  let out = String(text || '').replace(/[ㆍ・]/g, '·');
  const sorted = [...(allowedPairs || [])].sort((a, b) => b.length - a.length);
  for (const pair of sorted) {
    if (!pair) continue;
    const normalizedPair = pair.replace(/[ㆍ・]/g, '·');
    out = out.split(normalizedPair).join(normalizedPair.replace(/·/g, ' '));
  }
  return out;
}

/**
 * Deterministic safe candidate rewrite generator for a single line.
 * Protects inline code spans, math, URLs, and whitelisted middle-dot pairs while
 * fixing redundancies, stripping filler adverbs, and expanding non-whitelisted middle dots.
 */
function suggestLineRewrite(rawLine, profile = DEFAULT_STYLE_PROFILE, mode = 'official') {
  if (!rawLine || !String(rawLine).trim()) return rawLine;
  const protectedTokens = [];
  const protect = (str, regex) =>
    str.replace(regex, (m) => {
      protectedTokens.push(m);
      return `__RWPH${protectedTokens.length - 1}__`;
    });

  let work = String(rawLine);
  work = protect(work, /`[^`]*`/g);
  work = protect(work, /\$\$[^$]+\$\$/g);
  work = protect(work, /(?<!\\)\$[^$\n]+(?<!\\)\$/g);
  work = protect(work, /\[[^\]]+\]\([^)]+\)/g);
  work = protect(work, /https?:\/\/\S+/g);

  // Protect whitelisted middle-dot pairs (longest first)
  const sortedPairs = [...(profile.allowedMiddleDotPairs || [])].sort((a, b) => b.length - a.length);
  for (const pair of sortedPairs) {
    if (!pair) continue;
    work = protect(work, new RegExp(escapeRegExp(pair), 'g'));
  }

  // 1. Apply active learned replacements
  const activeReps = (profile.learnedReplacements || []).filter(
    (r) => r && r.from && (r.active === true || (r.count || 0) >= (profile.promotionThreshold || 3))
  );
  for (const rep of activeReps) {
    if (work.includes(rep.from)) {
      work = work.split(rep.from).join(rep.to || '');
    }
  }

  // 2. Apply administrative redundancy fixes
  const redMap = profile.redundancyMap || DEFAULT_REDUNDANCY_MAP;
  for (const [bad, good] of Object.entries(redMap)) {
    if (bad && work.includes(bad)) {
      work = work.split(bad).join(good);
    }
  }

  // 2-B. Apply AI tone / jargon normalization for official & chat modes
  const modeCfg = profile.modes?.[mode] || DEFAULT_STYLE_PROFILE.modes[mode] || DEFAULT_STYLE_PROFILE.modes.official;
  if (modeCfg.applyAiToneMap) {
    const toneMap = profile.aiToneMap || DEFAULT_AI_TONE_MAP;
    for (const [bad, good] of Object.entries(toneMap)) {
      if (bad && work.includes(bad)) {
        work = work.split(bad).join(good);
      }
    }
  }

  // 3. Remove forbidden & learned adverbs safely
  const allAdverbs = [...new Set([...(profile.forbiddenAdverbs || []), ...(profile.learnedAdverbs || [])])].filter(Boolean);
  if (allAdverbs.length > 0) {
    const advRe = new RegExp(`(^|[\\s(\\[\\"'｢『,])(?:${allAdverbs.map(escapeRegExp).join('|')})(?=$|[\\s.,;:!?)\\]\\"'｣』])`, 'g');
    work = work.replace(advRe, '$1');
  }

  // 4. Expand remaining middle dots in official/chat mode or chained middle dots in tech mode
  work = work.replace(/[ㆍ・]/g, '·');
  if (mode === 'official' || mode === 'chat') {
    work = work.replace(/([^\s·]+)·([^\s·]+(?:·[^\s·]+)*)/g, (m) => m.split('·').join(', '));
  } else {
    work = work.replace(/[^\s·]+·[^\s·]+·[^\s·]+(?:·[^\s·]+)*/g, (m) => m.split('·').join(', '));
  }

  // Collapse stray extra spaces (preserving leading indentation and trailing "  끝.")
  const leadMatch = work.match(/^(\s*)/);
  const leading = leadMatch ? leadMatch[1] : '';
  const hasKeut = /\s{2}끝\.\s*$/.test(work);
  let body = work.slice(leading.length).replace(/\s{2}끝\.\s*$/, '');
  body = body.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,;!?])/g, '$1').trim();
  work = leading + body + (hasKeut ? '  끝.' : '');

  // Restore protected tokens
  work = work.replace(/__RWPH(\d+)__/g, (_, idx) => protectedTokens[Number(idx)] || '');
  return work;
}

function evaluateText(text, options = {}) {
  const violations = [];
  const lines = String(text || '').split('\n');
  const allowedYoEndings =
    options.allowedYoEndings || options.profile?.allowedYoEndings || DEFAULT_ALLOWED_YO_ENDINGS;

  lines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('```') || trimmed.startsWith('|') || trimmed.startsWith('---')) {
      return;
    }

    VIOLATION_PATTERNS.L_ling.forEach((pattern, pIdx) => {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(trimmed)) !== null) {
        if (pIdx === 2 && isAllowedYoNounMatch(trimmed, match.index, allowedYoEndings)) {
          continue;
        }
        violations.push({
          code: 'L_ling',
          type: 'L_ling (Non-plain/Honorific)',
          line: lineIdx + 1,
          matched: match[0],
          context: trimmed.substring(Math.max(0, match.index - 10), Math.min(trimmed.length, match.index + match[0].length + 10)),
        });
      }
    });

    VIOLATION_PATTERNS.L_norm.forEach((pattern) => {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(trimmed)) !== null) {
        violations.push({
          code: 'L_norm',
          type: 'L_norm (Normative/Value Judgment)',
          line: lineIdx + 1,
          matched: match[0],
          context: trimmed.substring(Math.max(0, match.index - 10), Math.min(trimmed.length, match.index + match[0].length + 10)),
        });
      }
    });

    VIOLATION_PATTERNS.L_apol.forEach((pattern) => {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(trimmed)) !== null) {
        violations.push({
          code: 'L_apol',
          type: 'L_apol (Apology/Disclaimer)',
          line: lineIdx + 1,
          matched: match[0],
          context: trimmed.substring(Math.max(0, match.index - 10), Math.min(trimmed.length, match.index + match[0].length + 10)),
        });
      }
    });
  });

  return {
    valid: violations.length === 0,
    violationCount: violations.length,
    violations,
  };
}

function evaluateStyle(text, options = {}) {
  const profile = options.profile || loadStyleProfile(options.profilePath);
  const mode = options.mode || inferDocMode(options.filePath);
  const modeCfg = profile.modes[mode] || profile.modes.official;
  const targetLineSet = options.targetLines ? new Set(options.targetLines) : null;
  const includeRsi = options.includeRsi !== false;

  const allAdverbs = [...new Set([...(profile.forbiddenAdverbs || []), ...(profile.learnedAdverbs || [])])].filter(Boolean);
  const adverbRegex = allAdverbs.length
    ? new RegExp(`(?:^|[\\s(\\[\\"'｢『,])(${allAdverbs.map(escapeRegExp).join('|')})(?=$|[\\s.,;:!?)\\]\\"'｣』])`, 'g')
    : null;

  const redundancyEntries = Object.entries(profile.redundancyMap || DEFAULT_REDUNDANCY_MAP).filter(
    ([bad]) => Boolean(bad)
  );
  const aiToneEntries = modeCfg.applyAiToneMap
    ? Object.entries(profile.aiToneMap || DEFAULT_AI_TONE_MAP).filter(([bad]) => Boolean(bad))
    : [];

  const activeReplacements = (profile.learnedReplacements || []).filter(
    (r) => r && r.from && (r.active === true || (r.count || 0) >= (profile.promotionThreshold || 3))
  );

  const lines = String(text || '').split(/\r?\n/);
  const violations = [];

  let inCodeBlock = false;
  let inFrontmatter = false;
  let inIgnoreBlock = false;
  let ignoreBlockStartLine = -1;
  let skipNextLine = false;

  let proseSentences = 0;
  let totalSentenceLength = 0;
  let longestSentence = 0;
  let middleDotCount = 0;
  let adverbCount = 0;
  let redundancyCount = 0;
  let aiToneCount = 0;
  let multiSentenceCount = 0;
  let clicheCount = 0;
  let rsiCount = 0;
  let ignoredLines = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    if (i === 0 && trimmed === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === '---') {
        inFrontmatter = false;
        continue;
      }
      if (/^(?:name|description)\s*:/.test(trimmed)) {
        continue;
      }
    }

    if (trimmed.includes('style-ignore-start')) {
      inIgnoreBlock = true;
      ignoreBlockStartLine = lineNum;
      ignoredLines++;
      continue;
    }
    if (trimmed.includes('style-ignore-end')) {
      inIgnoreBlock = false;
      ignoreBlockStartLine = -1;
      ignoredLines++;
      continue;
    }
    if (trimmed.includes('style-ignore-next-line')) {
      skipNextLine = true;
      ignoredLines++;
      continue;
    }
    if (skipNextLine) {
      skipNextLine = false;
      ignoredLines++;
      continue;
    }
    if (inIgnoreBlock || trimmed.includes('style-ignore')) {
      ignoredLines++;
      continue;
    }

    if (!trimmed || /^[-*_]{3,}$/.test(trimmed) || trimmed.startsWith('<!--') || /^\$\$/.test(trimmed)) {
      continue;
    }

    if (targetLineSet && !targetLineSet.has(lineNum)) {
      continue;
    }

    const isTableLine = trimmed.startsWith('|') && trimmed.endsWith('|');
    if (isTableLine && /^\|[\s:|-]+\|$/.test(trimmed)) {
      continue;
    }

    const isHeading = trimmed.startsWith('#');
    const segments = isTableLine
      ? trimmed
          .slice(1, -1)
          .split('|')
          .map((cell) => stripNonProseMarkup(cell))
          .filter(Boolean)
      : [stripNonProseMarkup(rawLine)].filter(Boolean);

    if (segments.length === 0) continue;

    const lineStartViolationIdx = violations.length;

    for (const seg of segments) {
      // 1. Check middle dots (L_dot)
      const dotFilteredSeg = removeAllowedMiddleDotPairs(seg, profile.allowedMiddleDotPairs);
      const chainedMatches = dotFilteredSeg.match(/[^\s·]+·[^\s·]+·[^\s·]+/g) || [];
      if (chainedMatches.length > 0) {
        for (const ch of chainedMatches) {
          middleDotCount += (ch.match(/·/g) || []).length;
          violations.push({
            code: 'L_dot',
            type: 'L_dot (Chained Middle-Dot Overuse)',
            line: lineNum,
            matched: ch,
            context: seg.slice(0, 80),
            suggestion: '연속 가운데점 대신 쉼표나 조사(및, 과, 와)로 풀어 작성함',
          });
        }
      } else {
        const dotMatches = dotFilteredSeg.match(/·/g) || [];
        middleDotCount += dotMatches.length;
        const limit = isTableLine ? modeCfg.maxMiddleDotsPerSentence : modeCfg.maxMiddleDotsPerLine;
        if (dotMatches.length > limit) {
          violations.push({
            code: 'L_dot',
            type: 'L_dot (Middle-Dot Overuse)',
            line: lineNum,
            matched: `· (${dotMatches.length}회)`,
            context: seg.slice(0, 80),
            suggestion: `가운데점을 ${limit}회 이하로 줄이고 쉼표나 조사로 치환함`,
          });
        }
      }

      // 2. Check filler / bureaucratic adverbs (L_adverb)
      if (adverbRegex) {
        adverbRegex.lastIndex = 0;
        let advMatch;
        while ((advMatch = adverbRegex.exec(seg)) !== null) {
          adverbCount++;
          violations.push({
            code: 'L_adverb',
            type: 'L_adverb (Meaningless/Filler Adverb)',
            line: lineNum,
            matched: advMatch[1],
            context: seg.substring(Math.max(0, advMatch.index - 12), Math.min(seg.length, advMatch.index + advMatch[0].length + 14)),
            suggestion: `불필요한 부사 "${advMatch[1]}"를 삭제하고 명사와 동사로 간결하게 서술함`,
          });
        }
      }

      // 3. Check administrative redundancies & bureaucratic fluff (L_redundancy)
      for (const [badPhrase, goodPhrase] of redundancyEntries) {
        if (seg.includes(badPhrase)) {
          redundancyCount++;
          violations.push({
            code: 'L_redundancy',
            type: 'L_redundancy (Administrative Redundancy/Fluff)',
            line: lineNum,
            matched: badPhrase,
            context: seg.slice(0, 80),
            suggestion: goodPhrase
              ? `중첩·군더더기 표현 "${badPhrase}"을 "${goodPhrase}"로 간결하게 치환함`
              : `군더더기 표현 "${badPhrase}"을 삭제함`,
          });
        }
      }

      // 3-B. Check AI tone / over-engineered jargon in official & chat modes (L_ai_tone)
      for (const [badTone, naturalTone] of aiToneEntries) {
        if (seg.includes(badTone)) {
          aiToneCount++;
          violations.push({
            code: 'L_ai_tone',
            type: 'L_ai_tone (AI Over-Engineered Jargon)',
            line: lineNum,
            matched: badTone,
            context: seg.slice(0, 80),
            suggestion: naturalTone
              ? `기계적 표현 "${badTone}"을 실무 표현 "${naturalTone}"으로 자연스럽게 치환함`
              : `기계적 수식어 "${badTone}"을 삭제함`,
          });
        }
      }

      // 4. Check AI clichés & single-quote overuse (L_cliche)
      for (const cp of CLICHE_PATTERNS) {
        cp.regex.lastIndex = 0;
        let cMatch;
        while ((cMatch = cp.regex.exec(seg)) !== null) {
          clicheCount++;
          violations.push({
            code: 'L_cliche',
            type: 'L_cliche (AI Rhetorical Pattern)',
            line: lineNum,
            matched: cMatch[0],
            context: seg.slice(0, 80),
            suggestion: cp.suggestion,
          });
        }
      }

      const quotePairs = seg.match(/'[가-힣][^'\n]{2,30}'/g) || [];
      if (quotePairs.length > modeCfg.maxSingleQuotePairsPerLine) {
        clicheCount++;
        violations.push({
          code: 'L_cliche',
          type: 'L_cliche (Excessive Single-Quote Labeling)',
          line: lineNum,
          matched: quotePairs.join(', '),
          context: seg.slice(0, 80),
          suggestion: '임의 개념어의 작은따옴표 감싸기를 줄이고 평서 명사로 표기함',
        });
      }

      // 5. Check dynamically learned replacements (L_learned)
      for (const rep of activeReplacements) {
        if (seg.includes(rep.from)) {
          violations.push({
            code: 'L_learned',
            type: 'L_learned (User Diff Learned Pattern)',
            line: lineNum,
            matched: rep.from,
            context: seg.slice(0, 80),
            suggestion: rep.to
              ? `학습된 사용자 문체 기준에 따라 "${rep.from}"을 "${rep.to}"로 교정함`
              : `학습된 사용자 문체 기준에 따라 "${rep.from}" 표현을 제거함`,
          });
        }
      }

      // 6. Check sentence length (L_len) & 1-sentence-per-line (L_multi)
      if (!inFrontmatter) {
        const sentences = splitIntoSentences(seg);
        const koreanSentences = sentences.filter((s) => /[가-힣]/.test(s));

        const maxSentencesPerLine = modeCfg.maxSentencesPerLine ?? (mode === 'official' ? 1 : 2);
        if (!isHeading && !isTableLine && koreanSentences.length > maxSentencesPerLine) {
          multiSentenceCount++;
          violations.push({
            code: 'L_multi',
            type: 'L_multi (Multi-Sentence Packed on One Line)',
            line: lineNum,
            matched: `${koreanSentences.length}문장 (상한 ${maxSentencesPerLine}문장)`,
            context: seg.slice(0, 80),
            suggestion: '1문장 1줄 원칙에 따라 마침표 기준으로 줄을 분리함',
          });
        }

        for (const sent of koreanSentences) {
          const charLen = sent.length;
          proseSentences++;
          totalSentenceLength += charLen;
          if (charLen > longestSentence) longestSentence = charLen;

          if (!isHeading && charLen > modeCfg.maxSentenceLength) {
            violations.push({
              code: 'L_len',
              type: 'L_len (Sentence Too Long)',
              line: lineNum,
              matched: `${charLen}자 (상한 ${modeCfg.maxSentenceLength}자)`,
              context: sent.slice(0, 85),
              suggestion: `문장을 ${modeCfg.maxSentenceLength}자 이하로 줄이거나 두 줄로 분리함`,
            });
          }
        }
      }

      // 7. Legacy RSI checks (L_ling, L_norm, L_apol)
      if (includeRsi && !isHeading && !inFrontmatter && !isTableLine) {
        for (const [code, patterns] of Object.entries(VIOLATION_PATTERNS)) {
          for (let pIdx = 0; pIdx < patterns.length; pIdx++) {
            const pattern = patterns[pIdx];
            pattern.lastIndex = 0;
            let m;
            while ((m = pattern.exec(seg)) !== null) {
              if (code === 'L_ling' && pIdx === 2 && isAllowedYoNounMatch(seg, m.index, profile.allowedYoEndings)) {
                continue;
              }
              rsiCount++;
              violations.push({
                code,
                type:
                  code === 'L_ling'
                    ? 'L_ling (Non-plain/Honorific)'
                    : code === 'L_norm'
                    ? 'L_norm (Normative/Value Judgment)'
                    : 'L_apol (Apology/Disclaimer)',
                line: lineNum,
                matched: m[0],
                context: seg.substring(Math.max(0, m.index - 10), Math.min(seg.length, m.index + m[0].length + 10)),
                suggestion: '개조식 평어체(-함, -됨, -임) 및 탈감정 사실 서술로 교정함',
              });
            }
          }
        }
      }
    }

    // Attach concrete candidate rewrite hint when mechanical improvement is possible
    if (violations.length > lineStartViolationIdx && !isTableLine) {
      const candidate = suggestLineRewrite(rawLine, profile, mode);
      if (candidate && candidate.trim() !== rawLine.trim()) {
        violations[lineStartViolationIdx].candidateRewrite = candidate.trim().slice(0, 110);
      }
    }
  }

  // 8. Guard against unclosed style-ignore-start block
  if (inIgnoreBlock) {
    violations.push({
      code: 'L_ignore_unclosed',
      type: 'L_ignore_unclosed (Unclosed Ignore Block)',
      line: ignoreBlockStartLine > 0 ? ignoreBlockStartLine : lines.length,
      matched: '<!-- style-ignore-start -->',
      context: '미종결 예외 구간 감지',
      suggestion: '예외 구간 말미에 <!-- style-ignore-end --> 태그를 닫음',
    });
  }

  const avgSentenceLength = proseSentences > 0 ? Number((totalSentenceLength / proseSentences).toFixed(1)) : 0;
  const penalty = violations.reduce((sum, v) => {
    if (
      v.code === 'L_dot' ||
      v.code === 'L_adverb' ||
      v.code === 'L_len' ||
      v.code === 'L_multi' ||
      v.code === 'L_redundancy' ||
      v.code === 'L_ai_tone'
    ) {
      return sum + 8;
    }
    return sum + 10;
  }, 0);
  const score = Math.max(0, 100 - penalty);

  return {
    valid: violations.length === 0,
    mode,
    thresholds: modeCfg,
    violationCount: violations.length,
    violations,
    metrics: {
      totalLines: lines.length,
      proseSentences,
      avgSentenceLength,
      maxSentenceLength: longestSentence,
      middleDotCount,
      adverbCount,
      redundancyCount,
      aiToneCount,
      multiSentenceCount,
      clicheCount,
      rsiCount,
      ignoredLines,
      score,
    },
  };
}

function runLegacyRsiBenchmarkSuite(options = {}) {
  const benchmarkPath = options.benchmarkPath || path.resolve(__dirname, 'benchmark_rsi_dataset.json');
  const silent = Boolean(options.silent);
  const profile = options.profile || loadStyleProfile(options.profilePath);

  if (!fs.existsSync(benchmarkPath)) {
    throw new Error(`Legacy RSI benchmark file not found: ${benchmarkPath}`);
  }

  const dataset = JSON.parse(fs.readFileSync(benchmarkPath, 'utf8'));
  if (!silent) {
    console.log(`\n======================================================`);
    console.log(`[RSI EVALUATOR] Running Benchmark Suite (${dataset.length} Cases)`);
    console.log(`======================================================\n`);
  }

  let idealPassed = 0;
  let idealFailed = 0;
  let negativeDetected = 0;
  const failures = [];

  dataset.forEach((item) => {
    const idealResult = evaluateText(item.ideal_output, { profile });
    if (idealResult.valid) {
      idealPassed++;
    } else {
      idealFailed++;
      failures.push({
        id: item.id,
        category: item.category,
        reason: `Ideal output failed: ${idealResult.violations.map((v) => `${v.code}:${v.matched}`).join(', ')}`,
      });
      if (!silent) {
        console.error(`[FAIL - Ideal Output] ${item.id} (${item.category}):`);
        idealResult.violations.forEach((v) => console.error(`   - ${v.type}: "${v.matched}" in context: "${v.context}"`));
      }
    }

    const negativeResult = evaluateText(item.violation_output, { profile });
    if (!negativeResult.valid) {
      negativeDetected++;
    } else {
      failures.push({
        id: item.id,
        category: item.category,
        reason: `Negative case missed: "${item.violation_output}"`,
      });
      if (!silent) {
        console.warn(`[WARN - Negative Detection Missed] ${item.id} (${item.category}) failed to catch violation in: "${item.violation_output}"`);
      }
    }
  });

  const passed = idealFailed === 0 && negativeDetected === dataset.length;
  if (!silent) {
    console.log(`Benchmark Results:`);
    console.log(`- Ideal Case Pass Rate: ${idealPassed}/${dataset.length} (${((idealPassed / dataset.length) * 100).toFixed(1)}%)`);
    console.log(`- Negative Case Catch Rate: ${negativeDetected}/${dataset.length} (${((negativeDetected / dataset.length) * 100).toFixed(1)}%)\n`);
    console.log(passed ? `[PASS] Benchmark Suite 100% Verified.\n` : `[FAILED] Benchmark suite did not meet 100% strict compliance.\n`);
  }

  return {
    passed,
    total: dataset.length,
    idealPassed,
    negativeDetected,
    failures,
  };
}

function runBenchmarkSuite() {
  const res = runLegacyRsiBenchmarkSuite({ silent: false });
  if (!res.passed) {
    process.exit(1);
  }
}

function runRwseBenchmarkSuite(options = {}) {
  const benchmarkPath = options.benchmarkPath || RWSE_BENCHMARK_PATH;
  const silent = Boolean(options.silent);
  const profile = options.profile || loadStyleProfile(options.profilePath);

  if (!fs.existsSync(benchmarkPath)) {
    throw new Error(`RWSE benchmark file not found: ${benchmarkPath}`);
  }

  const dataset = JSON.parse(fs.readFileSync(benchmarkPath, 'utf8'));
  let passed = 0;
  const failures = [];

  for (const item of dataset) {
    const res = evaluateStyle(item.text, { mode: item.mode, profile });
    if (item.expectValid) {
      if (res.valid) {
        passed++;
      } else {
        failures.push({
          id: item.id,
          category: item.category,
          reason: `Expected valid, got ${res.violationCount} violations: ${res.violations.map((v) => `${v.code}:${v.matched}`).join(', ')}`,
        });
      }
    } else {
      const foundCodes = new Set(res.violations.map((v) => v.code));
      const expected = item.expectedCodes || [];
      const allExpectedFound = !res.valid && expected.every((c) => foundCodes.has(c));
      if (allExpectedFound) {
        passed++;
      } else {
        failures.push({
          id: item.id,
          category: item.category,
          reason: `Expected codes [${expected.join(', ')}], got [${[...foundCodes].join(', ')}]`,
        });
      }
    }
  }

  const ok = failures.length === 0;
  if (!silent) {
    console.log(`======================================================`);
    console.log(`[RWSE BENCHMARK] Running Golden Adversarial Suite (${dataset.length} Cases)`);
    console.log(`======================================================`);
    console.log(`- Pass Rate: ${passed}/${dataset.length} (${((passed / dataset.length) * 100).toFixed(1)}%)`);
    for (const f of failures) {
      console.error(`  [FAIL] ${f.id} (${f.category}): ${f.reason}`);
    }
    console.log(ok ? `[PASS] RWSE Golden Benchmark 100% Verified.\n` : `[FAILED] RWSE Golden Benchmark Failed.\n`);
  }

  return { passed: ok, total: dataset.length, passCount: passed, failures };
}

function parseCliArgs(argv) {
  const args = { style: false, json: false, benchmarkRwse: false, mode: null, file: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--style') args.style = true;
    else if (a === '--json') args.json = true;
    else if (a === '--benchmark-rwse') args.benchmarkRwse = true;
    else if (a === '--mode' && argv[i + 1]) {
      args.mode = argv[++i];
    } else if (!a.startsWith('-')) {
      args.file = a;
    }
  }
  return args;
}

if (require.main === module) {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.benchmarkRwse) {
    const res = runRwseBenchmarkSuite();
    process.exit(res.passed ? 0 : 1);
  }

  if (cli.style) {
    if (!cli.file) {
      console.error('[ERROR] --style requires a target file path.');
      process.exit(1);
    }
    const fullPath = path.resolve(process.cwd(), cli.file);
    if (!fs.existsSync(fullPath)) {
      console.error(`[ERROR] File not found: ${fullPath}`);
      process.exit(1);
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    const result = evaluateStyle(content, { filePath: fullPath, mode: cli.mode || undefined });
    if (cli.json) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[STYLE AUDIT] ${path.relative(process.cwd(), fullPath)} (mode=${result.mode}, score=${result.metrics.score}/100)`);
      console.log(
        `  Lines=${result.metrics.totalLines}, Sentences=${result.metrics.proseSentences}, AvgLen=${result.metrics.avgSentenceLength}자, MaxLen=${result.metrics.maxSentenceLength}자, Dots=${result.metrics.middleDotCount}, Adverbs=${result.metrics.adverbCount}, Redundancy=${result.metrics.redundancyCount}, Multi=${result.metrics.multiSentenceCount}`
      );
      if (result.valid) {
        console.log('  Result: PASS (0 violations)');
      } else {
        console.error(`  Result: FAIL (${result.violationCount} violations)`);
        result.violations.slice(0, 25).forEach((v) => {
          console.error(`   - L${v.line} [${v.code}] ${v.matched} | ${v.suggestion}`);
          if (v.candidateRewrite) {
            console.error(`     ↳ 제안: ${v.candidateRewrite}`);
          }
        });
      }
    }
    process.exit(result.valid ? 0 : 1);
  }

  runBenchmarkSuite();

  if (cli.file) {
    const fullPath = path.resolve(process.cwd(), cli.file);
    if (fs.existsSync(fullPath)) {
      console.log(`Auditing target file: ${fullPath}`);
      const content = fs.readFileSync(fullPath, 'utf8');
      const res = evaluateText(content);
      console.log(`Audit result: ${res.valid ? 'VALID (0 violations)' : `INVALID (${res.violationCount} violations)`}`);
      if (!res.valid) {
        res.violations.slice(0, 10).forEach((v) => console.error(`Line ${v.line}: [${v.type}] ${v.matched}`));
        process.exit(1);
      }
    }
  }
}

module.exports = {
  evaluateText,
  evaluateStyle,
  suggestLineRewrite,
  runRwseBenchmarkSuite,
  runLegacyRsiBenchmarkSuite,
  loadStyleProfile,
  inferDocMode,
  stripNonProseMarkup,
  splitIntoSentences,
  removeAllowedMiddleDotPairs,
  isAllowedYoNounMatch,
  isClauseEndingCompressionConflict,
  DEFAULT_ALLOWED_YO_ENDINGS,
  VIOLATION_PATTERNS,
  CLICHE_PATTERNS,
  DEFAULT_REDUNDANCY_MAP,
  DEFAULT_AI_TONE_MAP,
  DEFAULT_STYLE_PROFILE,
  STYLE_PROFILE_PATH,
  RWSE_BENCHMARK_PATH,
};
