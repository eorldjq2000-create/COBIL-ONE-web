---
trigger: glob
globs:
  - "src/components/**"
  - "src/app/**"
---

## 스냅 스크롤 UX 저항감 표준 (Snap Scroll UX Threshold Rule)
- **원칙**: 대시보드나 전체 화면 스냅 스크롤(`SnapScrollContainer`) 적용 시, 사용자가 스크롤을 넘길 때의 저항감(Threshold)은 스크롤 방향과 무관하게 **200 (휠 2번)**으로 고정합니다.
- **의도**: 첫 번째 휠(약 100)에서는 스크롤이 바로 넘어가지 않고 바닥(여백)에 닿는 듯한 정지 저항감(피드백)을 주며, 그 상태에서 연달아 한 번 더 휠을 굴렸을 때 비로소 다음 슬라이드로 부드럽게 넘어가도록 설계하여 실수로 화면이 휙휙 넘어가는 UX 결함을 방지합니다.
- **적용**: 새로운 스크롤 페이지나 뷰포트 전환형 대시보드를 구축할 때, 스크롤 이벤트를 가로채는 로직(`overscrollAccumulator`)의 임계치(Threshold)를 반드시 `200`으로 통일성 있게 설정해야 합니다.

## 신규 UI 다국어(i18n) 자동 적용 규격 (i18n Auto-Application Rule)
- **원칙**: 앞으로 코빌원 시스템에 새로 생성되거나 개편되는 모든 UI 컴포넌트 및 페이지는 사용자의 별도 지시가 없더라도 **무조건 다국어(i18n) 시스템이 즉시 적용된 상태**로 구현합니다.
- **구현 표준**:
  1. UI 컴포넌트 상단에 `import { useLanguage } from "@/contexts/LanguageContext";` 주입
  2. 컴포넌트 내부 최상단에 `const { t } = useLanguage();` 선언
  3. 모든 JSX 텍스트 및 라벨/플레이스홀더를 하드코딩하지 않고 `{t('한국어 텍스트')}` 형태로 작성
  4. 매핑/콜백 함수 인수로 `t` 변수명 사용 금지 (`doc`, `item`, `tr` 등 섀도잉 방지 변수명 사용)

## COBIL-ONE 모바일 ERP 대시보드 UI 고정 프롬프트 규격 (Mobile UI Standard Prompt)
- **원칙**: COBIL-ONE의 모바일 ERP 대시보드(또는 관련 뷰)를 스티치(Stitch)나 코드 기반으로 새로 생성/디자인할 때, 아래의 고정 프롬프트를 기본 뼈대로 사용해야 합니다.
- **폰트 조건**: 본 프롬프트 원본의 폰트 지정과 무관하게, 폰트는 반드시 **'코빌원 기본 폰트(우리 기본 폰트)'**를 적용해야 합니다.
- **고정 프롬프트 원문**:
> A mobile ERP dashboard for 'COBIL-ONE'. Title: '경영자 리포트' (Executive Management Report). Extremely High Fidelity, premium Apple glassmorphism aesthetic. Bright off-white background, frosted white glass cards with heavy background blur.
> 
> Top bar: Hamburger menu on left, 'COBIL-ONE' logo in center.
> Header area: 'DASHBOARD' subtitle and '경영자 리포트' title. To the right of the '경영자 리포트' title, place a sleek Branch Selection Dropdown (e.g., '본사 (Headquarters) ▼').
> Hero card: '스마트 회계 & 세무' showing '당월 누적 매출액 1,245,000,000 원'. (NEVER use '₩', always use '원').
> Grid cards: 1. 스마트 영업 & 수주, 2. 스마트 창고 & 재고, 3. MES 생산 & BOM, 4. 스마트 결재 라인.
> Real-time Production Status: '실시간 생산 현황' section with a factory image and progress bar.
> Bottom Content Section (Above nav): Add a beautifully styled frosted glass section with ONLY the text '설정에서 넣고싶은 경영자리포트를 세팅해보세요' (Customize your executive widgets) and a text link '상세 설정 바로가기'. Do NOT include any toggle switches.
> Bottom nav: 홈(Active), 검색, 알림, 설정. Floating pill shape for bottom nav. No profile pics. VERY IMPORTANT: Use '원' for currency suffix, NEVER use '₩'.
