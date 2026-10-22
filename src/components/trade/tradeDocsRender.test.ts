import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import TradeDocList from './TradeDocList';
import TradeUpload from './TradeUpload';

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => React.createElement('div', { 'data-portal': 'true' }, children),
}));

const t = (k: string) => k;
const noop = () => {};
const baseAccessSW = { sw: true, w: true, v: true };
const baseAccessW = { sw: false, w: true, v: false };
const baseAccessNone = { sw: false, w: false, v: true };

describe('tradeDocsRender.test', () => {
  it('TradeDocList renders closed status correctly with no tabs or upload button', () => {
    const html = renderToStaticMarkup(React.createElement(TradeDocList, {
      t, access: baseAccessSW,
      state: { rows: [], status: 'closed', errorCode: 'NOT_OPEN', tab: 'ALL', lcId: null, lcs: [], nextCursor: null, loadingMore: false },
      keyword: '', onKeyword: noop, onTab: noop, onLc: noop, onLoadMore: noop, onReload: noop, onOpenUpload: noop, onResume: noop,
      hrefOf: (id: string) => `/orders/trade-docs/${id}`,
    }));
    expect(html).toContain('무역 서류 인식은 준비 중입니다.');
    expect(html).not.toContain('서류 올리기');
    expect(html).not.toContain('aria-pressed');
  });

  it('TradeDocList respects access.v for LC columns and selection, and handles upload permissions', () => {
    const rows = [
      { id: '1', doc_type: 'BL' as const, key_value: 'BL-10', status: 'EXTRACTED', uncertain_count: 0, created_at: 1000, lc_summary: null },
      { id: '2', doc_type: 'INVOICE' as const, key_value: 'INV-20', status: 'CONFIRMED', uncertain_count: 0, created_at: 2000, lc_summary: null },
      { id: '3', doc_type: 'PACKING' as const, key_value: 'PK-30', status: 'UPLOADED', uncertain_count: 0, created_at: 3000, lc_summary: null },
    ];
    const htmlV = renderToStaticMarkup(React.createElement(TradeDocList, {
      t, access: baseAccessSW,
      state: { rows, status: 'ready', errorCode: undefined, tab: 'ALL', lcId: null, lcs: [{ id: 'lc1', lcNumber: 'LC-1' }], nextCursor: null, loadingMore: false },
      keyword: '', onKeyword: noop, onTab: noop, onLc: noop, onLoadMore: noop, onReload: noop, onOpenUpload: noop, onResume: noop,
      hrefOf: (id: string) => `/orders/trade-docs/${id}`,
    }));
    expect(htmlV).toContain('신용장');
    expect(htmlV).toContain('신용장 전체');
    expect(htmlV).toContain('/orders/trade-docs/1');

    const htmlNoV = renderToStaticMarkup(React.createElement(TradeDocList, {
      t, access: baseAccessW,
      state: { rows, status: 'ready', errorCode: undefined, tab: 'ALL', lcId: null, lcs: [{ id: 'lc1', lcNumber: 'LC-1' }], nextCursor: null, loadingMore: false },
      keyword: '', onKeyword: noop, onTab: noop, onLc: noop, onLoadMore: noop, onReload: noop, onOpenUpload: noop, onResume: noop,
      hrefOf: (id: string) => `/orders/trade-docs/${id}`,
    }));
    expect(htmlNoV).not.toContain('신용장 전체');

    const htmlNoUpload = renderToStaticMarkup(React.createElement(TradeDocList, {
      t, access: baseAccessNone,
      state: { rows: [], status: 'ready', errorCode: undefined, tab: 'ALL', lcId: null, lcs: [], nextCursor: null, loadingMore: false },
      keyword: '', onKeyword: noop, onTab: noop, onLc: noop, onLoadMore: noop, onReload: noop, onOpenUpload: noop, onResume: noop,
      hrefOf: (id: string) => `/orders/trade-docs/${id}`,
    }));
    expect(htmlNoUpload).not.toContain('서류 올리기');
  });

  it('TradeDocList renders nextCursor, error state, responsive markup, and resume buttons', () => {
    const rows = [
      { id: 'u1', doc_type: 'BL' as const, key_value: 'BL-U', status: 'UPLOADED', uncertain_count: 0, created_at: 1000, lc_summary: null },
      { id: 'e1', doc_type: 'BL' as const, key_value: 'BL-E', status: 'EXTRACTED', uncertain_count: 0, created_at: 2000, lc_summary: null },
    ];
    const html = renderToStaticMarkup(React.createElement(TradeDocList, {
      t, access: baseAccessW,
      state: { rows, status: 'ready', errorCode: undefined, tab: 'ALL', lcId: null, lcs: [], nextCursor: 'cur1', loadingMore: false },
      keyword: '', onKeyword: noop, onTab: noop, onLc: noop, onLoadMore: noop, onReload: noop, onOpenUpload: noop, onResume: noop,
      hrefOf: (id: string) => `/orders/trade-docs/${id}`,
    }));
    expect(html).toContain('더 보기');
    expect(html).toContain('sm:hidden');
    expect(html).toContain('hidden sm:block');
    expect(html).toContain('읽기 재개');

    const htmlErr = renderToStaticMarkup(React.createElement(TradeDocList, {
      t, access: baseAccessSW,
      state: { rows: [], status: 'error', errorCode: 'RATE_LIMITED', tab: 'ALL', lcId: null, lcs: [], nextCursor: null, loadingMore: false },
      keyword: '', onKeyword: noop, onTab: noop, onLc: noop, onLoadMore: noop, onReload: noop, onOpenUpload: noop, onResume: noop,
      hrefOf: (id: string) => `/orders/trade-docs/${id}`,
    }));
    expect(htmlErr).toContain('잠시 후 다시 시도하세요');
    expect(htmlErr).not.toContain('server internal error');
  });

  it('TradeUpload renders permissions, steps, fees, and disclaimers', () => {
    const htmlSW = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [{ id: '1', lcNumber: 'L1' }], step: 'IDLE', errorCode: null, errorMessage: null,
      estimate: null, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlSW).toContain('Google Gemini');
    expect(htmlSW).toContain('Upstage');
    expect(htmlSW).toContain('자동 분류 전');
    expect(htmlSW).toContain('상업송장');

    const htmlW = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessW, lcs: [{ id: '1', lcNumber: 'L1' }], step: 'IDLE', errorCode: null, errorMessage: null,
      estimate: null, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlW).not.toContain('상업송장');
    expect(htmlW).not.toContain('L1');

    const htmlReady = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [], step: 'READY', errorCode: null, errorMessage: null,
      estimate: { estimatedCoins: 13, freeTrialLeft: 0, pageCount: 2 }, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlReady).toContain('13코인');
    expect(htmlReady).toContain('차감됩니다');
    expect(htmlReady).toContain('읽기 시작');
    expect(htmlReady).toContain('나중에 읽기');
    expect(htmlReady).not.toContain('올리기');

    const htmlExtracting = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [], step: 'EXTRACTING', errorCode: null, errorMessage: null,
      estimate: null, busy: true, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlExtracting).not.toContain('읽기 시작');
    expect(htmlExtracting).not.toContain('올리기');
    expect(htmlExtracting).toContain('읽는 중');

    const htmlErr = renderToStaticMarkup(React.createElement(TradeUpload, {
      t, access: baseAccessSW, lcs: [], step: 'ERROR', errorCode: 'PDF_ENCRYPTED', errorMessage: null,
      estimate: null, busy: false, onUpload: noop, onStartRead: noop, onClose: noop,
    }));
    expect(htmlErr).toContain('요금은 부과되지 않습니다');
  });
});
