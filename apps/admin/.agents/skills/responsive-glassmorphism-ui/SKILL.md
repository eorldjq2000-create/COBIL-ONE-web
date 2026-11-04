---
name: 반응형 글래스모피즘 UI 규칙
description: 웹 애플리케이션의 모달, 헤더 및 카드 컴포넌트에 현대적이고 세련된 글래스모피즘(Glassmorphism) 스타일과 완벽한 반응형 레이아웃을 입히는 가이드라인입니다.
---

# 반응형 글래스모피즘 UI 규칙 (Responsive Glassmorphism UI Guideline)

이 스킬은 사이트 전반에 현대적인 반투명 아크릴 유리 효과(Glassmorphism)를 안전하게 사용하고, 모바일 및 고해상도 기기에 대응하는 반응형 그리드를 일관성 있게 조율하기 위한 스타일 표준입니다.

---

## 1. 글래스모피즘 핵심 스타일 토큰

반투명 아크릴 효과를 줄 때는 다음 Tailwind CSS 클래스들의 조합을 사용해야 합니다.

### ① 라이트 모드 (Light Mode)
* **배경:** `bg-white/80` 또는 `bg-white/90` (투명도 80~90% 보장)
* **블러:** `backdrop-blur-md` 또는 `backdrop-blur-lg` (가독성을 위해 블러 효과 강제)
* **테두리:** `border border-white/20` 또는 `border border-neutral-200/50` (약간의 광택 느낌 제공)
* **그림자:** `shadow-xl` 또는 `shadow-2xl` (컨텐츠가 공중에 떠 있는 듯한 입체감 제공)

### ② 다크 모드 (Dark Mode)
* **배경:** `dark:bg-neutral-900/80` 또는 `dark:bg-neutral-950/80`
* **테두리:** `dark:border-neutral-800/60` 또는 `dark:border-white/10`

---

## 2. 가독성 방어 규칙 (Readability Shield)
* **글래스모피즘 아래의 텍스트 오버랩 방지:** 투명한 배경 때문에 뒤의 글씨가 겹쳐 보이지 않도록, 스크롤되는 콘텐츠 영역에는 반드시 불투명 패딩(`bg-background` 혹은 강한 블러) 레이어를 깔아 가독성을 확보합니다.
* **배비 대비(Contrast Ratio):** 흰색/검은색 투명 배경에 들어가는 텍스트는 색상 대비율을 충족하도록 `text-neutral-800 dark:text-neutral-200` 계열을 기본 탑재합니다.

---

## 3. 완벽한 반응형 뷰포트 처리
* **모바일 및 데스크톱 높이 제어:** 모달창이나 명령어 팔레트가 모바일 기기에서 삐져나가지 않도록 높이를 제한합니다. (`max-h-[85vh]` 또는 `max-h-[400px]`, 내부 스크롤 `overflow-y-auto` 필수)
* **가로 패딩 대응:** 양쪽 가장자리 여백이 작은 모바일 기기를 위해 모달 박스 외곽에 적절한 마진과 패딩을 설정합니다. (모바일에서 `w-[calc(100%-2rem)]` 등)
