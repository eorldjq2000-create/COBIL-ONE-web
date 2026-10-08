import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { PUBLIC_API_ENTITIES } from '@/lib/publicApi/entityView';
import { API_ERROR_CODES } from '@/lib/publicApi/apiErrors';
import { WEBHOOK_EVENT_TYPES, WEBHOOK_TEST_EVENT } from '@/lib/webhooks/webhookEvents';
import { EXPORT_SPECS, type ExportEntity } from '@/lib/export/entityExport';

describe('OpenAPI v1 문서 드리프트 방지 검증 (C-D1)', () => {
  const openapiPath = path.resolve(process.cwd(), 'public/openapi/v1.json');
  const rawContent = fs.readFileSync(openapiPath, 'utf-8');
  const doc = JSON.parse(rawContent);

  it('1. OpenAPI 문서가 유효한 JSON이며 버전 3.1 규격을 준수해야 한다', () => {
    expect(doc.openapi).toMatch(/^3\.1\./);
    expect(doc.info?.title).toBeTruthy();
    expect(doc.info?.version).toBeTruthy();
    expect(doc.servers?.[0]?.url).toBe('https://{host}');
  });

  it('2. 엔터티 path 파라미터 enum이 PUBLIC_API_ENTITIES와 일치해야 한다', () => {
    const listPath = doc.paths?.['/api/v1/{entity}'];
    const itemPath = doc.paths?.['/api/v1/{entity}/{id}'];
    expect(listPath).toBeDefined();
    expect(itemPath).toBeDefined();

    const listParam = listPath.get.parameters.find(
      (p: { name: string }) => p.name === 'entity'
    );
    const itemParam = itemPath.get.parameters.find(
      (p: { name: string }) => p.name === 'entity'
    );

    expect(listParam?.schema?.enum).toEqual([...PUBLIC_API_ENTITIES]);
    expect(itemParam?.schema?.enum).toEqual([...PUBLIC_API_ENTITIES]);
  });

  it('3. webhooks 키가 WEBHOOK_EVENT_TYPES 5종 + webhook.test와 정확히 일치해야 한다', () => {
    const expectedEvents = [...WEBHOOK_EVENT_TYPES, WEBHOOK_TEST_EVENT].sort();
    const actualEvents = Object.keys(doc.webhooks || {}).sort();
    expect(actualEvents).toEqual(expectedEvents);
  });

  it('4. Error 스키마의 code enum이 API_ERROR_CODES 키 목록과 정확히 일치해야 한다', () => {
    const errorSchema = doc.components?.schemas?.Error;
    const actualCodes = errorSchema?.properties?.error?.properties?.code?.enum;
    const expectedCodes = Object.keys(API_ERROR_CODES);
    expect(actualCodes).toEqual(expectedCodes);
  });

  it('5. 각 엔터티 스키마 속성이 EXPORT_SPECS 컬럼 키 + id를 모두 포함해야 한다', () => {
    for (const entity of PUBLIC_API_ENTITIES) {
      const spec = EXPORT_SPECS[entity as ExportEntity];
      const schema = doc.components?.schemas?.[entity];
      expect(schema, `스키마 누락: ${entity}`).toBeDefined();

      const propKeys = Object.keys(schema.properties || {});
      expect(propKeys).toContain('id');
      for (const col of spec.columns) {
        expect(propKeys, `${entity} 컬럼 누락: ${col.key}`).toContain(col.key);
      }
    }
  });

  it('6. 파일 안에 실제 API 키 또는 웹훅 시크릿 패턴이 노출되지 않아야 한다', () => {
    const cbkRegex = /cbk_[0-9a-f]{16}_/;
    const whsecRegex = /whsec_[A-Za-z0-9+/]{20,}/;
    expect(cbkRegex.test(rawContent)).toBe(false);
    expect(whsecRegex.test(rawContent)).toBe(false);
    expect(rawContent).toContain('cbk_<keyId>_<secret>');
    expect(rawContent).toContain('whsec_');
  });

  it('7. info.description에 서명 검증 예제와 고객 권고 사항이 포함되어야 한다', () => {
    const desc = doc.info?.description || '';
    expect(desc).toContain('Standard Webhooks');
    expect(desc).toContain('webhook-id');
    expect(desc).toContain('webhook-timestamp');
    expect(desc).toContain('webhook-signature');
    expect(desc).toContain('crypto.createHmac');
    expect(desc).toContain('timingSafeEqual');
    expect(
      desc
    ).toContain(
      '전체 동기화는 하루 1회 이하로 하고, 변경분은 웹훅 + 단건 조회로 받을 것'
    );
  });
});
