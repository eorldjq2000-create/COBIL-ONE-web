import { describe, expect, it } from 'vitest';
import {
  buildParcelLabelsHtml,
  labelsFromIssues,
  type ParcelLabel,
} from './printParcelLabel';
import type { IssueItem } from '@/app/[lang]/orders/shipments/components/parcel/issueState.logic';

describe('printParcelLabel', () => {
  const dummyLabel = (overrides?: Partial<ParcelLabel>): ParcelLabel => ({
    tracking_number: '6892012345678',
    carrier_label: '우체국',
    seq: 1,
    total: 1,
    recipient: {
      name: '홍길동',
      phone: '010-1234-5678',
      zip: '12345',
      address: '서울시 중구 세종대로 1',
      address_detail: '101호',
    },
    sender: {
      name: '보낸이',
      phone: '02-987-6543',
      zip: '04524',
      address: '서울시 송파구 올림픽로 300',
    },
    item_name: '무선 마우스',
    size: 'S',
    fare_label: '신용(월정산)',
    shipment_no: 'SH-2026-001',
    env_test: false,
    ...overrides,
  });

  describe('buildParcelLabelsHtml', () => {
    it('escapes html properly in recipient address with XSS payload', () => {
      const label = dummyLabel({
        recipient: {
          name: '공격자',
          phone: '010-1234-5678',
          zip: '12345',
          address: '<img src=x onerror=alert(1)>',
        },
      });
      const html = buildParcelLabelsHtml([label]);
      expect(html).not.toContain('<img');
      expect(html).toContain('&lt;img');
    });

    it('does not mask recipient phone number', () => {
      const label = dummyLabel();
      const html = buildParcelLabelsHtml([label]);
      expect(html).toContain('010-1234-5678');
    });

    it('includes test banner only when env_test is true', () => {
      const testLabel = dummyLabel({ env_test: true });
      const liveLabel = dummyLabel({ env_test: false });

      expect(buildParcelLabelsHtml([testLabel])).toContain('시험 — 실제 배송 불가');
      expect(buildParcelLabelsHtml([liveLabel])).not.toContain('시험 — 실제 배송 불가');
    });

    it('renders 2 label blocks with 1/2 and 2/2 for 2 boxes', () => {
      const l1 = dummyLabel({ seq: 1, total: 2 });
      const l2 = dummyLabel({ seq: 2, total: 2 });
      const html = buildParcelLabelsHtml([l1, l2]);

      expect(html).toContain('(1/2)');
      expect(html).toContain('(2/2)');
      const count = (html.match(/class="label-card"/g) || []).length;
      expect(count).toBe(2);
    });

    it('omits sender line when sender is null', () => {
      const label = dummyLabel({ sender: null });
      const html = buildParcelLabelsHtml([label]);
      expect(html).not.toContain('보내는 분:');
    });
  });

  describe('labelsFromIssues', () => {
    const t = (k: string) => k;
    const contracts = [
      {
        carrier_code: 'CJ',
        sender: { name: 'CJ물류센터', phone: '02-111-2222', zip: '12345', address: '경기 이천시' },
      },
    ];

    it('filters only ISSUED with tracking_number and recipient, groups by prefix, and resolves sender', () => {
      const issues: IssueItem[] = [
        {
          issue_id: 'prefix1_1',
          state: 'ISSUED',
          carrier_code: 'CJ',
          tracking_number: 'CJ1001',
          issue_env: 'live',
          parcel: { item_name: '상품A', size: 'M', fare_type: 'CREDIT' },
          recipient: { name: '받는이1', phone: '01011112222', zip: '11111', address: '주소1' },
          error_code: null,
          created_at: 100,
          manual_required: false,
        },
        {
          issue_id: 'prefix1_3',
          state: 'ISSUED',
          carrier_code: 'CJ',
          tracking_number: 'CJ1003',
          issue_env: 'live',
          parcel: { item_name: '상품C', size: 'M', fare_type: 'CREDIT' },
          recipient: { name: '받는이3', phone: '01033334444', zip: '33333', address: '주소3' },
          error_code: null,
          created_at: 300,
          manual_required: false,
        },
        {
          issue_id: 'prefix1_2',
          state: 'ISSUED',
          carrier_code: 'CJ',
          tracking_number: 'CJ1002',
          issue_env: 'live',
          parcel: { item_name: '상품B', size: 'M', fare_type: 'CREDIT' },
          recipient: { name: '받는이2', phone: '01022223333', zip: '22222', address: '주소2' },
          error_code: null,
          created_at: 200,
          manual_required: false,
        },
        // recipient null (3년 경과) 제외
        {
          issue_id: 'prefix1_4',
          state: 'ISSUED',
          carrier_code: 'CJ',
          tracking_number: 'CJ1004',
          issue_env: 'live',
          parcel: {},
          recipient: null,
          error_code: null,
          created_at: 400,
          manual_required: false,
        },
        // FAILED 제외
        {
          issue_id: 'prefix1_5',
          state: 'FAILED',
          carrier_code: 'CJ',
          tracking_number: null,
          issue_env: 'live',
          parcel: {},
          recipient: { name: '실패' },
          error_code: null,
          created_at: 500,
          manual_required: false,
        },
        // 다른 접두사
        {
          issue_id: 'prefix2_1',
          state: 'ISSUED',
          carrier_code: 'EPOST', // 계약에 없음 -> sender null
          tracking_number: 'EP9999',
          issue_env: 'test',
          parcel: { item_name: '우체국품목', size: 'L', fare_type: 'COLLECT' },
          recipient: { name: '우체국받는이', phone: '01055556666', zip: '55555', address: '우체국주소' },
          error_code: null,
          created_at: 600,
          manual_required: false,
        },
      ];

      const labels = labelsFromIssues(issues, 'SH-999', contracts, t);
      expect(labels).toHaveLength(4);

      // prefix1 group (3 items)
      expect(labels[0].tracking_number).toBe('CJ1001');
      expect(labels[0].seq).toBe(1);
      expect(labels[0].total).toBe(3);
      expect(labels[0].sender?.name).toBe('CJ물류센터');

      expect(labels[1].tracking_number).toBe('CJ1002');
      expect(labels[1].seq).toBe(2);
      expect(labels[1].total).toBe(3);

      expect(labels[2].tracking_number).toBe('CJ1003');
      expect(labels[2].seq).toBe(3);
      expect(labels[2].total).toBe(3);

      // prefix2 group (1 item, sender null, env_test true)
      expect(labels[3].tracking_number).toBe('EP9999');
      expect(labels[3].seq).toBe(1);
      expect(labels[3].total).toBe(1);
      expect(labels[3].sender).toBeNull();
      expect(labels[3].env_test).toBe(true);
      expect(labels[3].fare_label).toBe('착불');
    });
  });
});
