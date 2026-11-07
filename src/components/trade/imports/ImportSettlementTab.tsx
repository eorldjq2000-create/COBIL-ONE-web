import React from 'react';
import TradePending from '../TradePending';
import type { ImportShipment } from './types';

export default function ImportSettlementTab({ t }: {
  t: (key: string) => string; shipment: ImportShipment; onUpdate: (updated: ImportShipment) => void;
}) {
  return <TradePending t={t} message="외화 결제·외환차손익 전표 발행은 준비 중입니다." />;
}
