import React from 'react';
import TradePending from '../TradePending';
import type { ImportShipment } from './types';

export default function ImportLandedPreviewTable({ t }: {
  t: (key: string) => string; shipment: ImportShipment; totalCosts: number;
}) {
  return <TradePending t={t} message="부대비용 배부·입고원가 계산은 준비 중입니다." />;
}
