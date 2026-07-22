const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

// 1. 작업완료목록.md 덧붙이기 (Append)
const doneContent = `
### [${dateStr}] [Epic 3] 글로벌 탑 네비게이션(TopNav) 및 환경설정 UI 고도화 완수
- **작업 내용**: 
  1. 헤더 상단 \`TopNav.tsx\` (100줄 이내) 전사 레이아웃(\`MainLayout.tsx\`) 통합 탑재 완료.
  2. 전역 Cmd+K (Ctrl+K) 숏컷 연동 및 검색 트리거 뱃지 구축.
  3. \`ThemeSegmentToggle.tsx\` (라이트/다크/시스템 3단 세그먼트 아이콘 버튼) 제작 및 \`document.documentElement\` 다크모드 무결 연동.
  4. \`LanguageSwitcher.tsx\` (\`GooDropdown\` 기반 4개 국어 KO, EN, JP, ZH 선택기) 연동.
  5. 전사 모듈 브레드크럼(Breadcrumb) 딥링킹 뱃지 탑재.
- **의사결정 이유**: 사용자의 메뉴 탐색 동선을 최소화하고, 다크모드 및 다국어 조작을 상단 고정 헤더에서 원스톱으로 처리할 수 있는 최고급 B2B Enterprise UI 경험 구축.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]] | [[대화기록_글로벌_탑네비게이션_구축]]
`;

const doneListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
if (fs.existsSync(doneListPath)) {
  fs.appendFileSync(doneListPath, doneContent, 'utf8');
  console.log('Appended to 작업완료목록.md successfully');
}

// 2. 다음작업일정.md에서 완료된 3번 항목 갱신
const todoListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\다음작업일정.md';
if (fs.existsSync(todoListPath)) {
  let todoText = fs.readFileSync(todoListPath, 'utf8');
  todoText = todoText.replace(/### \[Epic\] 글로벌 탑 네비게이션\(TopNav\) 및 환경설정 UI 고도화[\s\S]*?(?=### \[Epic\] Google Flow)/, '');
  fs.writeFileSync(todoListPath, todoText, 'utf8');
  console.log('Updated 다음작업일정.md successfully');
}

// 3. 대화기록 생성 (대화 요약 및 백링크)
const convPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\MY-DB\\\\대화기록_글로벌_탑네비게이션_구축.md';
const convContent = `---
title: "글로벌 탑 네비게이션(TopNav) 및 환경설정 UI 고도화 완수"
date: "${new Date().toISOString()}"
category: "frontend"
project: "COBIL-ONE"
tags: ["TopNav", "Cmd+K", "DarkTheme", "Localization", "GooDropdown", "200줄세분화", "Next.js"]
---

## 문제점 및 배경
1. 사용자가 서비스 이용 중 검색을 하기 위해 특정 모듈 화면으로 이동해야만 하거나, 다크모드 및 언어 변경 설정이 깊은 설정 페이지 내부에 숨겨져 있어 조작 불편이 존재했음.
2. 각 화면마다 헤더 구조가 제각각이어서 전사 18개 모듈 전체를 관통하는 통일된 네비게이션 가이드가 필요했음.

## 의사결정 이유 및 핵심 작업
1. **TopNav 탑재 (\`MainLayout.tsx\`)**: 전사 메인 레이아웃에 \`TopNav.tsx\`를 상단 고정 헤더로 주입하여 18개 모듈 전체에 100% 동일한 헤더 네비게이션 제공.
2. **Cmd+K 전역 검색 연동**: 헤더 상단에 Cmd+K 키보드 숏컷 뱃지를 배치하여 클릭 또는 키 입력 시 \`CommandPalette\` 검색 모달이 즉시 뜨도록 구현.
3. **3단계 테마 세그먼트 버튼 (\`ThemeSegmentToggle.tsx\`)**: 해/달/모니터 아이콘 버튼을 통해 라이트, 다크, 시스템 자동 모드를 원터치로 전환.
4. **다국어 선택기 (\`LanguageSwitcher.tsx\`)**: \`GooDropdown\` 기반으로 한국어, 영어, 일본어, 중국어를 손쉽게 체인지.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;
fs.writeFileSync(convPath, convContent, 'utf8');
console.log('Created 대화기록_글로벌_탑네비게이션_구축.md successfully');
