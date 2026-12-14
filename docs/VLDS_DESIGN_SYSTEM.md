# VITAL Localhost Design System (VLDS) 표준 규격서

## ▣ 1. 목적 및 설계 철학
- **인지 부하 제로**: 진입 0.5초 이내 핵심 상태와 수치를 파악하도록 서술형 설명문과 불필요 조사를 배제함.
- **초고속 렌더링**: 외부 웹폰트 요청 0건과 GPU `backdrop-blur` 합성 0건을 유지함.
  - 단일 균형 저피로 라이트 테마(`Archival Precision`, `color-scheme: light`)와 오프스크린 렌더링 격리(`.vlds-cv-card`, `.vlds-cv-row`)를 강제함.

---

## ▣ 2. 초간결 무조사 마이크로카피 헌장 (Zero-Verbosity & Particle-Free UX Writing)

### ▢ 1. 5대 핵심 작성 원칙
1. **서술문 전면 금지 (Noun-Phrase & Metric First)**:
   - UI 헤더, 부제, 보조문, 빈 상태, 알림에서 구어체와 명령형 어미(`~습니-`, `~하-`, `~입니-`, `~됩니-`, `~있습-`, `~없습-`, `~보세-`, `~주세-`, `~바랍-`, `~중입-`)를 금지함.
   - 기능을 줄글로 해설하지 않고 **핵심 명사구 + 정량 수치**로 표기함.
2. **불필요 조사 제거 및 한글 음운(받침) 기반 정밀 판별 (Particle-Free Telegraphic Syntax)**:
   - 목적격(`을/를`), 주격과 보격(`이/가 + 서술어`), 보조사(`은/는 + 서술어`), 부사격(`에서/으로/로 이동`), 접속조사(`와/과/및`), 관료적 조사구(`에 대한`, `에 따른`, `에 의거`, `을 위해`, `을 통해`)를 배제함.
   - UI 마이크로카피 내 단어 결합은 구분 기호(` · `, ` → `, ` - `, ` ~ `)로 대체함.
   - **한글 음운과 행정 명사 오탐 방어**: `과` 접속조사는 직전 음절 받침 유무(`받침 있음 + 과` vs `받침 없음 + 와`)를 검사함.
     - 보건소 과(課) 직제명(`보건행정과`, `건강증진과`, `감염병관리과`, `의약과`, `위생과`, `공원녹지과`, `치수과`), 한자어 명사(`예산초과`, `점검결과`, `사업성과`, `인사과`), 고유 명사(`가을`, `마을`)를 오탐 없이 통과시킴.
3. **3단 텍스트 적층 금지 (Max 2-Tier Row Hierarchy)**:
   - 카드와 리스트 단일 행 내부에 `상단 분류 + 중단 제목 + 하단 설명문` 3단 적층을 금지함.
   - 행 내부는 **`핵심 항목명` + `1줄 정량 지표`** 최대 2단으로 제한하며 부가 맥락은 `title` 툴팁이나 드릴다운 뷰로 분리함.
4. **영문 중복 병기 및 추상 수식어 배제**:
   - 한글 제목, 탭, 카테고리 뒤 중복 영문 병기(`(Working Memory Post-it)`, `(Achievements)`, `(Future Plans)`, `(Tasks)`, `(Upstream)`, `Commitment Balance Engine`)와 추상 수식어(`초개인화 행정 인텔리전스`, `사이버네틱스 환류`)를 금지함.
5. **직관적 일상어와 자명한 문장 생략 (Plain-Word Naming & Zero-Filler)**:
   - 섹션, 카드, 모달 타이틀은 **1~2어절 실무 명사**(`행정 게시판`, `문서 보관함`, `업무 도우미`, `예산 관리`, `모바일 메모함`)로 구성하고 **3어절** 초과를 금지함.
   - AI 과장 수식어와 추상 외래어(`쇼케이스`, `인텔리전스`, `오케스트레이션`, `시너지`, `에코시스템`, `패러다임`, `솔루션`, `인사이트`, `어시스턴트`, `워크스페이스`, `통합 허브`, `매트릭스`, `익스플로러`)를 UI 표출 문자열에서 차단함.
   - 제목만으로 기능이 자명한 경우 `subtitle`과 안내 `<p>` 문장을 생략(`undefined`)하며 빈 상태는 단문 명사구(`등록 메모 없음`, `일치 문서 없음`)로 표기함.

| 금지 과장 및 장황 표현 | 직관 표준 표현 |
|:---|:---|
| `통합 행정 지식 쇼케이스` | `행정 게시판` |
| `마스터 아카이브 통합 탐색기` | `문서 보관함` |
| `행정 인텔리전스 어시스턴트` | `업무 도우미` |
| `로컬 SSOT · 워크스페이스 연결 중` | `로컬 데이터 연결 중` |
| `등록된 항목이 없습니-. 상단에서 추가하세-.` | `등록 항목 없음` |

### ▢ 2. 요소별 글자 수 상한 (Character Budget)

| UI 요소 역할 (`VldsCopyRole`) | 글자 수 상한 | 작성 규격 | 금지 안티패턴 예시 | 표준 변환 예시 |
|:---|---:|:---|:---|:---|
| **섹션과 카드 제목 (`title`)** | **18자, 3어절** | 1~2어절 직관 명사구 단독 표기 | `통합 행정 지식 쇼케이스` / `주요 추진 실적 (Achievements)` | `행정 게시판` / `주요 추진 실적` |
| **보조 부제 (`subtitle`)** | **36자** | 구분 기호 무조사 키워드 (자명 시 생략) | `현재 집행 잔액을 기준으로 미집행 확정 지출 예정액을 차감하여...` | `집행 잔액 - 예정액 · 과목별 예상 잔액` |
| **버튼, 탭, 배지 (`cta`)** | **12자** | 직관 동작과 상태 명사 | `초기화 및 해제` / `작업기억 보드로 이동` | `초기화` / `작업기억 보드 이동` |
| **행 보조와 빈 상태 (`helper`)** | **32자** | 정량 수치와 상태 단문 | `세부사업과 통계목을 먼저 선택하세요.` | `세부사업 · 통계목 선선택` |
| **입력 안내 (`placeholder`)** | **42자** | 검색 대상 키워드 나열 | `이름, 전화번호, 비고/메모, 소속, 직책 키워드 및 초성 검색...` | `이름 · 소속 · 메모 · 초성(ㅊㄹ) 검색` |

---

## ▣ 3. 레이아웃, 타이포그래피 및 런타임 검증

### ▢ 1. 상단 타이틀 및 컨테이너 여백 불변식
- **컨테이너 폭과 여백**: `w-full max-w-[2400px] mx-auto px-4 sm:px-8 xl:px-12 2xl:px-16`을 `Sidebar.tsx`와 `ProtectedApp.tsx`에 동일 적용함.
- **우측 스크롤바 무흔들림(Zero-Shift Scrollbar Gutter)**: `html` 루트에 `scrollbar-gutter: stable; background-color: var(--surface-canvas);`와 내부 세로 스크롤 컨테이너(`.custom-scrollbar.overflow-y-auto`)에 `scrollbar-gutter: stable`을 고정함.
  - 모달과 사이드시트 잠금은 [`scroll-lock.ts`](../src/lib/scroll-lock.ts)로 통합해 탭 전환과 오버레이 개폐 시 수평 흔들림 `0px`을 보장함.
- **페이지 상단 헤더행 간격**: 상단 네비게이션 바 `h-[56px]`, 타이틀 블록 `pt-5 sm:pt-7 pb-4 sm:pb-5`(`w-8 h-8 sm:w-9 sm:h-9` 아이콘, `gap-3`, `sm:min-h-[36px]`), 본문 래퍼 `gap-4 sm:gap-5`로 정렬함.
- **2×2 KPI 카드 높이**: 실측(`71.25px`) 기준 `h-[72px] min-h-[72px] px-4 py-2.5 sm:px-5 sm:py-3`, 행간 `gap-2.5 sm:gap-3`(총 `156px`)과 스켈레톤 치수를 고정함.
- **회계 수치 정렬**: 모든 예산, 집행률, 건수 표기는 고정폭 숫자(`font-mono tabular-nums` 또는 `NumericText` 프리미티브)를 적용함.
- **단일 줄 서브타이틀 (`.vlds-subtitle`)**: `SectionHeader`의 부제는 `vlds-subtitle line-clamp-1`(`word-break: keep-all`)과 `title={subtitle}` 네이티브 툴팁 폴백을 적용해 448px 뷰포트에서도 줄바꿈 붕괴를 차단함.

### ▢ 2. 코드 게이트키퍼 연동
- **정적 및 단위 검증 모듈**: [`vlds-microcopy.ts`](../src/lib/vlds-microcopy.ts) (`auditVldsCopy`, `countTitleWords`, `FORBIDDEN_INFLATED_UI_TERMS`, `joinTelegraphic`, `VLDS_COPY_BUDGET`)
- **AST UI 디자인 하네스**: [`audit-ui-copy.js`](../scripts/audit-ui-copy.js) (`npm run audit:ui`, `scripts/run-harness.js` Step 3-B 자동 편입, 법령과 공문 인용 예문에 한해 `vlds-ignore-next-line` 명시 예외)
- **UI 프리미티브**: [`src/components/ui/`](../src/components/ui/index.ts) (`Card`, `SectionHeader`, `KpiStatCard`, `Badge`, `SegmentedTabs`, `Button`, `NumericText`, `Modal`)
- **자동화 회귀 테스트**: [`vlds-concise-microcopy.test.tsx`](../__tests__/vlds-concise-microcopy.test.tsx), [`vlds-color-context.test.ts`](../__tests__/vlds-color-context.test.ts)

---

## ▣ 4. 목적 함수($\mathcal{J}(\Theta)$) 기반 공공 행정 색상 컨텍스트 (Gangnam Saeol, e-Hojo+)

### ▢ 1. 설계 기준 및 대비비 불변식
- **새올과 e-호조+ 정합성**: 순백 GNB, 새올 청록 띠(`#04b4ae`), `맑은 고딕`, `2px` 직각 패널(`.gov-panel`), 밝은 중립 화이트(`#f3f5f8`) 표(`.gov-table`)를 적용함.
- **극고대비 할레이션 제거**: 순백(`#ffffff`) 위 칠흑(`#0f172a`, CR `17.85:1`) 충돌을 폐지함.
  - 중립 화이트 캔버스(`#fafafa`)와 순백 카드(`#ffffff`) 위 딥 슬레이트 잉크(`#253242`, CR `13.01:1`)로 검산 피로도를 차단함.
- **WCAG AA/AAA 전구간 충족**: 최상위 잉크 `CR <= 13.5:1`과 `CR >= 10.0:1`, 본문(`slate-500~800`) `CR >= 4.5:1`, 메타(`#748396`) `CR >= 3.0:1`을 검증함.

### ▢ 2. 5대 목적 함수별 색상 정책 및 SSOT 토큰

| 목적 함수 | 적용 색상 역할 | 핵심 토큰 (Hex) | 카드 대비비 (`#ffffff`) |
|:---|:---|:---|---:|
| **$\mathcal{J}_{\text{Budget}}$** (예산 포렌식) | 주 잉크, 실집행, 예정, 일상, 유보, 초과 | `#253242`, `#283b52`, `#0d4e9c`, `#0a7672`, `#534982`, `#b2313f` | `13.01`, `11.43`, `8.12`, `5.46`, `7.95`, `6.17` |
| **$\mathcal{J}_{\text{FieldSync}}$** (외부 현장 격리) | 정적 템플릿 캔버스와 헤더 (현행 유지) | `--bg: #f4f4f2`, `#27303e`, `#2a755d` | 외부 모바일 독립 보존 |
| **$\mathcal{J}_{\text{DocAuto}}$** (공공 행정 크롬) | 중립 화이트 캔버스, 순백 카드, 표 헤더, 새올 청록 띠 | `#fafafa`, `#ffffff`, `#f3f5f8`, `#04b4ae` | 2px 직각 격자 계층 |
| **$\mathcal{J}_{\text{Ontology}}$** (온톨로지 환류) | 5단계 행정 노드(방침, 결과, 감사, 예산, 주간) | `#0d4e9c`, `#1b6950`, `#b2313f`, `#534982`, `#9a5a12` | `5.46 ~ 8.12` (전원 AA+) |
| **$\mathcal{J}_{\text{Security}}$** (무결성과 성능) | 단일 라이트 CSS 변수 파리티와 자동 검증 | [`vlds-colors.ts`](../src/lib/vlds-colors.ts), [`globals.css`](../src/app/globals.css), [`pages-template.html`](../scripts/pages-template.html) | 자동 Jest 검증 0오차 |

  끝.
