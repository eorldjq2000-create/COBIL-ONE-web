const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];
const secondBrainPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain';

// 1. 작업완료목록.md 덧붙이기
const doneFile = path.join(secondBrainPath, 'Works', 'COBIL', '작업완료목록.md');
const doneContent = `
### [${dateStr}] [Step 3] 관리자 앱 & 고객용 앱 SCM/물류 모듈 전사 등록 및 활성 뱃지 연동 완수
- **수정 사유**: 고객사 관리 및 시스템 관리 모듈 목록에서 누락되어 있던 '스마트 SCM & 물류(scm)' 모듈을 전사 시스템에 등록 및 어드민 뷰와 연동
- **주요 구현 내용**:
  1. \`COBIL-admin\`: \`SubscriptionAdjustModal.tsx\` 모듈 목록에 SCM 공식 등록
  2. \`COBIL-admin\`: \`CompaniesTable.tsx\` 기업 상세 패널에 SCM을 포함한 활성 모듈 뱃지(\`SCM·물류\` 등) 가시화
  3. \`MY-DB\`: \`SubscriptionGuard.tsx\`에 \`scm\` 모듈 매핑 및 접근 통제 100% 매칭 검증
- **검증**: \`COBIL-admin\` \`npm run build\` 성공 및 GitHub \`main\` 푸시 완료 (\`1340ac5\`)
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]] | [[MY-DB]]
`;

if (fs.existsSync(doneFile)) {
  const currentDone = fs.readFileSync(doneFile, 'utf8');
  if (!currentDone.includes('[Step 3] 관리자 앱 & 고객용 앱 SCM/물류 모듈 전사 등록')) {
    fs.appendFileSync(doneFile, doneContent, 'utf8');
    console.log('작업완료목록.md 덧붙이기 완료');
  }
}

// 2. 대화기록_SCM물류모듈_전사연동.md 기록
const conversationFile = path.join(secondBrainPath, 'Works', 'COBIL', 'COBIL-admin', '대화기록_SCM물류모듈_전사연동.md');
const dir = path.dirname(conversationFile);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const convContent = `---
title: SCM 물류 모듈 전사 시스템 등록 및 연동 기록
date: ${dateStr}
category: backend-api
project: COBIL-admin
tags: [admin, scm, logistics, subscription-guard, cobil-admin]
---

# 📝 SCM 물류 모듈 전사 시스템 등록 및 연동 기록

## 1. 이슈 및 배경
- 시스템 관리 및 고객사 관리에서 물류 모듈(SCM)이 빠져 있어 관리자가 고객사의 SCM 권한을 직접 제어하거나 한눈에 활성화 여부를 확인하기 어려웠음.

## 2. 해결 및 아키텍처
- 어드민 구독 수동 조정 모달(\`SubscriptionAdjustModal.tsx\`)의 공식 모듈 리스트에 \`scm\` (스마트 SCM & 물류) 등록.
- 어드민 기업 목록 테이블(\`CompaniesTable.tsx\`) 상세 뷰에 활성 모듈 뱃지 목록을 노출하여, SCM을 포함한 모듈 구독 상태를 즉시 파악할 수 있도록 개편.
- 고객용 앱 \`SubscriptionGuard.tsx\`와의 \`scm\` 모듈 ID 100% 이중 상호 연동 확인.

## 3. 검증
- \`COBIL-admin\` \`npm run build\` 통과
- Git 푸시 완수 (\`1340ac5\`)

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;

fs.writeFileSync(conversationFile, convContent, 'utf8');
console.log('대화기록 문서 기록 완료');
