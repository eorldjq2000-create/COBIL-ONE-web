import React, { useState, useEffect, useRef } from 'react';
import { Loader2, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { carrierLabel, fareLabel } from '@/components/settings/parcel/carrierContract.logic';
import { viewerFlags, unresolvedKinds } from './issueState.logic';
import { initialIssueForm, issueErrorText, type IssueFormState, type RecipientForm } from './issueForm.logic';
import { useParcelIssue } from './useParcelIssue';
import { RecipientFields } from './RecipientFields';
import { IssueHistory } from './IssueHistory';
import { CancelDialog, ReasonDialog } from './IssueDialogs';

interface IssueTabProps {
  shipment: any;
  onNoContract: () => void;
  onWaybills: (w: any[]) => void;
}

export function IssueTab({ shipment, onNoContract, onWaybills }: IssueTabProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const flags = viewerFlags(appUser);

  const {
    status, contracts, contractDenied, recipientDefault, issues, waybills, busy,
    lockReason, lastResults, lastErrorCode, reloadIssues, issue, resolve, cancel,
    markFailed, ackOrphan, refreshTracking, retryNetwork,
  } = useParcelIssue(shipment, appUser);

  const [form, setForm] = useState<IssueFormState>(() => initialIssueForm({
    contract: null, recipient: null, items: shipment?.items || [], othersSuffix: (n) => `외 ${n}건`,
  }));

  const [formErrors, setFormErrors] = useState<Record<string, 'REQUIRED' | 'INVALID'>>({});
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [markFailedId, setMarkFailedId] = useState<string | null>(null); const [ackOrphanId, setAckOrphanId] = useState<string | null>(null);

  const contractNotifiedRef = useRef(false);
  useEffect(() => {
    if (status === 'ready' && !contractNotifiedRef.current) {
      if (contractDenied || contracts.length === 0) {
        contractNotifiedRef.current = true;
        onNoContract();
      }
    }
  }, [status, contractDenied, contracts, onNoContract]);

  useEffect(() => {
    if (contracts.length > 0 && !form.carrier_code) {
      setForm((prev) => ({ ...prev, carrier_code: contracts[0].carrier_code }));
    }
  }, [contracts, form.carrier_code]);

  useEffect(() => {
    if (recipientDefault && !form.recipient.name && !form.recipient.phone) {
      setForm((prev) => ({
        ...prev,
        recipient: {
          name: recipientDefault.name, phone: recipientDefault.phone, zip: recipientDefault.zip,
          address: recipientDefault.address, address_detail: recipientDefault.address_detail,
        },
      }));
    }
  }, [recipientDefault]);

  useEffect(() => {
    if (waybills.length > 0) onWaybills(waybills);
  }, [waybills, onWaybills]);

  if (status === 'loading') {
    return <div className="p-8 text-center text-slate-400"><Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />{t('불러오는 중...')}</div>;
  }

  if (contractDenied || contracts.length === 0) {
    return (
      <div className="p-6 text-center rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-neutral-200 dark:border-slate-800">
        <p className="text-slate-600 dark:text-slate-300 text-xs mb-2">
          {flags.canManageContract ? t('택배 계약이 아직 없습니다. 설정 › 연동에서 계약을 등록하세요.') : t('택배 계약이 아직 없습니다. 대표·관리자에게 요청하세요.')}
        </p>
      </div>
    );
  }

  const unresolved = unresolvedKinds(issues);
  const isSubmitDisabled = busy || unresolved.length > 0 || lockReason !== null ||
    !form.carrier_code || !form.recipient.name.trim() || !form.recipient.phone.trim() ||
    !form.recipient.zip.trim() || !form.recipient.address.trim() || !form.item_name.trim();

  const handleRecipientChange = (f: keyof RecipientForm, val: string) => {
    setForm((prev) => ({ ...prev, recipient: { ...prev.recipient, [f]: val } }));
    if (formErrors[`recipient.${f}`]) setFormErrors((prev) => { const next = { ...prev }; delete next[`recipient.${f}`]; return next; });
  };

  const handleIssueSubmit = async (e: React.FormEvent) => { e.preventDefault(); await issue(form); };

  return (
    <div className="space-y-4">
      <form onSubmit={handleIssueSubmit} className="space-y-3 bg-slate-50/60 dark:bg-slate-800/30 p-3 rounded-2xl border border-neutral-200 dark:border-slate-800">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('택배사')}</label>
          <select value={form.carrier_code} onChange={(e) => setForm((p) => ({ ...p, carrier_code: e.target.value }))} className="w-full min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
            {contracts.map((c) => (<option key={c.carrier_code} value={c.carrier_code}>{carrierLabel(c.carrier_code as any, t)}</option>))}
          </select>
        </div>

        <RecipientFields recipient={form.recipient} source={recipientDefault?.source} errors={formErrors} onChange={handleRecipientChange} />

        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-12 sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('박스 수')}</label>
            <input type="number" min="1" max="10" value={form.boxes} onChange={(e) => setForm((p) => ({ ...p, boxes: e.target.value }))} className="w-full min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
          </div>
          <div className="col-span-12 sm:col-span-5">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('크기')}</label>
            <div className="flex gap-2 min-h-[44px] sm:min-h-[32px] items-center">
              {(['S', 'M', 'L'] as const).map((sz) => (
                <label key={sz} className="flex items-center gap-1 text-xs cursor-pointer">
                  <input type="radio" name="size" checked={form.size === sz} onChange={() => setForm((p) => ({ ...p, size: sz }))} />
                  <span>{sz === 'S' ? t('소') : sz === 'M' ? t('중') : t('대')}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="col-span-12 sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('무게 (kg, 선택)')}</label>
            <input type="number" step="0.1" min="0" max="30" value={form.weight_kg} onChange={(e) => setForm((p) => ({ ...p, weight_kg: e.target.value }))} placeholder="예: 5" className="w-full min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-12 sm:col-span-8">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('품목명')}</label>
            <input type="text" maxLength={50} value={form.item_name} onChange={(e) => setForm((p) => ({ ...p, item_name: e.target.value }))} className="w-full min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
          </div>
          <div className="col-span-12 sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('운임')}</label>
            <select value={form.fare_type} onChange={(e) => setForm((p) => ({ ...p, fare_type: e.target.value as any }))} className="w-full min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
              <option value="CREDIT">{fareLabel('CREDIT', t)}</option>
              <option value="COLLECT">{fareLabel('COLLECT', t)}</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">{t('배송 메모 (선택)')}</label>
          <input type="text" maxLength={100} value={form.memo} onChange={(e) => setForm((p) => ({ ...p, memo: e.target.value }))} placeholder={t('기사님께 전달할 메시지')} className="w-full min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border border-neutral-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs" />
        </div>

        <button type="submit" disabled={isSubmitDisabled} className="w-full min-h-[44px] rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-700 disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-sm transition-all text-xs">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          {busy ? t('발행 중…') : t('발행 ({n}장)').replace('{n}', form.boxes || '1')}
        </button>

        {unresolved.length > 0 && (
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-amber-800 dark:text-amber-300 text-xs">
            {unresolved[0] === 'CHECKING' && t('발행 결과 확인 중 — 정리된 뒤 다시 발행하세요')}
            {unresolved[0] === 'CANCEL_CHECKING' && t('취소 확인 중 — 정리된 뒤 다시 발행하세요')}
            {unresolved[0] === 'ORPHAN' && t('업체 송장 정리가 필요합니다 — 대표·관리자가 [확인 종결]을 해야 합니다')}
          </div>
        )}

        {lockReason === 'NETWORK' && (
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 text-amber-800 text-xs flex justify-between items-center">
            <span>{t('연결이 끊겼습니다. 결과를 확인 중…')}</span>
            <button type="button" onClick={retryNetwork} className="px-2 py-1 rounded bg-amber-200 text-amber-900 font-bold">{t('다시 확인')}</button>
          </div>
        )}

        {lastErrorCode && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 text-rose-700 text-xs">
            <p>{issueErrorText(lastErrorCode, t)}</p>
            {lastErrorCode === 'INSUFFICIENT_COINS' && <p className="mt-0.5 font-bold">{t('코인을 충전한 뒤 다시 발행하세요')}</p>}
          </div>
        )}

        {lastResults && lastResults.length > 0 && (
          <div className="p-2.5 rounded-xl border border-neutral-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs space-y-1">
            <div className="font-bold text-slate-800 dark:text-slate-200 mb-1">{t('발행 결과')}</div>
            {lastResults.map((r) => (
              <div key={r.issue_id} className="flex items-center gap-1.5">
                {r.state === 'ISSUED' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <XCircle className="w-3.5 h-3.5 text-rose-500" />}
                <span className="font-semibold">{r.n}번 박스:</span>
                <span>{r.state === 'ISSUED' ? r.tracking_number : issueErrorText(r.error_code, t)}</span>
              </div>
            ))}
            {lastResults.some((r) => r.state !== 'ISSUED') && <p className="text-[10px] text-amber-600 mt-1">{t('주소를 고친 뒤 다시 발행하세요')}</p>}
          </div>
        )}
      </form>

      <IssueHistory status={status} issues={issues} waybills={waybills} flags={flags} contracts={contracts} shipmentNo={shipment.shipment_no || shipment.id} onReload={reloadIssues} onResolve={resolve} onCancelClick={setCancelId} onMarkFailedClick={setMarkFailedId} onAckOrphanClick={setAckOrphanId} onRefreshTracking={refreshTracking} />

      <CancelDialog isOpen={Boolean(cancelId)} issueId={cancelId} onClose={() => setCancelId(null)} onConfirm={cancel} />
      <ReasonDialog isOpen={Boolean(markFailedId)} title={t('실패로 처리')} desc={t('업체 사이트에서 이 발행 건이 없음을 확인했나요?')} confirmText={t('실패로 처리')} issueId={markFailedId} onClose={() => setMarkFailedId(null)} onConfirm={markFailed} />
      <ReasonDialog isOpen={Boolean(ackOrphanId)} title={t('확인 종결')} desc={t('업체에는 발행되어 있는 송장입니다. 업체 사이트에서 취소했거나 사용하지 않기로 확인한 뒤 종결하세요.')} confirmText={t('확인 종결')} issueId={ackOrphanId} onClose={() => setAckOrphanId(null)} onConfirm={ackOrphan} />
    </div>
  );
}
