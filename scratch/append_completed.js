const fs = require('fs');
const filePath = 'C:\\\\Users\\\\cs376\\\\안티그래비티\\\\second-brain\\\\Works\\\\COBIL\\\\코빌원\\\\03_로드맵_및_일정\\\\작업완료목록.md';
let content = fs.readFileSync(filePath, 'utf8');

const newLog = `\n\n### 2026-07-20: 핫픽스 4 (수금관리 Firebase 보안 룰 누락 에러 해결)
- **문제 배경 및 의사결정**: 영업 모듈에서 수금 등록 및 목록 조회를 시도할 때, \`Failed to load collections\` 및 \`Failed to fetch client receivables\` (Permission Denied) 에러가 발생하여 데이터 로드가 완전히 막히는 심각한 버그가 보고되었습니다.
- **해결 및 의사결정**:
  1. **보안 룰 누락 확인**: \`firestore.rules\`를 전수조사한 결과, 영업/수금 관련 최신 컬렉션(\`Collections\`, \`clientReceivables\`, \`PurchaseRequests\`, \`WorkOrders\` 등)에 대한 읽기/쓰기 권한(match block)이 룰셋에 누락되어 기본 거부(deny) 처리되고 있었습니다.
  2. **권한 허용 패치 적용**: 해당 컬렉션들에 대해 \`isAuthenticated() && belongsToCompany(companyCode)\` 조건을 만족하면 읽기/쓰기를 허용하도록 \`firestore.rules\` 내부 \`Companies/{companyCode}\` 경로 밑에 룰을 추가하였습니다.
  3. **완전한 룰셋 배포 가이드**: 사용자가 Firebase 콘솔에 직접 붙여넣을 수 있도록, 일부분의 수정(diff)이 아닌 처음부터 끝까지 완성된 **완전한 전체 룰 코드(Complete Ruleset)**를 아티팩트로 제공하여 휴먼 에러를 원천 차단했습니다.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[영업_수금_모듈]]
`;

if (!content.includes('핫픽스 4 (수금관리 Firebase 보안 룰 누락 에러 해결)')) {
  fs.writeFileSync(filePath, content + newLog);
  console.log('Appended successfully');
} else {
  console.log('Already exists');
}
