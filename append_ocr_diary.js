const fs = require('fs');
const text = `
## 9. OCR API 연동 오류 핫픽스 (경로 및 필드명 불일치)
- **문제점 (OCR API keys not configured in Admin)**: 관리자 페이지(COBIL-admin)에서 글로벌 API 키를 저장했음에도 불구하고, 실제 서비스(MY-DB)에서 영수증 스캔을 시도하면 500 에러와 함께 키가 세팅되지 않았다는 에러 발생.
- **원인 분석**: COBIL-admin은 API 키를 \`system_config\` 컬렉션의 \`global_apis\` 문서에 저장(\`active_ocr_provider\`, \`openai_key\`, \`upstage_key\` 필드 사용)하고 있었으나, MY-DB의 백엔드 API 라우트(일반전표, 세금계산서, 명함 OCR) 3곳은 과거 버전인 \`SystemSettings\` 컬렉션의 \`ApiKeys\` 문서(\`active_provider\`, \`openai_api_key\`, \`upstage_api_key\` 필드 사용)를 참조하고 있어 발생한 데이터베이스 스키마 불일치(Mismatch) 버그.
- **해결 과정**: MY-DB의 OCR 관련 API 라우트 3곳을 모두 수정하여 \`adminDb.collection('system_config').doc('global_apis').get()\` 경로를 참조하도록 변경하고, 필드명도 어드민과 동일하게 매핑 적용 완료.
`;
fs.appendFileSync('C:\\Users\\황령산PC-04\\안티그래비티 폴더\\second brain\\Diary\\2026\\07\\25\\2026-07-25_[코빌원]_어드민_UI수정_및_OCR_2차확장.md', text);
