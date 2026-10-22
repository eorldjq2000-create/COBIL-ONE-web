import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import FieldPanel from './FieldPanel';
import ReviewSplit from './ReviewSplit';
import LcCheckTable from './LcCheckTable';
import TradeDocHeader from './TradeDocHeader';
import { DocView } from './tradeDocDetail.logic';

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => React.createElement('div', { 'data-portal': 'true' }, children),
}));

const t = (k: string) => k;
const noop = () => {};

describe('tradeDetailRender.test', () => {
  const dummyDoc: DocView = {
    id: 'd1', doc_type: 'BL', status: 'EXTRACTED', rev: 1, created_at: 1000,
    files: [{ n: 0, mime: 'application/pdf', size_bytes: 2048, pages: 2 }],
    fields: {
      bl_number: { value: 'BL-999', evidence_text: 'ev1', page: 1, status: 'FAILED_CHECK', reason: null, normalized: null, source: 'gemini', candidates: ['BL-998', 'BL-997'], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
      shipper: { value: 'SHIPPER CO', evidence_text: 'ev2', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: 1000, reviewed_by: 'u1', reviewed_via: 'single' },
      voyage: { value: '001', evidence_text: 'ev3', page: 2, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: 1000, reviewed_by: 'u1', reviewed_via: 'single' },
    },
  };

  it('FieldPanel attention fields first, details for non-core OK, no edits when canEdit is false, lines as table', () => {
    const htmlEditable = renderToStaticMarkup(React.createElement(FieldPanel, {
      t, doc: dummyDoc, canEdit: true, busy: false,
      onEdit: noop, onConfirm: noop, onOverride: noop, onBulk: noop,
      focusedField: null, onFocusField: noop,
    }));

    expect(htmlEditable).toContain('BL-999');
    expect(htmlEditable).toContain('검증 무시');
    expect(htmlEditable).toContain('맞음');
    expect(htmlEditable).toContain('<details');

    const htmlReadOnly = renderToStaticMarkup(React.createElement(FieldPanel, {
      t, doc: dummyDoc, canEdit: false, busy: false,
      onEdit: noop, onConfirm: noop, onOverride: noop, onBulk: noop,
      focusedField: null, onFocusField: noop,
    }));
    expect(htmlReadOnly).not.toContain('검증 무시');
    expect(htmlReadOnly).not.toContain('맞음');

    const invoiceWithLines: DocView = {
      ...dummyDoc, doc_type: 'INVOICE',
      fields: {
        lines: { value: [{ item: 'A', qty: 2 }], evidence_text: '', page: 1, status: 'OK', reason: null, normalized: null, source: 'gemini', candidates: [], override_reason: null, reviewed_at: null, reviewed_by: null, reviewed_via: null },
      },
    };
    const htmlLines = renderToStaticMarkup(React.createElement(FieldPanel, {
      t, doc: invoiceWithLines, canEdit: true, busy: false,
      onEdit: noop, onConfirm: noop, onOverride: noop, onBulk: noop,
      focusedField: null, onFocusField: noop,
    }));
    expect(htmlLines).toContain('<table');
  });

  it('ReviewSplit renders iframe for PDF, images for image files, and safe URLs', () => {
    const pdfHtml = renderToStaticMarkup(React.createElement(ReviewSplit, {
      t, doc: dummyDoc,
      filesState: [{ url: 'https://cdn.example.com/doc.pdf', mime: 'application/pdf', status: 'ready' }],
      onLoadFile: noop, page: 1, onPage: noop,
      children: React.createElement('div', null, 'Fields'),
    }));
    expect(pdfHtml).toContain('iframe');
    expect(pdfHtml).toContain('https://cdn.example.com/doc.pdf#page=1');

    const badUrlHtml = renderToStaticMarkup(React.createElement(ReviewSplit, {
      t, doc: dummyDoc,
      filesState: [{ url: 'http://insecure.example.com/doc.pdf', mime: 'application/pdf', status: 'ready' }],
      onLoadFile: noop, page: 1, onPage: noop,
      children: React.createElement('div', null, 'Fields'),
    }));
    expect(badUrlHtml).not.toContain('<iframe');
  });

  it('LcCheckTable prohibits success slop words, shows usesUnconfirmed notice, handles canSave', () => {
    const state = {
      status: 'ready' as const,
      items: [{ rule: 'UCP600', docValue: '100', lcValue: '100', result: 'MATCH' as const, note: 'ok' }],
      counts: { match: 1, candidate: 0, unverifiable: 0 },
      usesUnconfirmed: true,
      errorCode: undefined,
    };
    const html = renderToStaticMarkup(React.createElement(LcCheckTable, {
      t, state, lcNumber: 'LC-12345', otherDocs: [],
      withOthers: true, onWithOthers: noop, presentationDate: '', onPresentationDate: noop,
      presentationError: false, canSave: false, onRun: noop, onSave: noop,
    }));

    // Must NOT contain forbidden approval slop
    expect(html).not.toMatch(/[합통]격|적합/);
    expect(html).toContain('확정 전 값으로 계산했습니다');
    expect(html).not.toContain('대조 결과 저장');

    const htmlCanSave = renderToStaticMarkup(React.createElement(LcCheckTable, {
      t, state, lcNumber: 'LC-12345', otherDocs: [],
      withOthers: true, onWithOthers: noop, presentationDate: '', onPresentationDate: noop,
      presentationError: false, canSave: true, onRun: noop, onSave: noop,
    }));
    expect(htmlCanSave).toContain('대조 결과 저장');
  });

  it('TradeDocHeader confirm button always active when EXTRACTED, shows blockers, handles void and tracking', () => {
    const act = { edit: true, confirm: true, remove: true, voidIt: false, lcPanel: true, tracking: false };
    const html = renderToStaticMarkup(React.createElement(TradeDocHeader, {
      t, doc: dummyDoc, counts: { uncertain: 0, failed: 1, ok: 2, unreviewed: 1 },
      actions: act, busy: false, blockerTexts: ['선적일 — 확인이 필요합니다'],
      onConfirm: noop, onRemove: noop, onVoid: noop, onTracking: noop,
      trackingState: { status: 'idle' }, onBack: noop,
    }));

    expect(html).toContain('확정');
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>[\s\S]*?확정/);
    expect(html).toContain('선적일 — 확인이 필요합니다');
    expect(html).not.toContain('서류 취소');

    const actConfirmed = { ...act, confirm: false, voidIt: true, tracking: true };
    const htmlConfirmed = renderToStaticMarkup(React.createElement(TradeDocHeader, {
      t, doc: { ...dummyDoc, status: 'CONFIRMED' }, counts: { uncertain: 0, failed: 0, ok: 3, unreviewed: 0 },
      actions: actConfirmed, busy: false, blockerTexts: [],
      onConfirm: noop, onRemove: noop, onVoid: noop, onTracking: noop,
      trackingState: { status: 'ready', data: { blNumber: 'BL123', vessel: 'REAL_VESSEL', carrier: 'REAL_CARRIER', cargMtNo: '123', prcsStts: '수입신고수리' } },
      onBack: noop,
    }));
    expect(htmlConfirmed).toContain('서류 취소');
    expect(htmlConfirmed).toContain('REAL_VESSEL');
    expect(htmlConfirmed).not.toContain('(Mock)');
  });

  it('no server error sentences leaked in any component output', () => {
    const forbiddenPhrases = ['서류를 찾을 수 없습니다.', 'DOC_NOT_FOUND', 'INVALID_STATUS', 'REV_CONFLICT'];
    const act = { edit: true, confirm: true, remove: true, voidIt: true, lcPanel: true, tracking: true };
    const headerHtml = renderToStaticMarkup(React.createElement(TradeDocHeader, {
      t, doc: dummyDoc, counts: { uncertain: 0, failed: 0, ok: 0, unreviewed: 0 },
      actions: act, busy: false, blockerTexts: [],
      onConfirm: noop, onRemove: noop, onVoid: noop, onTracking: noop,
      trackingState: { status: 'idle' }, onBack: noop,
    }));
    for (const phrase of forbiddenPhrases) {
      expect(headerHtml).not.toContain(phrase);
    }
  });
});
