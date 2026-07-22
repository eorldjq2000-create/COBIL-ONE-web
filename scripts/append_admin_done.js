const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

// 1. 작업완료목록.md 덧붙이기 (Append)
const doneContent = `
### [${dateStr}] [COBIL-admin] 관리자 앱 최신화 및 요금/인원한도/물류모듈/SLA크레딧 5대 결함 완전 수정 완수
- **작업 내용**: 
  1. \`SubscriptionAdjustModal.tsx\` 모듈 목록에 \`scm\` (스마트 SCM & 물류) 모듈 전사 등록 완료.
  2. \`YEARLY\` 연간 구독 옵션 전면 삭제 (100% 월간 단일 결제 체계로 정정).
  3. 인원 한도(\`maxUsers\`) 수동 조정 입력 필드 탑재 및 백엔드 FaaS API (\`/api/admin/update-subscription\`) 연동.
  4. \`CompaniesTable.tsx\` 내 인원 한도 표시 버그 (\`maxUsers || maxStaff || staffLimit || 5\` 융합 매핑) 교정 및 보유 SLA 서비스 크레딧(\`serviceCredits\`) 잔액 가시화.
  5. SLA 서비스 크레딧 원터치 수동 부여 API (\`/api/subscriptions/credit/route.ts\`) 신설.
- **의사결정 이유**: 고객용 앱(\`MY-DB\`)의 B2B SaaS 요금 개편 및 SCM 모듈 확장, SLA 보상 정책과 관리자 앱간의 데이터 정합성 및 무결성을 100% 동기화하기 위함.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]] | [[대화기록_어드민_최신화_및_결함보완]]
`;

const doneListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
if (fs.existsSync(doneListPath)) {
  fs.appendFileSync(doneListPath, doneContent, 'utf8');
  console.log('Appended to 작업완료목록.md successfully');
}

// 2. 다음작업일정.md 갱신
const todoListPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\다음작업일정.md';
if (fs.existsSync(todoListPath)) {
  let todoText = fs.readFileSync(todoListPath, 'utf8');
  todoText = todoText.replace(/### \[Epic\] COBIL-admin 관리자 앱 최신화[\s\S]*?(?=### \[Epic\])/, '');
  fs.writeFileSync(todoListPath, todoText, 'utf8');
  console.log('Updated 다음작업일정.md successfully');
}

// 3. 대화기록 생성 (대화 요약 및 백링크)
const convPath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\COBIL-admin\\\\대화기록_어드민_최신화_및_결함보완.md';
const convContent = `---
title: "COBIL-admin 관리자 앱 최신화 및 요금/인원한도/물류모듈/SLA크레딧 5대 결함 완결"
date: "${new Date().toISOString()}"
category: "backend-core"
project: "COBIL-admin"
tags: ["COBIL-admin", "maxUsers", "scm", "SLA-Credit", "MonthlyPlan", "V4Obsidian"]
---

## 문제점 및 배경
1. 고객용 앱(\`MY-DB\`)에는 SCM/물류 모듈이 탑재되어 있고 100% 월간 결제로 개편되었으나, 관리자 앱(\`COBIL-admin\`) 모달에는 SCM 모듈이 누락되어 있고 연간 구독 잔재가 남아 있었음.
2. 기업별 인원 한도(\`maxUsers\`)를 수동 조정하는 필드가 어드민 모달에 없었고, 테이블 상에서 프로퍼티 명칭 불일치로 인원 한도가 무조건 5명으로 찌그러져 표시되었음.
3. 장애 보상용 SLA 서비스 크레딧 수동 지급 도구가 부재했음.

## 의사결정 이유 및 핵심 해결책
1. **SCM 모듈 및 100% 월간 체계 전환**: \`SubscriptionAdjustModal.tsx\`에 \`scm\` 추가 및 \`YEARLY\` 옵션 영구 소거.
2. **인원 한도 (\`maxUsers\`) 수동 조정**: 어드민 모달에 숫자 입력란을 만들고 FaaS API를 통해 \`Companies\` 및 \`Users\`에 \`maxUsers\`, \`maxStaff\`, \`staffLimit\` 3개 프로퍼티를 원자적으로 동시 기록하도록 개편.
3. **디스플레이 프로퍼티 융합**: \`CompaniesTable.tsx\`에서 \`company.maxUsers || company.maxStaff || company.staffLimit || 5\` 구문으로 융합 매핑하여 가시화 정합성 확보.
4. **SLA 크레딧 API 신설**: \`/api/subscriptions/credit\` 엔드포인트를 구축하여 특정 기업에 SLA 보상 크레딧 원터치 지급 연동.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]]
`;
fs.writeFileSync(convPath, convContent, 'utf8');
console.log('Created 대화기록_어드민_최신화_및_결함보완.md successfully');
