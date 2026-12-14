import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import JSZip from 'jszip';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const rsiModule = require('../scripts/rsi_evaluator.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const learnModule = require('../scripts/style-learn.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const hookModule = require('../scripts/style-hook.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const styleRsiModule = require('../scripts/style-rsi.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const syncRulesModule = require('../scripts/sync-rules.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const harnessModule = require('../scripts/run-harness.js');

const {
  evaluateStyle,
  evaluateText,
  suggestLineRewrite,
  runRwseBenchmarkSuite,
  runLegacyRsiBenchmarkSuite,
  inferDocMode,
  loadStyleProfile,
  isClauseEndingCompressionConflict,
} = rsiModule;
const {
  recordSnapshot,
  recordAuditHistory,
  harvestPostEditDiffs,
  calibrateFromCorpus,
  promoteCandidates,
  dismissCandidate,
  autofixMarkdownText,
  buildSessionContextMessage,
  buildDiagnosticReport,
} = learnModule;
const { handleHookPayload, applyEditsWithChangedLines, MAX_BLOCK_ATTEMPTS } = hookModule;
const {
  runRsiEvolutionCycle,
  rollbackEvolutionGeneration,
  validateStyleProfileIntegrity,
  loadEvolutionLog,
  MIN_LENGTH_CALIBRATION_DOCS,
  MAX_LENGTH_STEP_PER_GEN,
} = styleRsiModule;
const { auditGovernanceAndSkillDocs } = syncRulesModule;
const { validateRwseRsiIntegrity } = harnessModule;

async function createSampleHwpx(filePath: string, paragraphs: string[]) {
  const zip = new JSZip();
  const pXml = paragraphs
    .map((text) => `<hp:p><hp:run><hp:t>${text}</hp:t></hp:run></hp:p>`)
    .join('');
  zip.file(
    'Contents/section0.xml',
    `<?xml version="1.0" encoding="UTF-8"?><hs:sec xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section">${pXml}</hs:sec>`
  );
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(filePath, buf);
}

async function createSampleXlsx(filePath: string, cells: string[]) {
  const zip = new JSZip();
  const siXml = cells
    .map((text) => `<si><t>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</t></si>`)
    .join('');
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${siXml}</sst>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData/></worksheet>'
  );
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  fs.writeFileSync(filePath, buf);
}

describe('VITAL Recursive Writing Style Engine (RWSE v2.0)', () => {
  let tmpDir: string;
  let profilePath: string;
  let snapshotsPath: string;
  let historyPath: string;
  let evolutionLogPath: string;
  let statePath: string;
  let globalRulePath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vital-rwse-v2-test-'));
    profilePath = path.join(tmpDir, 'WRITING_STYLE_PROFILE.json');
    snapshotsPath = path.join(tmpDir, 'WRITING_STYLE_SNAPSHOTS.json');
    historyPath = path.join(tmpDir, 'WRITING_STYLE_HISTORY.json');
    evolutionLogPath = path.join(tmpDir, 'WRITING_STYLE_EVOLUTION_LOG.json');
    statePath = path.join(tmpDir, 'hook-state.json');
    globalRulePath = path.join(tmpDir, 'korean-writing-style.md');

    const baseProfile = loadStyleProfile();
    baseProfile.modes.official.maxSentenceLength = 55;
    baseProfile.modes.official.maxMiddleDotsPerSentence = 0;
    baseProfile.modes.official.maxMiddleDotsPerLine = 0;
    baseProfile.learnedAdverbs = [];
    baseProfile.learnedReplacements = [];
    baseProfile.learnedExamples = [];
    baseProfile.dismissedCandidates = [];
    baseProfile.pendingGlobalSync = [];
    baseProfile.rejectedMutations = [];
    baseProfile.promotionCandidates = [];
    baseProfile.lengthCalibrationQueue = [];
    baseProfile.topViolations = [];
    baseProfile.falsePositiveAlerts = [];
    baseProfile.stats = {
      totalAudits: 0,
      totalDiffsHarvested: 0,
      totalSplitsHarvested: 0,
      totalForcedPasses: 0,
    };
    baseProfile.rsi = {
      generation: 0,
      totalAutoApplied: 0,
      totalRollbacks: 0,
      consecutiveRollbacks: 0,
      lastEvolutionAt: null,
    };
    fs.writeFileSync(profilePath, JSON.stringify(baseProfile, null, 2), 'utf8');
    fs.writeFileSync(snapshotsPath, '[]', 'utf8');
    fs.writeFileSync(historyPath, '[]', 'utf8');
    fs.writeFileSync(globalRulePath, '# 한국어 문체 가이드라인\n\n기본 본문.\n', 'utf8');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('1. RWSE v2.0 Evaluator (L_dot, L_adverb, L_len, L_multi, L_redundancy, L_ignore_unclosed, Rewriter & Golden Benchmark)', () => {
    it('passes the 24-case golden adversarial benchmark (benchmark_rwse_dataset.json) and 10-case legacy RSI benchmark 100%', () => {
      const bench = runRwseBenchmarkSuite({ profilePath, silent: true });
      expect(bench.passed).toBe(true);
      expect(bench.passCount).toBe(24);
      expect(bench.total).toBe(24);
      expect(bench.failures).toEqual([]);

      const legacyBench = runLegacyRsiBenchmarkSuite({ profilePath, silent: true });
      expect(legacyBench.passed).toBe(true);
      expect(legacyBench.idealPassed).toBe(10);
      expect(legacyBench.negativeDetected).toBe(10);
    });

    it('exempts Hanja nouns ending in yo (개요, 필요, 소요, 수요) from L_ling while still blocking polite yo endings', () => {
      const safeOfficial = [
        '□ 사업 개요',
        '- 예산 소요 및 사전 검토 필요',
        '- 2026년 교육수요 분석 및 불필요 항목 정비',
      ].join('\n');
      const safeStyle = evaluateStyle(safeOfficial, { mode: 'official', profilePath });
      expect(safeStyle.valid).toBe(true);
      expect(safeStyle.violationCount).toBe(0);
      expect(evaluateText(safeOfficial).valid).toBe(true);

      const politeText = [
        '- 오늘 안에 검토해 주세요.',
        '- 회의 일정을 정리했어요.',
      ].join('\n');
      const politeStyle = evaluateStyle(politeText, { mode: 'official', profilePath });
      expect(politeStyle.valid).toBe(false);
      expect(politeStyle.violations.every((v: { code: string }) => v.code === 'L_ling')).toBe(true);
      expect(evaluateText(politeText).valid).toBe(false);
    });

    it('detects L_multi (2+ sentences on one official line), L_redundancy, L_ignore_unclosed, and generates deterministic rewrite hints', () => {
      const badOfficial = [
        '- 사업을 3월에 착수함. 예산은 5월에 정산함.',
        '- 행사 기간 동안 신규 부스를 매우 효과적으로 새로 신설함.',
        '<!-- style-ignore-start -->',
        '- 닫히지 않은 예외 구간임.',
      ].join('\n');

      const res = evaluateStyle(badOfficial, { mode: 'official', profilePath });
      expect(res.valid).toBe(false);
      const codes = new Set(res.violations.map((v: { code: string }) => v.code));
      expect(codes.has('L_multi')).toBe(true);
      expect(codes.has('L_redundancy')).toBe(true);
      expect(codes.has('L_adverb')).toBe(true);
      expect(codes.has('L_ignore_unclosed')).toBe(true);

      const rewritten = suggestLineRewrite(
        '- 행사 기간 동안 시·도 기획·운영을 매우 효과적으로 새로 신설함.',
        loadStyleProfile(profilePath),
        'official'
      );
      expect(rewritten).toContain('시·도');
      expect(rewritten).toContain('기간에');
      expect(rewritten).toContain('신설함');
      expect(rewritten).not.toContain('매우');
      expect(rewritten).not.toContain('효과적으로');
      expect(rewritten).not.toContain('기획·운영');
    });

    it('retains 100% legacy evaluateText() compatibility and official vs tech mode routing', () => {
      expect(inferDocMode('AGENTS.md')).toBe('tech');
      expect(inferDocMode('.agents/skills/vital-hwpx-docgen/SKILL.md')).toBe('tech');
      expect(inferDocMode('scratch/draft_policy.md')).toBe('official');
      expect(inferDocMode('D:/Desktop/2026_추진계획.hwpx')).toBe('official');

      expect(evaluateText('예산 집행 내역을 점검하고 잔액을 확정함.').valid).toBe(true);
      expect(evaluateText('죄송합니다. 확인하시기 바랍니다.').valid).toBe(false);
    });
  });

  describe('2. Hook Engine v2.0 (Exact edit_file Span Tracking, 3-Retry Gate, Stop Bypass Catch & Loop Guard)', () => {
    it('catches duplicate bad lines inserted via edit_file (fixing naive Set diff bug)', async () => {
      const targetPath = path.join(tmpDir, 'official_edit_test.md');
      const initial = [
        '## ▣ 추진 계획',
        '- 기존 기획·운영 항목을 유지함.',
        '- 후속 점검을 완료함.',
      ].join('\n');
      fs.writeFileSync(targetPath, initial, 'utf8');

      const editRes = applyEditsWithChangedLines(initial, [
        {
          Target: '- 후속 점검을 완료함.',
          Replacement: '- 후속 점검을 완료함.\n- 기존 기획·운영 항목을 유지함.',
        },
      ]);
      expect(editRes.targetLines).toContain(4);

      const preRes = await handleHookPayload(
        {
          hookEventName: 'PreToolUse',
          conversationId: 'conv-dup-edit',
          toolCall: {
            name: 'edit_file',
            args: {
              Path: targetPath,
              Target: '- 후속 점검을 완료함.',
              Replacement: '- 후속 점검을 완료함.\n- 기존 기획·운영 항목을 유지함.',
            },
          },
        },
        { statePath, learnPaths: { profilePath, snapshotsPath, historyPath } }
      );
      expect(preRes.decision).toBe('deny');
      expect(preRes.reason).toContain('L4');
      expect(preRes.reason).toContain('제안:');
    });

    it('blocks bad .md writes up to 3 attempts with rewrite suggestions and allows attempt 4 with forced_pass', async () => {
      const draftPath = path.join(tmpDir, 'scratch_policy_draft.md');
      const badContent = '- 예산을 매우 효율적으로 집행하고 기획·운영·평가를 추진함.\n';
      const learnPaths = { profilePath, snapshotsPath, historyPath };

      for (let attempt = 1; attempt <= MAX_BLOCK_ATTEMPTS; attempt++) {
        const res = await handleHookPayload(
          {
            hookEventName: 'PreToolUse',
            conversationId: 'conv-retry-v2',
            toolCall: { name: 'write_file', args: { Path: draftPath, Content: badContent } },
          },
          { statePath, learnPaths }
        );
        expect(res.decision).toBe('deny');
        expect(res.reason).toContain(`${attempt}/${MAX_BLOCK_ATTEMPTS}`);
        expect(res.reason).toContain('↳ 제안:');
      }

      const fallbackRes = await handleHookPayload(
        {
          hookEventName: 'PreToolUse',
          conversationId: 'conv-retry-v2',
          toolCall: { name: 'write_file', args: { Path: draftPath, Content: badContent } },
        },
        { statePath, learnPaths }
      );
      expect(fallbackRes.decision).toBe('allow');
      expect(loadStyleProfile(profilePath).stats.totalForcedPasses).toBe(1);
    });

    it('catches run_command HWPX/MD bypasses in Stop hook once and respects continuationActive loop guard', async () => {
      const bypassHwpx = path.join(tmpDir, 'bypass_plan.hwpx');
      await createSampleHwpx(bypassHwpx, [
        '사업 기획·운영·평가를 매우 효과적으로 추진함.',
      ]);
      const learnPaths = { profilePath, snapshotsPath, historyPath };

      // Simulate run_command writing an HWPX bypassing PreToolUse
      const postRes = await handleHookPayload(
        {
          hookEventName: 'PostToolUse',
          conversationId: 'conv-stop-test',
          cwd: tmpDir,
          toolCall: {
            name: 'run_command',
            args: { CommandLine: `python scratch/generate_new_hwpx.py --output "${bypassHwpx}" --markdown draft.md` },
          },
        },
        { statePath, learnPaths }
      );
      expect(postRes).toEqual({});

      // First Stop (continuationActive: false) must force continuation
      const stopRes1 = await handleHookPayload(
        {
          hookEventName: 'Stop',
          conversationId: 'conv-stop-test',
          terminationReason: 'NO_TOOL_CALL',
          continuationActive: false,
        },
        { statePath, learnPaths }
      );
      expect(stopRes1.decision).toBe('continue');
      expect(stopRes1.reason).toContain('RWSE 최종 감수 게이트');
      expect(stopRes1.reason).toContain('bypass_plan.hwpx');

      // Second Stop with continuationActive: true must NEVER loop
      const stopRes2 = await handleHookPayload(
        {
          hookEventName: 'Stop',
          conversationId: 'conv-stop-test',
          terminationReason: 'NO_TOOL_CALL',
          continuationActive: true,
        },
        { statePath, learnPaths }
      );
      expect(stopRes2).toEqual({});
    });

    it('extracts internal OUTPUT_PATH .hwpx from executed Python build scripts while excluding TEMPLATE_PATH and stale files', async () => {
      const templateHwpx = path.join(tmpDir, 'template_base.hwpx');
      const outputHwpx = path.join(tmpDir, 'final_report.hwpx');
      const staleHwpx = path.join(tmpDir, 'stale_output.hwpx');
      await createSampleHwpx(templateHwpx, ['원본 템플릿 기획·운영·평가 문단임.']);
      await createSampleHwpx(outputHwpx, ['신규 생성 산출물 기획·운영·평가를 매우 빠르게 추진함.']);
      await createSampleHwpx(staleHwpx, ['오래된 과거 산출물 문단임.']);

      // Make staleHwpx older than the 120s mtime window
      const staleTime = new Date(Date.now() - 10 * 60 * 1000);
      fs.utimesSync(staleHwpx, staleTime, staleTime);

      const pyScript = path.join(tmpDir, 'build_custom_doc.py');
      fs.writeFileSync(
        pyScript,
        [
          '# Auto-generated HWPX build script',
          `TEMPLATE_PATH = r"${templateHwpx}"`,
          `OUTPUT_PATH = r"${outputHwpx}"`,
          `OLD_OUT_PATH = r"${staleHwpx}"`,
          'print("Done")',
        ].join('\n'),
        'utf8'
      );

      const learnPaths = { profilePath, snapshotsPath, historyPath };
      await handleHookPayload(
        {
          hookEventName: 'PostToolUse',
          conversationId: 'conv-py-script',
          cwd: tmpDir,
          toolCall: {
            name: 'run_command',
            args: { CommandLine: `python "${pyScript}"` },
          },
        },
        { statePath, learnPaths }
      );

      const snaps = JSON.parse(fs.readFileSync(snapshotsPath, 'utf8'));
      expect(snaps).toHaveLength(1);
      expect(path.resolve(snaps[0].filePath)).toBe(path.resolve(outputHwpx));

      // Stop hook must audit the script-generated OUTPUT_PATH .hwpx
      const stopRes = await handleHookPayload(
        {
          hookEventName: 'Stop',
          conversationId: 'conv-py-script',
          terminationReason: 'NO_TOOL_CALL',
          continuationActive: false,
        },
        { statePath, learnPaths }
      );
      expect(stopRes.decision).toBe('continue');
      expect(stopRes.reason).toContain('final_report.hwpx');
    });

    it('tracks exact retry attempt counts across PreToolUse->PostToolUse without double-counting or inflating firstPassPassRate', async () => {
      const docPath = path.join(tmpDir, 'retry_accuracy.md');
      const learnPaths = { profilePath, snapshotsPath, historyPath };
      const badContent = '- 예산을 매우 효율적으로 집행함.\n';
      const goodContent = '- 예산을 집행함.\n';

      // Attempt 1 blocked by PreToolUse
      const pre1 = await handleHookPayload(
        {
          hookEventName: 'PreToolUse',
          conversationId: 'conv-acc',
          toolCall: { name: 'write_file', args: { Path: docPath, Content: badContent } },
        },
        { statePath, learnPaths }
      );
      expect(pre1.decision).toBe('deny');

      // Attempt 2 passes PreToolUse -> writes disk -> PostToolUse records attempt=2, eventType=final
      const pre2 = await handleHookPayload(
        {
          hookEventName: 'PreToolUse',
          conversationId: 'conv-acc',
          toolCall: { name: 'write_file', args: { Path: docPath, Content: goodContent } },
        },
        { statePath, learnPaths }
      );
      expect(pre2.decision).toBe('allow');
      fs.writeFileSync(docPath, goodContent, 'utf8');
      await handleHookPayload(
        {
          hookEventName: 'PostToolUse',
          conversationId: 'conv-acc',
          toolCall: { name: 'write_file', args: { Path: docPath, Content: goodContent } },
        },
        { statePath, learnPaths }
      );

      const history = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
      expect(history).toHaveLength(2);
      expect(history[0].eventType).toBe('retry_block');
      expect(history[0].attempt).toBe(1);
      expect(history[1].eventType).toBe('final');
      expect(history[1].attempt).toBe(2);
      expect(history[1].valid).toBe(true);

      const prof = loadStyleProfile(profilePath);
      expect(prof.convergence.firstPassPassRate).toBe(0);
      expect(prof.convergence.avgRetriesPerDoc).toBe(2);

      // Forced pass on attempt 4 must NOT duplicate recordAuditHistory in PostToolUse
      const forcedDoc = path.join(tmpDir, 'forced_once.md');
      for (let i = 1; i <= MAX_BLOCK_ATTEMPTS; i++) {
        await handleHookPayload(
          {
            hookEventName: 'PreToolUse',
            conversationId: 'conv-force-dedup',
            toolCall: { name: 'write_file', args: { Path: forcedDoc, Content: badContent } },
          },
          { statePath, learnPaths }
        );
      }
      const allow4 = await handleHookPayload(
        {
          hookEventName: 'PreToolUse',
          conversationId: 'conv-force-dedup',
          toolCall: { name: 'write_file', args: { Path: forcedDoc, Content: badContent } },
        },
        { statePath, learnPaths }
      );
      expect(allow4.decision).toBe('allow');
      fs.writeFileSync(forcedDoc, badContent, 'utf8');
      const countBeforePost = JSON.parse(fs.readFileSync(historyPath, 'utf8')).length;
      await handleHookPayload(
        {
          hookEventName: 'PostToolUse',
          conversationId: 'conv-force-dedup',
          toolCall: { name: 'write_file', args: { Path: forcedDoc, Content: badContent } },
        },
        { statePath, learnPaths }
      );
      const countAfterPost = JSON.parse(fs.readFileSync(historyPath, 'utf8')).length;
      expect(countAfterPost).toBe(countBeforePost);
    });
  });

  describe('3. External Recursive Learning v2.0 (LCS Exact Replacements, 1->2 Splits, Decay, Contrastive Few-Shot & Safe Promotion)', () => {
    it('extracts exact LCS dot replacements, 1->2 sentence splits, contrastive few-shot examples, and dismisses noisy candidates', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, globalRulePath };

      // 3 edited HWPX files where user replaces "기획·운영" -> "기획 및 운영" and splits a 64-char sentence into 2 short lines
      for (let idx = 1; idx <= 3; idx++) {
        const hwpxPath = path.join(tmpDir, `official_v2_${idx}.hwpx`);
        await createSampleHwpx(hwpxPath, [
          `제${idx}차 건강증진 사업 기획·운영 절차를 확정함.`,
          `강남구 보건행정과 건강증진팀은 상반기 사업 추진 실적을 점검하고 하반기 예산 집행 일정을 최종 확정함.`,
        ]);
        await recordSnapshot({ filePath: hwpxPath, mode: 'official', source: 'hwpx_build' }, learnPaths);

        await createSampleHwpx(hwpxPath, [
          `제${idx}차 건강증진 사업 기획 및 운영 절차를 확정함.`,
          `강남구 보건행정과 건강증진팀은 상반기 사업 추진 실적을 점검함.`,
          `하반기 예산 집행 일정을 최종 확정함.`,
        ]);
      }

      const harvest = await harvestPostEditDiffs(learnPaths);
      expect(harvest.harvestedCount).toBe(3);

      const prof = loadStyleProfile(profilePath);
      expect(prof.stats.totalSplitsHarvested).toBe(3);
      // Small-sample regularization: 3 docs (< 5) must queue observations without mutating global maxSentenceLength
      expect(prof.modes.official.maxSentenceLength).toBe(55);
      expect(prof.lengthCalibrationQueue).toHaveLength(3);

      const dotCandidate = prof.promotionCandidates.find(
        (c: { kind: string; from: string }) => c.kind === 'dot_removal' && c.from === '기획·운영'
      );
      expect(dotCandidate).toBeDefined();
      expect(dotCandidate.to).toBe('기획 및 운영');
      expect(dotCandidate.count).toBe(3);
      expect(dotCandidate.readyForPromotion).toBe(true);

      // Contrastive Before -> After examples should be stored and injected into SessionStart
      expect(prof.learnedExamples.length).toBeGreaterThanOrEqual(1);
      const ctxMsg = buildSessionContextMessage(prof);
      expect(ctxMsg).toContain('사용자 직접 교정 예시');
      expect(ctxMsg.length).toBeLessThanOrEqual(1200);

      // Test safe promotion passes golden RWSE benchmark
      const promoted = promoteCandidates({ syncGlobal: true }, learnPaths);
      expect(promoted.promotedCount).toBeGreaterThanOrEqual(1);
      expect(promoted.rejectedForRegression).toEqual([]);
      expect(promoted.globalSynced).toBe(true);

      // Test --dismiss suppresses future candidate re-addition
      dismissCandidate('테스트후보', learnPaths);
      const profAfterDismiss = loadStyleProfile(profilePath);
      expect(profAfterDismiss.dismissedCandidates.some((d: { from: string }) => d.from === '테스트후보')).toBe(true);
    });

    it('blocks unsafe promotion when a candidate would break positive cases in the golden RWSE benchmark (Safe RSI)', () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, globalRulePath };
      const prof = loadStyleProfile(profilePath);
      // Poison candidate: trying to ban "예산을" which appears in RWSE-POS-01 ("2026. 9. 14. 기준 예산을 편성함.")
      prof.promotionCandidates.push({
        kind: 'phrase_replacement',
        from: '예산을',
        to: '',
        count: 5,
        readyForPromotion: true,
        examples: [],
      });
      fs.writeFileSync(profilePath, JSON.stringify(prof, null, 2), 'utf8');

      const res = promoteCandidates({ syncGlobal: true, verifyBenchmark: true }, learnPaths);
      expect(res.promotedCount).toBe(0);
      expect(res.rejectedForRegression).toHaveLength(1);
      expect(res.rejectedForRegression[0].from).toBe('예산을');
    });

    it('tracks recency decay, convergence trend, false-positive alerts, gold corpus calibration, and non-destructive autofix', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath };

      // Seed 10 older low-score audits (including 2 forced passes on same pattern) then 10 recent clean audits
      for (let i = 0; i < 10; i++) {
        recordAuditHistory(
          {
            filePath: `old_${i}.md`,
            mode: 'official',
            attempt: i < 2 ? 4 : 2,
            forcedPass: i < 2,
            evaluation: {
              valid: false,
              violationCount: 3,
              metrics: { score: 70 },
              violations: [{ code: 'L_adverb', line: 1, matched: '매우' }],
            },
          },
          learnPaths
        );
      }
      for (let i = 0; i < 10; i++) {
        recordAuditHistory(
          {
            filePath: `new_${i}.md`,
            mode: 'official',
            attempt: 1,
            forcedPass: false,
            evaluation: { valid: true, violationCount: 0, metrics: { score: 100 }, violations: [] },
          },
          learnPaths
        );
      }

      const prof = loadStyleProfile(profilePath);
      expect(prof.convergence.trend).toBe('improving');
      expect(prof.convergence.recent10AvgScore).toBe(100);
      expect(prof.convergence.prev10AvgScore).toBe(70);
      expect(prof.falsePositiveAlerts.some((a: { pattern: string }) => a.pattern === '매우')).toBe(true);

      const report = buildDiagnosticReport(prof, []);
      expect(report).toContain('RWSE v2.1');
      expect(report).toContain('채팅창 출력 기준');
      expect(report).toContain('오탐 경보');

      // Non-destructive autofix test
      const fixRes = autofixMarkdownText(
        '## ▣ 테스트\n- 행사 기간 동안 기획·운영을 매우 효과적으로 새로 신설함.\n',
        { mode: 'official', profilePath }
      );
      expect(fixRes.changedCount).toBe(1);
      expect(fixRes.afterViolations).toBeLessThan(fixRes.beforeViolations);
      expect(fixRes.afterScore).toBeGreaterThan(fixRes.beforeScore);

      // Gold corpus calibration test
      const corpusDir = path.join(tmpDir, 'gold_corpus');
      fs.mkdirSync(corpusDir, { recursive: true });
      await createSampleHwpx(path.join(corpusDir, 'gold.hwpx'), [
        '사업 기간은 2026년 3월부터 11월까지로 정함.',
        '총사업비는 금50,000,000원으로 편성함.',
        '참여 대상은 강남구 거주 성인 500명임.',
      ]);
      const cal = await calibrateFromCorpus([corpusDir], { profilePath });
      expect(cal.filesAnalyzed).toBe(1);
      expect(cal.calibratedOfficialMaxMiddleDots).toBe(0);
    });
  });

  describe('4. Live 10 Governance Documents Purification Gate', () => {
    it('passes auditGovernanceAndSkillDocs() with 0 style violations across all 10 live governance documents', () => {
      const audit = auditGovernanceAndSkillDocs();
      expect(audit.passed).toBe(true);
      expect(audit.errors).toEqual([]);
      for (const stat of audit.docStats) {
        expect(stat.styleViolations).toBe(0);
      }
    });
  });

  describe('5. Tiered RSI Orchestrator, 4-Gate Verification, Auto-Rollback & Harness Wiring', () => {
    it('auto-evolves Tier 1 profile via SessionStart without touching global rules until explicit --promote', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, evolutionLogPath, globalRulePath };
      const prof = loadStyleProfile(profilePath);
      prof.promotionCandidates.push({
        kind: 'dot_removal',
        from: '기획·운영',
        to: '기획 및 운영',
        count: 3,
        readyForPromotion: true,
        examples: ['사업 기획·운영 -> 사업 기획 및 운영'],
      });
      prof.falsePositiveAlerts.push({
        code: 'L_ling',
        pattern: '요',
        forcedPassCount: 2,
        sampleContexts: ['전통 민요', '지역 민요'],
      });
      fs.writeFileSync(profilePath, JSON.stringify(prof, null, 2), 'utf8');

      const globalBefore = fs.readFileSync(globalRulePath, 'utf8');
      const sessionRes = await handleHookPayload(
        { hookEventName: 'SessionStart', conversationId: 'conv-rsi-session' },
        { statePath, learnPaths }
      );
      expect(sessionRes.injectSteps[0].systemMessage.systemMessage).toContain('전역 규칙 승인 대기');

      // Tier 1 profile updated automatically
      const updated = loadStyleProfile(profilePath);
      expect(updated.learnedReplacements.some((r: { from: string; active: boolean }) => r.from === '기획·운영' && r.active)).toBe(true);
      expect(updated.allowedYoEndings).toContain('민요');
      expect(updated.pendingGlobalSync.some((p: { from: string }) => p.from === '기획·운영')).toBe(true);
      expect(updated.rsi.generation).toBe(1);

      // Tier 2 global rule file MUST remain untouched before manual approval
      expect(fs.readFileSync(globalRulePath, 'utf8')).toBe(globalBefore);

      // Evolution log recorded committed generation with preSnapshot
      const evoLog = loadEvolutionLog(evolutionLogPath);
      expect(evoLog.summary.latestGeneration).toBe(1);
      expect(evoLog.generations[0].status).toBe('committed');
      expect(evoLog.generations[0].preSnapshot).toBeDefined();

      // Explicit --promote syncs queued Tier 1 rules to global rule file and clears pendingGlobalSync
      const promo = promoteCandidates({ syncGlobal: true }, learnPaths);
      expect(promo.globalSynced).toBe(true);
      expect(promo.globalSyncedFromQueue).toBe(1);
      expect(fs.readFileSync(globalRulePath, 'utf8')).toContain('기획·운영');
      expect(loadStyleProfile(profilePath).pendingGlobalSync).toEqual([]);
    });

    it('quarantines toxic candidates via Circuit Breaker, auto-rolls back on fault with exact SHA-256 parity, and supports manual rollback', () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, evolutionLogPath };
      const prof = loadStyleProfile(profilePath);
      // Poison candidate that breaks RWSE-POS-01 ("2026. 9. 14. 기준 예산을 편성함.")
      prof.promotionCandidates.push({
        kind: 'phrase_replacement',
        from: '예산을',
        to: '',
        count: 5,
        readyForPromotion: true,
        examples: [],
      });
      // Safe candidate that passes all 4 gates
      prof.promotionCandidates.push({
        kind: 'dot_removal',
        from: '점검·관리',
        to: '점검 및 관리',
        count: 3,
        readyForPromotion: true,
        examples: [],
      });
      fs.writeFileSync(profilePath, JSON.stringify(prof, null, 2), 'utf8');

      const evoRes = runRsiEvolutionCycle({ trigger: 'test' }, learnPaths);
      expect(evoRes.status).toBe('committed');
      expect(evoRes.applied.map((a: { from: string }) => a.from)).toContain('점검·관리');
      expect(evoRes.rejected.map((r: { from: string }) => r.from)).toContain('예산을');
      expect(loadStyleProfile(profilePath).rejectedMutations.some((r: { from: string }) => r.from === '예산을')).toBe(true);

      // Synthetic fault injection must auto-rollback to bit-exact preSnapshot SHA-256
      const preFaultProfile = loadStyleProfile(profilePath);
      const preFaultHash = crypto.createHash('sha256').update(JSON.stringify(preFaultProfile), 'utf8').digest('hex');
      const rbRes = runRsiEvolutionCycle({ trigger: 'test', injectFault: true }, learnPaths);
      expect(rbRes.status).toBe('rolled_back');
      expect(rbRes.rolledBack).toBe(true);
      expect(rbRes.preHash).toBe(preFaultHash);
      expect(rbRes.postHash).toBe(preFaultHash);
      expect(loadStyleProfile(profilePath).modes.official.maxSentenceLength).toBe(preFaultProfile.modes.official.maxSentenceLength);

      // Manual rollback restores Gen 1 preSnapshot (removing '점검·관리')
      const manualRb = rollbackEvolutionGeneration(1, learnPaths);
      expect(manualRb.rolledBack).toBe(true);
      expect(loadStyleProfile(profilePath).learnedReplacements.some((r: { from: string }) => r.from === '점검·관리')).toBe(false);
    });

    it('passes run-harness validateRwseRsiIntegrity() on live workspace and fails loudly on corrupted profile', () => {
      const liveCheck = validateRwseRsiIntegrity();
      expect(liveCheck.valid).toBe(true);
      expect(liveCheck.errorCount).toBe(0);
      expect(liveCheck.summary.hooksWired).toBe(true);
      expect(liveCheck.summary.rwse).toBe('24/24');
      expect(liveCheck.summary.rsi).toBe('10/10');

      const brokenProfilePath = path.join(tmpDir, 'BROKEN_PROFILE.json');
      const broken = loadStyleProfile(profilePath);
      broken.modes.official.maxSentenceLength = 5;
      fs.writeFileSync(brokenProfilePath, JSON.stringify(broken, null, 2), 'utf8');

      expect(validateStyleProfileIntegrity(broken).passed).toBe(false);
      const brokenCheck = validateRwseRsiIntegrity({ profilePath: brokenProfilePath });
      expect(brokenCheck.valid).toBe(false);
      expect(brokenCheck.errorCount).toBeGreaterThan(0);
    });

    it('gates official maxSentenceLength evolution behind >= 5 unique docs, 4-gate verification, and <= 3-char step cap', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, evolutionLogPath };

      // 4 unique docs split -> must NOT mutate maxSentenceLength directly or trigger RSI evolution
      for (let idx = 1; idx <= 4; idx++) {
        const hwpxPath = path.join(tmpDir, `len_reg_${idx}.hwpx`);
        await createSampleHwpx(hwpxPath, [
          `강남구 보건행정과 건강증진팀은 제${idx}차 추진 실적을 점검하고 하반기 예산 집행 계획을 확정함.`,
        ]);
        await recordSnapshot({ filePath: hwpxPath, mode: 'official', source: 'hwpx_build' }, learnPaths);
        await createSampleHwpx(hwpxPath, [
          `강남구 보건행정과 건강증진팀은 제${idx}차 추진 실적을 점검함.`,
          `하반기 예산 집행 계획을 확정함.`,
        ]);
      }

      await harvestPostEditDiffs(learnPaths);
      expect(loadStyleProfile(profilePath).modes.official.maxSentenceLength).toBe(55);
      expect(loadStyleProfile(profilePath).lengthCalibrationQueue).toHaveLength(4);
      const noOpEvo = runRsiEvolutionCycle({ trigger: 'test-under-min' }, learnPaths);
      expect(noOpEvo.status).toBe('no_op');
      expect(loadStyleProfile(profilePath).modes.official.maxSentenceLength).toBe(55);

      // 5th unique doc reaches MIN_LENGTH_CALIBRATION_DOCS -> gated evolution commits bounded step
      const fifthPath = path.join(tmpDir, 'len_reg_5.hwpx');
      await createSampleHwpx(fifthPath, [
        '강남구 보건행정과 건강증진팀은 제5차 추진 실적을 점검하고 하반기 예산 집행 계획을 확정함.',
      ]);
      await recordSnapshot({ filePath: fifthPath, mode: 'official', source: 'hwpx_build' }, learnPaths);
      await createSampleHwpx(fifthPath, [
        '강남구 보건행정과 건강증진팀은 제5차 추진 실적을 점검함.',
        '하반기 예산 집행 계획을 확정함.',
      ]);
      await harvestPostEditDiffs(learnPaths);
      expect(loadStyleProfile(profilePath).lengthCalibrationQueue).toHaveLength(MIN_LENGTH_CALIBRATION_DOCS);

      const evoRes = runRsiEvolutionCycle({ trigger: 'test-5-docs' }, learnPaths);
      expect(evoRes.status).toBe('committed');
      expect(evoRes.applied.some((a: { kind: string }) => a.kind === 'calibrate_official_max_length')).toBe(true);

      const after = loadStyleProfile(profilePath);
      expect(after.modes.official.maxSentenceLength).toBeLessThan(55);
      expect(55 - after.modes.official.maxSentenceLength).toBeLessThanOrEqual(MAX_LENGTH_STEP_PER_GEN);
      expect(after.lengthCalibrationQueue).toEqual([]);

      // Rollback must restore exact 55-char baseline
      const rb = rollbackEvolutionGeneration(evoRes.generation, learnPaths);
      expect(rb.rolledBack).toBe(true);
      expect(loadStyleProfile(profilePath).modes.official.maxSentenceLength).toBe(55);
    });

    it('blocks table-cell plain-ending compressions (-함 -> noun) across diff, RSI, and promote, and hardens corpus calibration', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, evolutionLogPath, globalRulePath };

      // 1. Unit assertions for Rule M ending conflict guard
      expect(isClauseEndingCompressionConflict('적용함', '적용')).toBe(true);
      expect(isClauseEndingCompressionConflict('을 확인함', '확인')).toBe(true);
      expect(isClauseEndingCompressionConflict('수의계약을 체결함', '수의계약 체결')).toBe(true);
      expect(isClauseEndingCompressionConflict('보안각서를 징구함', '보안각서 징구')).toBe(true);
      expect(isClauseEndingCompressionConflict('과업지시서에', '과업지시서상')).toBe(false);
      expect(isClauseEndingCompressionConflict('자문을 구함', '자문함')).toBe(false);
      expect(isClauseEndingCompressionConflict('기획·운영', '기획 및 운영')).toBe(false);

      // 2. Harvest stage filters table-cell ending compressions while keeping lexical substitutions
      const tableHwpx = path.join(tmpDir, 'table_audit.hwpx');
      await createSampleHwpx(tableHwpx, [
        '계약 체결 시 서울특별시 청렴계약이행 특수조건을 적용함.',
        '과업지시서에 키오스크, 소프트웨어, 안전매트 규격과 검수기준을 명시함.',
      ]);
      await recordSnapshot({ filePath: tableHwpx, mode: 'official', source: 'hwpx_build' }, learnPaths);
      await createSampleHwpx(tableHwpx, [
        '계약 체결 시 서울특별시 청렴계약이행 특수조건을 적용',
        '과업지시서상 키오스크, 소프트웨어, 안전매트 규격과 검수기준 명시',
      ]);
      await harvestPostEditDiffs(learnPaths);

      const afterHarvest = loadStyleProfile(profilePath);
      expect(afterHarvest.promotionCandidates.some((c: { from: string }) => c.from === '적용함')).toBe(false);
      expect(afterHarvest.promotionCandidates.some((c: { from: string }) => c.from === '검수기준을 명시함')).toBe(false);
      expect(afterHarvest.promotionCandidates.some((c: { from: string }) => c.from === '과업지시서에')).toBe(true);

      // 3. Even if manually injected with count >= 3, both RSI evolution and --promote must refuse it
      afterHarvest.promotionCandidates.push({
        kind: 'phrase_replacement',
        from: '적용함',
        to: '적용',
        count: 5,
        readyForPromotion: true,
        examples: [],
      });
      fs.writeFileSync(profilePath, JSON.stringify(afterHarvest, null, 2), 'utf8');

      const evoRes = runRsiEvolutionCycle({ trigger: 'test-ending-guard' }, learnPaths);
      expect(evoRes.status).toBe('no_op');
      const promoRes = promoteCandidates({ syncGlobal: true }, learnPaths);
      expect(promoRes.promotedCount).toBe(0);
      expect(promoRes.rejectedForRegression.some((r: { from: string }) => r.from === '적용함')).toBe(true);

      // 4. Corpus calibration skips corrupted/non-ZIP .hwpx and never loosens 0-middle-dot rule
      const corpusDir = path.join(tmpDir, 'mixed_corpus');
      fs.mkdirSync(corpusDir, { recursive: true });
      fs.writeFileSync(path.join(corpusDir, 'corrupt_legacy.hwpx'), 'NOT_A_ZIP_OLE_BINARY', 'utf8');
      await createSampleHwpx(path.join(corpusDir, 'legacy_dots.hwpx'), [
        '사업 기획·운영 절차를 확정함.',
        '예산 편성·집행 점검을 완료함.',
        '총사업비는 금50,000,000원으로 편성함.',
      ]);

      const cal = await calibrateFromCorpus([corpusDir], { profilePath });
      expect(cal.filesAnalyzed).toBe(1);
      expect(cal.skippedFiles).toHaveLength(1);
      expect(cal.calibratedOfficialMaxMiddleDots).toBe(0);
    });
  });

  describe('6. RWSE v2.1 Human-Like AI Tone Filter, XLSX Diff Learning & Chat Output Linkage', () => {
    it('blocks AI over-engineered jargon (L_ai_tone) in official & chat modes while leaving tech mode unaffected and protecting 2-digit dates', () => {
      const prof = loadStyleProfile(profilePath);
      const aiText = '- 사후관리 폐쇄루프를 구축하고 결정론적 룰셋을 적용함.\n';

      const chatEval = evaluateStyle(aiText, { mode: 'chat', profile: prof });
      expect(chatEval.valid).toBe(false);
      expect(chatEval.violations.some((v: { code: string }) => v.code === 'L_ai_tone')).toBe(true);

      const offEval = evaluateStyle(aiText, { mode: 'official', profile: prof });
      expect(offEval.valid).toBe(false);
      expect(offEval.violations.some((v: { code: string }) => v.code === 'L_ai_tone')).toBe(true);

      const rewritten = suggestLineRewrite(aiText, prof, 'chat');
      expect(rewritten).toContain('연계 체계');
      expect(rewritten).toContain('기준 기반');

      // Tech mode must not flag L_ai_tone so 10 governance docs stay zero-regression
      const techEval = evaluateStyle('- 사후관리 폐쇄루프를 구축함.\n', { mode: 'tech', profile: prof });
      expect(techEval.violations.some((v: { code: string }) => v.code === 'L_ai_tone')).toBe(false);

      // 2-digit abbreviated official dates ('26. 12. 16.) must NOT trigger L_multi
      const dateLine = "- 1단계 서울체력장 '26. 12. 16. 개소 예정임.";
      const dateEval = evaluateStyle(dateLine, { mode: 'official', profile: prof });
      expect(dateEval.valid).toBe(true);
    });

    it('extracts paragraphs and harvests post-edit diffs from .xlsx files via JSZip', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath };
      const xlsxPath = path.join(tmpDir, 'survey_draft.xlsx');
      expect(inferDocMode(xlsxPath)).toBe('official');

      await createSampleXlsx(xlsxPath, [
        '○ 분산된 보건소 건강 인프라(대사증후군·서울체력장·헬스체크업) 일원화\n○ 사후관리 폐쇄루프 구축',
      ]);
      await recordSnapshot({ filePath: xlsxPath, mode: 'official', source: 'xlsx_build' }, learnPaths);

      await createSampleXlsx(xlsxPath, [
        '○ 분산된 보건소 건강 인프라(대사증후군, 서울체력장, 헬스체크업) 일원화\n○ 사후관리 시스템 구축',
      ]);
      const harvest = await harvestPostEditDiffs(learnPaths);
      expect(harvest.harvestedCount).toBe(1);
      expect(harvest.harvested[0].dotRemovals.length).toBeGreaterThanOrEqual(1);
    });

    it('injects chat output rules into SessionStart context and audits assistantMessage in Stop hook with loop guard', async () => {
      const learnPaths = { profilePath, snapshotsPath, historyPath, evolutionLogPath };
      const prof = loadStyleProfile(profilePath);
      const ctxMsg = buildSessionContextMessage(prof);
      expect(ctxMsg).toContain('채팅창 출력(chat)');
      expect(ctxMsg).toContain('.xlsx');
      expect(ctxMsg.length).toBeLessThanOrEqual(1200);

      // Stop hook audits assistantMessage in chat mode when provided
      const stopFail = await handleHookPayload(
        {
          hookEventName: 'Stop',
          conversationId: 'conv-chat-audit',
          terminationReason: 'NO_TOOL_CALL',
          continuationActive: false,
          assistantMessage: '- 사후관리 폐쇄루프를 매우 효과적으로 구축함.',
        },
        { statePath, learnPaths }
      );
      expect(stopFail.decision).toBe('continue');
      expect(stopFail.reason).toContain('채팅 응답(chat)');

      // Loop guard prevents re-entry on continuationActive: true
      const stopGuard = await handleHookPayload(
        {
          hookEventName: 'Stop',
          conversationId: 'conv-chat-audit',
          terminationReason: 'NO_TOOL_CALL',
          continuationActive: true,
          assistantMessage: '- 사후관리 폐쇄루프를 매우 효과적으로 구축함.',
        },
        { statePath, learnPaths }
      );
      expect(stopGuard).toEqual({});
    });
  });
});
