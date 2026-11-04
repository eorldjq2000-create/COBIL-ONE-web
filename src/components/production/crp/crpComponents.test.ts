import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CrpHeatmap from './CrpHeatmap';
import CrpOverloadDetail from './CrpOverloadDetail';
import CrpNoticeBanner from './CrpNoticeBanner';
import { CrpHeatmapCell } from '@/lib/production/crp/types';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

describe('CRP-2 UI Components', () => {
  const sampleCells: CrpHeatmapCell[] = [
    {
      workcenter: '프레스',
      bucket: '2026-W45',
      bucket_label: 'W45',
      start_date: '2026-11-02',
      end_date: '2026-11-08',
      load_min: 1600,
      capacity_min: 2040,
      util: 78,
      status: 'NORMAL',
      contributing_orders: [
        { order_id: 'PO-101', item_name: '브래킷A', qty: 400, load_min: 800 },
        { order_id: 'PO-102', item_name: '브래킷B', qty: 400, load_min: 800 },
      ],
    },
    {
      workcenter: '프레스',
      bucket: '2026-W47',
      bucket_label: 'W47',
      start_date: '2026-11-16',
      end_date: '2026-11-22',
      load_min: 2600,
      capacity_min: 2040,
      util: 128,
      status: 'OVERLOAD',
      contributing_orders: [
        { order_id: 'PO-1031', item_name: '브래킷A', qty: 800, load_min: 1600 },
        { order_id: 'PO-1032', item_name: '브래킷C', qty: 500, load_min: 1000 },
      ],
    },
    {
      workcenter: '도장',
      bucket: '2026-W45',
      bucket_label: 'W45',
      start_date: '2026-11-02',
      end_date: '2026-11-08',
      load_min: 800,
      capacity_min: 2000,
      util: 40,
      status: 'NORMAL',
      contributing_orders: [],
    },
  ];

  it('CrpHeatmap: 작업장 및 기간별 가동률 히트맵 테이블 렌더링', () => {
    const html = renderToStaticMarkup(
      React.createElement(CrpHeatmap, {
        workcenters: ['프레스', '도장'],
        buckets: ['2026-W45', '2026-W47'],
        cells: sampleCells,
        selectedCell: null,
        onSelectCell: vi.fn(),
      })
    );

    expect(html).toContain('작업장');
    expect(html).toContain('프레스');
    expect(html).toContain('도장');
    expect(html).toContain('78%');
    expect(html).toContain('128%');
    expect(html).toContain('40%');
  });

  it('CrpOverloadDetail: 과부하 셀 상세 및 원인 오더, 대안 조치 링크 렌더링', () => {
    const html = renderToStaticMarkup(
      React.createElement(CrpOverloadDetail, {
        cell: sampleCells[1], // W47 OVERLOAD
      })
    );

    expect(html).toContain('W47 프레스');
    expect(html).toContain('128%');
    expect(html).toContain('PO-1031');
    expect(html).toContain('브래킷A');
    expect(html).toContain('1,600분');
    expect(html).toContain('일정 이동');
    expect(html).toContain('외주로');
    expect(html).toContain('/production/subcontract');
  });

  it('CrpNoticeBanner: 표준시간 미설정 공정 안내 배너 렌더링', () => {
    const missing = [
      { item: '신제품X', station_name: '가공', reason: '표준시간 미설정 (0분 처리)' },
    ];
    const html = renderToStaticMarkup(
      React.createElement(CrpNoticeBanner, { missingList: missing })
    );

    expect(html).toContain('표준시간이 설정되지 않은 공정/품목이 있습니다.');
    expect(html).toContain('1건');
  });
});
