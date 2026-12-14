#!/usr/bin/env node
/**
 * scripts/style-learn.js
 *
 * External Recursive Self-Improvement (RWSE v2.0) Learning & Calibration Engine:
 * 1. Snapshot & telemetry recording for generated .md / .hwpx outputs
 * 2. Read-only post-edit diff harvesting (LCS exact phrase replacements + 1->N sentence splits)
 * 3. Exponential recency decay (lambda=0.92), convergence tracking & false-positive self-audit
 * 4. Contrastive Before->After few-shot example mining for SessionStart injection
 * 5. Safe RSI promotion gate (regression-checked against benchmark_rwse_dataset.json) + --dismiss
 * 6. Read-only gold corpus calibration (--calibrate) & non-destructive --autofix / --report
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const JSZip = require('jszip');
const {
  evaluateStyle,
  suggestLineRewrite,
  runRwseBenchmarkSuite,
  loadStyleProfile,
  inferDocMode,
  stripNonProseMarkup,
  splitIntoSentences,
  removeAllowedMiddleDotPairs,
  isClauseEndingCompressionConflict,
  STYLE_PROFILE_PATH,
} = require('./rsi_evaluator');
const {
  runRsiEvolutionCycle,
  rollbackEvolutionGeneration,
  getRsiHealthSummary,
  verifyProfileGates,
  EVOLUTION_LOG_PATH,
  MIN_LENGTH_CALIBRATION_DOCS,
} = require('./style-rsi');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const SNAPSHOTS_PATH = path.join(DATA_DIR, 'WRITING_STYLE_SNAPSHOTS.json');
const HISTORY_PATH = path.join(DATA_DIR, 'WRITING_STYLE_HISTORY.json');
const GLOBAL_STYLE_RULE_PATH = path.join(os.homedir(), '.gemini', 'config', 'rules', 'korean-writing-style.md');

const MAX_SNAPSHOTS = 50;
const MAX_HISTORY = 200;
const MAX_LEARNED_EXAMPLES = 3;
const RECENCY_DECAY_LAMBDA = 0.92;

const COMMON_FILLER_ADVERB_CANDIDATES = new Set([
  '정확히', '실제로', '사실상', '근본적으로', '무비판적으로', '곧바로', '직접', '정작',
  '매우', '훨씬', '결국', '적극적으로', '효율적으로', '효과적으로', '체계적으로', '종합적으로',
  '안정적으로', '성공적으로', '원활하게', '원활히', '신속하게', '신속히', '지속적으로', '획기적으로',
  '대폭', '상당히', '다소', '더욱', '더욱더', '너무', '엄청', '정말', '진짜', '굉장히',
  '특히', '주로', '기본적으로', '전반적으로', '본격적으로', '실질적으로', '긴밀히',
  '긴밀하게', '면밀히', '면밀하게', '철저히', '철저하게', '충실히', '충실하게',
  '자연스럽게', '확실히', '분명히', '당연히', '명확히', '명확하게', '완벽히', '완벽하게',
  '적절히', '적절하게', '유연하게', '탄력적으로', '선제적으로', '다각적으로', '집중적으로', '원만하게',
]);

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      if (raw) return JSON.parse(raw);
    }
  } catch (_err) {
    // Return fallback on corrupted or empty JSON
  }
  return fallback;
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

function maskPipaText(text) {
  return String(text || '')
    .replace(/\b(\d{6})-[1-8]\d{6}\b/g, '$1-*******')
    .replace(/\b(01[016789])-\d{3,4}-(\d{4})\b/g, '$1-****-$2')
    .replace(/\b(02|0[3-6][1-5])-\d{3,4}-(\d{4})\b/g, '$1-****-$2')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]');
}

function decodeXmlEntities(xmlText) {
  return String(xmlText || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractParagraphsFromMarkdown(content) {
  const lines = String(content || '').split(/\r?\n/);
  const paragraphs = [];
  let inCode = false;
  let inFrontmatter = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    if (i === 0 && trimmed === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === '---') inFrontmatter = false;
      continue;
    }
    if (!trimmed || /^[-*_]{3,}$/.test(trimmed) || /^\|[\s:|-]+\|$/.test(trimmed)) {
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cells = trimmed.slice(1, -1).split('|');
      for (const cell of cells) {
        const cleaned = stripNonProseMarkup(cell);
        if (cleaned && /[가-힣]/.test(cleaned) && cleaned.length >= 6) {
          paragraphs.push(maskPipaText(cleaned));
        }
      }
      continue;
    }

    const cleaned = stripNonProseMarkup(lines[i]);
    if (cleaned && /[가-힣]/.test(cleaned) && cleaned.length >= 6) {
      paragraphs.push(maskPipaText(cleaned));
    }
  }
  return paragraphs;
}

async function extractParagraphsFromHwpx(filePath) {
  const buf = fs.readFileSync(filePath);
  const zip = await JSZip.loadAsync(buf);
  const sectionNames = Object.keys(zip.files)
    .filter((name) => /^Contents\/section\d+\.xml$/i.test(name))
    .sort();

  const paragraphs = [];
  for (const secName of sectionNames) {
    const xml = await zip.files[secName].async('string');
    const pMatches = xml.match(/<hp:p\b[\s\S]*?<\/hp:p>/g) || [];
    for (const pXml of pMatches) {
      const tMatches = pXml.match(/<hp:t\b[^>]*>([\s\S]*?)<\/hp:t>/g) || [];
      if (tMatches.length === 0) continue;
      const joined = tMatches
        .map((tTag) => decodeXmlEntities(tTag.replace(/^<hp:t\b[^>]*>|<\/hp:t>$/g, '')))
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      const cleaned = stripNonProseMarkup(joined);
      if (cleaned && /[가-힣]/.test(cleaned) && cleaned.length >= 6) {
        paragraphs.push(maskPipaText(cleaned));
      }
    }
  }
  return paragraphs;
}

async function extractParagraphsFromXlsx(filePath) {
  const buf = fs.readFileSync(filePath);
  const zip = await JSZip.loadAsync(buf);
  const paragraphs = [];

  const pushLines = (rawText) => {
    for (const line of String(rawText || '').split(/\r?\n/)) {
      const cleaned = stripNonProseMarkup(line);
      if (cleaned && /[가-힣]/.test(cleaned) && cleaned.length >= 6) {
        paragraphs.push(maskPipaText(cleaned));
      }
    }
  };

  if (zip.files['xl/sharedStrings.xml']) {
    const ssXml = await zip.files['xl/sharedStrings.xml'].async('string');
    const siMatches = ssXml.match(/<si\b[\s\S]*?<\/si>/g) || [];
    for (const si of siMatches) {
      const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
      if (tMatches.length === 0) continue;
      const joined = tMatches
        .map((tTag) => decodeXmlEntities(tTag.replace(/^<t\b[^>]*>|<\/t>$/g, '')))
        .join('');
      pushLines(joined);
    }
  }

  const sheetNames = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort();
  for (const sheetName of sheetNames) {
    const sXml = await zip.files[sheetName].async('string');
    const isMatches = sXml.match(/<is\b[\s\S]*?<\/is>/g) || [];
    for (const isXml of isMatches) {
      const tMatches = isXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
      if (tMatches.length === 0) continue;
      const joined = tMatches
        .map((tTag) => decodeXmlEntities(tTag.replace(/^<t\b[^>]*>|<\/t>$/g, '')))
        .join('');
      pushLines(joined);
    }
  }

  return paragraphs;
}

async function extractParagraphsFromFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.hwpx') {
    return extractParagraphsFromHwpx(filePath);
  }
  if (ext === '.xlsx') {
    return extractParagraphsFromXlsx(filePath);
  }
  const content = fs.readFileSync(filePath, 'utf8');
  return extractParagraphsFromMarkdown(content);
}

function normalizePathKey(filePath) {
  return path.resolve(filePath).replace(/\\/g, '/').toLowerCase();
}

/**
 * Computes recency-decayed violation rankings, convergence trajectory,
 * and false-positive alerts from audit history.
 */
function recomputeTelemetryAndConvergence(history, profile) {
  const weightedCounts = new Map();
  const forcedPassCounts = new Map();
  const n = history.length;

  for (let i = 0; i < n; i++) {
    const entry = history[i];
    const age = n - 1 - i; // 0 for newest
    const decayWeight = Math.pow(RECENCY_DECAY_LAMBDA, age);

    if (Array.isArray(entry.violations)) {
      for (const v of entry.violations) {
        const key = `${v.code}:${v.matched || v.code}`;
        const prev = weightedCounts.get(key) || {
          code: v.code,
          pattern: v.matched || v.code,
          count: 0,
          weight: 0,
        };
        prev.count += 1;
        prev.weight = Number((prev.weight + decayWeight).toFixed(3));
        weightedCounts.set(key, prev);

        if (entry.forcedPass) {
          const fp = forcedPassCounts.get(key) || {
            code: v.code,
            pattern: v.matched || v.code,
            forcedPassCount: 0,
            sampleContexts: [],
          };
          fp.forcedPassCount += 1;
          if (v.context) {
            const maskedCtx = maskPipaText(String(v.context)).slice(0, 60);
            if (maskedCtx && !fp.sampleContexts.includes(maskedCtx) && fp.sampleContexts.length < 3) {
              fp.sampleContexts.push(maskedCtx);
            }
          }
          forcedPassCounts.set(key, fp);
        }
      }
    }
  }

  profile.topViolations = [...weightedCounts.values()]
    .sort((a, b) => b.weight - a.weight || b.count - a.count)
    .slice(0, 8);

  profile.falsePositiveAlerts = [...forcedPassCounts.values()]
    .filter((fp) => fp.forcedPassCount >= 2)
    .sort((a, b) => b.forcedPassCount - a.forcedPassCount)
    .slice(0, 5);

  // Convergence metrics over recent final-resolution windows (excluding intermediate retry_block events)
  const finalHistory = history.filter((e) => e.eventType !== 'retry_block');
  const scoringSource = finalHistory.length > 0 ? finalHistory : history;

  const recent20 = scoringSource.slice(-20);
  const firstPassPassRate =
    recent20.length > 0
      ? Number((recent20.filter((e) => (e.attempt || 1) === 1 && Boolean(e.valid)).length / recent20.length).toFixed(3))
      : null;

  const recent10 = scoringSource.slice(-10);
  const prev10 = scoringSource.slice(-20, -10);
  const avgScore = (arr) =>
    arr.length > 0 ? Number((arr.reduce((s, e) => s + (e.score ?? 100), 0) / arr.length).toFixed(1)) : null;

  const recent10AvgScore = avgScore(recent10);
  const prev10AvgScore = avgScore(prev10);

  let trend = 'insufficient_data';
  if (recent10AvgScore !== null && prev10AvgScore !== null) {
    const diff = recent10AvgScore - prev10AvgScore;
    if (diff >= 3) trend = 'improving';
    else if (diff <= -3) trend = 'regressing';
    else trend = 'stable';
  }

  const avgRetriesPerDoc =
    recent20.length > 0
      ? Number((recent20.reduce((s, e) => s + (e.attempt || 1), 0) / recent20.length).toFixed(2))
      : null;

  let status = 'initializing';
  if (firstPassPassRate !== null && recent10AvgScore !== null && recent20.length >= 5) {
    if (firstPassPassRate >= 0.9 && recent10AvgScore >= 95) status = 'converged';
    else if (trend === 'improving' || firstPassPassRate >= 0.75) status = 'improving';
    else status = 'needs_attention';
  }

  profile.convergence = {
    firstPassPassRate,
    recent10AvgScore,
    prev10AvgScore,
    avgRetriesPerDoc,
    trend,
    status,
  };
}

function recordAuditHistory(record, paths = {}) {
  const historyPath = paths.historyPath || HISTORY_PATH;
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;

  const history = readJsonSafe(historyPath, []);
  const profile = loadStyleProfile(profilePath);

  const compactViolations = (record.evaluation?.violations || []).slice(0, 30).map((v) => ({
    code: v.code,
    line: v.line,
    matched: String(v.matched || '').slice(0, 40),
    context: v.context ? maskPipaText(String(v.context)).slice(0, 60) : '',
  }));

  const inferredEventType =
    record.eventType || (record.forcedPass ? 'final' : record.evaluation?.valid ? 'final' : 'cli');

  history.push({
    timestamp: new Date().toISOString(),
    filePath: record.filePath || '',
    mode: record.mode || record.evaluation?.mode || 'official',
    toolName: record.toolName || 'cli',
    attempt: record.attempt || 1,
    eventType: inferredEventType,
    forcedPass: Boolean(record.forcedPass),
    valid: Boolean(record.evaluation?.valid),
    score: record.evaluation?.metrics?.score ?? 100,
    violationCount: record.evaluation?.violationCount ?? 0,
    violations: compactViolations,
  });

  const trimmedHistory = history.slice(-MAX_HISTORY);
  writeJsonAtomic(historyPath, trimmedHistory);

  profile.stats = profile.stats || {
    totalAudits: 0,
    totalDiffsHarvested: 0,
    totalSplitsHarvested: 0,
    totalForcedPasses: 0,
  };
  profile.stats.totalAudits += 1;
  if (record.forcedPass) {
    profile.stats.totalForcedPasses += 1;
  }
  recomputeTelemetryAndConvergence(trimmedHistory, profile);
  profile.updatedAt = new Date().toISOString();
  writeJsonAtomic(profilePath, profile);

  return { historyCount: trimmedHistory.length, profile };
}

async function recordSnapshot(options, paths = {}) {
  const snapshotsPath = paths.snapshotsPath || SNAPSHOTS_PATH;
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const filePath = path.resolve(options.filePath);

  let paragraphs = options.paragraphs;
  if (!Array.isArray(paragraphs)) {
    const ext = path.extname(filePath).toLowerCase();
    if (typeof options.text === 'string' && ext !== '.hwpx' && ext !== '.xlsx') {
      paragraphs = extractParagraphsFromMarkdown(options.text);
    } else if (fs.existsSync(filePath)) {
      paragraphs = await extractParagraphsFromFile(filePath);
    } else {
      paragraphs = [];
    }
  }

  const sanitizedParagraphs = paragraphs.slice(0, 300).map(maskPipaText);
  const paragraphHash = sha256(sanitizedParagraphs.join('\n'));
  const mode = options.mode || inferDocMode(filePath);
  const profile = loadStyleProfile(profilePath);
  const evaluation = evaluateStyle(sanitizedParagraphs.join('\n'), { mode, profile });

  const snapshots = readJsonSafe(snapshotsPath, []);
  const key = normalizePathKey(filePath);
  const nextEntry = {
    pathKey: key,
    filePath,
    mode,
    source: options.source || 'agent',
    capturedAt: new Date().toISOString(),
    paragraphHash,
    paragraphCount: sanitizedParagraphs.length,
    metrics: evaluation.metrics,
    paragraphs: sanitizedParagraphs,
  };

  const existingIdx = snapshots.findIndex((s) => s.pathKey === key);
  if (existingIdx >= 0) {
    snapshots[existingIdx] = nextEntry;
  } else {
    snapshots.push(nextEntry);
  }

  const trimmed = snapshots.slice(-MAX_SNAPSHOTS);
  writeJsonAtomic(snapshotsPath, trimmed);
  return nextEntry;
}

function tokenizeKoreanWords(text) {
  return String(text || '')
    .replace(/[^가-힣a-zA-Z0-9·ㆍ・\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function jaccardSimilarity(tokensA, tokensB) {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter++;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function tokenCoverage(sourceTokens, targetTokens) {
  if (sourceTokens.length === 0) return 0;
  const targetSet = new Set(targetTokens);
  let covered = 0;
  for (const t of sourceTokens) {
    if (targetSet.has(t)) covered++;
  }
  return covered / sourceTokens.length;
}

function isAdverbCandidate(word) {
  if (!word || word.length < 2 || word.length > 7) return false;
  if (COMMON_FILLER_ADVERB_CANDIDATES.has(word)) return true;
  if (/^[가-힣]+(?:적으로|스럽게|하게|히)$/.test(word) && word.length >= 3) return true;
  return false;
}

/**
 * Word-level LCS alignment extracting exact (removedSpan -> insertedSpan) edits.
 */
function extractLcsReplacements(beforeTokens, afterTokens) {
  const m = beforeTokens.length;
  const n = afterTokens.length;
  if (m === 0 || n === 0 || m > 60 || n > 60) return [];

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (beforeTokens[i] === afterTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (beforeTokens[i] === afterTokens[j]) {
      ops.push({ type: 'eq', token: beforeTokens[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'del', token: beforeTokens[i] });
      i++;
    } else {
      ops.push({ type: 'ins', token: afterTokens[j] });
      j++;
    }
  }
  while (i < m) ops.push({ type: 'del', token: beforeTokens[i++] });
  while (j < n) ops.push({ type: 'ins', token: afterTokens[j++] });

  const spans = [];
  let curDel = [];
  let curIns = [];
  const flush = () => {
    if (curDel.length > 0 || curIns.length > 0) {
      spans.push({ removed: curDel, inserted: curIns });
      curDel = [];
      curIns = [];
    }
  };

  for (const op of ops) {
    if (op.type === 'eq') flush();
    else if (op.type === 'del') curDel.push(op.token);
    else if (op.type === 'ins') curIns.push(op.token);
  }
  flush();

  return spans;
}

function diffParagraphLists(beforeList, afterList, profile) {
  const afterSet = new Set(afterList);
  const beforeSet = new Set(beforeList);

  const removedOnly = beforeList.filter((p) => !afterSet.has(p));
  const addedOnly = afterList.filter((p) => !beforeSet.has(p));

  const deletedAdverbs = [];
  const dotRemovals = [];
  const phraseReplacements = [];
  const lengthDeltas = [];
  const paragraphSplits = [];
  const contrastiveExamples = [];
  const usedAddedIdx = new Set();

  for (const before of removedOnly) {
    const beforeTokens = tokenizeKoreanWords(before);

    // Phase A: Detect 1 -> N (2 or 3 consecutive) paragraph splits
    let matchedSplit = false;
    for (let start = 0; start < addedOnly.length - 1; start++) {
      if (usedAddedIdx.has(start) || usedAddedIdx.has(start + 1)) continue;

      for (const spanLen of [2, 3]) {
        if (start + spanLen > addedOnly.length) continue;
        let overlapUsed = false;
        for (let k = 0; k < spanLen; k++) {
          if (usedAddedIdx.has(start + k)) overlapUsed = true;
        }
        if (overlapUsed) continue;

        const children = addedOnly.slice(start, start + spanLen);
        const maxChildLen = Math.max(...children.map((c) => c.length));
        if (maxChildLen >= before.length * 0.88) continue;

        const combinedTokens = children.flatMap((c) => tokenizeKoreanWords(c));
        const cov = tokenCoverage(beforeTokens, combinedTokens);
        const revCov = tokenCoverage(combinedTokens, beforeTokens);

        if (cov >= 0.55 && revCov >= 0.45) {
          for (let k = 0; k < spanLen; k++) usedAddedIdx.add(start + k);
          const childLengths = children.map((c) => c.length);
          paragraphSplits.push({
            beforeLen: before.length,
            splitCount: spanLen,
            childLengths,
            maxChildLen,
            before: before.slice(0, 70),
            afterJoined: children.join(' / ').slice(0, 90),
          });
          contrastiveExamples.push({
            before: before.slice(0, 75),
            after: children.join(' / ').slice(0, 85),
            signal: 'sentence_split',
          });
          matchedSplit = true;
          break;
        }
      }
      if (matchedSplit) break;
    }

    if (matchedSplit) continue;

    // Phase B: Standard 1:1 paragraph alignment
    let bestIdx = -1;
    let bestScore = 0;
    for (let j = 0; j < addedOnly.length; j++) {
      if (usedAddedIdx.has(j)) continue;
      const score = jaccardSimilarity(beforeTokens, tokenizeKoreanWords(addedOnly[j]));
      if (score > bestScore) {
        bestScore = score;
        bestIdx = j;
      }
    }

    if (bestIdx >= 0 && bestScore >= 0.35) {
      usedAddedIdx.add(bestIdx);
      const after = addedOnly[bestIdx];
      const afterTokens = tokenizeKoreanWords(after);

      lengthDeltas.push({
        beforeLen: before.length,
        afterLen: after.length,
        delta: after.length - before.length,
      });

      const spans = extractLcsReplacements(beforeTokens, afterTokens);
      let recordedSignal = null;

      for (const sp of spans) {
        const fromText = sp.removed.join(' ').trim();
        const toText = sp.inserted.join(' ').trim();
        if (!fromText) continue;

        // 1. Deleted adverb
        if (sp.removed.length === 1 && sp.inserted.length === 0 && isAdverbCandidate(sp.removed[0])) {
          deletedAdverbs.push({ word: sp.removed[0], before: before.slice(0, 60), after: after.slice(0, 60) });
          recordedSignal = recordedSignal || 'deleted_adverb';
          continue;
        }

        // 2. Middle-dot removal with exact user replacement captured via LCS
        const dotFilteredFrom = removeAllowedMiddleDotPairs(fromText, profile.allowedMiddleDotPairs);
        if (/[·ㆍ・]/.test(dotFilteredFrom) && !/[·ㆍ・]/.test(toText) && sp.removed.length <= 2 && sp.inserted.length <= 4) {
          dotRemovals.push({
            token: fromText,
            replacement: toText || fromText.replace(/[·ㆍ・]/g, ', '),
            before: before.slice(0, 60),
            after: after.slice(0, 60),
          });
          recordedSignal = recordedSignal || 'dot_removal';
          continue;
        }

        // 3. Exact concise phrase substitution (non-numeric, Korean phrase <= 2 tokens -> <= 3 tokens)
        // Exclude table-cell nominal compressions ("적용함" -> "적용") that conflict with Rule M plain-register prose.
        if (
          sp.removed.length >= 1 &&
          sp.removed.length <= 2 &&
          sp.inserted.length <= 3 &&
          fromText.length >= 3 &&
          fromText.length <= 16 &&
          fromText !== toText &&
          /[가-힣]/.test(fromText) &&
          !/\d/.test(fromText) &&
          (toText === '' || toText.length <= fromText.length + 2) &&
          !isClauseEndingCompressionConflict(fromText, toText)
        ) {
          phraseReplacements.push({
            from: fromText,
            to: toText,
            before: before.slice(0, 60),
            after: after.slice(0, 60),
          });
          recordedSignal = recordedSignal || 'phrase_replacement';
        }
      }

      if (recordedSignal && before.length <= 80 && after.length <= 80) {
        contrastiveExamples.push({
          before: before.slice(0, 75),
          after: after.slice(0, 75),
          signal: recordedSignal,
        });
      }
    }
  }

  return {
    deletedAdverbs,
    dotRemovals,
    phraseReplacements,
    lengthDeltas,
    paragraphSplits,
    contrastiveExamples,
  };
}

function upsertPromotionCandidate(profile, candidate) {
  profile.promotionCandidates = Array.isArray(profile.promotionCandidates) ? profile.promotionCandidates : [];
  profile.dismissedCandidates = Array.isArray(profile.dismissedCandidates) ? profile.dismissedCandidates : [];
  const threshold = profile.promotionThreshold || 3;

  // Respect user-dismissed candidates
  if (profile.dismissedCandidates.some((d) => d.from === candidate.from)) {
    return;
  }

  const alreadyForbidden =
    candidate.kind === 'deleted_adverb' &&
    ((profile.forbiddenAdverbs || []).includes(candidate.from) ||
      (profile.learnedAdverbs || []).includes(candidate.from));
  if (alreadyForbidden) return;

  const alreadyLearnedRep =
    (candidate.kind === 'dot_removal' || candidate.kind === 'phrase_replacement') &&
    (profile.learnedReplacements || []).some((r) => r.from === candidate.from && r.active);
  if (alreadyLearnedRep) return;

  const existing = profile.promotionCandidates.find(
    (c) => c.kind === candidate.kind && c.from === candidate.from
  );
  if (existing) {
    existing.count += 1;
    if (candidate.to && !existing.to) existing.to = candidate.to;
    existing.lastSeenAt = new Date().toISOString();
    existing.readyForPromotion = existing.count >= threshold;
    if (candidate.example && existing.examples.length < 3 && !existing.examples.includes(candidate.example)) {
      existing.examples.push(candidate.example);
    }
  } else {
    profile.promotionCandidates.push({
      kind: candidate.kind,
      from: candidate.from,
      to: candidate.to || '',
      count: 1,
      readyForPromotion: 1 >= threshold,
      examples: candidate.example ? [candidate.example] : [],
      lastSeenAt: new Date().toISOString(),
    });
  }
}

function upsertContrastiveExamples(profile, newExamples) {
  if (!Array.isArray(newExamples) || newExamples.length === 0) return;
  profile.learnedExamples = Array.isArray(profile.learnedExamples) ? profile.learnedExamples : [];
  for (const ex of newExamples) {
    const maskedBefore = maskPipaText(ex.before);
    const maskedAfter = maskPipaText(ex.after);
    if (!maskedBefore || !maskedAfter || maskedBefore === maskedAfter) continue;
    const dup = profile.learnedExamples.some((e) => e.before === maskedBefore && e.after === maskedAfter);
    if (!dup) {
      profile.learnedExamples.push({
        before: maskedBefore,
        after: maskedAfter,
        signal: ex.signal || 'user_edit',
        capturedAt: new Date().toISOString(),
      });
    }
  }
  profile.learnedExamples = profile.learnedExamples.slice(-MAX_LEARNED_EXAMPLES);
}

async function harvestPostEditDiffs(paths = {}) {
  const snapshotsPath = paths.snapshotsPath || SNAPSHOTS_PATH;
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;

  const snapshots = readJsonSafe(snapshotsPath, []);
  const profile = loadStyleProfile(profilePath);
  const harvested = [];

  if (!Array.isArray(snapshots) || snapshots.length === 0) {
    return { harvestedCount: 0, harvested, profile };
  }

  let modified = false;
  for (const snap of snapshots) {
    if (!snap || !snap.filePath || !fs.existsSync(snap.filePath)) continue;
    try {
      const currentParagraphs = await extractParagraphsFromFile(snap.filePath);
      const currentHash = sha256(currentParagraphs.join('\n'));
      if (currentHash === snap.paragraphHash) continue;

      const diff = diffParagraphLists(snap.paragraphs || [], currentParagraphs, profile);
      const hasSignals =
        diff.deletedAdverbs.length > 0 ||
        diff.dotRemovals.length > 0 ||
        diff.phraseReplacements.length > 0 ||
        diff.lengthDeltas.length > 0 ||
        diff.paragraphSplits.length > 0;

      if (hasSignals) {
        for (const adv of diff.deletedAdverbs) {
          upsertPromotionCandidate(profile, {
            kind: 'deleted_adverb',
            from: adv.word,
            to: '',
            example: `${adv.before} -> ${adv.after}`,
          });
        }
        for (const dot of diff.dotRemovals) {
          upsertPromotionCandidate(profile, {
            kind: 'dot_removal',
            from: dot.token,
            to: dot.replacement,
            example: `${dot.before} -> ${dot.after}`,
          });
        }
        for (const rep of diff.phraseReplacements) {
          upsertPromotionCandidate(profile, {
            kind: 'phrase_replacement',
            from: rep.from,
            to: rep.to,
            example: `${rep.before} -> ${rep.after}`,
          });
        }

        upsertContrastiveExamples(profile, diff.contrastiveExamples);

        profile.stats = profile.stats || {
          totalAudits: 0,
          totalDiffsHarvested: 0,
          totalSplitsHarvested: 0,
          totalForcedPasses: 0,
        };

        // Queue official maxSentenceLength observations for 4-gate RSI evolution (>= 5 unique docs)
        if (snap.mode === 'official') {
          profile.lengthCalibrationQueue = Array.isArray(profile.lengthCalibrationQueue)
            ? profile.lengthCalibrationQueue
            : [];
          let suggestedMaxLen = null;
          let lenSignal = null;

          if (diff.paragraphSplits.length > 0) {
            profile.stats.totalSplitsHarvested = (profile.stats.totalSplitsHarvested || 0) + diff.paragraphSplits.length;
            const splitChildLens = diff.paragraphSplits.flatMap((s) => s.childLengths);
            const avgSplitLen = splitChildLens.reduce((s, v) => s + v, 0) / splitChildLens.length;
            suggestedMaxLen = Math.max(38, Math.min(65, Math.round(avgSplitLen * 1.2)));
            lenSignal = 'paragraph_split';
          } else if (diff.lengthDeltas.length >= 2) {
            const avgAfter =
              diff.lengthDeltas.reduce((s, d) => s + d.afterLen, 0) / diff.lengthDeltas.length;
            const avgBefore =
              diff.lengthDeltas.reduce((s, d) => s + d.beforeLen, 0) / diff.lengthDeltas.length;
            if (avgAfter < avgBefore - 4) {
              suggestedMaxLen = Math.max(38, Math.min(65, Math.round(avgAfter * 1.15)));
              lenSignal = 'sentence_compression';
            }
          }

          if (suggestedMaxLen !== null) {
            const docKey = String(snap.pathKey || snap.filePath || '').trim().toLowerCase();
            const entry = {
              pathKey: docKey,
              suggestedMaxLen,
              signal: lenSignal,
              observedAt: new Date().toISOString(),
            };
            const existingIdx = profile.lengthCalibrationQueue.findIndex(
              (q) => String(q.pathKey || '').toLowerCase() === docKey
            );
            if (existingIdx >= 0) {
              profile.lengthCalibrationQueue[existingIdx] = entry;
            } else {
              profile.lengthCalibrationQueue.push(entry);
            }
            profile.lengthCalibrationQueue = profile.lengthCalibrationQueue.slice(-20);
          }
        }

        profile.stats.totalDiffsHarvested += 1;
        harvested.push({
          filePath: snap.filePath,
          deletedAdverbs: diff.deletedAdverbs.map((d) => d.word),
          dotRemovals: diff.dotRemovals.map((d) => `${d.token}->${d.replacement}`),
          phraseReplacements: diff.phraseReplacements.map((p) => `${p.from}->${p.to || '삭제'}`),
          paragraphSplits: diff.paragraphSplits.length,
          lengthChanges: diff.lengthDeltas.length,
        });
      }

      snap.paragraphs = currentParagraphs.slice(0, 300);
      snap.paragraphHash = currentHash;
      snap.capturedAt = new Date().toISOString();
      modified = true;
    } catch (_err) {
      // Never fail session start on a locked or transient external file
    }
  }

  if (modified) {
    profile.updatedAt = new Date().toISOString();
    writeJsonAtomic(snapshotsPath, snapshots);
    writeJsonAtomic(profilePath, profile);
  }

  return { harvestedCount: harvested.length, harvested, profile };
}

function collectCorpusFiles(inputPaths) {
  const files = [];
  for (const rawP of inputPaths) {
    const abs = path.resolve(rawP);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isFile()) {
      const ext = path.extname(abs).toLowerCase();
      if (ext === '.hwpx' || ext === '.xlsx' || ext === '.md') files.push(abs);
    } else if (stat.isDirectory()) {
      const entries = fs.readdirSync(abs, { withFileTypes: true });
      for (const entry of entries) {
        const full = path.join(abs, entry.name);
        if (entry.isDirectory()) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
          files.push(...collectCorpusFiles([full]));
        } else {
          const ext = path.extname(entry.name).toLowerCase();
          if (ext === '.hwpx' || ext === '.xlsx' || ext === '.md') files.push(full);
        }
      }
    }
  }
  return [...new Set(files)];
}

async function calibrateFromCorpus(inputPaths, paths = {}) {
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const profile = loadStyleProfile(profilePath);
  const files = collectCorpusFiles(inputPaths);
  if (files.length === 0) {
    throw new Error('지정 경로에서 분석 가능한 .hwpx 또는 .md 문서를 찾지 못함.');
  }

  const lengths = [];
  let totalDots = 0;
  let analyzedDocCount = 0;
  const skippedFiles = [];

  for (const file of files) {
    let paragraphs;
    try {
      paragraphs = await extractParagraphsFromFile(file);
    } catch (err) {
      skippedFiles.push({ filePath: file, reason: err.message || 'parse_error' });
      continue;
    }
    analyzedDocCount++;
    for (const para of paragraphs) {
      const dotFiltered = removeAllowedMiddleDotPairs(para, profile.allowedMiddleDotPairs);
      totalDots += (dotFiltered.match(/·/g) || []).length;
      const sentences = splitIntoSentences(para);
      for (const sent of sentences) {
        if (/[가-힣]/.test(sent) && sent.length >= 6) {
          lengths.push(sent.length);
        }
      }
    }
  }

  if (lengths.length === 0) {
    throw new Error('기준 코퍼스에서 한글 본문 문장을 추출하지 못함.');
  }

  lengths.sort((a, b) => a - b);
  const avgLen = Number((lengths.reduce((s, v) => s + v, 0) / lengths.length).toFixed(1));
  const p90Idx = Math.min(lengths.length - 1, Math.floor(lengths.length * 0.9));
  const p90Len = lengths[p90Idx];
  const dotRate = Number((totalDots / lengths.length).toFixed(3));

  const calibratedMaxLen = Math.max(38, Math.min(65, Math.round(p90Len)));
  // Never loosen official 0-middle-dot standard even if legacy archive documents contain older dots
  const currentMaxDots = profile.modes.official.maxMiddleDotsPerSentence ?? 0;
  const calibratedMaxDots = Math.min(currentMaxDots, dotRate < 0.08 ? 0 : 1);

  const tentativeProfile = JSON.parse(JSON.stringify(profile));
  tentativeProfile.modes.official.maxSentenceLength = calibratedMaxLen;
  tentativeProfile.modes.official.maxMiddleDotsPerSentence = calibratedMaxDots;
  tentativeProfile.modes.official.maxMiddleDotsPerLine = calibratedMaxDots;

  const gateCheck = verifyProfileGates(tentativeProfile, {
    rwseBenchmarkPath: paths.benchmarkPath,
    checkGovernanceDocs: false,
  });
  if (!gateCheck.passed) {
    throw new Error(
      `기준 코퍼스 보정 결과가 안전 게이트(${gateCheck.failedGate})를 통과하지 못함: ${gateCheck.failures.slice(0, 3).join('; ')}`
    );
  }

  profile.modes.official.maxSentenceLength = calibratedMaxLen;
  profile.modes.official.maxMiddleDotsPerSentence = calibratedMaxDots;
  profile.modes.official.maxMiddleDotsPerLine = calibratedMaxDots;
  profile.lengthCalibrationQueue = [];

  const existingPaths = profile.corpusCalibration?.registeredPaths || [];
  profile.corpusCalibration = {
    registeredPaths: [...new Set([...existingPaths, ...inputPaths.map((p) => path.resolve(p))])],
    lastCalibratedAt: new Date().toISOString(),
    sampleDocCount: analyzedDocCount,
    skippedDocCount: skippedFiles.length,
    sampleSentenceCount: lengths.length,
    measuredAvgLength: avgLen,
    measuredP90Length: p90Len,
    measuredMiddleDotRate: dotRate,
  };
  profile.updatedAt = new Date().toISOString();
  writeJsonAtomic(profilePath, profile);

  return {
    filesAnalyzed: analyzedDocCount,
    skippedFiles,
    sentencesAnalyzed: lengths.length,
    measuredAvgLength: avgLen,
    measuredP90Length: p90Len,
    measuredMiddleDotRate: dotRate,
    calibratedOfficialMaxLength: calibratedMaxLen,
    calibratedOfficialMaxMiddleDots: calibratedMaxDots,
    profile,
  };
}

/**
 * Safe RSI Promotion: regression-checks every ready candidate against the golden RWSE
 * benchmark BEFORE committing it into learned rules or global korean-writing-style.md.
 */
function promoteCandidates(options = {}, paths = {}) {
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const globalRulePath = paths.globalRulePath || GLOBAL_STYLE_RULE_PATH;
  const syncGlobal = options.syncGlobal !== false;
  const verifyBenchmark = options.verifyBenchmark !== false;

  const profile = loadStyleProfile(profilePath);
  const threshold = profile.promotionThreshold || 3;
  const candidates = Array.isArray(profile.promotionCandidates) ? profile.promotionCandidates : [];
  const ready = candidates.filter((c) => (c.count || 0) >= threshold);
  const pendingQueue = Array.isArray(profile.pendingGlobalSync) ? profile.pendingGlobalSync : [];

  if (ready.length === 0 && pendingQueue.length === 0) {
    return {
      promotedCount: 0,
      promoted: [],
      globalSyncedFromQueue: 0,
      rejectedForRegression: [],
      globalSynced: false,
      profile,
    };
  }

  const promoted = [];
  const rejectedForRegression = [];
  const remaining = candidates.filter((c) => (c.count || 0) < threshold);

  profile.learnedAdverbs = Array.isArray(profile.learnedAdverbs) ? profile.learnedAdverbs : [];
  profile.learnedReplacements = Array.isArray(profile.learnedReplacements) ? profile.learnedReplacements : [];

  for (const item of ready) {
    if (item.kind === 'phrase_replacement' && isClauseEndingCompressionConflict(item.from, item.to)) {
      rejectedForRegression.push({
        ...item,
        regressionFailures: [{ id: 'RULE_M_CONFLICT', reason: '표 셀 명사형 압축과 개조식(-함/-됨/-임) 종결어미 충돌 차단' }],
      });
      continue;
    }

    // Tentatively test candidate on a deep-cloned profile against the RWSE benchmark
    const testProfile = JSON.parse(JSON.stringify(profile));
    if (item.kind === 'deleted_adverb') {
      if (!testProfile.learnedAdverbs.includes(item.from) && !testProfile.forbiddenAdverbs.includes(item.from)) {
        testProfile.learnedAdverbs.push(item.from);
      }
    } else if (item.kind === 'dot_removal' || item.kind === 'phrase_replacement') {
      testProfile.learnedReplacements.push({
        from: item.from,
        to: item.to || '',
        count: item.count,
        active: true,
      });
    }

    if (verifyBenchmark) {
      const bench = runRwseBenchmarkSuite({
        profile: testProfile,
        benchmarkPath: paths.benchmarkPath,
        silent: true,
      });
      if (!bench.passed) {
        rejectedForRegression.push({
          ...item,
          regressionFailures: bench.failures,
        });
        continue;
      }
    }

    // Safe to apply
    if (item.kind === 'deleted_adverb') {
      if (!profile.learnedAdverbs.includes(item.from) && !profile.forbiddenAdverbs.includes(item.from)) {
        profile.learnedAdverbs.push(item.from);
      }
      promoted.push(item);
    } else if (item.kind === 'dot_removal' || item.kind === 'phrase_replacement') {
      const exists = profile.learnedReplacements.find((r) => r.from === item.from);
      if (exists) {
        exists.count = (exists.count || 0) + item.count;
        exists.to = item.to || exists.to;
        exists.active = true;
      } else {
        profile.learnedReplacements.push({
          from: item.from,
          to: item.to || '',
          count: item.count,
          active: true,
          promotedAt: new Date().toISOString(),
        });
      }
      promoted.push(item);
    }
  }

  profile.promotionCandidates = remaining;

  let globalSynced = false;
  let globalSyncedFromQueue = 0;
  const shouldSyncGlobal = (promoted.length > 0 || pendingQueue.length > 0) && syncGlobal && globalRulePath && fs.existsSync(globalRulePath);
  if (shouldSyncGlobal) {
    const startMarker = '<!-- RWSE-LEARNED-START -->';
    const endMarker = '<!-- RWSE-LEARNED-END -->';
    const currentRule = fs.readFileSync(globalRulePath, 'utf8');

    const activeLearnedReps = (profile.learnedReplacements || []).filter((r) => r && r.active !== false);
    const lines = [
      startMarker,
      '## 자동 학습 후 승인된 사용자 문체 규칙 (RWSE)',
      '',
    ];
    if (profile.learnedAdverbs.length > 0) {
      lines.push(`- 추가 금지 부사: ${profile.learnedAdverbs.map((w) => `\`${w}\``).join(', ')}`);
    }
    if (activeLearnedReps.length > 0) {
      for (const rep of activeLearnedReps) {
        lines.push(`- 반복 교정 표현: \`${rep.from}\` -> \`${rep.to || '삭제'}\` (${rep.count}회 확인)`);
      }
    }
    lines.push(endMarker);
    const block = lines.join('\n');

    let updatedRule;
    if (currentRule.includes(startMarker) && currentRule.includes(endMarker)) {
      updatedRule = currentRule.replace(
        new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`),
        block
      );
    } else {
      updatedRule = `${currentRule.trimEnd()}\n\n${block}\n`;
    }
    fs.writeFileSync(globalRulePath, updatedRule, 'utf8');
    globalSynced = true;
    globalSyncedFromQueue = pendingQueue.length;
    profile.pendingGlobalSync = [];
  }

  profile.updatedAt = new Date().toISOString();
  writeJsonAtomic(profilePath, profile);

  return {
    promotedCount: promoted.length,
    promoted,
    globalSyncedFromQueue,
    rejectedForRegression,
    globalSynced,
    profile,
  };
}

function dismissCandidate(pattern, paths = {}) {
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const profile = loadStyleProfile(profilePath);
  profile.promotionCandidates = Array.isArray(profile.promotionCandidates) ? profile.promotionCandidates : [];
  profile.dismissedCandidates = Array.isArray(profile.dismissedCandidates) ? profile.dismissedCandidates : [];

  const matched = profile.promotionCandidates.filter((c) => c.from === pattern);
  profile.promotionCandidates = profile.promotionCandidates.filter((c) => c.from !== pattern);

  if (!profile.dismissedCandidates.some((d) => d.from === pattern)) {
    profile.dismissedCandidates.push({
      from: pattern,
      dismissedAt: new Date().toISOString(),
    });
  }

  profile.updatedAt = new Date().toISOString();
  writeJsonAtomic(profilePath, profile);
  return { dismissedCount: matched.length, pattern, profile };
}

/**
 * Non-destructive mechanical pre-polish for Markdown files.
 * Never overwrites original file unless outputPath is explicitly supplied (Rule O safe).
 */
function autofixMarkdownText(text, options = {}) {
  const profile = options.profile || loadStyleProfile(options.profilePath);
  const mode = options.mode || inferDocMode(options.filePath);
  const lines = String(text || '').split(/\r?\n/);

  let inCode = false;
  let inFrontmatter = false;
  let inIgnore = false;
  let skipNext = false;
  const changes = [];
  const outLines = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      outLines.push(raw);
      continue;
    }
    if (inCode) {
      outLines.push(raw);
      continue;
    }
    if (i === 0 && trimmed === '---') {
      inFrontmatter = true;
      outLines.push(raw);
      continue;
    }
    if (inFrontmatter) {
      if (trimmed === '---') inFrontmatter = false;
      outLines.push(raw);
      continue;
    }
    if (trimmed.includes('style-ignore-start')) {
      inIgnore = true;
      outLines.push(raw);
      continue;
    }
    if (trimmed.includes('style-ignore-end')) {
      inIgnore = false;
      outLines.push(raw);
      continue;
    }
    if (trimmed.includes('style-ignore-next-line')) {
      skipNext = true;
      outLines.push(raw);
      continue;
    }
    if (skipNext) {
      skipNext = false;
      outLines.push(raw);
      continue;
    }
    if (inIgnore || trimmed.includes('style-ignore') || !trimmed || (trimmed.startsWith('|') && trimmed.endsWith('|'))) {
      outLines.push(raw);
      continue;
    }

    const fixed = suggestLineRewrite(raw, profile, mode);
    if (fixed !== raw) {
      changes.push({ line: i + 1, before: raw, after: fixed });
    }
    outLines.push(fixed);
  }

  const fixedText = outLines.join('\n');
  const beforeAudit = evaluateStyle(text, { mode, profile });
  const afterAudit = evaluateStyle(fixedText, { mode, profile });

  return {
    changedCount: changes.length,
    changes,
    fixedText,
    beforeViolations: beforeAudit.violationCount,
    afterViolations: afterAudit.violationCount,
    beforeScore: beforeAudit.metrics.score,
    afterScore: afterAudit.metrics.score,
  };
}

function buildSessionContextMessage(profile) {
  const off = profile.modes.official;
  const chat = profile.modes.chat || {
    maxSentenceLength: 60,
    maxMiddleDotsPerSentence: 0,
  };
  const tech = profile.modes.tech;
  const toneSample = Object.keys(profile.aiToneMap || {}).slice(0, 6).join(', ');
  const lines = [
    '[VITAL 재귀 문체 기준(RWSE v2.1) 활성]',
    `- 채팅창 출력(chat): 문장 ${chat.maxSentenceLength}자 이하, 1문장 1줄, 가운데점 ${chat.maxMiddleDotsPerSentence}회, 금지 부사 0회, AI 과장어(${toneSample || '폐쇄루프, 결정론적'}) 배제.`,
    `- 공문서(.hwpx, .xlsx, 초안 .md): 문장 ${off.maxSentenceLength}자 이하, 1문장 1줄, 가운데점 ${off.maxMiddleDotsPerSentence}회 원칙(관용쌍 예외), 금지 부사 0회.`,
    `- 기술 문서(AGENTS.md, SKILL.md, docs/*.md): 문장 ${tech.maxSentenceLength}자 이하, 가운데점 최대 ${tech.maxMiddleDotsPerSentence}회, 금지 부사 0회.`,
  ];

  if (Array.isArray(profile.topViolations) && profile.topViolations.length > 0) {
    const topStr = profile.topViolations
      .slice(0, 5)
      .map((v) => `${v.code}(${v.pattern}, 가중 ${v.weight ?? v.count})`)
      .join(', ');
    lines.push(`- 최근 반복 위반 주의: ${topStr}`);
  }

  if (Array.isArray(profile.learnedAdverbs) && profile.learnedAdverbs.length > 0) {
    lines.push(`- 사용자 교정으로 추가된 금지 부사: ${profile.learnedAdverbs.slice(0, 8).join(', ')}`);
  }

  if (Array.isArray(profile.learnedExamples) && profile.learnedExamples.length > 0) {
    lines.push('- 사용자 직접 교정 예시(채팅, 공문 공용 참고):');
    for (const ex of profile.learnedExamples.slice(-3)) {
      lines.push(`  * "${ex.before}" -> "${ex.after}"`);
    }
  }

  const pendingGlobal = Array.isArray(profile.pendingGlobalSync) ? profile.pendingGlobalSync : [];
  if (pendingGlobal.length > 0) {
    const names = pendingGlobal.slice(0, 5).map((c) => `${c.from}(${c.count || 3}회)`).join(', ');
    lines.push(`- 전역 규칙 승인 대기 ${pendingGlobal.length}건: ${names} (승인: node scripts/style-learn.js --promote)`);
  } else {
    const readyCandidates = (profile.promotionCandidates || []).filter(
      (c) => (c.count || 0) >= (profile.promotionThreshold || 3)
    );
    if (readyCandidates.length > 0) {
      const names = readyCandidates.map((c) => `${c.from}(${c.count}회)`).join(', ');
      lines.push(`- 영구 규칙 승격 대기 ${readyCandidates.length}건: ${names} (승인: node scripts/style-learn.js --promote)`);
    }
  }

  if (profile.rsi && (profile.rsi.generation > 0 || profile.rsi.totalRollbacks > 0)) {
    lines.push(
      `- RSI 배선 상태: Gen ${profile.rsi.generation} (자동반영 ${profile.rsi.totalAutoApplied || 0}건, 롤백 ${profile.rsi.totalRollbacks || 0}건)`
    );
  }

  if (Array.isArray(profile.falsePositiveAlerts) && profile.falsePositiveAlerts.length > 0) {
    const alerts = profile.falsePositiveAlerts.map((a) => `${a.code}:${a.pattern}`).join(', ');
    lines.push(`- 오탐 의심 규칙 경보: ${alerts}`);
  }

  const joined = lines.join('\n');
  return joined.length <= 1200 ? joined : joined.slice(0, 1197) + '...';
}

function buildDiagnosticReport(profile, snapshots, paths = {}) {
  const conv = profile.convergence || {};
  const rsiHealth = getRsiHealthSummary(paths);
  const chatCfg = profile.modes.chat || { maxSentenceLength: 60, maxMiddleDotsPerSentence: 0 };
  const aiToneCount = Object.keys(profile.aiToneMap || {}).length;
  const lines = [
    '======================================================',
    '[RWSE v2.1] 재귀적 자기개선 문체 수렴 리포트 (RSI Wired)',
    '======================================================',
    `- 채팅창 출력 기준: ${chatCfg.maxSentenceLength}자 이하, 1문장 1줄, 가운데점 ${chatCfg.maxMiddleDotsPerSentence}회, AI 과장어 필터 ${aiToneCount}종 적용`,
    `- 공문서(.hwpx, .xlsx) 기준: ${profile.modes.official.maxSentenceLength}자 이하, 1문장 1줄, 가운데점 ${profile.modes.official.maxMiddleDotsPerSentence}회, 부사 0회`,
    `- 기술 문서 기준: ${profile.modes.tech.maxSentenceLength}자 이하, 가운데점 ${profile.modes.tech.maxMiddleDotsPerSentence}회, 부사 0회`,
    `- 누적 통계: 감사 ${profile.stats?.totalAudits || 0}회 | 사후 Diff ${profile.stats?.totalDiffsHarvested || 0}건 | 문장 분할 학습 ${profile.stats?.totalSplitsHarvested || 0}건 | 강제 통과 ${profile.stats?.totalForcedPasses || 0}건 | 추적 스냅샷 ${snapshots.length}건`,
    `- 수렴 지표: 상태=${conv.status || 'initializing'}, 추세=${conv.trend || 'insufficient_data'}, 1차 통과율=${conv.firstPassPassRate != null ? `${(conv.firstPassPassRate * 100).toFixed(1)}%` : 'N/A'}, 평균 시도=${conv.avgRetriesPerDoc ?? 'N/A'}회, 최근10회 평균=${conv.recent10AvgScore ?? 'N/A'}점 (직전10회=${conv.prev10AvgScore ?? 'N/A'}점)`,
    `- RSI 폐루프: 스키마=${rsiHealth.schemaValid ? 'PASS' : 'FAIL'}, 세대=Gen ${rsiHealth.generation}, 자동반영=${rsiHealth.totalAutoApplied}건, 롤백=${rsiHealth.totalRollbacks}건(연속 ${rsiHealth.consecutiveRollbacks}회), 격리=${rsiHealth.rejectedMutationCount}건, 전역승인대기=${rsiHealth.pendingGlobalSyncCount}건`,
  ];

  const lenQueueDocs = new Set(
    (profile.lengthCalibrationQueue || []).map((q) => String(q?.pathKey || '').toLowerCase()).filter(Boolean)
  ).size;
  const diffsHarvested = profile.stats?.totalDiffsHarvested || 0;
  lines.push(
    `- 과적합 정규화 / 3단계 재평가: 길이 보정 큐=${lenQueueDocs}/${MIN_LENGTH_CALIBRATION_DOCS}문서 | 재평가 진행=Diff ${diffsHarvested}/20건, Gen ${rsiHealth.generation}/3`
  );

  if (profile.corpusCalibration?.lastCalibratedAt) {
    lines.push(
      `- 기준 코퍼스: ${profile.corpusCalibration.sampleDocCount}개 문서 (${profile.corpusCalibration.sampleSentenceCount}문장, P90 ${profile.corpusCalibration.measuredP90Length}자, 가운데점률 ${profile.corpusCalibration.measuredMiddleDotRate})`
    );
  } else {
    lines.push('- 기준 코퍼스: 미등록 (등록: node scripts/style-learn.js --calibrate <경로>)');
  }

  if (Array.isArray(profile.topViolations) && profile.topViolations.length > 0) {
    lines.push('- 최근성 감쇠 기준 상위 위반:');
    for (const v of profile.topViolations.slice(0, 5)) {
      lines.push(`  * [${v.code}] ${v.pattern} (누적 ${v.count}회, 가중치 ${v.weight ?? v.count})`);
    }
  }

  if (Array.isArray(profile.learnedExamples) && profile.learnedExamples.length > 0) {
    lines.push('- 학습된 사용자 대조 교정 예시:');
    for (const ex of profile.learnedExamples) {
      lines.push(`  * [${ex.signal}] "${ex.before}" -> "${ex.after}"`);
    }
  }

  const ready = (profile.promotionCandidates || []).filter(
    (c) => (c.count || 0) >= (profile.promotionThreshold || 3)
  );
  lines.push(`- 승격 대기 후보(3회+): ${ready.length}건`);
  for (const c of ready) {
    lines.push(`  * [${c.kind}] ${c.from} -> ${c.to || '삭제'} (${c.count}회)`);
  }

  if (Array.isArray(profile.falsePositiveAlerts) && profile.falsePositiveAlerts.length > 0) {
    lines.push(`- 오탐 경보(강제 통과 2회+): ${profile.falsePositiveAlerts.map((a) => `${a.code}:${a.pattern}(${a.forcedPassCount}회)`).join(', ')}`);
  }

  return lines.join('\n');
}

async function runCli() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] || '--status';

  if (cmd === '--harvest') {
    const res = await harvestPostEditDiffs();
    console.log(`[STYLE-LEARN] 사후 Diff 수집 완료: 변경 감지 ${res.harvestedCount}건`);
    for (const item of res.harvested) {
      console.log(
        `  - ${item.filePath} (삭제 부사 ${item.deletedAdverbs.length}, 가운데점 치환 ${item.dotRemovals.length}, 구문 치환 ${item.phraseReplacements.length}, 문장 분할 ${item.paragraphSplits})`
      );
    }
    return;
  }

  if (cmd === '--calibrate') {
    const targetPaths = argv.slice(1).filter((a) => !a.startsWith('-'));
    if (targetPaths.length === 0) {
      console.error('[ERROR] 사용법: node scripts/style-learn.js --calibrate <파일 또는 폴더 경로...>');
      process.exit(1);
    }
    const res = await calibrateFromCorpus(targetPaths);
    const skipMsg = res.skippedFiles && res.skippedFiles.length > 0 ? `, 건너뜀 ${res.skippedFiles.length}건` : '';
    console.log(`[STYLE-LEARN] 기준 코퍼스 보정 완료 (${res.filesAnalyzed}개 문서${skipMsg}, ${res.sentencesAnalyzed}문장)`);
    console.log(`  - 실측 평균 길이: ${res.measuredAvgLength}자, P90 길이: ${res.measuredP90Length}자, 가운데점 비율: ${res.measuredMiddleDotRate}/문장`);
    console.log(`  - 갱신된 공문서 기준: 최대 ${res.calibratedOfficialMaxLength}자, 가운데점 상한 ${res.calibratedOfficialMaxMiddleDots}회`);
    return;
  }

  if (cmd === '--evolve') {
    const testRollback = argv.includes('--test-rollback');
    const res = runRsiEvolutionCycle({ trigger: 'cli', injectFault: testRollback });
    console.log(
      `[STYLE-RSI] 계층형 진화 사이클 종료: status=${res.status} | Gen=${res.generation} | 자동반영=${res.applied.length}건 | 격리=${res.rejected.length}건 | 롤백=${res.rolledBack}`
    );
    if (res.rolledBack) {
      console.log(
        `  - [ROLLBACK GUARD] 실패 게이트=${res.failedGate} | SHA-256 일치=${res.preHash === res.postHash} (${res.postHash.slice(0, 12)})`
      );
      for (const f of (res.failures || []).slice(0, 5)) {
        console.log(`    * ${f}`);
      }
    }
    for (const a of res.applied) {
      console.log(`  - [AUTO-APPLY Tier1] [${a.kind}] ${a.from} -> ${a.to || '적용'} (${a.source})`);
    }
    for (const r of res.rejected) {
      console.log(`  - [QUARANTINE] [${r.kind}] ${r.from} (게이트=${r.failedGate})`);
    }
    return;
  }

  if (cmd === '--rollback') {
    const genArg = argv[1] && !argv[1].startsWith('-') ? Number(argv[1]) : null;
    const res = rollbackEvolutionGeneration(Number.isFinite(genArg) ? genArg : null);
    if (!res.rolledBack) {
      console.error(`[STYLE-RSI] 롤백 불가: ${res.reason}`);
      process.exit(1);
    }
    console.log(
      `[STYLE-RSI] 세대 Gen ${res.restoredFromGeneration} 직전 스냅샷으로 복원 완료 (SHA-256=${res.restoredHash.slice(0, 12)})`
    );
    return;
  }

  if (cmd === '--promote') {
    const noGlobal = argv.includes('--no-global');
    const res = promoteCandidates({ syncGlobal: !noGlobal });
    console.log(
      `[STYLE-LEARN] 영구 규칙 승격 완료: 신규 ${res.promotedCount}건, 대기열 동기화 ${res.globalSyncedFromQueue || 0}건 (회귀 차단 ${res.rejectedForRegression.length}건, 글로벌 동기화: ${res.globalSynced ? '완료' : '생략'})`
    );
    for (const p of res.promoted) {
      console.log(`  - [승격] [${p.kind}] ${p.from} -> ${p.to || '금지'} (${p.count}회 확인)`);
    }
    for (const r of res.rejectedForRegression) {
      console.warn(`  - [회귀 차단] [${r.kind}] ${r.from}: 골든 벤치마크 정밀도 저하 감지로 승격 보류`);
    }
    return;
  }

  if (cmd === '--dismiss') {
    const pattern = argv[1];
    if (!pattern) {
      console.error('[ERROR] 사용법: node scripts/style-learn.js --dismiss <후보 표현>');
      process.exit(1);
    }
    const res = dismissCandidate(pattern);
    console.log(`[STYLE-LEARN] 후보 기각 완료: "${res.pattern}" (제거 ${res.dismissedCount}건, 향후 자동 무시 등록)`);
    return;
  }

  if (cmd === '--autofix') {
    const filePath = argv[1];
    if (!filePath || !fs.existsSync(filePath)) {
      console.error('[ERROR] 사용법: node scripts/style-learn.js --autofix <파일 경로> [--output <사본 경로>]');
      process.exit(1);
    }
    const outIdx = argv.indexOf('--output');
    const outputPath = outIdx >= 0 ? argv[outIdx + 1] : null;
    const raw = fs.readFileSync(filePath, 'utf8');
    const res = autofixMarkdownText(raw, { filePath });
    console.log(
      `[STYLE-AUTOFIX] ${filePath}: 교정 줄 ${res.changedCount}건 | 위반 ${res.beforeViolations} -> ${res.afterViolations} | 점수 ${res.beforeScore} -> ${res.afterScore}`
    );
    for (const ch of res.changes.slice(0, 15)) {
      console.log(`  L${ch.line} BEFORE: ${ch.before}`);
      console.log(`  L${ch.line} AFTER : ${ch.after}`);
    }
    if (outputPath) {
      if (path.resolve(outputPath) === path.resolve(filePath)) {
        console.error('[ERROR] Rule O 보호: 원본 파일 덮어쓰기를 금지함. 별도 --output 경로를 지정함.');
        process.exit(1);
      }
      fs.writeFileSync(outputPath, res.fixedText, 'utf8');
      console.log(`[STYLE-AUTOFIX] 비파괴 교정 사본 저장 완료: ${outputPath}`);
    }
    return;
  }

  if (cmd === '--audit-chat') {
    const rawArg = argv.slice(1).filter((a) => !a.startsWith('--')).join(' ');
    const recordFlag = argv.includes('--record');
    let chatText = rawArg;
    if (!chatText && !process.stdin.isTTY) {
      chatText = fs.readFileSync(0, 'utf8');
    }
    if (!chatText || !chatText.trim()) {
      console.error('[ERROR] 사용법: node scripts/style-learn.js --audit-chat "<채팅 응답 텍스트>" [--record]');
      process.exit(1);
    }
    const profile = loadStyleProfile();
    const res = evaluateStyle(chatText, { mode: 'chat', profile });
    if (recordFlag) {
      recordAuditHistory({
        filePath: 'chat://response',
        mode: 'chat',
        toolName: 'chat_audit',
        attempt: 1,
        eventType: 'final',
        forcedPass: false,
        evaluation: res,
      });
    }
    console.log(`[RWSE CHAT AUDIT] mode=chat | valid=${res.valid} | score=${res.metrics.score}/100 | violations=${res.violationCount}`);
    for (const v of res.violations.slice(0, 15)) {
      console.log(`  - L${v.line} [${v.code}] ${v.matched}: ${v.suggestion}`);
      if (v.candidateRewrite) {
        console.log(`    ↳ 제안: ${v.candidateRewrite}`);
      }
    }
    process.exit(res.valid ? 0 : 1);
  }

  if (cmd === '--snapshot') {
    const filePath = argv[1];
    if (!filePath) {
      console.error('[ERROR] 사용법: node scripts/style-learn.js --snapshot <파일 경로> [--mode official|tech]');
      process.exit(1);
    }
    const modeIdx = argv.indexOf('--mode');
    const mode = modeIdx >= 0 ? argv[modeIdx + 1] : undefined;
    const snap = await recordSnapshot({ filePath, mode, source: 'cli' });
    console.log(`[STYLE-LEARN] 스냅샷 기록 완료: ${snap.filePath} (${snap.paragraphCount}문단, 점수 ${snap.metrics.score}/100)`);
    return;
  }

  // --status or --report
  const profile = loadStyleProfile();
  const snapshots = readJsonSafe(SNAPSHOTS_PATH, []);
  console.log(buildDiagnosticReport(profile, snapshots));
}

if (require.main === module) {
  runCli().catch((err) => {
    console.error('[STYLE-LEARN ERROR]', err.message);
    process.exit(1);
  });
}

module.exports = {
  SNAPSHOTS_PATH,
  HISTORY_PATH,
  EVOLUTION_LOG_PATH,
  GLOBAL_STYLE_RULE_PATH,
  RECENCY_DECAY_LAMBDA,
  readJsonSafe,
  writeJsonAtomic,
  maskPipaText,
  extractParagraphsFromMarkdown,
  extractParagraphsFromHwpx,
  extractParagraphsFromXlsx,
  extractParagraphsFromFile,
  recomputeTelemetryAndConvergence,
  recordAuditHistory,
  recordSnapshot,
  extractLcsReplacements,
  diffParagraphLists,
  harvestPostEditDiffs,
  calibrateFromCorpus,
  promoteCandidates,
  dismissCandidate,
  autofixMarkdownText,
  buildSessionContextMessage,
  buildDiagnosticReport,
};
