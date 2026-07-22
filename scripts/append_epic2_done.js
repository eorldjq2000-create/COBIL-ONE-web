const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

// 1. 작업완료목록.md 덧붙이기 (Append)
const doneContent = `
### [${dateStr}] [Epic 2] 수주, 수금, BOM, 생산지시 목록 UI/UX 고도화 및 GooDropdown 200줄 세분화 완수
- **작업 내용**: 
  1. 수주/발주 목록 (\`SalesOrdersFrame\` / \`OrderList\`): \`OrderListItemAccordion.tsx\` 및 \`OrderListPaginationBar.tsx\`로 200줄 이내 세분화 분리. 항목별 창고 태그 뱃지 노출, 클릭 시 품목 상세 아코디언 슬라이드 다운, 10/20/50개 단위 동적 페이지네이션 및 월별/검색어 통합 필터링 적용.
  2. 수금 관리 (\`CollectionsTab\`): 거래처별 수금율 프로그레스 바 가시화 및 미수금 아코디언 상세 뷰 이식.
  3. BOM 자재명세서 (\`BomList\`): \`GooDropdown\` (motion/react 기반 fluid 무단 체인지 애니메이션) 드롭다운 이식 및 하위 투입 원부자재 아코디언 뷰 완성.
  4. 생산지시 현황 (\`OrderList\`): 생산라인 필터링에 \`GooDropdown\` 및 공정 상태 뱃지 가시성 강화.
- **의사결정 이유**: 기존 나열형 목록의 데이터 탐색 병목을 해소하고, 사장님의 1대 철학인 '개별 파일 200줄 미만 극 세분화' 규칙과 'Gooey 애니메이션 반응성'을 완벽히 이식하여 사용성과 시스템 무결성을 극대화함.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]] | [[대화기록_수주_수금_BOM_생산지시_고도화]]
`;

const doneListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
if (fs.existsSync(doneListPath)) {
  fs.appendFileSync(doneListPath, doneContent, 'utf8');
  console.log('Appended to 작업완료목록.md successfully');
}

// 2. 다음작업일정.md에서 완료된 2번 항목 갱신
const todoListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\다음작업일정.md';
if (fs.existsSync(todoListPath)) {
  let todoText = fs.readFileSync(todoListPath, 'utf8');
  todoText = todoText.replace(/### \[Epic\] 수주, 수금, BOM, 생산지시 목록 고도화[\s\S]*?(?=### \[Epic\] 글로벌 탑 네비게이션)/, '');
  fs.writeFileSync(todoListPath, todoText, 'utf8');
  console.log('Updated 다음작업일정.md successfully');
}

// 3. 대화기록 생성 (대화 요약 및 백링크)
const convPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\MY-DB\\\\대화기록_수주_수금_BOM_생산지시_고도화.md';
const convContent = `---
title: "수주, 수금, BOM, 생산지시 목록 UI/UX 고도화 및 GooDropdown 200줄 세분화 완수"
date: "${new Date().toISOString()}"
category: "frontend"
project: "COBIL-ONE"
tags: ["UI_UX", "수주", "수금", "BOM", "생산지시", "GooDropdown", "200줄세분화", "React", "Next.js"]
---

## 문제점 및 배경
1. 기존 수주, 수금, BOM, 생산지시 목록이 단순 테이블 형식으로 나열되어 있어, 하위 자재 명세나 주문 포함 품목을 확인하기 위해 페이지를 이동하거나 모달을 자주 열어야 하는 탐색 불편함이 존재했음.
2. 드롭다운 및 선택창 UI가 기본 브라우저 native select로 되어 있어, 모던하고 쫀득한(fluid) 사용자 경험을 제공하지 못했음.
3. 컴포넌트 파일들이 비대해질 위험이 있어 사장님의 '200줄 미만 극 세분화' 규칙 준수가 강하게 요구됨.

## 의사결정 이유 및 핵심 작업
1. **200줄 미만 파일 세분화**:
   - \`OrderListItemAccordion.tsx\` (100줄): 수주 항목 개별 아코디언 및 하위 품목 테이블
   - \`OrderListPaginationBar.tsx\` (50줄): 동적 페이지네이션 컨트롤러
   - \`OrderList.tsx\`: 상위 조립 레이아웃 분리
2. **GooDropdown 고도화 적용**:
   - BOM 자재명세서 및 생산지시 현황의 창고/생산라인 필터 드롭다운에 motion/react 기반의 \`GooDropdown\`을 전면 채택하여 쫀득한 애니메이션 획득.
3. **아코디언 & 상태 프로그레스 바 적용**:
   - 수금 관리(\`CollectionsTab.tsx\`): 거래처별 수금율 프로그레스 바 및 미수금 아코디언 상세 뷰 탑재.
   - BOM 목록(\`BomList.tsx\`): 제품 클릭 시 하위 투입 원부자재 수량 및 단위 원가 트리 확장.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;
fs.writeFileSync(convPath, convContent, 'utf8');
console.log('Created 대화기록_수주_수금_BOM_생산지시_고도화.md successfully');
