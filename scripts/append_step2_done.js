const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];
const secondBrainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 작업완료목록.md 덧붙이기
const doneFile = path.join(secondBrainPath, 'Works', 'COBIL', '작업완료목록.md');
const doneContent = `
### [${dateStr}] [Step 2] 관리자 앱(COBIL-admin) 100% 월간 구독 전면 적용 완수
- **수정 사유**: 코빌원의 결제 플랜 정책이 100% 월간 구독 단일 체계임에 따라 어드민 모달 및 백엔드 API에서 연간 구독 선택지/잔재 완전 소거
- **주요 구현 내용**:
  1. \`SubscriptionAdjustModal.tsx\`: \`billingCycle\`을 'MONTHLY' 단일값으로 고정 및 연간 구독 선택지 제거
  2. \`/api/admin/update-subscription\`: 백엔드 트랜잭션 수동 변경 시 월간 결제로 강제 고정
- **검증**: \`COBIL-admin\` \`npm run build\` 성공 및 GitHub 저장소 최신화 완료
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;

if (fs.existsSync(doneFile)) {
  const currentDone = fs.readFileSync(doneFile, 'utf8');
  if (!currentDone.includes('[Step 2] 관리자 앱(COBIL-admin) 100% 월간 구독 전면 적용 완수')) {
    fs.appendFileSync(doneFile, doneContent, 'utf8');
    console.log('작업완료목록.md 덧붙이기 완료');
  }
}

// 2. 대화기록_어드민_월간구독_단일화.md 기록
const conversationFile = path.join(secondBrainPath, 'Works', 'COBIL', 'COBIL-admin', '대화기록_어드민_월간구독_단일화.md');
const dir = path.dirname(conversationFile);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const convContent = `---
title: 어드민 100% 월간 구독 단일 체계 고정 기록
date: ${dateStr}
category: backend-api
project: COBIL-admin
tags: [admin, subscription, monthly, cobil-admin]
---

# 📝 관리자 앱 100% 월간 구독 단일화 대화 및 구현 기록

## 1. 배경 및 이슈
- 사용자의 피드백("우리 연간구독없어")에 따라, 관리자 모달 및 백엔드 결제 API에 남아있던 연간 구독(YEARLY) 선택지 잔재를 100% 제거함.

## 2. 의사결정 및 구현
- \`SubscriptionAdjustModal.tsx\`에서 결제 주기 상태를 'MONTHLY'로 고정하고, 연간 플랜 선택 UI 제거.
- \`/api/admin/update-subscription\` 백엔드 API 단에서도 billingCycle을 MONTHLY 단일값으로 고정하여 시스템 무결성 보장.

## 3. 검증
- \`COBIL-admin\` 빌드 성공 (\`npm run build\`)
- Git 푸시 완수

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;

fs.writeFileSync(conversationFile, convContent, 'utf8');
console.log('대화기록 문서 기록 완료');
