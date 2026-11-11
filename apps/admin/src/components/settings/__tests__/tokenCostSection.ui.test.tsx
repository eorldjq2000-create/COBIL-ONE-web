// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TokenCostSection from '../TokenCostSection';

describe('TokenCostSection UI Tests', () => {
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
        'token_cost.ai_execute': { value: 25, default: 10 },
        'token_cost.ocr_business_card': { value: null, default: 10 },
      },
    };
    putResponseStatus = 200;
    putResponseBody = { key: 'token_cost.ai_execute', value: 40 };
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

  it('T1 GET 값 25 → 입력칸 값 25 표시', async () => {
    await act(async () => { root.render(<TokenCostSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const input = host.querySelector('input[aria-label="AI 호출 토큰 단가"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('25');
  });

  it('T2 입력 40 → 저장 클릭 → PUT 1회, 본문 { key: \'token_cost.ai_execute\', value: 40 }, "저장했습니다" 표시', async () => {
    await act(async () => { root.render(<TokenCostSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const input = host.querySelector('input[aria-label="AI 호출 토큰 단가"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '40');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const button = host.querySelector('button[aria-label="AI 호출 토큰 단가 저장"]') as HTMLButtonElement;
    await act(async () => { button.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const putCalls = calls.filter((c) => c.init?.method === 'PUT');
    expect(putCalls).toHaveLength(1);
    expect(putCalls[0].body).toEqual({ key: 'token_cost.ai_execute', value: 40 });
    expect(host.textContent).toContain('저장했습니다');
  });

  it('T3 PUT 이 400 { code: \'INVALID_REQUEST\' } → "1~1000 사이 정수만 됩니다" 표시', async () => {
    putResponseStatus = 400;
    putResponseBody = { code: 'INVALID_REQUEST', error: 'INVALID_REQUEST' };

    await act(async () => { root.render(<TokenCostSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const input = host.querySelector('input[aria-label="AI 호출 토큰 단가"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const button = host.querySelector('button[aria-label="AI 호출 토큰 단가 저장"]') as HTMLButtonElement;
    await act(async () => { button.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    expect(host.textContent).toContain('1~1000 사이 정수만 됩니다');
  });

  it('T4 명함 행 입력값 10 → 30 입력·저장 → PUT 본문 { key: \'token_cost.ocr_business_card\', value: 30 }, "저장했습니다" 표시', async () => {
    putResponseBody = { key: 'token_cost.ocr_business_card', value: 30 };

    await act(async () => { root.render(<TokenCostSection />); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const input = host.querySelector('input[aria-label="명함 인식 토큰 단가"]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('10');

    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '30');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const button = host.querySelector('button[aria-label="명함 인식 토큰 단가 저장"]') as HTMLButtonElement;
    await act(async () => { button.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const putCalls = calls.filter((c) => c.init?.method === 'PUT');
    expect(putCalls).toHaveLength(1);
    expect(putCalls[0].body).toEqual({ key: 'token_cost.ocr_business_card', value: 30 });
    expect(host.textContent).toContain('저장했습니다');
  });
});
