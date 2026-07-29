const fs = require('fs');
const path = require('path');

const dateStr = new Date().toISOString().split('T')[0];

const targetPaths = [
  'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md',
  'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works\\COBIL\\코빌원\\03_로드맵_및_일정\\작업완료목록.md',
];

const appendContent = `

### [${dateStr}] [종합 완결] 회계 대시보드 고도화 & 관리자 앱(COBIL-admin) 최신화 5대 단계 완수
- **수정 요약**:
  1. **[1단계] MY-DB 회계 대시보드 지출 현황 통합**: \`ExpenseCategoryPieChart.tsx\` (recharts, i18n) 생성 및 1번 프레임 지출 요약 카드 배치 (\`590345d\`)
  2. **[2단계] COBIL-admin 100% 월간 구독 전면 적용**: 어드민 모달/API 연간 구독 선택지 및 잔재 소거
  3. **[3단계] SCM/물류 모듈 전사 시스템 등록**: 모듈 목록에 \`scm\` 공식 추가 & 기업 상세 패널 활성 뱃지 표시 (\`1340ac5\`)
  4. **[4단계] 인수(최대 인원 수) 수동 조정 연동**: \`maxUsers\` 숫자로 직접 조정 입력 폼 및 Firestore 트랜잭션 연동
  5. **[5단계] 고객사 상세 패널 SLA 크레딧 원터치 버튼 탑재**: 기업 클릭 상세 뷰에서 \`+ SLA 크레딧 조정\` 원터치 팝업 지원 (\`a457079\`)
- **검증**: \`MY-DB\` & \`COBIL-admin\` 2개 앱 빌드 성공 패스 및 GitHub \`main\` 푸시 완료
- 🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-admin]] | [[MY-DB]]
`;

targetPaths.forEach(filePath => {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    let existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
    if (!existing.includes('[종합 완결] 회계 대시보드 고도화')) {
      fs.appendFileSync(filePath, appendContent, 'utf8');
      console.log(`Successfully appended to: ${filePath}`);
    } else {
      console.log(`Already synced: ${filePath}`);
    }
  } catch (err) {
    console.error(`Failed to update ${filePath}:`, err);
  }
});
