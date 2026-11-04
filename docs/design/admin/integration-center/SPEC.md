# F0 연동 키·스위치 통합 화면 — SPEC

## 1. 키·스위치 목록 (구현 첫 단계에서 고객앱 grep 으로 재확인해 이 표를 시험 고정값으로)
| 섹션 | 키/스위치 | 저장 위치 | 비밀? | 고객앱에서 읽는 곳 |
|---|---|---|---|---|
| 세금계산서(팝빌) | 링크아이디·시크릿키·회원 사업자번호·테스트/운영 | 기존 `/api/admin/popbill/credentials` 가 쓰는 곳(그대로) | 시크릿 | `src/lib/finance/taxInvoice/providerFactory.server.ts` |
| 〃 | 웹훅 켜기·웹훅 토큰 교체 | `/api/admin/popbill/webhook-*` | 토큰 | 〃 |
| 카드·은행(CODEF) | client id/secret·공개키·카드 수집 켜기 | 관리자 기존 codef 저장 위치(12파일 — 재확인) | 시크릿 | `src/lib/codef/codefConfig.ts` |
| EDI 중계 | `edi_relay_enabled`·`edi_relay_url`·`edi_relay_hmac_secret`·허용 호스트 | `system_config/global_apis` | HMAC | `src/services/scm/edi/outboundSend.ts:79-97` |
| 무역서류 | `isTradeDocReady`(전역) | `system_config/global_apis` | 아니오 | `src/lib/trade/tradeAccess.ts:57` |
| 〃 | `tradeDocPilot`(회사별) | `Companies/{cc}` | 아니오 | 같은 파일 :66 |
| AI | Gemini 키(배열)·OpenAI·Upstage 키·`gemini_enabled` | `system_config/global_apis` | 키 | `src/lib/geminiKeys.ts` 등 |
| AI 자동 리포트 | `auto_ai_report_enabled` | 고객앱이 읽는 위치(재확인) | 아니오 | grep |
| 번역 | DeepL 키 | 재확인(grep `deepl`) | 키 | 번역 라우트 |
| 날씨 | 기상청 키 | `system_config/global_apis` | 키 | `src/app/api/finance/weather/route.ts:54-56` |
| 택배·국제특송 | 추적 키, DHL·FedEx(회사별) | 기존 위치 | 키 | `src/app/api/external-apis/tracking` |
| 비상 스위치 | `customer_webhook`·`public_api` 등 kill switch | `System_Config/MasterAPIs`(기존 `/api/admin/kill-switches`) | 아니오 | `isIntegrationEnabled` |
| 기능 플래그 | `isAutoPayReady`·`isAutoScrapingReady`·`isDemoMode`(회사) | `SystemSettings/FeatureFlags`·회사 문서 | 아니오 | `src/contexts/FeatureFlagContext.tsx` |

## 2. API
| 메서드·경로 | 요청 | 응답 | 비고 |
|---|---|---|---|
| GET `/api/admin/integrations` | — | 섹션별 `{key, set:boolean, last4?, enabled?, updated_at, updated_by}` | 비밀은 `set`·`last4` 만 |
| PUT `/api/admin/integrations/{section}` | zod — 섹션별 필드, 비밀은 "바꿀 때만" 보냄 | `{ok, updated_at}` | 기존 저장 위치에 쓴다(새 컬렉션 금지), 비밀은 기존 암호화(`taxCrypto` 등) 재사용 |
| PUT `/api/admin/companies/{cc}/integrations` | `tradeDocPilot`·DHL/FedEx 등 회사별 | 같음 | |
| 팝빌 4개 | 기존 라우트 그대로 | | 화면만 연결 |

## 3. 화면
- `/system-api`(지금 719줄 → 분할): 왼쪽 섹션 목록, 오른쪽 섹션 카드. 카드 = 상태 배지(설정됨/미설정/꺼짐) + 입력칸(비밀은 `••••1234` + "변경") + 켜기 스위치 + "마지막 변경 누가·언제".
- 회사 상세 `CompanyApiConfigTab` 에 "무역서류 파일럿" 스위치 추가.
- 상태: 로딩·저장 중·실패(오류 코드 메시지)·권한 없음.

## 4. 시험
권한(슈퍼관리자만 쓰기), 비밀 원문 미반환, 감사로그 기록, §1 표의 모든 키가 GET 응답에 있음(고정 목록 시험), 저장 후 고객앱 판정 함수(`tradeAccess` 등) 결과가 바뀜(통합 시험 — MERGE-ADMIN 후 같은 저장소라 가능).

## 공통
- 경로는 MERGE-ADMIN 이후 기준 `apps/admin/src/...`. 인증 `verifyAdmin`(슈퍼관리자/관리자 역할 — 기존 `apps/admin/src/lib/api-auth.ts`), MFA 확인된 세션만.
- 모든 쓰기 API: zod 검증, `AdminLogs` 감사 기록(누가·무엇을·전/후 — 비밀값은 마지막 4자리만), 레이트리밋 `checkRateLimit`, 오류는 공통 오류 응답(원문 노출 금지).
- 화면: 관리자 앱은 i18n 없음(한국어 고정). 파일 ≤199줄, 훅/컴포넌트 분리.
