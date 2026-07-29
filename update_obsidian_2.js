const fs = require('fs');
const path = require('path');

const worksPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works';
const cobilPath = path.join(worksPath, 'COBIL');

const logPath = path.join(cobilPath, '코빌원', '대화기록_보관소', '대화기록_회계전표_OCR_에러해결.md');

const logContent = `
### 4. 추가 고도화 작업 (Upstage Regex & 어드민 UI)
- **Upstage Document AI 정규식 파싱 고도화**: 단순 텍스트 분리가 아닌 정밀 정규식(Regex)을 도입하여, 공급가액, 부가세, 사업자번호(10자리 포맷팅), 승인번호, 결제일시 등을 OpenAI 엔진에 버금가게 완벽히 추출하도록 파서를 업그레이드함.
- **어드민(COBIL-admin) OCR API 관리 UI 추가**: 환경설정 탭에 슈퍼관리자 전용 'AI 영수증 OCR 설정' 섹션을 추가함. 이 UI를 통해 소스코드 수정 없이도 언제든 OpenAI와 Upstage 간의 엔진 스위칭(active_provider) 및 API 키 관리가 실시간으로 가능해짐.
`;

if (!fs.existsSync(path.dirname(logPath))) fs.mkdirSync(path.dirname(logPath), { recursive: true });

let existingLog = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
if (!existingLog.includes('추가 고도화 작업 (Upstage Regex & 어드민 UI)')) {
  fs.appendFileSync(logPath, logContent, 'utf8');
  console.log('Obsidian successfully appended with the additional admin and upstage logs.');
} else {
  console.log('Already updated.');
}
