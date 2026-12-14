# Task Breakdown (`tasks/todo.md`)

## ▣ Task 1: `L_ling` 명사 `요` 오탐 제거 및 벤치마크 24건 확장
- **Acceptance:**
  - [x] `개요`, `필요`, `소요`, `수요`, `불필요` 어말 `요`가 위반 0건 통과함.
  - [x] 존댓말과 구어체(`주세요`, `했어요`) 차단 및 양대 벤치마크 100% 통과함.
- **Files:** `scripts/rsi_evaluator.js`, `scripts/benchmark_rwse_dataset.json`

## ▣ Task 2: 파이썬 `.hwpx` 자동 추적 및 `attempt` 통계 정합화
- **Acceptance:**
  - [x] `OUTPUT_PATH` `.hwpx` 자동 스냅샷 등록 및 `TEMPLATE_PATH` 배제함.
  - [x] 1회 차단 후 2차 통과 문서가 `attempt: 2, eventType: 'final'`로 집계됨.
- **Files:** `scripts/style-hook.js`, `scripts/style-learn.js`

## ▣ Task 3: 계층형 RSI 오케스트레이터(`scripts/style-rsi.js`) 및 롤백 구현
- **Acceptance:**
  - [x] 진단, 백업, Tier 1 변이, 4중 게이트, 롤백, Circuit Breaker를 구현함.
  - [x] 수동 세대 복원(`rollbackEvolutionGeneration`)과 SHA-256 원복을 검증함.
- **Files:** `scripts/style-rsi.js`, `data/WRITING_STYLE_PROFILE.json`, `data/WRITING_STYLE_EVOLUTION_LOG.json`

## ▣ Task 4: `SessionStart` 훅, `style-learn.js` CLI, `package.json` 배선 연동
- **Acceptance:**
  - [x] `SessionStart`에서 Diff 수집 직후 Tier 1 RSI 진화를 자동 실행함.
  - [x] `--evolve`, `--rollback`, `--promote`(`pendingGlobalSync` 포함)를 연동함.
- **Files:** `scripts/style-hook.js`, `scripts/style-learn.js`, `package.json`

## ▣ Task 5: `sync-rules.js` 및 `run-harness.js` RSI 무결성 게이트 편입
- **Acceptance:**
  - [x] `sync-rules.js`에 RWSE 24/24, RSI 10/10, 프로파일 스키마 검증을 결합함.
  - [x] `run-harness.js` Step 3-C `validateRwseRsiIntegrity` 게이트를 신설함.
- **Files:** `scripts/sync-rules.js`, `scripts/run-harness.js`

## ▣ Task 6: Jest 16건 확장, 스킬 문서 및 마일스톤 3-Way 동기화
- **Acceptance:**
  - [x] `__tests__/recursive-writing-style.test.ts` 16/16 통과함.
  - [x] `SKILL.md`, `Engineering Report.md`, `AGENTS.md` 동기화 및 하네스 통과함.
- **Files:** `__tests__/recursive-writing-style.test.ts`, `.agents/skills/vital-governance-ops/SKILL.md`, `PORTFOLIO VITAL - Engineering Report.md`
