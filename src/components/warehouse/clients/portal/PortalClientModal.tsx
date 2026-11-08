'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';
import type { Client } from '@/hooks/useClientsContent';
import { useWarehouseRows } from '@/hooks/warehouse/useWarehouseRows';
import { WarehouseDataState, WarehousePending } from '../../WarehouseDataState';

interface Principal { id: string; party_id: string; auth_user_id: string | null; status: string; created_at: string }
interface Invite { id: string; party_id: string; expires_at: string; status: string; created_at: string }
export function PortalClientModal({ client, onClose }: { client: Client; onClose: () => void }) {
  const { t } = useLanguage();
  const principals = useWarehouseRows<Principal>('portal-principals', 'portal_principal', { filters: { party_id: client.id } });
  const invites = useWarehouseRows<Invite>('portal-invites', 'portal_invite', { filters: { party_id: client.id } });
  const error = principals.error ?? invites.error;
  return <ModalPortal><div className="fixed inset-0 z-50 bg-black/50 p-4 grid place-items-center">
    <section role="dialog" aria-modal="true" aria-label={t('거래처 조회 포털')} className="bg-white dark:bg-neutral-900 p-6 rounded space-y-4">
      <h2>{client.client_name} — {t('거래처 조회 포털')}</h2>
      <WarehousePending label="포털 초대 링크·담당자 이름·이메일·계정 변경·원장 설정·접속 기록은 준비 중입니다." />
      <WarehouseDataState loading={principals.loading || invites.loading} error={error} retry={() => Promise.all([principals.refetch(), invites.refetch()])} />
      {!error && <>
        <h3>{t('포털 계정 상태')}</h3><ul>{principals.data?.map(row => <li key={row.id}>{row.status} · {row.created_at}</li>)}</ul>
        <h3>{t('초대 상태')}</h3><ul>{invites.data?.map(row => <li key={row.id}>{row.status} · {row.expires_at}</li>)}</ul>
      </>}
      <button type="button" onClick={onClose} className="min-h-11 px-3 border rounded">{t('닫기')}</button>
    </section></div></ModalPortal>;
}
