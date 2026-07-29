const fs = require('fs');
const path = require('path');
const diaryPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Diary\\2026\\07\\2026-07-20.md';

let content = fs.existsSync(diaryPath) ? fs.readFileSync(diaryPath, 'utf8') : '# 2026-07-20 작업 일지\n';

const logEntry = `

## 💡 대화 맥락 및 트러블슈팅 기록 (Vercel 배포 및 PWA)

**1. Vercel 배포 에러 (Module not found) 해결**
- **문제점**: 로컬에만 \`motion\`, \`framer-motion\` 패키지를 설치하고 깃허브로 \`package.json\`을 푸시하지 않아 Vercel 온라인 빌드 서버에서 에러가 발생.
- **해결책**: 누락된 의존성을 깃허브 \`main\` 브랜치로 푸시하여 Vercel 배포 에러를 정상적으로 복구함.

**2. Firestore INTERNAL ASSERTION FAILED 에러 해결**
- **문제점**: 메인 대시보드 진입 시 Firestore의 오프라인 지속성(IndexedDB)이 엉뚱한 시점에 호출되어 충돌(Unexpected state) 발생.
- **해결책**: 랜딩 페이지(\`page.tsx\`)에 잔존해 있던 미사용 Firebase 임포트 코드(\`db, doc, onSnapshot\`)를 완전히 제거하여 Vercel 배포 시 발생하던 앱 충돌(Crash)을 완벽히 차단.

**3. 오프라인 PWA 및 보안(Zero-Trust) 전략 논의**
- **문제점**: 오프라인 상태에서 메뉴 이동 시 나타나는 '네트워크 에러'에 대해 앱(Flutter/React Native)으로 재개발해야 하는지 사장님께서 질문.
- **의사결정 (Why this works)**: 
  - 앱 재개발은 불필요함. \`@serwist/next\`를 통해 웹 자체를 캐싱하는 PWA 표준 기술 도입 기획안 확정.
  - **보안/법적 이슈 검토**: 공용 PC나 퇴사 기기에서의 로컬 데이터 유출(IndexedDB)을 막기 위해 로그아웃 시 \`Data Wiping(폭파)\`, \`HTTPS 암호화\`, \`Zero-Trust(본인 권한 데이터만 캐싱)\`의 3단계 보안 방어막을 구축하기로 함.
  - 아이폰(Safari)과 안드로이드(Chrome) 모두에서 '홈 화면에 추가' 시 네이티브 앱과 100% 동일한 구동(푸시 알림 포함)이 가능함을 팩트체크 완료.

**4. 향후 작업 계획 (Stitch MCP)**
- IDE를 껐다 켜서 \`mcp_config.json\`의 API 키 설정을 갱신한 후, 구글 Stitch MCP를 실전 호출하여 \`generate_screen_from_text\`를 테스트하기로 합의함.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[COBIL-ONE]]
`;

if (!content.includes('대화 맥락 및 트러블슈팅 기록 (Vercel 배포 및 PWA)')) {
    content += logEntry;
    fs.writeFileSync(diaryPath, content);
    console.log('Diary updated successfully.');
} else {
    console.log('Diary already contains this update.');
}
