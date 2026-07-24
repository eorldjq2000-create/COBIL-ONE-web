const fs = require('fs');
const path = require('path');

const completedWorkPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md';

const completedContent = `
### 🎯 회계/세무 대시보드 실데이터 동적 연동 (하드코딩 제거)
- **작업 목표**: 매출 총이익률 그래프와 예상 수입/지출 카드에 박혀 있던 가짜 데이터(Mock Data)를 제거하고, 실제 DB 트랜잭션 내역을 기반으로 6개월 치 재무 데이터를 동적 시각화.
- **수행 내역**:
  - \`useFinanceDashboard.ts\` 커스텀 훅을 신설하여 100% 실데이터 연동 아키텍처로 개편.
  - 현재 시점을 기준으로 과거 6개월 치의 월별 \`Expenses\` (지출/원가)와 \`clientReceivables\` (수금/매출액)를 서버리스 쿼리(Firestore)로 집계.
  - 다국어(i18n) 시스템 보완: 차트 X축에 표기되던 하드코딩 텍스트(예: "2월")를 \`t('date.month.X')\`로 치환하여 Vercel 배포 완료.
- **의사결정 및 대화 요약**:
  - 사장님께서 "하드코딩해놨을것같은데", "당연히 실제데이터로 가야지"라고 정곡을 찔러주셔서, 시연용 가짜 데이터를 과감히 도려내고 즉시 팩트체크 후 아키텍처를 수정했습니다.
  - 당장 실데이터가 쌓이지 않아 차트가 0%로 평평하더라도, 향후 영업/회계 모듈에서 트랜잭션이 발생할 때마다 실시간으로 살아 움직이는 무결성 지표를 확보하는 것이 B2B ERP의 본질이라는 합의하에 100% 실데이터(Bypass) 로직으로 교체했습니다.
🔗 **Related**: [[00. COBIL 전사 마스터 허브]] | [[코빌원]]
`;

function appendSafely(filePath, contentToAppend) {
    let fileContent = '';
    if (fs.existsSync(filePath)) {
        fileContent = fs.readFileSync(filePath, 'utf8');
    }
    
    const signature = contentToAppend.split('\n').find(line => line.trim().startsWith('### '));
    if (fileContent.includes(signature.trim())) {
        console.log(`Already appended to ${filePath}`);
        return;
    }

    fs.appendFileSync(filePath, '\n' + contentToAppend, 'utf8');
    console.log(`Successfully appended to ${filePath}`);
}

appendSafely(completedWorkPath, completedContent);
