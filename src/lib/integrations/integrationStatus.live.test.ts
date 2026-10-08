import { describe, it, expect } from 'vitest';
import { buildIntegrationRows, BuildIntegrationRowsInput } from './integrationStatus';

describe('buildIntegrationRows §4 live table tests', () => {
  const baseInput: BuildIntegrationRowsInput = {
    trackingConfigured: true,
    dhlKey: true,
    fedexKey: true,
    codefCardEnabled: true,
    codefCardConnected: true,
    vatProvider: null,
    backupBucketConfigured: true,
    publicApiEnabled: true,
    webhookEnabled: true,
    planPaid: true,
    activeApiKeys: 1,
    activeEndpoints: 1,
    webhookFailing: false,
    webhookKeyConfigured: true,
  };

  it('1. public_api: 스위치 꺼짐 -> PREPARING / 개발 중 — REST API 릴리즈 예정', () => {
    const rows = buildIntegrationRows({ ...baseInput, publicApiEnabled: false });
    const row = rows.find((r) => r.id === 'public_api');
    expect(row).toEqual({
      id: 'public_api',
      state: 'PREPARING',
      detail: '개발 중 — REST API 릴리즈 예정',
    });
  });

  it('2. public_api: 유료 아님 -> NOT_CONNECTED / 유료 요금제에서 사용 가능', () => {
    const rows = buildIntegrationRows({ ...baseInput, publicApiEnabled: true, planPaid: false });
    const row = rows.find((r) => r.id === 'public_api');
    expect(row).toEqual({
      id: 'public_api',
      state: 'NOT_CONNECTED',
      detail: '유료 요금제에서 사용 가능',
    });
  });

  it('3. public_api: 활성 키 0개 -> NOT_CONNECTED / API 키 발급 필요', () => {
    const rows = buildIntegrationRows({ ...baseInput, publicApiEnabled: true, planPaid: true, activeApiKeys: 0 });
    const row = rows.find((r) => r.id === 'public_api');
    expect(row).toEqual({
      id: 'public_api',
      state: 'NOT_CONNECTED',
      detail: 'API 키 발급 필요',
    });
  });

  it('4. public_api: 그 밖 -> CONNECTED / API 키 사용 중', () => {
    const rows = buildIntegrationRows({ ...baseInput, publicApiEnabled: true, planPaid: true, activeApiKeys: 2 });
    const row = rows.find((r) => r.id === 'public_api');
    expect(row).toEqual({
      id: 'public_api',
      state: 'CONNECTED',
      detail: 'API 키 사용 중',
    });
  });

  it('5. webhook: 스위치 꺼짐 -> PREPARING / 개발 중 — 파트너사 연동 준비 중', () => {
    const rows = buildIntegrationRows({ ...baseInput, webhookEnabled: false });
    const row = rows.find((r) => r.id === 'webhook');
    expect(row).toEqual({
      id: 'webhook',
      state: 'PREPARING',
      detail: '개발 중 — 파트너사 연동 준비 중',
    });
  });

  it('6. webhook: 유료 아님 -> NOT_CONNECTED / 유료 요금제에서 사용 가능', () => {
    const rows = buildIntegrationRows({ ...baseInput, webhookEnabled: true, planPaid: false });
    const row = rows.find((r) => r.id === 'webhook');
    expect(row).toEqual({
      id: 'webhook',
      state: 'NOT_CONNECTED',
      detail: '유료 요금제에서 사용 가능',
    });
  });

  it('7. webhook: env 키 없음 -> NOT_CONNECTED / 운영자 설정 필요', () => {
    const rows = buildIntegrationRows({ ...baseInput, webhookEnabled: true, planPaid: true, webhookKeyConfigured: false });
    const row = rows.find((r) => r.id === 'webhook');
    expect(row).toEqual({
      id: 'webhook',
      state: 'NOT_CONNECTED',
      detail: '운영자 설정 필요',
    });
  });

  it('8. webhook: ACTIVE 엔드포인트 0개 -> NOT_CONNECTED / 엔드포인트 등록 필요', () => {
    const rows = buildIntegrationRows({ ...baseInput, webhookEnabled: true, planPaid: true, webhookKeyConfigured: true, activeEndpoints: 0 });
    const row = rows.find((r) => r.id === 'webhook');
    expect(row).toEqual({
      id: 'webhook',
      state: 'NOT_CONNECTED',
      detail: '엔드포인트 등록 필요',
    });
  });

  it('9. webhook: failing_since가 있거나 AUTO_FAILING -> NOT_CONNECTED / 전송 실패 — 확인 필요', () => {
    const rows = buildIntegrationRows({ ...baseInput, webhookEnabled: true, planPaid: true, webhookKeyConfigured: true, activeEndpoints: 1, webhookFailing: true });
    const row = rows.find((r) => r.id === 'webhook');
    expect(row).toEqual({
      id: 'webhook',
      state: 'NOT_CONNECTED',
      detail: '전송 실패 — 확인 필요',
    });
  });

  it('10. webhook: 그 밖 -> CONNECTED / 엔드포인트 연결됨', () => {
    const rows = buildIntegrationRows({ ...baseInput, webhookEnabled: true, planPaid: true, webhookKeyConfigured: true, activeEndpoints: 1, webhookFailing: false });
    const row = rows.find((r) => r.id === 'webhook');
    expect(row).toEqual({
      id: 'webhook',
      state: 'CONNECTED',
      detail: '엔드포인트 연결됨',
    });
  });
});
