import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  WebhookCreateModal,
  DEFAULT_WEBHOOK_EVENTS,
  isValidHttpsUrl,
} from './WebhookCreateModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

describe('WebhookCreateModal', () => {
  it('등록 모달 기본 선택 = 4종(재고 조정 제외)', () => {
    // 1. 기본 선택 목록 검증
    expect(DEFAULT_WEBHOOK_EVENTS).toHaveLength(4);
    expect(DEFAULT_WEBHOOK_EVENTS).toContain('sales_order.confirmed');
    expect(DEFAULT_WEBHOOK_EVENTS).toContain('shipment.created');
    expect(DEFAULT_WEBHOOK_EVENTS).toContain('approval.completed');
    expect(DEFAULT_WEBHOOK_EVENTS).toContain('tax_invoice.registered');
    expect(DEFAULT_WEBHOOK_EVENTS).not.toContain('inventory.adjusted');

    // 2. DOM 렌더링 검증
    const html = renderToStaticMarkup(
      React.createElement(WebhookCreateModal, {
        isOpen: true,
        onClose: vi.fn(),
        onCreate: vi.fn(),
      })
    );

    // 4종 이벤트는 checked 속성을 가지고, inventory.adjusted는 미체크
    expect(html).toContain('data-testid="event-checkbox-sales_order.confirmed" checked=""');
    expect(html).toContain('data-testid="event-checkbox-shipment.created" checked=""');
    expect(html).toContain('data-testid="event-checkbox-approval.completed" checked=""');
    expect(html).toContain('data-testid="event-checkbox-tax_invoice.registered" checked=""');
    expect(html).not.toContain('data-testid="event-checkbox-inventory.adjusted" checked=""');
  });

  it('https가 아닌 URL은 제출 버튼 비활성', () => {
    // 1. URL 프로토콜 유효성 함수 검증
    expect(isValidHttpsUrl('http://example.com/webhook')).toBe(false);
    expect(isValidHttpsUrl('ftp://example.com/webhook')).toBe(false);
    expect(isValidHttpsUrl('invalid-url')).toBe(false);
    expect(isValidHttpsUrl('')).toBe(false);
    expect(isValidHttpsUrl('https://example.com/webhook')).toBe(true);

    // 2. DOM 렌더링 시 http URL 주입 시 제출 버튼 비활성
    const httpHtml = renderToStaticMarkup(
      React.createElement(WebhookCreateModal, {
        isOpen: true,
        initialUrl: 'http://insecure.example.com/webhook',
        onClose: vi.fn(),
        onCreate: vi.fn(),
      })
    );
    expect(httpHtml).toContain('data-testid="webhook-submit-button" disabled=""');

    // 3. 빈 URL(초기 상태)에서도 비활성
    const emptyHtml = renderToStaticMarkup(
      React.createElement(WebhookCreateModal, {
        isOpen: true,
        initialUrl: '',
        onClose: vi.fn(),
        onCreate: vi.fn(),
      })
    );
    expect(emptyHtml).toContain('data-testid="webhook-submit-button" disabled=""');

    // 4. 정상 https URL 주입 시 활성화
    const httpsHtml = renderToStaticMarkup(
      React.createElement(WebhookCreateModal, {
        isOpen: true,
        initialUrl: 'https://example.com/webhook',
        onClose: vi.fn(),
        onCreate: vi.fn(),
      })
    );
    expect(httpsHtml).not.toContain('data-testid="webhook-submit-button" disabled=""');
  });

  it('이벤트 0개 비활성', () => {
    // 1. 이벤트 0개 주입 시 (정상 https URL이라도) 제출 버튼 비활성
    const zeroEventHtml = renderToStaticMarkup(
      React.createElement(WebhookCreateModal, {
        isOpen: true,
        initialUrl: 'https://example.com/webhook',
        initialEvents: [],
        onClose: vi.fn(),
        onCreate: vi.fn(),
      })
    );
    expect(zeroEventHtml).toContain('data-testid="webhook-submit-button" disabled=""');

    // 2. 이벤트 1개 이상 주입 시 활성화
    const singleEventHtml = renderToStaticMarkup(
      React.createElement(WebhookCreateModal, {
        isOpen: true,
        initialUrl: 'https://example.com/webhook',
        initialEvents: ['sales_order.confirmed'],
        onClose: vi.fn(),
        onCreate: vi.fn(),
      })
    );
    expect(singleEventHtml).not.toContain('data-testid="webhook-submit-button" disabled=""');
  });
});
