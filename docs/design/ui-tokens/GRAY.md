# UX-7 회색 계열 색상 통일 기준안 (Gray Palette Unification Standard)

> **상태 (Status)**: 제안 (Proposed) — 사장님 승인 대기  
> **목적**: 화면 파일 전반에 걸쳐 파편화된 회색 계열(neutral, gray, slate, zinc, stone)을 단일 표준 팔레트로 통일하기 위한 기준 및 마이그레이션 매핑 정의.  
> **주의**: 본 문서는 기준 확정용 결정 문서이며, 실제 코드 일괄 치환은 사장님 승인 후 후속 계약(UX-7b)에서 진행합니다.

---

## 1. 현황 분석 (Current Status Analysis)

### 1.1 계열별 사용 빈도 집계 (Total Usage by Color Family in `src/**/*.tsx`)

정적 스캔 명령어:
```bash
git grep -o -E "(bg|text|border)-(gray|slate|zinc|neutral|stone)-[0-9]+" -- "*.tsx"
```

| 색상 계열 (Color Family) | 사용 횟수 (Count) | 점유율 (Share) | 주요 특징 및 시각 톤 |
| :--- | :--- | :--- | :--- |
| **`neutral`** | **13,335 회** | **70.7%** | 완전 무채색 (Achromatic, HSL 채도 0%). 다크모드/라이트모드 왜곡 없음 |
| **`gray`** | **2,868 회** | **15.2%** | 아주 미세한 푸른기/쿨 그레이 톤 혼합 |
| **`zinc`** | **1,428 회** | **7.6%** | 금속성 쿨 그레이 (Cool Gray) |
| **`slate`** | **1,224 회** | **6.5%** | 강한 청회색 톤 (Blue-Gray). 일부 테이블/보더에 산발적 잔존 |
| **`stone`** | **0 회** | **0.0%** | 웜 그레이 (Warm Gray) — 사용 안 함 |
| **합계** | **18,855 회** | **100.0%** | |

### 1.2 상위 25개 사용 토큰 빈도 (Top 25 Most Frequent Tokens)

| 순위 | 토큰 클래스명 | 사용 횟수 | 순위 | 토큰 클래스명 | 사용 횟수 |
| :---: | :--- | :---: | :---: | :--- | :---: |
| 1 | `border-neutral-800` | 1,431 | 14 | `text-gray-400` | 363 |
| 2 | `text-neutral-400` | 1,402 | 15 | `text-gray-500` | 361 |
| 3 | `bg-neutral-800` | 1,296 | 16 | `border-gray-200` | 311 |
| 4 | `border-neutral-200` | 1,129 | 17 | `bg-neutral-950` | 311 |
| 5 | `bg-neutral-900` | 1,031 | 18 | `border-neutral-300` | 310 |
| 6 | `text-neutral-500` | 1,005 | 19 | `text-neutral-200` | 295 |
| 7 | `border-neutral-700` | 746 | 20 | `text-neutral-800` | 274 |
| 8 | `bg-neutral-50` | 578 | 21 | `bg-gray-50` | 270 |
| 9 | `text-neutral-300` | 548 | 22 | `text-gray-900` | 249 |
| 10 | `bg-neutral-100` | 536 | 23 | `bg-neutral-700` | 239 |
| 11 | `text-neutral-900` | 515 | 24 | `text-gray-700` | 231 |
| 12 | `text-neutral-600` | 499 | 25 | `border-gray-300` | 220 |
| 13 | `text-neutral-700` | 405 | - | - | - |

---

## 2. 디자인 시스템 및 설정 파일 검토 (Config & Theme Review)

### 2.1 `src/app/globals.css` 및 시맨틱 토큰 매핑
`globals.css`의 CSS 변수 정의는 이미 `neutral` 계열을 전제로 설계되어 있습니다:
- `:root` (Light Mode):
  - `--background`: `0 0% 100%` (White)
  - `--foreground`: `0 0% 9%` (neutral-900 상당)
  - `--secondary`: `0 0% 96%` (`neutral-100`)
  - `--muted-foreground`: `0 0% 45%` (`neutral-500`)
  - `--border`: `0 0% 90%` (`neutral-200`)
- `.dark` (Dark Mode):
  - `--background`: `0 0% 4%` (`#0a0a0a` / `neutral-950`)
  - `--secondary`: `0 0% 15%` (`neutral-800`)
  - `--muted-foreground`: `0 0% 64%` (`neutral-400`)
  - `--card`: `0 0% 9%` (`neutral-900`)
  - `--border`: `0 0% 15%` (`neutral-800`)

### 2.2 `tailwind.config.js` 및 `src/components/ui/tokens.test.ts`
- `tailwind.config.js`는 `cobil` 브랜드 색상(sky/blue 계열)과 shadcn/ui 기반 시맨틱 토큰(background, foreground, card, muted, border, input 등)을 정의하고 있습니다.
- `src/components/ui/tokens.test.ts`의 M-TOKENS 테스트에서 HSL 무채색 변수(0 0% X%)와 다크모드 싱크를 엄격하게 검증하고 있습니다.

---

## 3. 단일 표준 추천안 (Recommended Decision)

### **최종 추천안: `neutral` 단일 계열로 전면 통일**

### 추천 이유 (4대 의사결정 기준):
1. **압도적인 기존 자산 점유율 (70.7%)**:
   - `neutral`은 이미 13,335곳에서 사용되고 있어, `neutral`로 통일할 때 변경 대상 코드가 가장 적고 회귀 리스크가 최소화됩니다.
2. **시맨틱 토큰 및 다크모드 완벽 일치**:
   - 코빌원의 다크모드 배경(`#0a0a0a`) 및 `globals.css`의 CSS 변수가 HSL `0 0% X%` 즉, 순수 `neutral` 수치와 1:1로 일치합니다.
   - `slate`나 `gray`는 청색(Blue) 또는 쿨 틴트(Cool Tint)가 포함되어 있어 다크모드 카드 배경(`bg-neutral-900`) 위에 올려질 때 톤 충돌(Dissonance)이 발생합니다.
3. **브랜드 블루(`cobil-600` / `#0284c7`)와의 대비 극대화**:
   - 주 강조색(Primary)이 밝은 블루 계열이므로, 배경과 테두리가 완전 무채색(`neutral`)이어야 브랜드 컬러가 가장 선명하고 세련되게 부각됩니다.
4. **일관된 시각적 무게감**:
   - 한 모달이나 테이블 안에서 `border-slate-200`, `bg-gray-50`, `text-neutral-800`이 섞여 나타나던 시각적 잡음을 제거합니다.

---

## 4. 치환 대응표 (Migration Mapping Table for UX-7b)

후속 계약(UX-7b)에서 적용할 1:1 치환 규칙입니다:

| 원본 토큰 (Source) | 통일 대상 토큰 (Target) | 용도 및 시각적 역할 |
| :--- | :--- | :--- |
| `(bg\|text\|border)-gray-50` / `slate-50` / `zinc-50` | `...-neutral-50` | 카드/테이블 호버 배경, 보조 컨테이너 배경 |
| `(bg\|text\|border)-gray-100` / `slate-100` / `zinc-100` | `...-neutral-100` | 비활성 버튼 배경, 연한 구분선 |
| `(bg\|text\|border)-gray-200` / `slate-200` / `zinc-200` | `...-neutral-200` | 기본 테두리(Border), 인풋 아웃라인 |
| `(bg\|text\|border)-gray-300` / `slate-300` / `zinc-300` | `...-neutral-300` | 강조 테두리, 보조 텍스트 (다크) |
| `(bg\|text\|border)-gray-400` / `slate-400` / `zinc-400` | `...-neutral-400` | 플레이스홀더, 비활성 텍스트 |
| `(bg\|text\|border)-gray-500` / `slate-500` / `zinc-500` | `...-neutral-500` | 보조 설명 텍스트, 아이콘 기본 색상 |
| `(bg\|text\|border)-gray-600` / `slate-600` / `zinc-600` | `...-neutral-600` | 서브 라벨, 약한 제목 텍스트 |
| `(bg\|text\|border)-gray-700` / `slate-700` / `zinc-700` | `...-neutral-700` | 다크모드 테두리, 중간 강도 텍스트 |
| `(bg\|text\|border)-gray-800` / `slate-800` / `zinc-800` | `...-neutral-800` | 다크모드 카드/패널 배경 및 기본 테두리 |
| `(bg\|text\|border)-gray-900` / `slate-900` / `zinc-900` | `...-neutral-900` | 본문 기본 텍스트 (Light), 다크모드 최상위 컨테이너 |
| `(bg\|text\|border)-gray-950` / `slate-950` / `zinc-950` | `...-neutral-950` | 다크모드 바닥(Canvas) 배경 |

### 예외 사항 (Exceptions to Preserve)
1. **특정 서드파티 위젯 및 인쇄물 전용 뷰**:
   - 영수증/라벨 등 인쇄 전용(Print) 뷰의 고정 흑백 스타일은 인쇄 호환성을 위해 개별 검토 후 유지.
2. **시맨틱 클래스 사용 컴포넌트**:
   - `bg-card`, `text-muted-foreground`, `border-border` 등의 시맨틱 클래스는 이미 `globals.css`를 통해 `neutral` 톤으로 렌더링되므로 수정 불필요.

---

## 5. 다음 실행 (Next Steps for UX-7b)
1. 사장님 본 기준안 검토 및 승인.
2. UX-7b 계약 생성: `docs/plans/ROADMAP100/UX-7b.md`
3. AST/정규식 기반 외과적 일괄 치환 스크립트 실행 (`scripts/migrate-gray-tokens.mjs`).
4. `npx vitest run src/components/ui/tokens.test.ts` 및 visual regression 스모크 테스트 수행.
