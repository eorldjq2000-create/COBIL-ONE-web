const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

// 1. 작업완료목록.md 덧붙이기 (Append)
const doneContent = `
### [${dateStr}] 3대 핵심 모듈 메인 대시보드(/hr, /approval, /scm) 구축 완료
- **작업 내용**: 
  1. \`/hr\` (인사 마스터 & 급여대장): 오늘 출근율, 휴가 승인, 급여일 D-Day, 근태 예외 4종 KPI 요약 카드 추가.
  2. \`/approval\` (스마트 결재 라인): 결재 대기/진행/완료/반려 4종 KPI 현황 카드 추가.
  3. \`/scm\` (스마트 SCM & 물류): 기존 임시 리다이렉트를 제거하고, **진짜 물류 전용 메인 대시보드** 신규 구축 (출하/배송, 입고검수, 반품/회수, 품질클레임 4대 물류 KPI 및 6대 물류 하위 기능 바로가기 그리드 카드 배치).
  4. \`SidebarMenuList.tsx\`: SCM 메인 대시보드 연결 주소를 임시 \`/orders\`에서 신규 \`/scm\`으로 정상 바인딩.
- **의사결정 이유**: 모듈 간 경계를 엄격히 유지하면서, 물류 모듈이 임시 리다이렉트되어 있던 상실 문제를 해결하고 3대 핵심 모듈에 직관적인 KPI 현황판과 Quick Action을 제공하여 B2B SaaS의 사용성을 극대화함.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]] | [[대화기록_3대_메인_대시보드_구축]]
`;

const doneListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
if (fs.existsSync(doneListPath)) {
  fs.appendFileSync(doneListPath, doneContent, 'utf8');
  console.log('Appended to 작업완료목록.md successfully');
}

// 2. 다음작업일정.md에서 완료된 항목 제거/갱신
const todoListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\다음작업일정.md';
if (fs.existsSync(todoListPath)) {
  let todoText = fs.readFileSync(todoListPath, 'utf8');
  todoText = todoText.replace(/### \[Epic\] 각 항목별 메인 대시보드\(Main Dashboard\) UI\/UX 구축[\s\S]*?(?=### 1\. 인사 마스터)/, '');
  todoText = todoText.replace(/-\s*\[\s*\]\s*인사 마스터 & 급여대장 메인 대시보드 \(\`/g, '- [x] 인사 마스터 & 급여대장 메인 대시보드 (`');
  todoText = todoText.replace(/-\s*\[\s*\]\s*스마트 결재 라인 메인 대시보드 \(\`/g, '- [x] 스마트 결재 라인 메인 대시보드 (`');
  todoText = todoText.replace(/-\s*\[\s*\]\s*스마트 SCM & 물류 메인 대시보드 \(\`/g, '- [x] 스마트 SCM & 물류 메인 대시보드 (`');
  fs.writeFileSync(todoListPath, todoText, 'utf8');
  console.log('Updated 다음작업일정.md successfully');
}

// 3. 대화기록 생성 (대화 요약 및 백링크)
const convPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\MY-DB\\\\대화기록_3대_메인_대시보드_구축.md';
const convContent = `---
title: "3대 핵심 모듈 메인 대시보드(/hr, /approval, /scm) 구축 및 물류 독립성 이식"
date: "${new Date().toISOString()}"
category: "frontend"
project: "COBIL-ONE"
tags: ["메인 대시보드", "HR 대시보드", "결재 대시보드", "SCM 물류 대시보드", "React", "Next.js"]
---

## 문제점 및 배경
1. 기존 코빌원 내 인사(\`/hr\`), 결재(\`/approval\`) 화면은 상세 테이블 목록만 나열되어 있어, 사용자가 접속했을 때 핵심 현황을 한눈에 파악할 수 있는 메인 대시보드(KPI) 영역이 부재했음.
2. 특히 \`스마트 SCM & 물류\` 모듈은 메인 대시보드 링크가 임시로 \`/orders\`(영업 수주)로 리다이렉트되고 있어서, 물류 본연의 메인 진입점이 상실된 상태였음.

## 의사결정 이유 및 핵심 작업
1. **모듈 경계의 엄격한 유지**: 창고, 영업, 생산, 물류의 데이터를 억지로 섞지 않고 각 모듈 고유의 메인 대시보드를 독립 구축하기로 승인.
2. **인사/급여 대시보드 (\`/hr\`)**: 오늘 출근율(%), 휴가 승인 건수, 급여일 D-Day, 근태 미퇴근 예외 건수 등 4종 KPI 카드를 상단에 배치.
3. **스마트 결재 대시보드 (\`/approval\`)**: 결재 대기, 내 기안, 승인 완료, 반려/보류 4종 KPI 카드를 추가하여 결재선 현황 가시화.
4. **[신규] 스마트 SCM & 물류 대시보드 (\`/scm\`)**:
   - 임시 리다이렉트 연결을 끊고, 독립된 \`/scm\` 물류 메인 대시보드 구축.
   - 출하/배송, 입고/검수, 반품/회수, 품질클레임 4대 물류 KPI 및 6대 물류 기능 바로가기 그리드 카드 배치.
   - \`SidebarMenuList.tsx\`의 SCM 대시보드 라우팅을 \`/scm\`으로 연결.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;
fs.writeFileSync(convPath, convContent, 'utf8');
console.log('Created 대화기록_3대_메인_대시보드_구축.md successfully');
