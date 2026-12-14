# Implementation Plan: RWSE 계층형 RSI 자가진화 폐루프 배선

## ▣ Overview
- 현행 RWSE v2.0의 3대 결함(`.hwpx` 누락, 명사 `요` 오탐, 통계 왜곡)을 해소함.
- 진단, 백업, 변이, 4중 검증, 롤백 폐루프를 훅과 하네스에 연결함.

## ▣ Architecture Decisions
- **계층형 권한:** `WRITING_STYLE_PROFILE.json`만 무인 진화하고 전역 규칙은 승인 유지함.
- **비순환 DAG:** `rsi_evaluator -> style-rsi -> style-learn -> style-hook`로 분리함.
- **4중 게이트:** 스키마, RWSE 24건, RSI 10건, 10대 거버넌스 문서를 통합 검증함.
- **Rule O와 PIPA:** `.hwpx`는 읽기 전용 스냅샷, 120초 `mtime`, 마스킹만 적용함.

## ▣ Task List

### ▢ Phase 1: 기반 결함 패치
- [x] Task 1: `L_ling` 명사 `요` 오탐 제거 및 벤치마크 24건 확장
- [x] Task 2: 파이썬 `.hwpx` 자동 추적 및 `attempt` 통계 정합화

### ▢ Checkpoint 1: Foundation
- [x] RWSE 24/24, RSI 10/10 및 Hook Engine 테스트 통과

### ▢ Phase 2: 계층형 RSI 엔진 구축
- [x] Task 3: 계층형 RSI 오케스트레이터(`scripts/style-rsi.js`) 및 롤백 구현
- [x] Task 4: `SessionStart` 훅, `style-learn.js` CLI, `package.json` 연동

### ▢ Checkpoint 2: Core RSI Loop
- [x] `--evolve`, `--test-rollback` SHA-256 원복, 승인 동기화 검증

### ▢ Phase 3: 하네스 배선, 테스트 및 거버넌스 동기화
- [x] Task 5: `sync-rules.js` 및 `run-harness.js` RSI 무결성 게이트 편입
- [x] Task 6: Jest 16건 확장, 스킬 문서 및 마일스톤 3-Way 동기화

### ▢ Checkpoint 3: Complete
- [x] Jest 16/16, `sync-rules.js`, `run-harness.js`, `tsc --noEmit` 0오류 통과
