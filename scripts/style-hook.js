#!/usr/bin/env node
/**
 * scripts/style-hook.js
 *
 * Antigravity Lifecycle Hook Handler for VITAL Recursive Writing Style Engine (RWSE v2.0)
 * Handles:
 * - SessionStart: harvests post-edit diffs (read-only) & injects live profile + contrastive examples
 * - PreToolUse (write_file|edit_file): blocks .md writes with style violations up to 3 attempts
 *   with exact edit-span line tracking and deterministic candidate rewrite hints
 * - PostToolUse (write_file|edit_file|run_command): records snapshots, telemetry & turn-touched files
 * - Stop: single-shot loop-guarded final audit catching run_command bypasses or unresolved writes
 */

const fs = require('fs');
const path = require('path');
const { evaluateStyle, inferDocMode, loadStyleProfile } = require('./rsi_evaluator');
const {
  readJsonSafe,
  writeJsonAtomic,
  extractParagraphsFromHwpx,
  extractParagraphsFromXlsx,
  recordAuditHistory,
  recordSnapshot,
  harvestPostEditDiffs,
  buildSessionContextMessage,
} = require('./style-learn');
const { runRsiEvolutionCycle } = require('./style-rsi');

const ROOT_DIR = path.resolve(__dirname, '..');
const STATE_PATH = path.join(ROOT_DIR, '.agents', '.style-hook-state.json');
const MAX_BLOCK_ATTEMPTS = 3;
const RETRY_TTL_MS = 15 * 60 * 1000;
const SCRIPT_OUTPUT_MAX_AGE_MS = 120 * 1000;
const SCRIPT_MAX_READ_BYTES = 200 * 1024;
const INPUT_VAR_NAME_RE = /(?:TEMPLATE|TMPL|INPUT|SRC|SOURCE|BASE|REF|ORIG|SAMPLE|EXAMPLE)/i;
const OUTPUT_VAR_NAME_RE = /(?:OUTPUT|OUT|DEST|DST|RESULT|TARGET|SAVE|FINAL|GENERATED|BUILT|EXPORT)/i;

function normalizePath(p) {
  return path.resolve(String(p || '')).replace(/\\/g, '/').toLowerCase();
}

function isAuditableMarkdownPath(filePath) {
  if (!filePath) return false;
  const norm = normalizePath(filePath);
  if (!norm.endsWith('.md')) return false;
  if (
    norm.includes('/node_modules/') ||
    norm.includes('/.git/') ||
    norm.includes('/data/backups/') ||
    norm.includes('/.next/') ||
    norm.includes('/out/')
  ) {
    return false;
  }
  return true;
}

/**
 * Computes exact changed line numbers in `patched` by tracking every edit's
 * character offset and replacement line span (immune to duplicate-line skipping).
 */
function applyEditsWithChangedLines(existingText, edits) {
  let patched = String(existingText || '');
  const changedLineSet = new Set();

  for (const ed of edits) {
    const target = String(ed?.Target ?? '');
    const replacement = String(ed?.Replacement ?? '');
    if (!target || !patched.includes(target)) continue;

    let searchFrom = 0;
    while (true) {
      const idx = patched.indexOf(target, searchFrom);
      if (idx === -1) break;

      const beforePrefix = patched.slice(0, idx);
      const startLine = beforePrefix.split(/\r?\n/).length;
      const repLineCount = replacement.split(/\r?\n/).length;

      patched = patched.slice(0, idx) + replacement + patched.slice(idx + target.length);
      for (let ln = startLine; ln < startLine + repLineCount; ln++) {
        changedLineSet.add(ln);
      }
      searchFrom = idx + replacement.length;
    }
  }

  return {
    content: patched,
    targetLines: changedLineSet.size > 0 ? [...changedLineSet].sort((a, b) => a - b) : null,
  };
}

function simulateToolWrite(toolName, args) {
  const filePath = args?.Path || args?.path;
  if (!filePath) return null;

  if (toolName === 'write_file') {
    const content = String(args.Content ?? args.content ?? '');
    if (args.Append && fs.existsSync(filePath)) {
      const prev = fs.readFileSync(filePath, 'utf8');
      const next = prev + content;
      const startLine = prev.split(/\r?\n/).length;
      const addedCount = content.split(/\r?\n/).length;
      const targetLines = [];
      for (let ln = startLine; ln <= startLine + addedCount; ln++) targetLines.push(ln);
      return { filePath, content: next, targetLines };
    }
    return { filePath, content, targetLines: null };
  }

  if (toolName === 'edit_file') {
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    const edits = Array.isArray(args.Edits)
      ? args.Edits
      : args.Target !== undefined
      ? [{ Target: args.Target, Replacement: args.Replacement ?? '' }]
      : [];

    const { content, targetLines } = applyEditsWithChangedLines(existing, edits);
    return { filePath, content, targetLines };
  }

  return null;
}

function loadHookState(statePath = STATE_PATH) {
  const raw = readJsonSafe(statePath, { attempts: {}, turnTouchedFiles: {} });
  const now = Date.now();
  const prunedAttempts = {};
  for (const [k, v] of Object.entries(raw.attempts || {})) {
    if (v && now - (v.updatedAt || 0) < RETRY_TTL_MS) {
      prunedAttempts[k] = v;
    }
  }
  const prunedTouched = {};
  for (const [convId, entry] of Object.entries(raw.turnTouchedFiles || {})) {
    if (entry && now - (entry.updatedAt || 0) < RETRY_TTL_MS && Array.isArray(entry.files)) {
      prunedTouched[convId] = entry;
    }
  }
  return { attempts: prunedAttempts, turnTouchedFiles: prunedTouched };
}

function saveHookState(state, statePath = STATE_PATH) {
  try {
    writeJsonAtomic(statePath, state);
  } catch (_err) {
    // Non-fatal
  }
}

function recordTurnTouchedFile(state, convId, filePath, viaCommand = false) {
  if (!filePath) return;
  const abs = path.resolve(filePath);
  const existing = state.turnTouchedFiles[convId]?.files || [];
  const norm = normalizePath(abs);
  const prevIdx = existing.findIndex((f) => normalizePath(f.path) === norm);
  const item = { path: abs, viaCommand: Boolean(viaCommand), touchedAt: Date.now() };
  if (prevIdx >= 0) {
    existing[prevIdx] = item;
  } else {
    existing.push(item);
  }
  state.turnTouchedFiles[convId] = {
    files: existing.slice(-20),
    updatedAt: Date.now(),
  };
}

function isRecentlyModifiedFile(filePath, maxAgeMs = SCRIPT_OUTPUT_MAX_AGE_MS, ignoreMtime = false) {
  if (!filePath || !fs.existsSync(filePath)) return false;
  if (ignoreMtime) return true;
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    return Date.now() - stat.mtimeMs <= maxAgeMs;
  } catch (_err) {
    return false;
  }
}

function resolveCandidateFilePath(rawPath, searchDirs = []) {
  const cleaned = String(rawPath || '').trim();
  if (!cleaned || /[{}<>|?*]/.test(cleaned)) return null;
  if (path.isAbsolute(cleaned)) {
    return fs.existsSync(cleaned) ? path.resolve(cleaned) : null;
  }
  for (const dir of searchDirs) {
    if (!dir) continue;
    const candidate = path.resolve(dir, cleaned);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Statically extracts output .hwpx paths declared inside executed .py / .js build scripts
 * while excluding template/input/source variables and enforcing a recent-mtime guard.
 */
function extractScriptHwpxOutputs(scriptPath, options = {}) {
  const cwd = options.cwd || ROOT_DIR;
  const maxAgeMs = options.maxAgeMs ?? SCRIPT_OUTPUT_MAX_AGE_MS;
  const ignoreMtime = Boolean(options.ignoreMtime);

  const resolvedScript = resolveCandidateFilePath(scriptPath, [cwd, ROOT_DIR]);
  if (!resolvedScript) return [];

  try {
    const stat = fs.statSync(resolvedScript);
    if (!stat.isFile() || stat.size > SCRIPT_MAX_READ_BYTES) return [];
  } catch (_err) {
    return [];
  }

  const content = fs.readFileSync(resolvedScript, 'utf8');
  const scriptDir = path.dirname(resolvedScript);
  const lines = content.split(/\r?\n/);
  const found = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

    // Pattern 1: Explicit output variable assignment (e.g. OUTPUT_PATH = r"D:\Desktop\out.hwpx" or out.xlsx)
    const assignRe = /(?:^|[^\w])([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:r|f|rf|fr|u)?["']([^"'\r\n]+\.(?:hwpx|xlsx))["']/gi;
    let m;
    while ((m = assignRe.exec(line)) !== null) {
      const varName = m[1];
      const rawTarget = m[2];
      if (INPUT_VAR_NAME_RE.test(varName)) continue;
      if (!OUTPUT_VAR_NAME_RE.test(varName)) continue;
      const absTarget = resolveCandidateFilePath(rawTarget, [scriptDir, cwd, ROOT_DIR]);
      if (absTarget && isRecentlyModifiedFile(absTarget, maxAgeMs, ignoreMtime)) {
        found.push(absTarget);
      }
    }

    // Pattern 2: Direct write call (ZipFile(..., 'w'), .save(...), write_hwpx(...))
    if (!INPUT_VAR_NAME_RE.test(line)) {
      const writeCallRe = /(?:ZipFile|save|write_hwpx)\s*\(\s*(?:r|f|rf|fr|u)?["']([^"'\r\n]+\.(?:hwpx|xlsx))["']([^)]*)\)/gi;
      while ((m = writeCallRe.exec(line)) !== null) {
        const rawTarget = m[1];
        const restArgs = m[2] || '';
        if (/["']r[b]?["']/.test(restArgs)) continue;
        const absTarget = resolveCandidateFilePath(rawTarget, [scriptDir, cwd, ROOT_DIR]);
        if (absTarget && isRecentlyModifiedFile(absTarget, maxAgeMs, ignoreMtime)) {
          found.push(absTarget);
        }
      }
    }
  }

  return [...new Set(found)];
}

function extractHwpxPathsFromToolOutput(toolOutput, options = {}) {
  if (!toolOutput || typeof toolOutput !== 'string') return [];
  const cwd = options.cwd || ROOT_DIR;
  const maxAgeMs = options.maxAgeMs ?? SCRIPT_OUTPUT_MAX_AGE_MS;
  const ignoreMtime = Boolean(options.ignoreMtime);
  const found = [];
  const lines = toolOutput.split(/\r?\n/);

  for (const line of lines) {
    if (/(?:TEMPLATE|원본|입력|읽기|source|input)/i.test(line)) continue;
    const pathRe = /([A-Za-z]:[\\/][^"'\r\n<>|?*]+\.(?:hwpx|xlsx))/gi;
    let m;
    while ((m = pathRe.exec(line)) !== null) {
      const absTarget = resolveCandidateFilePath(m[1], [cwd, ROOT_DIR]);
      if (absTarget && isRecentlyModifiedFile(absTarget, maxAgeMs, ignoreMtime)) {
        found.push(absTarget);
      }
    }
  }

  return [...new Set(found)];
}

function extractOutputPathsFromCommand(commandLine, options = {}) {
  const cmd = String(commandLine || '');
  const found = [];

  // 1. --output / -o <file.hwpx|file.xlsx|file.md>
  const outRe = /(?:--output|-o)\s+(?:["']([^"']+\.(?:hwpx|xlsx|md))["']|([^\s"'`]+\.(?:hwpx|xlsx|md)))/gi;
  let m;
  while ((m = outRe.exec(cmd)) !== null) {
    found.push(m[1] || m[2]);
  }

  // 2. Shell redirection or PowerShell Set-Content / Out-File targeting .md
  const psOutRe = /(?:Set-Content|Out-File|Add-Content)\s+(?:-Path\s+)?(?:["']([^"']+\.md)["']|([^\s"'`]+\.md))/gi;
  while ((m = psOutRe.exec(cmd)) !== null) {
    found.push(m[1] || m[2]);
  }

  const redirRe = /(?:>>?)\s*(?:["']([^"']+\.md)["']|([^\s"'`;|]+\.md))/gi;
  while ((m = redirRe.exec(cmd)) !== null) {
    found.push(m[1] || m[2]);
  }

  // 3. Executed Python/Node scripts with internal OUTPUT_PATH constants
  const scriptRe = /(?:python3?|py|node)\s+(?:-[a-zA-Z0-9]+\s+)*(?:"([^"]+\.(?:py|js))"|'([^']+\.(?:py|js))'|([^\s"'`;|]+\.(?:py|js)))/gi;
  while ((m = scriptRe.exec(cmd)) !== null) {
    const scriptArg = m[1] || m[2] || m[3];
    if (!scriptArg) continue;
    const scriptOutputs = extractScriptHwpxOutputs(scriptArg, options);
    found.push(...scriptOutputs);
  }

  // 4. Optional tool stdout path fallback (when host includes command output)
  if (options.toolOutput) {
    found.push(...extractHwpxPathsFromToolOutput(options.toolOutput, options));
  }

  return [...new Set(found)];
}

function extractHwpxOutputFromCommand(commandLine) {
  const cmd = String(commandLine || '');
  if (!/generate_(?:new|weekly)_hwpx\.py/i.test(cmd)) return null;
  const quotedMatch = cmd.match(/--output\s+["']([^"']+\.hwpx)["']/i);
  if (quotedMatch) return quotedMatch[1];
  const bareMatch = cmd.match(/--output\s+([^\s"'`]+\.hwpx)/i);
  if (bareMatch) return bareMatch[1];
  return null;
}

function formatDenialReason(filePath, evaluation, attempt) {
  const base = path.basename(filePath);
  const topLines = evaluation.violations
    .slice(0, 8)
    .map((v) => {
      let line = `- L${v.line} [${v.code}] ${v.matched}: ${v.suggestion}`;
      if (v.candidateRewrite) {
        line += `\n  ↳ 제안: ${v.candidateRewrite}`;
      }
      return line;
    })
    .join('\n');
  const more =
    evaluation.violationCount > 8 ? `\n- 외 ${evaluation.violationCount - 8}건 추가 위반` : '';
  return [
    `[RWSE 문체 게이트 차단 ${attempt}/${MAX_BLOCK_ATTEMPTS}] ${base} (mode=${evaluation.mode}, 위반 ${evaluation.violationCount}건)`,
    topLines + more,
    '가운데점, 불필요 부사, 중첩어, 장문, 1줄 다중 문장을 교정해 다시 작성함(법령 원문 인용은 <!-- style-ignore --> 사용 가능).',
  ].join('\n');
}

async function handleHookPayload(payload, options = {}) {
  const eventName = payload?.hookEventName || '';
  const statePath = options.statePath || STATE_PATH;
  const learnPaths = options.learnPaths || {};
  const convId = payload?.conversationId || 'default';

  if (eventName === 'SessionStart') {
    let profile = loadStyleProfile(learnPaths.profilePath);
    try {
      const harvestRes = await harvestPostEditDiffs(learnPaths);
      profile = harvestRes.profile || profile;
    } catch (_err) {
      // Proceed with existing profile
    }
    try {
      const evoRes = runRsiEvolutionCycle(
        {
          trigger: 'SessionStart',
          checkGovernanceDocs: options.checkGovernanceDocs !== false,
          governanceRootDir: options.governanceRootDir,
        },
        learnPaths
      );
      if (evoRes && evoRes.profile) {
        profile = evoRes.profile;
      }
    } catch (_err) {
      // Never block SessionStart on RSI evolution failure
    }
    const msg = buildSessionContextMessage(profile);
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: msg,
          },
        },
      ],
    };
  }

  if (eventName === 'PreToolUse') {
    const toolName = payload?.toolCall?.name || '';
    const args = payload?.toolCall?.args || {};
    if (toolName !== 'write_file' && toolName !== 'edit_file') {
      return { decision: 'allow' };
    }

    const sim = simulateToolWrite(toolName, args);
    if (!sim || !isAuditableMarkdownPath(sim.filePath)) {
      return { decision: 'allow' };
    }

    if (toolName === 'edit_file' && sim.targetLines === null) {
      return { decision: 'allow' };
    }

    const isHistoricalLog =
      /engineering\s+(?:report|milestones)\.md$/i.test(sim.filePath) && toolName === 'write_file';
    if (isHistoricalLog) {
      return { decision: 'allow' };
    }

    const mode = inferDocMode(sim.filePath);
    const profile = loadStyleProfile(learnPaths.profilePath);
    const evaluation = evaluateStyle(sim.content, {
      filePath: sim.filePath,
      mode,
      profile,
      targetLines: sim.targetLines,
    });

    const key = `${convId}::${normalizePath(sim.filePath)}`;
    const state = loadHookState(statePath);

    if (evaluation.valid) {
      if (state.attempts[key]) {
        const prevCount = state.attempts[key].count || 0;
        if (prevCount > 0) {
          state.attempts[key] = {
            count: prevCount,
            resolvedAttempt: prevCount + 1,
            forcedPassRecorded: false,
            updatedAt: Date.now(),
          };
        } else {
          delete state.attempts[key];
        }
        saveHookState(state, statePath);
      }
      return { decision: 'allow' };
    }

    const nextAttempt = (state.attempts[key]?.count || 0) + 1;
    if (nextAttempt <= MAX_BLOCK_ATTEMPTS) {
      state.attempts[key] = {
        count: nextAttempt,
        resolvedAttempt: null,
        forcedPassRecorded: false,
        updatedAt: Date.now(),
      };
      saveHookState(state, statePath);
      recordAuditHistory(
        {
          filePath: sim.filePath,
          mode,
          toolName,
          attempt: nextAttempt,
          eventType: 'retry_block',
          forcedPass: false,
          evaluation,
        },
        learnPaths
      );
      return {
        decision: 'deny',
        reason: formatDenialReason(sim.filePath, evaluation, nextAttempt),
      };
    }

    // Exceeded 3 retries: prevent infinite deadlock and record forced_pass telemetry once
    state.attempts[key] = {
      count: nextAttempt,
      resolvedAttempt: nextAttempt,
      forcedPassRecorded: true,
      updatedAt: Date.now(),
    };
    saveHookState(state, statePath);
    recordAuditHistory(
      {
        filePath: sim.filePath,
        mode,
        toolName,
        attempt: nextAttempt,
        eventType: 'final',
        forcedPass: true,
        evaluation,
      },
      learnPaths
    );
    return { decision: 'allow' };
  }

  if (eventName === 'PostToolUse') {
    if (payload?.error) {
      return {};
    }
    const toolName = payload?.toolCall?.name || '';
    const args = payload?.toolCall?.args || {};

    if (toolName === 'write_file' || toolName === 'edit_file') {
      const filePath = args.Path || args.path;
      const isHistoricalLog = /engineering\s+(?:report|milestones)\.md$/i.test(String(filePath || ''));
      if (isAuditableMarkdownPath(filePath) && fs.existsSync(filePath)) {
        const mode = inferDocMode(filePath);
        const profile = loadStyleProfile(learnPaths.profilePath);

        const key = `${convId}::${normalizePath(filePath)}`;
        const state = loadHookState(statePath);
        const attemptEntry = state.attempts[key];
        const resolvedAttempt =
          attemptEntry?.resolvedAttempt || (attemptEntry?.count ? attemptEntry.count + 1 : 1);
        const skipHistoryRecord = Boolean(attemptEntry?.forcedPassRecorded);

        if (isHistoricalLog) {
          // Audit only newly inserted replacement text on append-only milestone logs
          const editedParts = Array.isArray(args.Edits)
            ? args.Edits.map((e) => String(e.Replacement ?? '')).join('\n')
            : String(args.Replacement ?? '');
          if (editedParts.trim() && !skipHistoryRecord) {
            const evaluation = evaluateStyle(editedParts, { filePath, mode, profile });
            recordAuditHistory(
              {
                filePath,
                mode,
                toolName,
                attempt: resolvedAttempt,
                eventType: 'final',
                forcedPass: false,
                evaluation,
              },
              learnPaths
            );
          }
        } else {
          await recordSnapshot({ filePath, mode, source: toolName }, learnPaths);
          if (!skipHistoryRecord) {
            const content = fs.readFileSync(filePath, 'utf8');
            const evaluation = evaluateStyle(content, { filePath, mode, profile });
            recordAuditHistory(
              {
                filePath,
                mode,
                toolName,
                attempt: resolvedAttempt,
                eventType: 'final',
                forcedPass: false,
                evaluation,
              },
              learnPaths
            );
          }
        }

        if (state.attempts[key]) {
          delete state.attempts[key];
          saveHookState(state, statePath);
        }
      }
      return {};
    }

    if (toolName === 'run_command') {
      const cmdLine = args.CommandLine || args.commandLine || '';
      const toolOutput =
        typeof payload?.toolOutput === 'string'
          ? payload.toolOutput
          : typeof payload?.result?.output === 'string'
          ? payload.result.output
          : typeof payload?.output === 'string'
          ? payload.output
          : '';
      const outputs = extractOutputPathsFromCommand(cmdLine, {
        cwd: payload.cwd || ROOT_DIR,
        toolOutput,
        maxAgeMs: options.maxAgeMs,
        ignoreMtime: options.ignoreMtime,
      });
      const state = loadHookState(statePath);
      let stateChanged = false;

      for (const outRel of outputs) {
        const resolved = path.isAbsolute(outRel)
          ? outRel
          : path.resolve(payload.cwd || ROOT_DIR, outRel);
        if (!fs.existsSync(resolved)) continue;

        const ext = path.extname(resolved).toLowerCase();
        if (ext === '.hwpx') {
          await recordSnapshot({ filePath: resolved, mode: 'official', source: 'hwpx_build' }, learnPaths);
          recordTurnTouchedFile(state, convId, resolved, true);
          stateChanged = true;
        } else if (ext === '.xlsx') {
          await recordSnapshot({ filePath: resolved, mode: 'official', source: 'xlsx_build' }, learnPaths);
          recordTurnTouchedFile(state, convId, resolved, true);
          stateChanged = true;
        } else if (isAuditableMarkdownPath(resolved)) {
          await recordSnapshot({ filePath: resolved, mode: inferDocMode(resolved), source: 'run_command' }, learnPaths);
          recordTurnTouchedFile(state, convId, resolved, true);
          stateChanged = true;
        }
      }

      if (stateChanged) {
        saveHookState(state, statePath);
      }
      return {};
    }

    return {};
  }

  if (eventName === 'Stop') {
    const state = loadHookState(statePath);
    const touchedEntry = state.turnTouchedFiles[convId];
    const chatResponseText =
      typeof payload?.assistantMessage === 'string'
        ? payload.assistantMessage
        : typeof payload?.responseText === 'string'
        ? payload.responseText
        : '';
    const hasTouchedFiles = Boolean(touchedEntry && Array.isArray(touchedEntry.files) && touchedEntry.files.length > 0);

    // Single-shot continuation guard: never re-enter if already in continuation or abnormal termination
    if (
      payload?.continuationActive === true ||
      (payload?.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL') ||
      (!hasTouchedFiles && !chatResponseText.trim())
    ) {
      if (touchedEntry) {
        delete state.turnTouchedFiles[convId];
        saveHookState(state, statePath);
      }
      return {};
    }

    // Consume turnTouchedFiles immediately so the next stop is clean
    const filesToAudit = hasTouchedFiles ? [...touchedEntry.files] : [];
    if (touchedEntry) {
      delete state.turnTouchedFiles[convId];
      saveHookState(state, statePath);
    }

    const profile = loadStyleProfile(learnPaths.profilePath);
    const unresolvedReports = [];

    for (const item of filesToAudit) {
      if (!item.viaCommand || !fs.existsSync(item.path)) continue;
      // Skip ephemeral temp/test outputs
      const base = path.basename(item.path).toLowerCase();
      if (base.startsWith('test_') || base.includes('weekly_output')) continue;

      try {
        const ext = path.extname(item.path).toLowerCase();
        let evaluation;
        if (ext === '.hwpx') {
          const paras = await extractParagraphsFromHwpx(item.path);
          evaluation = evaluateStyle(paras.join('\n'), { filePath: item.path, mode: 'official', profile });
        } else if (ext === '.xlsx') {
          const paras = await extractParagraphsFromXlsx(item.path);
          evaluation = evaluateStyle(paras.join('\n'), { filePath: item.path, mode: 'official', profile });
        } else if (isAuditableMarkdownPath(item.path)) {
          const content = fs.readFileSync(item.path, 'utf8');
          evaluation = evaluateStyle(content, { filePath: item.path, mode: inferDocMode(item.path), profile });
        }

        if (evaluation && !evaluation.valid) {
          recordAuditHistory(
            {
              filePath: item.path,
              mode: evaluation.mode,
              toolName: 'Stop',
              attempt: 1,
              eventType: 'stop_audit',
              forcedPass: false,
              evaluation,
            },
            learnPaths
          );
          const sample = evaluation.violations
            .slice(0, 4)
            .map((v) => `L${v.line}[${v.code}:${v.matched}]`)
            .join(', ');
          unresolvedReports.push(`- ${path.basename(item.path)}: 위반 ${evaluation.violationCount}건 (${sample})`);
        }
      } catch (_err) {
        // Non-fatal
      }
    }

    // Audit live chat response against RWSE chat mode when host provides assistantMessage/responseText
    if (chatResponseText.trim()) {
      try {
        const chatEval = evaluateStyle(chatResponseText, { mode: 'chat', profile });
        recordAuditHistory(
          {
            filePath: 'chat://response',
            mode: 'chat',
            toolName: 'chat_stop',
            attempt: 1,
            eventType: 'final',
            forcedPass: false,
            evaluation: chatEval,
          },
          learnPaths
        );
        if (!chatEval.valid) {
          const sample = chatEval.violations
            .slice(0, 4)
            .map((v) => `L${v.line}[${v.code}:${v.matched}]`)
            .join(', ');
          unresolvedReports.push(`- 채팅 응답(chat): 위반 ${chatEval.violationCount}건 (${sample})`);
        }
      } catch (_err) {
        // Non-fatal
      }
    }

    if (unresolvedReports.length > 0) {
      return {
        decision: 'continue',
        reason: [
          '[RWSE 최종 감수 게이트] 산출물 또는 채팅 응답에 문체 위반이 남아 있음:',
          ...unresolvedReports,
          '위반 항목을 1회 교정한 뒤 작업을 마침.',
        ].join('\n'),
      };
    }

    return {};
  }

  return {};
}

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(data));
  });
}

if (require.main === module) {
  readStdin()
    .then(async (raw) => {
      let payload = {};
      try {
        payload = raw && raw.trim() ? JSON.parse(raw) : {};
      } catch (_err) {
        payload = {};
      }
      const output = await handleHookPayload(payload);
      process.stdout.write(JSON.stringify(output));
    })
    .catch(() => {
      process.stdout.write('{}');
    });
}

module.exports = {
  handleHookPayload,
  simulateToolWrite,
  applyEditsWithChangedLines,
  isAuditableMarkdownPath,
  extractHwpxOutputFromCommand,
  extractOutputPathsFromCommand,
  extractScriptHwpxOutputs,
  extractHwpxPathsFromToolOutput,
  MAX_BLOCK_ATTEMPTS,
  SCRIPT_OUTPUT_MAX_AGE_MS,
};
