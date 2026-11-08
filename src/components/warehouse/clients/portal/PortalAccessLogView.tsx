'use client';

import { WarehousePending } from '../../WarehouseDataState';

interface Props { clientId: string; users: Array<{ uid: string; name: string }>; t: (key: string) => string; onBack: () => void }
export function PortalAccessLogView({ t, onBack }: Props) {
  return <section className="space-y-3">
    <WarehousePending label="포털 접속 기록은 준비 중입니다." />
    <button type="button" onClick={onBack} className="min-h-11 px-3">{t('담당자 목록')}</button>
  </section>;
}
