// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ModulePriceSection from '../ModulePriceSection';

describe('ModulePriceSection UI Tests', () => {
  let host: HTMLDivElement;
  let root: Root;
  let calls: { path: string; init?: RequestInit; body?: any }[];
  let getResponseData: any;
  let putResponseStatus: number;
  let putResponseBody: any;

  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    calls = [];
    getResponseData = {
      settings: {
        'billing.module_price_scm': { value: 30000, default: 20000 },
        'billing.module_price_core': { value: null, default: 10000 },
      },
    };
    putResponseStatus = 200;
    putResponseBody = { key: 'billing.module_price_scm', value: 25000 };
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);

    vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ path, init, body });
      if (path === '/api/v2/operator/platform-settings') {
        if (!init?.method || init.method === 'GET') {
          return new Response(JSON.stringify(getResponseData), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (init.method === 'PUT') {
          return new Response(JSON.stringify(putResponseBody), { status: putResponseStatus, headers: { 'Content-Type': 'application/json' } });
        }
      }
      throw new Error(`Unexpected fetch: ${path}`);
    }));
  });

  afterEach(async () => {
    await act(async () => { root.unmount(); });
    host.remove();
    vi.unstubAllGlobals();
  });

  it('M1 GET 이 billing.module_price_scm: { value: 30000, default: 20000 } -> SCM·물류 월 가격 30000, core 10000', async () => {
    await act(async () => { root.render(<ModulePriceSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const scmInput = host.querySelector('input[aria-label="SCM·물류 월 가격"]') as HTMLInputElement;
    expect(scmInput).toBeTruthy();
    expect(scmInput.value).toBe('30000');

    const coreInput = host.querySelector('input[aria-label="기본 월 가격"]') as HTMLInputElement;
    expect(coreInput).toBeTruthy();
    expect(coreInput.value).toBe('10000');
  });

  it('M2 SCM 입력 25000 -> SCM·물류 월 가격 저장 클릭 -> PUT 1회 본문 { key: billing.module_price_scm, value: 25000 }, 저장했습니다', async () => {
    await act(async () => { root.render(<ModulePriceSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const scmInput = host.querySelector('input[aria-label="SCM·물류 월 가격"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(scmInput, '25000');
      scmInput.dispatchEvent(new Event('input', { bubbles: true }));
      scmInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const button = host.querySelector('button[aria-label="SCM·물류 월 가격 저장"]') as HTMLButtonElement;
    await act(async () => { button.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const putCalls = calls.filter((c) => c.init?.method === 'PUT');
    expect(putCalls).toHaveLength(1);
    expect(putCalls[0].body).toEqual({ key: 'billing.module_price_scm', value: 25000 });
    expect(host.textContent).toContain('저장했습니다');
  });

  it('M3 PUT 400 -> 0~10,000,000 사이 정수만 됩니다', async () => {
    putResponseStatus = 400;
    putResponseBody = { code: 'INVALID_REQUEST', error: 'INVALID_REQUEST' };

    await act(async () => { root.render(<ModulePriceSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const scmInput = host.querySelector('input[aria-label="SCM·물류 월 가격"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(scmInput, '-1');
      scmInput.dispatchEvent(new Event('input', { bubbles: true }));
      scmInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const button = host.querySelector('button[aria-label="SCM·물류 월 가격 저장"]') as HTMLButtonElement;
    await act(async () => { button.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    expect(host.textContent).toContain('0~10,000,000 사이 정수만 됩니다');
  });
});
