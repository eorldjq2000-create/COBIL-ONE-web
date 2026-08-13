# 재무 VAT API 설정 화면 신설

## Context
`POST /api/finance/vat`의 `UPDATE_CONFIG` 액션은 이미 정상적으로 구현되어 있습니다(비밀키 암호화 저장까지 포함, `Companies/{code}/Settings/VatApiConfig`에 저장). 하지만 이걸 호출하는 프론트엔드 UI가 코드베이스 어디에도 없습니다 — `src/app/[lang]/finance/vat/page.tsx`에는 API 연동 상태 배너와 세금계산서(TaxInvoices) 조회 테이블만 있고, 설정 입력 폼 자체가 없습니다.

## 목표

### 1. `src/app/[lang]/finance/vat/page.tsx`에 설정 섹션 추가
기존 `handleFileUpload` 패턴(같은 파일 안에 있는 파일 업로드 처리 함수)을 참고해서, VAT API 연동 설정 폼을 추가하세요:
- 입력 필드: 연동 활성화 여부(토글/체크박스), provider(연동사, 있다면 드롭다운 — 코드에서 실제 지원 provider 값을 확인하고 없으면 텍스트 입력), API 키, API 시크릿.
- 저장 버튼 클릭 시 `POST /api/finance/vat`에 `{ company_code, action: 'UPDATE_CONFIG', apiConfig: { enabled, provider, apiKey, apiSecret } }` (정확한 페이로드 필드명은 `route.ts`의 `UPDATE_CONFIG` 핸들러 코드를 먼저 읽고 그 형식에 정확히 맞추세요) 호출.
- 성공/실패 toast 처리.
- 이미 저장된 설정이 있으면 불러와서 폼에 반영하되(연동사/활성화여부는 그대로 보여주고), **API 시크릿 값은 원문으로 다시 보여주지 말고 마스킹 표시**(예: `••••••••`)하세요 — 재입력하지 않으면 기존 값 유지, 재입력하면 새 값으로 교체.
- 이 섹션 배치 위치는 기존 API 연동 상태 배너 근처가 자연스럽습니다 — 코드 보고 판단하세요.

### 2. 설정 조회 API 확인/보완
저장된 설정을 불러오는 GET 방식이 이미 있는지 `route.ts`에서 확인하세요. 없다면 같은 라우트에 `action: 'GET_CONFIG'` 같은 조회 액션을 추가하거나(시크릿 값은 마스킹해서 리턴), 기존 패턴을 따라 필요한 만큼만 구현하세요.

## 하지 말 것
- 오늘 다른 배치들(PIN/사번/매트릭스, 도장+애니메이션, EDI856, 캐리어, trade파이프라인, MBO, branches 500 조사)은 이 배치와 무관하니 건드리지 마세요.
- `UPDATE_CONFIG`의 기존 저장/암호화 로직은 이미 정상 작동하니 바꾸지 마세요 — 그걸 호출하는 화면만 만드는 겁니다.
- `--no-verify` 쓰지 마세요. 커밋하지 마세요.

## 검증
1. `npx tsc --noEmit`, `npx eslint --max-warnings=0`.
2. `npm run build` 통과.
3. 저장 후 Firestore에 실제로 암호화되어 들어가는지, 재조회 시 폼에 반영되는지(시크릿은 마스킹) 코드로 확인.
4. 결과 보고: 변경/신규 파일과 각각 무엇이 바뀌었는지 요약.
