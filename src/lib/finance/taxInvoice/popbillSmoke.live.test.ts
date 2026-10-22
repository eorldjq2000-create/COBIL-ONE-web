import { describe, it, expect } from 'vitest';
import { toKstDateString } from '@/lib/kst';
import { createPopbillTransport } from './popbillTransport';
import { buildIssueRequest, buildInfoRequest } from './popbillProvider.map';

const shouldRun = process.env.POPBILL_SMOKE === 'YES';

describe.skipIf(!shouldRun)('popbill live smoke test (manual run only)', () => {
  const linkId = process.env.POPBILL_SMOKE_LINK_ID || '';
  const secretKey = process.env.POPBILL_SMOKE_SECRET_KEY || '';
  const sellerCorp = process.env.POPBILL_SMOKE_CORP_NUM || '';
  const buyerCorp = process.env.POPBILL_SMOKE_BUYER_CORP_NUM || '1234567890';

  it('executes 6 live smoke steps on test server POPBILL_TEST', async () => {
    const transport = createPopbillTransport({
      fetch: globalThis.fetch,
      nowMs: () => Date.now(),
      env: 'test',
      linkId,
      secretKey,
    });

    const mgtKey = `SMK-${Date.now()}`;
    const inv = {
      writeDate: toKstDateString().replace(/-/g, ''),
      chargeDirection: 'SELL' as const,
      issueType: '정발행' as const,
      taxType: '과세' as const,
      supplyCostTotal: '10000',
      taxTotal: '1000',
      totalAmount: '11000',
      invoicerCorpNum: sellerCorp,
      invoicerCorpName: '테스트공급자',
      invoicerCEOName: '대표자',
      invoicerAddr: '서울시',
      invoiceeCorpNum: buyerCorp,
      invoiceeCorpName: '테스트수급자',
      invoiceeCEOName: '수급대표',
      invoiceeAddr: '부산시',
      itemList: [],
    };

    // Step 1: Token issue & Step 2: registIssue
    const issueReq = buildIssueRequest(mgtKey, inv);
    expect('method' in issueReq).toBe(true);
    if (!('method' in issueReq)) return;

    const r2 = await transport.call({
      corpNum: sellerCorp,
      kind: 'write',
      method: 'POST',
      override: issueReq.override,
      path: issueReq.path,
      body: issueReq.body,
      timeoutMs: 15000,
    });
    console.info('[Smoke 2: Issue]', {
      kind: r2.kind,
      httpStatus: (r2 as any).httpStatus,
      code: (r2 as any).code,
      message: (r2 as any).message?.slice(0, 100),
      hasNtsConfirmNum: Boolean((r2 as any).body?.ntsConfirmNum),
    });

    // Step 3: getInfo on same mgtKey
    const infoReq = buildInfoRequest('SELL', mgtKey);
    const r3 = await transport.call({
      corpNum: sellerCorp,
      kind: 'read',
      method: 'GET',
      override: null,
      path: infoReq.path,
      body: null,
      timeoutMs: 10000,
    });
    console.info('[Smoke 3: getInfo]', {
      kind: r3.kind,
      httpStatus: (r3 as any).httpStatus,
      stateCode: (r3 as any).body?.stateCode,
    });

    // Step 4: Duplicate registIssue with same mgtKey
    const r4 = await transport.call({
      corpNum: sellerCorp,
      kind: 'write',
      method: 'POST',
      override: issueReq.override,
      path: issueReq.path,
      body: issueReq.body,
      timeoutMs: 15000,
    });
    console.info('[Smoke 4: Duplicate Issue]', {
      kind: r4.kind,
      httpStatus: (r4 as any).httpStatus,
      code: (r4 as any).code,
    });

    // Step 5: getInfo on non-existent mgtKey
    const notFoundReq = buildInfoRequest('SELL', `NON-EXIST-${Date.now()}`);
    const r5 = await transport.call({
      corpNum: sellerCorp,
      kind: 'read',
      method: 'GET',
      override: null,
      path: notFoundReq.path,
      body: null,
      timeoutMs: 10000,
    });
    console.info('[Smoke 5: Not Found getInfo]', {
      kind: r5.kind,
      httpStatus: (r5 as any).httpStatus,
      code: (r5 as any).code,
    });

    // Step 6: Wrong SecretKey
    const badTransport = createPopbillTransport({
      fetch: globalThis.fetch,
      nowMs: () => Date.now(),
      env: 'test',
      linkId,
      secretKey: Buffer.from('wrong-secret-key-32-bytes-long!').toString('base64'),
    });
    const r6 = await badTransport.call({
      corpNum: sellerCorp,
      kind: 'read',
      method: 'GET',
      override: null,
      path: infoReq.path,
      body: null,
      timeoutMs: 10000,
    });
    console.info('[Smoke 6: Bad SecretKey]', {
      kind: r6.kind,
      httpStatus: (r6 as any).httpStatus,
      code: (r6 as any).code,
    });
  });
});
