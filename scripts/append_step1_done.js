const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

const secondBrainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 작업완료목록.md 덧붙이기
const doneFile = path.join(secondBrainPath, 'Works', 'COBIL', '작업완료목록.md');
const doneContent = `
### [${dateStr}] [Step 1] 고객용 앱(MY-DB) 회계 대시보드 지출 현황 통합 완수
- **수정 사유**: 지출 캘린더/현황에 분산되어 있던 지출 비율 및 요약 지표를 대시보드 1번 프레임으로 통합하여 재무 흐름 시각화
- **주요 구현 내용**:
  1. \`ExpenseCategoryPieChart.tsx\` (130줄 분리 컴포넌트) 신규 생성 (recharts 파이 차트, i18n 적용)
  2. \`src/app/finance/page.tsx\` 대시보드 1번 프레임에 카테고리별 지출 비율 및 통합 지출 요약 카드 노출
- **검증**: \`npm run build\` 무결점 패스 및 GitHub \`main\` 푸시 완료 (\`590345d\`)
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;

if (fs.existsSync(doneFile)) {
  const currentDone = fs.readFileSync(doneFile, 'utf8');
  if (!currentDone.includes('[Step 1] 고객용 앱(MY-DB) 회계 대시보드 지출 현황 통합 완수')) {
    fs.appendFileSync(doneFile, doneContent, 'utf8');
    console.log('작업완료목록.md 덧붙이기 완료');
  }
}

// 2. 대화기록_회계대시보드_지출통합.md 생성/덧붙이기
const conversationFile = path.join(secondBrainPath, 'Works', 'COBIL', '코빌원', 'MY-DB', '대화기록_회계대시보드_지출통합.md');
const convContent = `---
title: 회계 대시보드 1단계 지출 현황 통합 작업 기록
date: ${dateStr}
category: frontend
project: MY-DB
tags: [finance, dashboard, recharts, i18n]
---

# 📝 회계 대시보드 1단계 지출 현황 통합 대화 및 구현 기록

## 1. 발생했던 문제점 및 배경
- 기존 지출 현황/캘린더 탭에 흩어져 있던 카테고리별 지출(고정비/변동비) 비율과 월별 지출 합계 요약 정보가 대시보드 메인 화면에서 누락되어 있어, 사용자가 재무 가용성을 한눈에 파악하기 불편했음.
- 사장님 지시에 따라 시스템 안전을 위해 5단계 분할 진행 방식을 도입하고, 그 첫 단계로 지출 현황을 대시보드 첫 화면으로 통합하기로 결정함.

## 2. 의사결정 이유 및 아키텍처
- **컴포넌트 세분화**: 200줄 제한 클린 코드 규격 준수를 위해 \`ExpenseCategoryPieChart.tsx\`(130줄)를 독자 컴포넌트로 분리.
- **i18n 다국어 규칙**: 신규 생성된 모든 UI 라벨에 \`useLanguage\` 훅 및 \`t('...')\` 변환 자동 적용.
- **SSR 수화 오류 방지**: recharts 렌더링 시 \`mounted\` 상태 체크를 통해 서버/클라이언트 불일치 문제 예방.

## 3. 구현 결과
- GitHub commit: \`590345d\`
- 빌드 검증: \`npm run build\` 성공

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;

fs.writeFileSync(conversationFile, convContent, 'utf8');
console.log('대화기록 문서 기록 완료');
