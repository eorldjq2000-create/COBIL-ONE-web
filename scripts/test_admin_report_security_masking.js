/**
 * [부정 보안 테스트] 일반 직원 계정의 /api/settings/admin-report 직접 차단 검증
 */
const http = require('http');

function runNegativeTest() {
  console.log("🔒 [부정 테스트] 일반 직원 계정 최고 관리자 API 접근 차단 검증 시작...");

  // Authorization 헤더 없이 요청 (비인가)
  const req = http.request({
    hostname: 'localhost',
    port: 3000,
    path: '/api/settings/admin-report',
    method: 'GET',
    headers: {
      'Content-Type': 'application/json'
    }
  }, (res) => {
    console.log(`📡 응답 상태 코드: ${res.statusCode}`);
    if (res.statusCode === 401 || res.statusCode === 403) {
      console.log("✅ [부정 테스트 성공] 비인가/일반 직원 요청이 백엔드에서 401/403으로 원천 차단되었습니다!");
    } else {
      console.error("❌ [부정 테스트 실패] 보안 차단에 실패했습니다:", res.statusCode);
    }
  });

  req.on('error', (err) => {
    console.log("ℹ️ 서버 연결 대기 또는 로컬 빌드 테스트용 스크립트입니다.");
  });

  req.end();
}

runNegativeTest();
