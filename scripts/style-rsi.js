#!/usr/bin/env node
/**
 * scripts/style-rsi.js
 *
 * Tiered Recursive Self-Improvement (RSI) Orchestrator & Rollback Engine for VITAL RWSE.
 * - Tier 1 (Autonomous): mutates data/WRITING_STYLE_PROFILE.json only after passing 4 regression gates
 *   (Gate A: Profile Integrity, Gate B: RWSE 24-case Golden Benchmark,
 *    Gate C: Legacy RSI 10-case Benchmark, Gate D: 10 Live Governance Docs).
 * - Tier 2 (Human-Approved): queues promoted rules in profile.pendingGlobalSync without mutating
 *   global korean-writing-style.md until explicit `node scripts/style-learn.js --promote`.
 * - Rollback Guard & Circuit Breaker: snapshots pre-mutation profile with SHA-256 hash into
 *   data/WRITING_STYLE_EVOLUTION_LOG.json (20 generations rolling), auto-restores bit-exact preSnapshot
 *   on gate failure, and quarantines regressing mutations in profile.rejectedMutations.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {
  evaluateStyle,
  runRwseBenchmarkSuite,
  runLegacyRsiBenchmarkSuite,
  loadStyleProfile,
  isClauseEndingCompressionConflict,
  DEFAULT_ALLOWED_YO_ENDINGS,
  STYLE_PROFILE_PATH,
} = require('./rsi_evaluator');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const HISTORY_PATH = path.join(DATA_DIR, 'WRITING_STYLE_HISTORY.json');
const EVOLUTION_LOG_PATH = path.join(DATA_DIR, 'WRITING_STYLE_EVOLUTION_LOG.json');
const MAX_EVOLUTION_GENERATIONS = 20;
const MIN_LENGTH_CALIBRATION_DOCS = 5;
const MAX_LENGTH_STEP_PER_GEN = 3;

const GOVERNANCE_DOC_PATHS = [
  'AGENTS.md',
  '.agents/skills/vital-budget-audit/SKILL.md',
  '.agents/skills/vital-hwpx-docgen/SKILL.md',
  '.agents/skills/vital-festival-4way-sync/SKILL.md',
  '.agents/skills/vital-public-infographic/SKILL.md',
  '.agents/skills/vital-governance-ops/SKILL.md',
  '.agents/skills/vital-principles-os/SKILL.md',
  'docs/HWP_GENERATION_GUIDELINES.md',
  'docs/VLDS_DESIGN_SYSTEM.md',
  'docs/PERSONAL_INFO_PROTECTION_GUIDE.md',
];

const POLITE_YO_BLACKLIST = new Set([
  '해요', '세요', '어요', '아요', '예요', '네요', '군요', '까요', '나요',
  '래요', '대요', '거요', '지요', '게요', '드려요', '바라요', '주세요',
  '있어요', '없어요', '같아요', '돼요', '가요', '와요', '봐요', '줘요',
  '않아요', '했어요', '됐어요', '겠어요', '거든요', '잖아요', '을게요', '할게요',
]);

const POLITE_YO_SUFFIX_RE = /(?:해|세|어|아|예|네|군|까|나|래|대|거|지|게|려|주|봐|와|가|돼|있|없|같|겠|었|았|않|든|잖)요$/;

function readJsonSafe(filePath, fallback) {
  try {
    if (filePath && fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8').trim();
      if (raw) return JSON.parse(raw);
    }
  } catch (_err) {
    // Return fallback on malformed or missing JSON
  }
  return fallback;
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function defaultEvolutionLog() {
  return {
    version: '1.0.0',
    summary: {
      latestGeneration: 0,
      totalCommitted: 0,
      totalAutoApplied: 0,
      totalRollbacks: 0,
      consecutiveRollbacks: 0,
      lastEvolutionAt: null,
    },
    generations: [],
  };
}

function loadEvolutionLog(evolutionLogPath = EVOLUTION_LOG_PATH) {
  const raw = readJsonSafe(evolutionLogPath, null);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.generations)) {
    return defaultEvolutionLog();
  }
  return {
    version: raw.version || '1.0.0',
    summary: {
      ...defaultEvolutionLog().summary,
      ...(raw.summary && typeof raw.summary === 'object' ? raw.summary : {}),
    },
    generations: raw.generations,
  };
}

function isSafeYoNounCandidate(word) {
  if (!word || typeof word !== 'string') return false;
  if (!/^[가-힣]{1,2}요$/.test(word)) return false;
  if (POLITE_YO_BLACKLIST.has(word)) return false;
  if (POLITE_YO_SUFFIX_RE.test(word)) return false;
  return true;
}

/**
 * Gate A: Structural & bounded-parameter integrity check for WRITING_STYLE_PROFILE.json.
 */
function validateStyleProfileIntegrity(profile) {
  const errors = [];
  if (!profile || typeof profile !== 'object') {
    return { passed: false, errors: ['Profile must be a non-null object.'] };
  }

  const off = profile.modes?.official;
  const tech = profile.modes?.tech;
  if (!off || !tech) {
    errors.push('Profile modes.official and modes.tech are required.');
  } else {
    if (typeof off.maxSentenceLength !== 'number' || off.maxSentenceLength < 38 || off.maxSentenceLength > 65) {
      errors.push(`modes.official.maxSentenceLength out of bounds [38..65]: ${off.maxSentenceLength}`);
    }
    if (typeof tech.maxSentenceLength !== 'number' || tech.maxSentenceLength < 55 || tech.maxSentenceLength > 90) {
      errors.push(`modes.tech.maxSentenceLength out of bounds [55..90]: ${tech.maxSentenceLength}`);
    }
    if (typeof off.maxMiddleDotsPerSentence !== 'number' || off.maxMiddleDotsPerSentence < 0 || off.maxMiddleDotsPerSentence > 2) {
      errors.push(`modes.official.maxMiddleDotsPerSentence out of bounds [0..2]: ${off.maxMiddleDotsPerSentence}`);
    }
    if (typeof tech.maxMiddleDotsPerSentence !== 'number' || tech.maxMiddleDotsPerSentence < 0 || tech.maxMiddleDotsPerSentence > 2) {
      errors.push(`modes.tech.maxMiddleDotsPerSentence out of bounds [0..2]: ${tech.maxMiddleDotsPerSentence}`);
    }
    if (typeof off.maxSentencesPerLine !== 'number' || off.maxSentencesPerLine < 1 || off.maxSentencesPerLine > 2) {
      errors.push(`modes.official.maxSentencesPerLine out of bounds [1..2]: ${off.maxSentencesPerLine}`);
    }
    const chat = profile.modes?.chat;
    if (chat) {
      if (typeof chat.maxSentenceLength !== 'number' || chat.maxSentenceLength < 40 || chat.maxSentenceLength > 75) {
        errors.push(`modes.chat.maxSentenceLength out of bounds [40..75]: ${chat.maxSentenceLength}`);
      }
      if (typeof chat.maxMiddleDotsPerSentence !== 'number' || chat.maxMiddleDotsPerSentence < 0 || chat.maxMiddleDotsPerSentence > 2) {
        errors.push(`modes.chat.maxMiddleDotsPerSentence out of bounds [0..2]: ${chat.maxMiddleDotsPerSentence}`);
      }
      if (typeof chat.maxSentencesPerLine !== 'number' || chat.maxSentencesPerLine < 1 || chat.maxSentencesPerLine > 2) {
        errors.push(`modes.chat.maxSentencesPerLine out of bounds [1..2]: ${chat.maxSentencesPerLine}`);
      }
    }
  }
  if (profile.aiToneMap !== undefined && (!profile.aiToneMap || typeof profile.aiToneMap !== 'object' || Array.isArray(profile.aiToneMap))) {
    errors.push('Profile field "aiToneMap" must be a key-value map object.');
  }

  const requiredArrays = [
    'allowedMiddleDotPairs',
    'allowedYoEndings',
    'forbiddenAdverbs',
    'learnedAdverbs',
    'learnedReplacements',
    'promotionCandidates',
    'dismissedCandidates',
    'pendingGlobalSync',
    'rejectedMutations',
  ];
  for (const field of requiredArrays) {
    if (!Array.isArray(profile[field])) {
      errors.push(`Profile field "${field}" must be an array.`);
    }
  }

  if (Array.isArray(profile.allowedYoEndings)) {
    for (const w of profile.allowedYoEndings) {
      if (typeof w !== 'string' || !w.endsWith('요') || POLITE_YO_BLACKLIST.has(w)) {
        errors.push(`Unsafe allowedYoEndings entry detected: "${w}"`);
      }
    }
  }

  if (Array.isArray(profile.learnedReplacements)) {
    for (const r of profile.learnedReplacements) {
      if (!r || typeof r.from !== 'string' || !r.from.trim()) {
        errors.push('learnedReplacements contains empty "from" pattern.');
      } else if (r.active && r.from === r.to) {
        errors.push(`learnedReplacements no-op rule detected: "${r.from}" -> "${r.to}"`);
      }
    }
  }

  if (profile.lengthCalibrationQueue !== undefined && !Array.isArray(profile.lengthCalibrationQueue)) {
    errors.push('Profile field "lengthCalibrationQueue" must be an array.');
  }

  return { passed: errors.length === 0, errors };
}

/**
 * 4-Gate Regression Suite:
 * Gate A (Profile Schema) + Gate B (RWSE Golden 24) + Gate C (Legacy RSI 10) + Gate D (10 Governance Docs)
 */
function verifyProfileGates(profile, options = {}) {
  const gateResults = {
    gateA_schema: { passed: false, errors: [] },
    gateB_rwse: { passed: false, passCount: 0, total: 0, failures: [] },
    gateC_rsi: { passed: false, idealPassed: 0, negativeDetected: 0, total: 0, failures: [] },
    gateD_governance: { passed: true, checkedCount: 0, failures: [] },
  };

  // Gate A
  const schemaRes = validateStyleProfileIntegrity(profile);
  gateResults.gateA_schema = schemaRes;
  if (!schemaRes.passed) {
    return {
      passed: false,
      failedGate: 'gateA_schema',
      failures: schemaRes.errors,
      gateResults,
    };
  }

  // Gate B: RWSE Golden Benchmark
  try {
    const rwseRes = runRwseBenchmarkSuite({
      profile,
      benchmarkPath: options.rwseBenchmarkPath,
      silent: true,
    });
    gateResults.gateB_rwse = rwseRes;
    if (!rwseRes.passed) {
      return {
        passed: false,
        failedGate: 'gateB_rwse',
        failures: rwseRes.failures.map((f) => `${f.id}: ${f.reason}`),
        gateResults,
      };
    }
  } catch (err) {
    gateResults.gateB_rwse = { passed: false, passCount: 0, total: 0, failures: [{ id: 'ERROR', reason: err.message }] };
    return { passed: false, failedGate: 'gateB_rwse', failures: [err.message], gateResults };
  }

  // Gate C: Legacy RSI Benchmark
  try {
    const rsiRes = runLegacyRsiBenchmarkSuite({
      profile,
      benchmarkPath: options.rsiBenchmarkPath,
      silent: true,
    });
    gateResults.gateC_rsi = rsiRes;
    if (!rsiRes.passed) {
      return {
        passed: false,
        failedGate: 'gateC_rsi',
        failures: rsiRes.failures.map((f) => `${f.id}: ${f.reason}`),
        gateResults,
      };
    }
  } catch (err) {
    gateResults.gateC_rsi = { passed: false, idealPassed: 0, negativeDetected: 0, total: 0, failures: [{ id: 'ERROR', reason: err.message }] };
    return { passed: false, failedGate: 'gateC_rsi', failures: [err.message], gateResults };
  }

  // Gate D: 10 Governance Documents style zero-regression check
  if (options.checkGovernanceDocs !== false) {
    const govRoot = options.governanceRootDir || ROOT_DIR;
    const docList = Array.isArray(options.governanceDocs) ? options.governanceDocs : GOVERNANCE_DOC_PATHS;
    const govFailures = [];
    let checkedCount = 0;

    for (const relPath of docList) {
      const absPath = path.isAbsolute(relPath) ? relPath : path.join(govRoot, relPath);
      if (!fs.existsSync(absPath)) continue;
      checkedCount++;
      const content = fs.readFileSync(absPath, 'utf8');
      const res = evaluateStyle(content, { filePath: absPath, mode: 'tech', profile });
      if (!res.valid) {
        const sample = res.violations
          .slice(0, 3)
          .map((v) => `L${v.line}[${v.code}:${v.matched}]`)
          .join(', ');
        govFailures.push(`${relPath}: ${res.violationCount} violations (${sample})`);
      }
    }

    gateResults.gateD_governance = {
      passed: govFailures.length === 0,
      checkedCount,
      failures: govFailures,
    };
    if (govFailures.length > 0) {
      return {
        passed: false,
        failedGate: 'gateD_governance',
        failures: govFailures,
        gateResults,
      };
    }
  }

  return {
    passed: true,
    failedGate: null,
    failures: [],
    gateResults,
  };
}

/**
 * Step 1 (Diagnose): Identify safe Tier 1 mutation opportunities from promotion candidates
 * and false-positive alerts, skipping dismissed and circuit-broken (rejected) entries.
 */
function diagnoseRsiOpportunities(profile, _history = []) {
  const opportunities = [];
  const threshold = profile.promotionThreshold || 3;
  const dismissedSet = new Set((profile.dismissedCandidates || []).map((d) => d.from));
  const rejectedKeySet = new Set((profile.rejectedMutations || []).map((r) => r.key));
  const forbiddenSet = new Set([...(profile.forbiddenAdverbs || []), ...(profile.learnedAdverbs || [])]);
  const activeRepSet = new Set(
    (profile.learnedReplacements || []).filter((r) => r && r.active).map((r) => r.from)
  );
  const allowedYoSet = new Set(profile.allowedYoEndings || DEFAULT_ALLOWED_YO_ENDINGS);

  // 1. Promotion candidates meeting threshold -> Tier 1 learned rules
  for (const cand of profile.promotionCandidates || []) {
    if (!cand || !cand.from || (cand.count || 0) < threshold) continue;
    if (dismissedSet.has(cand.from)) continue;

    if (cand.kind === 'deleted_adverb') {
      const opKind = 'add_learned_adverb';
      const key = `${opKind}:${cand.from}`;
      if (forbiddenSet.has(cand.from) || rejectedKeySet.has(key)) continue;
      opportunities.push({
        key,
        kind: opKind,
        candidateKind: cand.kind,
        from: cand.from,
        to: '',
        count: cand.count,
        source: 'post_edit_diff',
      });
    } else if (cand.kind === 'dot_removal' || cand.kind === 'phrase_replacement') {
      if (cand.kind === 'phrase_replacement' && isClauseEndingCompressionConflict(cand.from, cand.to)) {
        continue;
      }
      const opKind = 'add_learned_replacement';
      const key = `${opKind}:${cand.from}`;
      if (activeRepSet.has(cand.from) || rejectedKeySet.has(key)) continue;
      opportunities.push({
        key,
        kind: opKind,
        candidateKind: cand.kind,
        from: cand.from,
        to: cand.to || '',
        count: cand.count,
        source: 'post_edit_diff',
      });
    }
  }

  // 1-B. Gated official maxSentenceLength calibration (requires >= MIN_LENGTH_CALIBRATION_DOCS unique docs)
  const rawLenQueue = Array.isArray(profile.lengthCalibrationQueue) ? profile.lengthCalibrationQueue : [];
  const byDoc = new Map();
  for (const item of rawLenQueue) {
    if (!item || typeof item.suggestedMaxLen !== 'number' || !Number.isFinite(item.suggestedMaxLen)) continue;
    const docKey = String(item.pathKey || item.filePath || '').trim().toLowerCase();
    if (!docKey) continue;
    byDoc.set(docKey, item.suggestedMaxLen);
  }
  if (byDoc.size >= MIN_LENGTH_CALIBRATION_DOCS) {
    const sortedTargets = [...byDoc.values()].sort((a, b) => a - b);
    const mid = Math.floor(sortedTargets.length / 2);
    const medianTarget =
      sortedTargets.length % 2 === 1
        ? sortedTargets[mid]
        : (sortedTargets[mid - 1] + sortedTargets[mid]) / 2;
    const currentMax = profile.modes?.official?.maxSentenceLength ?? 55;
    const emaTarget = Math.round(currentMax * 0.75 + medianTarget * 0.25);
    const stepDelta = Math.max(
      -MAX_LENGTH_STEP_PER_GEN,
      Math.min(MAX_LENGTH_STEP_PER_GEN, emaTarget - currentMax)
    );
    const nextMax = Math.max(38, Math.min(65, currentMax + stepDelta));
    const opKind = 'calibrate_official_max_length';
    const key = `${opKind}:${currentMax}->${nextMax}`;
    if (nextMax !== currentMax && !rejectedKeySet.has(key)) {
      opportunities.push({
        key,
        kind: opKind,
        from: String(currentMax),
        to: String(nextMax),
        count: byDoc.size,
        source: 'length_calibration_queue',
      });
    }
  }

  // 2. False-positive alerts -> prune noisy learned rules or safely expand allowedYoEndings
  for (const alert of profile.falsePositiveAlerts || []) {
    if (!alert || (alert.forcedPassCount || 0) < 2) continue;

    if (alert.code === 'L_adverb' && (profile.learnedAdverbs || []).includes(alert.pattern)) {
      const opKind = 'prune_learned_adverb';
      const key = `${opKind}:${alert.pattern}`;
      if (!rejectedKeySet.has(key)) {
        opportunities.push({
          key,
          kind: opKind,
          from: alert.pattern,
          to: '',
          count: alert.forcedPassCount,
          source: 'false_positive_alert',
        });
      }
    }

    if (
      alert.code === 'L_learned' &&
      (profile.learnedReplacements || []).some((r) => r && r.from === alert.pattern && r.active)
    ) {
      const opKind = 'prune_learned_replacement';
      const key = `${opKind}:${alert.pattern}`;
      if (!rejectedKeySet.has(key)) {
        opportunities.push({
          key,
          kind: opKind,
          from: alert.pattern,
          to: '',
          count: alert.forcedPassCount,
          source: 'false_positive_alert',
        });
      }
    }

    if (alert.code === 'L_ling' && String(alert.pattern || '').startsWith('요') && Array.isArray(alert.sampleContexts)) {
      const nounFreq = new Map();
      for (const ctx of alert.sampleContexts) {
        const m = String(ctx || '').match(/(?:^|[^가-힣])([가-힣]{1,2}요)(?:$|[^가-힣])/);
        if (m && isSafeYoNounCandidate(m[1])) {
          nounFreq.set(m[1], (nounFreq.get(m[1]) || 0) + 1);
        }
      }
      for (const [noun, freq] of nounFreq.entries()) {
        if (freq >= 2 && !allowedYoSet.has(noun)) {
          const opKind = 'add_allowed_yo_ending';
          const key = `${opKind}:${noun}`;
          if (!rejectedKeySet.has(key)) {
            opportunities.push({
              key,
              kind: opKind,
              from: noun,
              to: 'allow',
              count: freq,
              source: 'false_positive_alert',
            });
          }
        }
      }
    }
  }

  return opportunities;
}

function applySingleMutation(baseProfile, op) {
  const next = deepClone(baseProfile);
  next.learnedAdverbs = Array.isArray(next.learnedAdverbs) ? next.learnedAdverbs : [];
  next.learnedReplacements = Array.isArray(next.learnedReplacements) ? next.learnedReplacements : [];
  next.allowedYoEndings = Array.isArray(next.allowedYoEndings)
    ? next.allowedYoEndings
    : [...DEFAULT_ALLOWED_YO_ENDINGS];
  next.pendingGlobalSync = Array.isArray(next.pendingGlobalSync) ? next.pendingGlobalSync : [];
  next.promotionCandidates = Array.isArray(next.promotionCandidates) ? next.promotionCandidates : [];

  const nowIso = new Date().toISOString();

  if (op.kind === 'add_learned_adverb') {
    if (!next.learnedAdverbs.includes(op.from) && !(next.forbiddenAdverbs || []).includes(op.from)) {
      next.learnedAdverbs.push(op.from);
    }
    next.promotionCandidates = next.promotionCandidates.filter(
      (c) => !(c.kind === 'deleted_adverb' && c.from === op.from)
    );
    if (!next.pendingGlobalSync.some((p) => p.kind === 'deleted_adverb' && p.from === op.from)) {
      next.pendingGlobalSync.push({
        kind: 'deleted_adverb',
        from: op.from,
        to: '',
        count: op.count,
        queuedAt: nowIso,
      });
    }
  } else if (op.kind === 'add_learned_replacement') {
    const existing = next.learnedReplacements.find((r) => r.from === op.from);
    if (existing) {
      existing.to = op.to || existing.to;
      existing.count = Math.max(existing.count || 0, op.count || 0);
      existing.active = true;
      existing.autoPromotedAt = nowIso;
    } else {
      next.learnedReplacements.push({
        from: op.from,
        to: op.to || '',
        count: op.count || 3,
        active: true,
        autoPromotedAt: nowIso,
      });
    }
    next.promotionCandidates = next.promotionCandidates.filter(
      (c) => !((c.kind === 'dot_removal' || c.kind === 'phrase_replacement') && c.from === op.from)
    );
    if (!next.pendingGlobalSync.some((p) => p.from === op.from && (p.kind === 'dot_removal' || p.kind === 'phrase_replacement'))) {
      next.pendingGlobalSync.push({
        kind: op.candidateKind || 'phrase_replacement',
        from: op.from,
        to: op.to || '',
        count: op.count,
        queuedAt: nowIso,
      });
    }
  } else if (op.kind === 'prune_learned_adverb') {
    next.learnedAdverbs = next.learnedAdverbs.filter((w) => w !== op.from);
    next.pendingGlobalSync = next.pendingGlobalSync.filter((p) => !(p.kind === 'deleted_adverb' && p.from === op.from));
  } else if (op.kind === 'prune_learned_replacement') {
    for (const r of next.learnedReplacements) {
      if (r.from === op.from) r.active = false;
    }
    next.pendingGlobalSync = next.pendingGlobalSync.filter((p) => p.from !== op.from);
  } else if (op.kind === 'add_allowed_yo_ending') {
    if (!next.allowedYoEndings.includes(op.from)) {
      next.allowedYoEndings.push(op.from);
    }
  } else if (op.kind === 'calibrate_official_max_length') {
    const parsed = Number(op.to);
    if (Number.isFinite(parsed) && parsed >= 38 && parsed <= 65) {
      next.modes.official.maxSentenceLength = Math.round(parsed);
      next.lengthCalibrationQueue = [];
    }
  }

  return next;
}

/**
 * Full 5-Step Tiered RSI Evolution Cycle:
 * Diagnose -> Backup -> Mutate (Tier 1 only) -> Verify (4-Gate) -> Commit or Auto-Rollback.
 */
function runRsiEvolutionCycle(options = {}, paths = {}) {
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const historyPath = paths.historyPath || HISTORY_PATH;
  const evolutionLogPath = paths.evolutionLogPath || EVOLUTION_LOG_PATH;
  const trigger = options.trigger || 'cli';
  const injectFault = Boolean(options.injectFault);
  const gateOpts = {
    rwseBenchmarkPath: paths.rwseBenchmarkPath || paths.benchmarkPath,
    rsiBenchmarkPath: paths.rsiBenchmarkPath,
    checkGovernanceDocs: options.checkGovernanceDocs !== false,
    governanceRootDir: options.governanceRootDir || ROOT_DIR,
    governanceDocs: options.governanceDocs,
  };

  const currentProfile = loadStyleProfile(profilePath);
  const history = readJsonSafe(historyPath, []);
  const log = loadEvolutionLog(evolutionLogPath);
  const opportunities = diagnoseRsiOpportunities(currentProfile, history);

  // Fast O(1) exit when no mutation candidates exist and no rollback test is requested
  if (opportunities.length === 0 && !injectFault) {
    return {
      status: 'no_op',
      generation: log.summary.latestGeneration || currentProfile.rsi?.generation || 0,
      applied: [],
      rejected: [],
      rolledBack: false,
      preHash: sha256(JSON.stringify(currentProfile)),
      postHash: sha256(JSON.stringify(currentProfile)),
      profile: currentProfile,
    };
  }

  const nowIso = new Date().toISOString();
  const preSnapshot = deepClone(currentProfile);
  const preHash = sha256(JSON.stringify(preSnapshot));

  let workingProfile = deepClone(currentProfile);
  workingProfile.rejectedMutations = Array.isArray(workingProfile.rejectedMutations)
    ? workingProfile.rejectedMutations
    : [];

  const applied = [];
  const rejected = [];

  for (const op of opportunities) {
    const tentative = applySingleMutation(workingProfile, op);
    const gate = verifyProfileGates(tentative, gateOpts);
    if (gate.passed) {
      workingProfile = tentative;
      applied.push(op);
    } else {
      rejected.push({
        ...op,
        failedGate: gate.failedGate,
        failures: gate.failures.slice(0, 5),
      });
      // Circuit breaker: quarantine failing mutation and remove from active queue
      if (!workingProfile.rejectedMutations.some((r) => r.key === op.key)) {
        workingProfile.rejectedMutations.push({
          key: op.key,
          kind: op.kind,
          from: op.from,
          failedGate: gate.failedGate,
          reason: gate.failures[0] || 'gate_failed',
          rejectedAt: nowIso,
        });
      }
      workingProfile.promotionCandidates = (workingProfile.promotionCandidates || []).filter(
        (c) => c.from !== op.from
      );
    }
  }

  // Optional synthetic fault injection strictly for `--test-rollback` verification
  if (injectFault) {
    workingProfile.modes.official.maxSentenceLength = 5;
  }

  // Final post-aggregation verification before committing
  const finalGate = verifyProfileGates(workingProfile, gateOpts);
  if (!finalGate.passed) {
    // Bit-exact rollback to preSnapshot
    writeJsonAtomic(profilePath, preSnapshot);
    const restoredRaw = loadStyleProfile(profilePath);
    const restoredHash = sha256(JSON.stringify(preSnapshot));

    const rollbackGen = (log.summary.latestGeneration || 0) + 1;
    if (!injectFault) {
      log.summary.totalRollbacks += 1;
      log.summary.consecutiveRollbacks += 1;
    }
    log.summary.lastEvolutionAt = nowIso;
    log.generations.push({
      generation: rollbackGen,
      status: 'rolled_back',
      syntheticTest: injectFault,
      trigger: injectFault ? `${trigger}:test-rollback` : trigger,
      timestamp: nowIso,
      preHash,
      postHash: restoredHash,
      failedGate: finalGate.failedGate,
      failures: finalGate.failures.slice(0, 5),
      appliedAttempted: applied.map((a) => ({ kind: a.kind, from: a.from, to: a.to })),
      rejected: rejected.map((r) => ({ kind: r.kind, from: r.from, failedGate: r.failedGate })),
      preSnapshot,
    });
    log.generations = log.generations.slice(-MAX_EVOLUTION_GENERATIONS);
    writeJsonAtomic(evolutionLogPath, log);

    return {
      status: 'rolled_back',
      generation: rollbackGen,
      applied: [],
      rejected,
      rolledBack: true,
      failedGate: finalGate.failedGate,
      failures: finalGate.failures,
      preHash,
      postHash: restoredHash,
      profile: restoredRaw,
    };
  }

  // Commit verified Tier 1 profile atomically
  const nextGen = (log.summary.latestGeneration || workingProfile.rsi?.generation || 0) + 1;
  workingProfile.rsi = {
    generation: nextGen,
    totalAutoApplied: (workingProfile.rsi?.totalAutoApplied || 0) + applied.length,
    totalRollbacks: log.summary.totalRollbacks,
    consecutiveRollbacks: 0,
    lastEvolutionAt: nowIso,
  };
  workingProfile.updatedAt = nowIso;
  writeJsonAtomic(profilePath, workingProfile);

  const postHash = sha256(JSON.stringify(workingProfile));
  log.summary.latestGeneration = nextGen;
  log.summary.totalCommitted += 1;
  log.summary.totalAutoApplied += applied.length;
  log.summary.consecutiveRollbacks = 0;
  log.summary.lastEvolutionAt = nowIso;
  log.generations.push({
    generation: nextGen,
    status: applied.length > 0 ? 'committed' : 'quarantined',
    trigger,
    timestamp: nowIso,
    preHash,
    postHash,
    applied: applied.map((a) => ({ kind: a.kind, from: a.from, to: a.to, source: a.source })),
    rejected: rejected.map((r) => ({ kind: r.kind, from: r.from, failedGate: r.failedGate })),
    gateSummary: {
      rwse: `${finalGate.gateResults.gateB_rwse.passCount}/${finalGate.gateResults.gateB_rwse.total}`,
      rsi: `${finalGate.gateResults.gateC_rsi.idealPassed}/${finalGate.gateResults.gateC_rsi.total}`,
      governanceDocs: finalGate.gateResults.gateD_governance.checkedCount,
    },
    preSnapshot,
  });
  log.generations = log.generations.slice(-MAX_EVOLUTION_GENERATIONS);
  writeJsonAtomic(evolutionLogPath, log);

  return {
    status: applied.length > 0 ? 'committed' : 'quarantined',
    generation: nextGen,
    applied,
    rejected,
    rolledBack: false,
    preHash,
    postHash,
    gateResults: finalGate.gateResults,
    profile: workingProfile,
  };
}

/**
 * Manual rollback to a specific generation's preSnapshot (or latest committed generation).
 */
function rollbackEvolutionGeneration(targetGenId = null, paths = {}) {
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const evolutionLogPath = paths.evolutionLogPath || EVOLUTION_LOG_PATH;
  const log = loadEvolutionLog(evolutionLogPath);

  const candidates = log.generations.filter(
    (g) => g && (g.status === 'committed' || g.status === 'quarantined') && g.preSnapshot
  );
  if (candidates.length === 0) {
    return { rolledBack: false, reason: '복원 가능한 커밋 세대 스냅샷이 없음.' };
  }

  const target =
    targetGenId !== null && targetGenId !== undefined
      ? candidates.find((g) => Number(g.generation) === Number(targetGenId))
      : candidates[candidates.length - 1];

  if (!target) {
    return { rolledBack: false, reason: `지정 세대(${targetGenId}) 스냅샷을 찾을 수 없음.` };
  }

  const gateCheck = validateStyleProfileIntegrity(target.preSnapshot);
  if (!gateCheck.passed) {
    return {
      rolledBack: false,
      reason: `복원 스냅샷 무결성 오류: ${gateCheck.errors.join('; ')}`,
    };
  }

  const nowIso = new Date().toISOString();
  writeJsonAtomic(profilePath, target.preSnapshot);
  const restoredHash = sha256(JSON.stringify(target.preSnapshot));

  log.summary.totalRollbacks += 1;
  log.summary.lastEvolutionAt = nowIso;
  log.generations.push({
    generation: target.generation,
    status: 'manual_rollback',
    trigger: 'cli:rollback',
    timestamp: nowIso,
    preHash: target.postHash,
    postHash: restoredHash,
    restoredFromGeneration: target.generation,
  });
  log.generations = log.generations.slice(-MAX_EVOLUTION_GENERATIONS);
  writeJsonAtomic(evolutionLogPath, log);

  return {
    rolledBack: true,
    restoredFromGeneration: target.generation,
    restoredHash,
    profile: target.preSnapshot,
  };
}

function getRsiHealthSummary(paths = {}) {
  const profilePath = paths.profilePath || STYLE_PROFILE_PATH;
  const evolutionLogPath = paths.evolutionLogPath || EVOLUTION_LOG_PATH;
  const profile = loadStyleProfile(profilePath);
  const log = loadEvolutionLog(evolutionLogPath);
  const schemaCheck = validateStyleProfileIntegrity(profile);

  return {
    schemaValid: schemaCheck.passed,
    schemaErrors: schemaCheck.errors,
    generation: log.summary.latestGeneration || profile.rsi?.generation || 0,
    totalCommitted: log.summary.totalCommitted || 0,
    totalAutoApplied: log.summary.totalAutoApplied || profile.rsi?.totalAutoApplied || 0,
    totalRollbacks: log.summary.totalRollbacks || 0,
    consecutiveRollbacks: log.summary.consecutiveRollbacks || 0,
    pendingGlobalSyncCount: (profile.pendingGlobalSync || []).length,
    rejectedMutationCount: (profile.rejectedMutations || []).length,
    lastEvolutionAt: log.summary.lastEvolutionAt || profile.rsi?.lastEvolutionAt || null,
  };
}

module.exports = {
  EVOLUTION_LOG_PATH,
  GOVERNANCE_DOC_PATHS,
  POLITE_YO_BLACKLIST,
  MAX_EVOLUTION_GENERATIONS,
  MIN_LENGTH_CALIBRATION_DOCS,
  MAX_LENGTH_STEP_PER_GEN,
  validateStyleProfileIntegrity,
  diagnoseRsiOpportunities,
  verifyProfileGates,
  runRsiEvolutionCycle,
  rollbackEvolutionGeneration,
  getRsiHealthSummary,
  loadEvolutionLog,
  isSafeYoNounCandidate,
};
