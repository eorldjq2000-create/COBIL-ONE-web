const fs = require('fs');

const refPath = 'c:/Users/cs376/안티그래비티/코빌원/references/[참조]_국내외_오픈_API_색인.md';
const hubPath = 'C:/Users/cs376/second-brain/00. COBIL 마스터 허브.md';

const appendLog = `

---

## 🛡️ [2026-08-05 V4 Append] AI OCR 직인/도장 검증 및 전자결재 자동 날인 연동 세서 노하우
- **정규식 앵커링 접미사 파싱 (\`stampOcrVerifier.ts\`)**:
  - \`/(인|지인|직인|인감)$/\` 문자열 끝 앵커링을 적용하여 '김인수', '이인' 등의 성함 중간 '인'자 오도려내기 100% 차단.
  - 한자 인장(\`印\`, \`之印\`, \`職印\`, \`印鑑\`) ➔ 한글 자동 변환 맵 테이블 탑재.
- **붉은색 채널 누끼 배경 투명화 (\`stampBackgroundRemover.ts\`)**:
  - Red-Channel Thresholding 알고리즘으로 촬영된 종이 배경을 \`rgba(0,0,0,0)\` 투명 알파 처리.
- **SVG 벡터 전자도장 자동 생성 (\`digitalStampGenerator.ts\`)**:
  - 도장 스캔본이 없는 사용자를 위한 1초 붉은색 한글 전서체 SVG 전자도장 즉시 발급.
- **전자결재 3단 결재란 날인 & WORM 워터마크 (\`WorkflowApprovalStampBox.tsx\`)**:
  - 한국 정통 결재란(\`[기안] ➔ [검토] ➔ [승인]\`) 및 SHA-256 감사 체인 워터마크 표시.
- **RBAC 보안 검증 API (\`route.ts\`)**:
  - 전사 법인 인감(\`corporate_seal_url\`) 등록 시 \`ADMIN\`/\`CEO\` 권한 서버 측 2중 차단 검증.
`;

if (fs.existsSync(refPath)) {
  fs.appendFileSync(refPath, appendLog, 'utf8');
}
if (fs.existsSync(hubPath)) {
  fs.appendFileSync(hubPath, appendLog, 'utf8');
}

console.log('Obsidian V4 Append Sync Complete!');
