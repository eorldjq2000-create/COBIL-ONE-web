---
intent: "PGR63-GEM — 원가 절감. v2 명함 인식(OCR) 공급자를 범용 OCR_ENDPOINT 에서 Gemini flash 직접 호출(safeFetch 경유)로 바꾸고, 같은 회사가 같은 이미지(file_object.sha256 동일)를 다시 올리면 외부 호출 없이 이전 결과를 돌려준다(캐시 적중은 토큰 0 — 원가 0 이고 같은 명함 재업로드에 두 번 받지 않는다). 0056 의 중복 인덱스 한 줄도 같이 지운다(bundle: PGR62 검수 보정)."
risk: high
attempt: 1
owns:
  - src/server/outbound/hosts.ts
  - src/server/sales/businessCardOcr.ts
  - src/server/sales/businessCardGemini.ts
  - src/server/sales/businessCardCache.ts
  - db/migrations/0056_platform_setting_keys.sql
  - tests/pg/fixtures/gemini_mock.ts
  - tests/pg/pgr62_ocr_token.test.ts
  - tests/pg/w4_s_ocr.test.ts
  - tests/pg/pgr63_ocr_gemini.test.ts
  - REPORT_PGR63-GEM.md
owns_source: "클로드 조사: processBusinessCardOcr 호출부는 src/app/api/v2/crm/ocr/business-card/route.ts:12 하나(시그니처 안 바뀜 → 라우트 수정 없음). safeFetch 목으로 OCR 응답 형식을 가정하는 시험은 grep 'OCR_ENDPOINT' tests → tests/pg/pgr62_ocr_token.test.ts:32-33,177, tests/pg/w4_s_ocr.test.ts:35-36 두 파일(응답 목·환경변수만 교체, owns). 호스트 목록 시험 src/server/outbound/send.test.ts 는 verify 에만 넣고 수정 안 함. 기존 수정 5개 + 새 파일 5개."
tests_checked: "tests/pg/pgr62_ocr_token.test.ts(K1~K7: 같은 fileId 반복 요청하지만 createTestFileObject 가 sha256 을 비워 캐시 안 탐 — 잔액 단언 그대로 유지), tests/pg/w4_s_ocr.test.ts(두 번째 요청이 phone 추가 — 캐시 대상 아님), tests/pg/w4_s_ocr_failure.test.ts(검증 단계 거부, 수정 금지), src/server/outbound/send.test.ts(수정 금지), tests/pg/fk_index.test.ts(0056 인덱스 줄 지워도 0055 인덱스가 덮음)."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr63_ocr_gemini.test.ts tests/pg/pgr62_ocr_token.test.ts tests/pg/w4_s_ocr.test.ts tests/pg/w4_s_ocr_failure.test.ts tests/pg/fk_index.test.ts tests/pg/pgr60_platform_setting.test.ts && npx vitest run src/server/outbound/send.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && npm run lint
open:
  - none
---

# PGR63-GEM 명함 OCR Gemini 직접 호출 + 같은 이미지 캐시

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/server/sales/businessCardOcr.ts`(123줄, 663505a2): 파일 AVAILABLE 확인 `:40-43`, 토큰 잠금 `:45`, 객체 읽기 `:47-53`, 매직바이트·전처리 `:55-56`(`sanitizedBuffer`), `selectedFields` `:59`, `endpoint`/`ocrKey`/503 OCR_NOT_CONFIGURED `:60-64`, safeFetch 호출~catch `:66-91`(`parsedRaw`), 마스킹 `:94`, 로그 `:97-104`, 차감 `:106-114`, return `:116-122`. 파일 조회 SELECT `:29-33` 은 `id, bucket, object_key, mime_type, size_bytes, status` 만 읽는다.
- `safeFetch(url, { method, headers, body, allowedKeys, timeoutMs })`(`src/server/outbound/send.ts:5-8,23-26`): 호스트 허용 검사 `assertAllowedUrl`(`src/server/outbound/hosts.ts:86-92`), 허용 목록 `STATIC_ALLOWED_HOSTS`(`hosts.ts:7-11`). 본문 JSON 은 `maskPersonalInfo(parsed, allowedKeys)`(`src/server/outbound/mask.ts`) 로 **모든 깊이의 키 이름**을 검사해 allowedKeys 에 있는 키 값만 원문 통과, 나머지 문자열은 이메일·전화·카드번호 패턴을 가린다. `scripts/harness/direct-fetch-ratchet.mjs` 가 src/server/outbound 밖의 직접 fetch 를 막는다 → Gemini 도 safeFetch 로만, `@ai-sdk/*` 는 쓰지 않는다(자체 fetch 로 허용 목록 우회).
- Gemini REST: `POST https://generativelanguage.googleapis.com/v1beta/models/<모델>:generateContent`, 헤더 `x-goog-api-key: <키>`(키를 URL 에 넣지 않는다), 본문 `{ contents: [{ parts: [{ text }, { inline_data: { mime_type, data: <base64> } }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } }`, 응답 `candidates[0].content.parts[0].text` 가 JSON 문자열. 저장소 모델 이름 `src/lib/ai/geminiModels.ts:2` `gemini-2.5-flash`. 키 환경변수 이름은 저장소에 이미 쓰이는 `GEMINI_API_KEY`(`src/app/api/ai/advanced/route.ts:56`).
- `sanitizeExtractedFields(rawFields, selectedFields)`(`src/server/sales/businessCardPayload.ts:90-112`)는 `rawFields[필드명]` 을 읽는다 → Gemini 에 선택 필드 이름 그대로의 평평한 JSON 을 요구한다.
- 캐시 근거: `app.ocr_extraction_log`(`db/migrations/0001_init.sql:3137-3147`: file_object_id, provider, parsed_fields jsonb, status, 공통 company_id·created_at·cancelled_at), `app.file_object.sha256 bytea`(`0001_init.sql:3026`, 업로드 완료 시 `src/server/files/completeService.ts:49,60-64` 가 채움). 시험 파일 객체 `tests/pg/fixtures/w4_s_db.ts:24-50` 은 sha256 을 비운다. 회사 B: `env.seed.companyBId`, `env.tokenB`(`w4_s_db.ts:7,58,98`).
- 0056 끝줄 `CREATE INDEX IF NOT EXISTS platform_setting_updated_by_fk_idx ON app.platform_setting (updated_by);` 는 0055 의 `platform_setting_updated_by_idx` 와 같은 열 중복.

## §0 할 일 1번: 실패하는 시험부터
먼저 `tests/pg/fixtures/gemini_mock.ts`(새 파일):
```ts
export function geminiOk(fields: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }] } }] }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
}
```
그다음 `tests/pg/pgr63_ocr_gemini.test.ts`(새 파일, 200줄 이하). 셋업·잔액 도우미·바이트 put 은 `tests/pg/pgr62_ocr_token.test.ts` 의 셋업 부분을 옮겨 쓴다(initSalesTestDb('pgr63_gem')). beforeEach: `vi.restoreAllMocks()`, `vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key')`, safeFetch 목 `mockResolvedValue(geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test' }))`. afterEach `vi.unstubAllEnvs()`. sha256 넣기는 관리자 연결로 `UPDATE app.file_object SET sha256 = decode(repeat($2, 32), 'hex') WHERE id = $1`($2 는 'ab' 같은 두 글자 16진).

| 이름 | 준비 | 기대 |
|---|---|---|
| G1 요청 형식 | 잔액 1000 | 201; safeFetch 1회; 첫 인자 === `'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'`(문자열에 'key=' 없음); init.headers['x-goog-api-key'] === 'test-gemini-key'; JSON.parse(init.body).contents[0].parts[1].inline_data.mime_type === 'image/png', .data 가 비어 있지 않은 문자열; init.allowedKeys 에 'data' 와 'text' 포함 |
| G2 응답 해석 | 잔액 1000 | body.parsed_fields.company_name === '테스트상사', contact_name === '김시험'; 잔액 990 |
| G3 응답 형식 오류 | 목이 `new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '이건 JSON 아님' }] } }] }), { status: 200 })`, 잔액 1000 | 502 'OCR_PROVIDER_ERROR'; 잔액 1000 |
| G4 키 없음 | `vi.stubEnv('GEMINI_API_KEY', '')`, 잔액 1000 | 503 'OCR_NOT_CONFIGURED'; safeFetch 0회 |
| C1 캐시 적중 | 파일 2개(바이트 put 둘 다), 둘 다 sha256 'c1'×32, 잔액 1000. 파일1 요청 → 파일2 요청(같은 selected_fields) | 두 요청 모두 201; safeFetch 총 1회; 두 번째 body.parsed_fields 가 첫 번째와 같음; 두 번째 body.ocr_job_id === 첫 번째 ocr_job_id; 두 번째 body.cached === true; 잔액 990(두 번째 차감 0); 두 번째 요청 뒤 ocr_extraction_log 행 수 증가 0 |
| C2 필드 부족이면 다시 호출 | C1 뒤 파일2 로 selected_fields 에 'phone' 추가 요청(목은 phone 포함으로 교체) | 201; safeFetch 1회 더 호출; 잔액 980 |
| C3 다른 회사는 캐시 안 씀 | 회사 B 에 파일 1개(createTestFileObject 에 companyBId, 바이트 put, sha256 'c1'×32), 회사 B 잔액 1000, env.tokenB 로 요청 | 201; safeFetch 호출됨; body.ocr_job_id 가 C1 의 id 와 다름; 회사 B 잔액 990 |
| C4 sha256 없으면 캐시 안 씀 | sha256 비운 같은 바이트 파일 2개 차례 요청, 잔액 1000 | safeFetch 2회; 잔액 980 |
| C5 잔액 0 이어도 캐시 적중은 통과 | C1 과 같은 해시('c5'×32)로 파일1 요청(잔액 1000) 후 setBalance(0), 파일2 요청 | 두 번째 201, cached true, 잔액 0 그대로 |

구현 전 G1·G2·G4·C1·C5 실패를 확인해 보고서에 적는다.

## §1 Gemini 호출 모듈 (새 `src/server/sales/businessCardGemini.ts`, 80줄 이하)
```ts
import { HttpError } from '../http/errors';
import { safeFetch } from '../outbound/send';

const GEMINI_OCR_MODEL = 'gemini-2.5-flash';
const PROVIDER_ERROR = () => new HttpError(502, 'OCR_PROVIDER_ERROR', '명함 인식 서비스와의 통신에 실패했습니다');

export async function callGeminiBusinessCard(image: Buffer, mimeType: string, selectedFields: string[]): Promise<Record<string, unknown>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new HttpError(503, 'OCR_NOT_CONFIGURED', '명함 인식 서비스가 설정되지 않았습니다');
  const prompt = `명함 이미지에서 다음 항목만 읽어 JSON 객체 하나로만 답하라. 키: ${selectedFields.join(', ')}. 없는 항목은 null. 다른 텍스트 금지.`;
  let res: Response;
  try {
    res = await safeFetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_OCR_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: image.toString('base64') } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 },
      }),
      allowedKeys: ['text', 'data', 'mime_type'],
      timeoutMs: 15000,
    });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw PROVIDER_ERROR();
  }
  if (!res.ok) throw PROVIDER_ERROR();
  try {
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = typeof text === 'string' ? JSON.parse(text) : null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw PROVIDER_ERROR();
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw PROVIDER_ERROR();
  }
}
```
`src/server/outbound/hosts.ts:7-11` `STATIC_ALLOWED_HOSTS` 에 `'generativelanguage.googleapis.com',` 한 줄 추가. 그 외 hosts.ts 줄은 바꾸지 마라.

## §2 캐시 모듈 (새 `src/server/sales/businessCardCache.ts`, 50줄 이하)
`findCachedBusinessCard(client, companyId, sha256: Buffer | null, selectedFields: string[]): Promise<{ id: string; parsed_fields: Record<string, unknown> } | null>`:
- sha256 이 null 이면 null.
- SQL: `SELECT l.id, l.parsed_fields FROM app.ocr_extraction_log l JOIN app.file_object f ON f.id = l.file_object_id AND f.company_id = l.company_id WHERE l.company_id = $1 AND l.source_type = 'BUSINESS_CARD' AND l.status = 'SUCCESS' AND l.cancelled_at IS NULL AND f.sha256 = $2 ORDER BY l.created_at DESC LIMIT 1`.
- 행이 없거나, `selectedFields` 중 하나라도 `parsed_fields` 에 키가 없으면(`!(field in parsed_fields)`) null. 아니면 `{ id, parsed_fields: selectedFields 키만 골라 담은 새 객체 }`.

## §3 `src/server/sales/businessCardOcr.ts` 연결
1. `:29-33` SELECT 열에 `sha256` 추가.
2. `:43`(AVAILABLE 확인 끝) 다음, `:45` 토큰 잠금 **앞**에: `const selectedFields = input.selected_fields || ['company_name', 'contact_name', 'email'];` 와
```ts
  const cached = await findCachedBusinessCard(client, companyId, file.sha256 ?? null, selectedFields);
  if (cached) {
    return { ocr_job_id: cached.id, file_id: input.file_id, parsed_fields: cached.parsed_fields, selected_fields: selectedFields, status: 'SUCCESS', cached: true };
  }
```
   그리고 원래 `:59` 의 selectedFields 선언은 지운다(중복).
3. `:60-91`(endpoint·ocrKey·503 검사, safeFetch 호출과 try/catch 전체)을 한 줄로: `const parsedRaw = await callGeminiBusinessCard(sanitizedBuffer, file.mime_type, selectedFields);` 쓰지 않게 된 `safeFetch` import 는 지운다.
4. 성공 return 객체에 `cached: false` 추가. 로그 기록·차감(`:97-114`)은 그대로.

## §4 기존 시험 목 교체 (단언은 그대로)
- `tests/pg/pgr62_ocr_token.test.ts`: `:32-33` 두 stubEnv 를 `vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');` 한 줄로, `:34-38` 목 응답을 `geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test' })` 로(import 추가). `:177` `vi.stubEnv('OCR_ENDPOINT', '')` → `vi.stubEnv('GEMINI_API_KEY', '')`. K3 의 500 응답 목, K7 의 reject 목은 그대로. expect 는 한 줄도 바꾸지 마라.
- `tests/pg/w4_s_ocr.test.ts`: `:35-36` 두 stubEnv → `vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');`, `:37-46` 목 응답 → `geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test', phone: '010-1234-5678' })`(import 추가). expect 는 바꾸지 마라.

## §5 중복 인덱스
`db/migrations/0056_platform_setting_keys.sql` 마지막의 `CREATE INDEX IF NOT EXISTS platform_setting_updated_by_fk_idx ...` 한 줄과 그 앞 빈 줄만 지운다.

## 금지 (쉬운 길)
- `@ai-sdk/*`·`@google/*` import 금지, 직접 `fetch(` 금지(safeFetch 만). API 키를 URL 쿼리(`?key=`)에 넣지 마라.
- 응답 해석 실패 시 빈 객체·가짜 값으로 성공 처리 금지 — 502. `NODE_ENV` 분기 금지.
- 캐시 적중 때 로그 행을 새로 만들거나 토큰을 차감하지 마라. 다른 회사 결과를 돌려주지 마라(SQL 의 `l.company_id = $1` 과 `f.company_id = l.company_id` 둘 다 유지).
- `src/server/outbound/send.ts`, `src/server/outbound/mask.ts`, `src/server/outbound/send.test.ts`, `tests/pg/w4_s_ocr_failure.test.ts`, `src/app/api/v2/crm/ocr/business-card/route.ts`, `db/migrations/0055_platform_setting.sql` 수정 금지. 기존 단언 삭제·완화·skip 금지.

## 완료
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고). `REPORT_PGR63-GEM.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR63-GEM: 명함 OCR Gemini 직접 호출, 같은 이미지 캐시, 0056 중복 인덱스 제거"`. 커밋 전 금지 재확인: `grep -n "OCR_ENDPOINT\|ai-sdk\|key=" src/server/sales/businessCardOcr.ts src/server/sales/businessCardGemini.ts` 결과가 비어야 한다, `src/server/outbound/send.ts:5-8` 수정 금지, owns 밖 커밋 금지.
