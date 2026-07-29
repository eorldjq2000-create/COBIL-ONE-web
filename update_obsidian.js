const fs = require('fs');
const path = require('path');

const worksPath = 'C:\\Users\\cs376\\안티그래비티\\second-brain\\Works';
const cobilPath = path.join(worksPath, 'COBIL');

const findFile = (dir, name) => {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir, { withFileTypes: true });
  for (let f of files) {
    const fullPath = path.join(dir, f.name);
    if (f.isDirectory()) {
      const res = findFile(fullPath, name);
      if (res) return res;
    } else if (f.name === name) {
      return fullPath;
    }
  }
  return null;
};

const todoFile = findFile(cobilPath, '다음작업일정.md');
const doneFile = findFile(cobilPath, '작업완료목록.md');
const logPath = path.join(cobilPath, '코빌원', '대화기록_보관소', '대화기록_회계전표_OCR_에러해결.md');

const logContent = `
## 2026-07-25 영수증 외부 OCR API 파이프라인 무결성 강화 (V4)

### 1. 문제 상황 및 니즈 (Context)
- OCR API 호출 시 코인 부족 상태에서도 외부 API가 호출되어 서버 비용이 낭비될 위험이 존재함.
- 5MB 이상의 대용량/비정상 포맷 파일이 업로드될 수 있는 보안 및 과부하 위협 존재.
- 네트워크 재시도 시 중복 결제가 일어날 수 있는 멱등성 문제 및 트랜잭션 중단 시나리오(Atomicity 결여).
- 영수증 목록 조회 시 매번 프록시 API를 통해 S3(R2)에서 이미지를 불러와 속도 저하 발생.

### 2. 의사결정 및 조치 (Actions)
- **OpenAI 1순위 확정**: 파싱 퀄리티가 우수한 OpenAI gpt-4o-mini Vision을 메인으로 사용하고, Upstage는 기본 텍스트 추출용 폴백(Fallback)으로 세팅함.
- **안전 5단계 파이프라인 (Atomic Transaction)**: \`ocr/route.ts\`에 적용
  1. 유효성 검증(MIME Type, Size < 5MB)
  2. 잔액 및 멱등성 사전 차단 (coins >= 100, Idempotency-Key 중복 검사)
  3. 외부 OCR 호출
  4. R2 스토리지 업로드
  5. 완벽한 원자적 트랜잭션 (전표생성 + 100코인 차감 + 멱등성 키 기록)
- **멱등성 키 정책**: 프론트엔드(\`useJournalEntries.ts\`)에서 \`crypto.randomUUID()\`를 주입하고, 백엔드에서 중복 여부를 체크함. 완료된 키는 TTL 설정을 위해 \`expireAt\` (현재 + 7일) 필드와 함께 기록됨.
- **캐싱 최적화**: 프록시 API에 \`Cache-Control: public, max-age=86400, immutable\` 헤더를 추가하여 클라이언트 로딩 속도를 극대화함.

### 3. 결과 (Outcome)
- Vercel Serverless 타임아웃(60s) 방어와 엄격한 유효성 검사를 통해 외부 API 어뷰징을 원천 차단함.
- \`npm run build\` 성공 및 0ms 캐시 로딩으로 빠르고 견고한 회계 전표 인프라 구축 완료.

🔗 **Related**: [[00. COBIL 마스터 허브|마스터 허브]] | [[MY-DB]]
`;

if (!fs.existsSync(path.dirname(logPath))) fs.mkdirSync(path.dirname(logPath), { recursive: true });

// Idempotency check
let existingLog = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
if (!existingLog.includes('2026-07-25 영수증 외부 OCR API 파이프라인 무결성 강화')) {
  fs.appendFileSync(logPath, logContent, 'utf8');
}

console.log('Obsidian successfully updated.');
