# REPORT: C-W1 SSRF·서명·전송기

## 1. 작업 번호별 대비 표

| 작업 번호 | 요구사항 | 구현 내용 | 결과 |
|---|---|---|---|
| 1. ssrfGuard.ts | `validateWebhookUrl(raw)` (7가지 오류 코드), `isPublicAddress(addr)` (IPv4 블록리스트, IPv6 허용목록), `resolvePublicAddresses(host)`, `safeLookup(hostname, options, cb)` | WHATWG URL 기반 정적 검증, BlockList 기반 IP 격리, happy eyeballs(`options.all`) 지원 및 리바인딩 방어 구현 | 완료 |
| 2. webhookCrypto.ts | `generateWebhookSecret()`, `isWebhookKeyConfigured()`, AES-256-GCM 암호화/복호화(`encryptWebhookSecret`/`decryptWebhookSecret`), `signWebhook`, `buildWebhookHeaders` | AES-256-GCM 12바이트 IV 및 인증 태그 검증, Standard Webhooks 규격(`msgId.ts.body`, HMAC-SHA256, base64 키 디코딩) 서명 헤더 생성 | 완료 |
| 3. webhookSender.ts | `postWebhook(url, body, headers)`, 2xx 성공, 3xx `REDIRECT_NOT_ALLOWED`, 64KB 초과 `PAYLOAD_TOO_LARGE`, 에러 코드 매핑, 절대 throw 금지 | https.request 기반 안전 전송, safeLookup 연동, 리다이렉트 미추적, 타임아웃 및 네트워크 에러 정규화 | 완료 |
| 4. 테스트 및 모듈 | node: 접두사 import, vi.mock(dns/https), 시그니처 순수성 유지, 200줄 이하 원칙 준수 | 단위 테스트 4개 파일 24개 테스트 전체 통과, strict tsc 통과, 래칫 검사 전체 통과 | 완료 |

## 2. 변형 입력 테스트 이름

- `ssrfGuard.test.ts`:
  - `verifies 1-20 static rejection cases make 0 DNS calls and 0 Firestore writes`:
    - 1: `http://example.com/h` -> `URL_NOT_HTTPS`
    - 2: `https://127.0.0.1/` -> `URL_IP_LITERAL`
    - 3: `https://2130706433/` -> `URL_IP_LITERAL`
    - 4: `https://0x7f000001/` -> `URL_IP_LITERAL`
    - 5: `https://0177.0.0.1/` -> `URL_IP_LITERAL`
    - 6: `https://127.1/` -> `URL_IP_LITERAL`
    - 7: `https://[::1]/` -> `URL_IP_LITERAL`
    - 8: `https://[::ffff:127.0.0.1]/` -> `URL_IP_LITERAL`
    - 9: `https://[::ffff:7f00:1]/` -> `URL_IP_LITERAL`
    - 10: `https://169.254.169.254/latest/meta-data/` -> `URL_IP_LITERAL`
    - 11: `https://metadata.google.internal/` -> `URL_HOST_BLOCKED`
    - 12: `https://localhost/` -> `URL_HOST_BLOCKED`
    - 13: `https://foo.localhost/` -> `URL_HOST_BLOCKED`
    - 14: `https://LOCALHOST./` -> `URL_HOST_BLOCKED`
    - 15: `https://intranet/` -> `URL_HOST_BLOCKED`
    - 16: `https://user:pw@example.com/` -> `URL_CREDENTIALS`
    - 17: `https://example.com:8443/` -> `URL_PORT`
    - 18: `https://example.com/#frag` -> `URL_INVALID`
    - 19: 2049자 URL -> `URL_TOO_LONG`
    - 20: 우리 서비스 호스트 -> `URL_HOST_BLOCKED`
  - `validates 21-25 address checks and blocks private/reserved IPs`:
    - 21: `10.0.0.5` 사설 IP 차단
    - 23: `::ffff:10.0.0.1`, `::ffff:a00:1` IPv4 매핑 IPv6 차단
    - 24: `fd00::1`, `fe80::1`, `64:ff9b::7f00:1`, `2002:7f00:1::1`, `2001:db8::1` 차단
    - 25: `100.64.0.1`, `0.0.0.0`, `255.255.255.255`, `224.0.0.1`, `198.18.0.1` 차단
  - `validates 22, 26, 29 resolvePublicAddresses behaviors`:
    - 22: 공인/사설 혼합 DNS 응답 -> `SSRF_BLOCKED`
    - 26: 빈 응답 또는 ENOTFOUND -> `DNS_FAIL`
    - 29: 허용 케이스 `https://hooks.example.com/a?x=1` + 공인 IPv4 `93.184.216.34` + 공인 IPv6 `2606:4700::1`
- `ssrfLookup.test.ts`:
  - `handles {all: true} with 2 public addresses`
  - `handles {all: false} returning first address and family`
  - `filters by {family: 6} when both v4 and v6 are present`
  - `returns SSRF_BLOCKED error when any address is private`
  - `propagates ENOTFOUND error as is`
  - `blocks DNS rebinding when safeLookup receives private IP at connection time` (27. 리바인딩 차단)
- `webhookCrypto.test.ts`:
  - `generates a secret starting with whsec_ and base64 payload`
  - `checks isWebhookKeyConfigured correctly`
  - `round-trips encryption and decryption accurately`
  - `produces different ciphertext for the same plaintext due to random IV`
  - `throws when auth tag is tampered by 1 byte`
  - `throws code WEBHOOK_KEY_MISSING on missing, 63-char, or non-hex key`
  - `verifies signing vector and asserts that raw secret string produces different signature`
- `webhookSender.test.ts`:
  - `sets required headers, omit credentials, and sets options correctly`
  - `returns ok for 204 status`
  - `rejects redirects (301, 302, 307) and makes 0 second requests` (28. 리다이렉트 거절)
  - `maps HTTP 500 status to HTTP_500`
  - `handles timeout error and timeout event`
  - `maps ECONNREFUSED error to CONN_REFUSED`
  - `maps safeLookup SSRF_BLOCKED error to SSRF_BLOCKED`
  - `blocks 65KB payload with 0 requests sent`

## 3. verify 끝 10줄

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-wcw1

 Test Files  4 passed (4)
      Tests  24 passed (24)
   Start at  11:30:57
   Duration  330ms (transform 99ms, setup 0ms, import 250ms, tests 40ms, environment 0ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
```
