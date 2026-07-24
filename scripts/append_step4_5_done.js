const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];
const secondBrainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 작업완료목록.md 덧붙이기
const doneFile = path.join(secondBrainPath, 'Works', 'COBIL', '작업완료목록.md');
const doneContent = `
### [${dateStr}] [Step 4 & 5] 관리자 앱 인원 한도(maxUsers) 수동 조정 & 고객사 상세 패널 SLA 크레딧 원터치 조정 연동 완수
- **수정 사유**: 사장님 피드백에 따라 고객사 클릭 시 펼쳐지는 상세 패널에서 SLA 크레딧 조정 및 인원 한도 수동 조정을 직관적으로 원터치 실행할 수 있도록 UX 개편
- **주요 구현 내용**:
  1. \`COBIL-admin\`: \`CompaniesTable.tsx\` 상세 패널 보유 SLA 크레딧 항목 우측에 \`+ SLA 크레딧 조정\` 버튼 탑재
  2. \`COBIL-admin\`: \`SubscriptionAdjustModal.tsx\`에서 \`maxUsers\`(인수 한도) 수동 입력 폼 및 백엔드 트랜잭션 연동 완료
- **검증**: \`COBIL-admin\` \`npm run build\` 성공 패스 및 GitHub \`main\` 푸시 완료 (\`a457079\`)
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;

if (fs.existsSync(doneFile)) {
  const currentDone = fs.readFileSync(doneFile, 'utf8');
  if (!currentDone.includes('[Step 4 & 5] 관리자 앱 인원 한도(maxUsers) 수동 조정')) {
    fs.appendFileSync(doneFile, doneContent, 'utf8');
    console.log('작업완료목록.md 덧붙이기 완료');
  }
}

// 2. 대화기록_인원한도_및_SLA크레딧_연동.md 기록
const conversationFile = path.join(secondBrainPath, 'Works', 'COBIL', 'COBIL-admin', '대화기록_인원한도_및_SLA크레딧_연동.md');
const dir = path.dirname(conversationFile);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const convContent = `---
title: 인원 한도 및 SLA 크레딧 원터치 연동 기록
date: ${dateStr}
category: backend-api
project: COBIL-admin
tags: [admin, sla-credits, maxUsers, user-limit, cobil-admin]
---

# 📝 인원 한도 수동 조정 및 SLA 크레딧 원터치 조정 대화 및 구현 기록

## 1. 배경 및 피드백
- 사장님 지시사항: "4단계는 지금 되지않나 5단계도 고객사 누르면 나오는 상세에 넣는게좋을것같고"
- 고객사 테이블의 확장 상세 패널에서 관리자가 바로 SLA 크레딧 및 인원 한도(maxUsers)를 원터치로 조정할 수 있도록 UX를 개편함.

## 2. 구현 내용
- \`CompaniesTable.tsx\` 상세 패널에 보유 SLA 크레딧 금액과 함께 \`+ SLA 크레딧 조정\` 원터치 버튼 배치.
- \`SubscriptionAdjustModal.tsx\`의 \`maxUsers\` 인원 한도 설정 폼과 연동하여, 수정 시 Firestore \`Companies\` 및 \`Users\` 문서가 서버 사이드 트랜잭션으로 업데이트됨.

## 3. 검증
- \`COBIL-admin\` \`npm run build\` 통과
- Git 푸시 완수 (\`a457079\`)

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;

fs.writeFileSync(conversationFile, convContent, 'utf8');
console.log('대화기록 문서 기록 완료');
