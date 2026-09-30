'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Plus, Trash2, Eye, EyeOff, AlertCircle, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { formatKstDateTime } from '@/lib/kst';
import { SUPPORTED_CARD_ORGANIZATIONS, CARD_ORGANIZATION_NAMES, SupportedCardOrganization } from '@/lib/codef/codefOrganizations';
import { useCodefCardConnection } from '@/hooks/finance/useCodefCardConnection';
import { CodefConsentSection, CodefConsentValues } from './CodefConsentSection';
import { CODEF_CONSENT_VERSION } from '@/lib/codef/codefConsent';
import ModalPortal from '@/components/common/ModalPortal';

export function CodefCardPanel() {
  const { t } = useLanguage();
  const { state, isLoading, isSyncing, isConnecting, isDisconnecting, connectCard, disconnectCard, syncCards } = useCodefCardConnection();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [org, setOrg] = useState<SupportedCardOrganization>('0301');
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loginTypeLevel, setLoginTypeLevel] = useState('1');
  const [clientTypeLevel, setClientTypeLevel] = useState('1');
  const [consents, setConsents] = useState<CodefConsentValues>({ collection: false, third_party: false });
  const [modalErr, setModalErr] = useState('');

  const closeModal = useCallback(() => {
    if (isConnecting) return;
    setIsModalOpen(false);
    setPw('');
    setId('');
    setConsents({ collection: false, third_party: false });
    setModalErr('');
  }, [isConnecting]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && isModalOpen && !isConnecting) closeModal(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isModalOpen, isConnecting, closeModal]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consents.collection || !consents.third_party || !id || !pw) return;
    setModalErr('');
    const rawPw = pw;
    setPw('');
    const res = await connectCard({
      organization: org,
      id,
      password: rawPw,
      loginTypeLevel: (org === '0306' || org === '0311') ? loginTypeLevel : undefined,
      clientTypeLevel: org === '0306' ? clientTypeLevel : undefined,
      consents: {
        collection: consents.collection,
        third_party: consents.third_party,
        version: CODEF_CONSENT_VERSION,
      },
    });
    if (res.success) {
      closeModal();
      toast.success(t('카드사 계정이 연결되었습니다.'));
    } else {
      setModalErr(res.message || res.error || t('카드사 연결에 실패했습니다.'));
    }
  };

  const handleSync = async () => {
    const res = await syncCards();
    if (res.success && res.data) {
      if (res.data.status === 'OK') toast.success(`${t('동기화 완료')} (${t('신규')} ${res.data.written}${t('건')}, ${t('갱신')} ${res.data.updated}${t('건')})`);
      else if (res.data.status === 'PARTIAL') toast.warning(`${t('일부 카드사 동기화 완료')} (${t('신규')} ${res.data.written}${t('건')})`);
      else toast.error(t('동기화 실패: 카드사 연결 상태를 확인해 주세요.'));
    } else {
      toast.error(res.message || t('동기화 중 오류가 발생했습니다.'));
    }
  };

  const handleDisconnect = async (targetOrg: string) => {
    const name = CARD_ORGANIZATION_NAMES[targetOrg as SupportedCardOrganization] || targetOrg;
    if (!window.confirm(t('연결을 해제해도 이미 가져온 거래 내역은 지워지지 않습니다. 해제할까요?'))) return;
    const res = await disconnectCard(targetOrg);
    if (res.success) toast.success(`${name} ${t('카드 연결이 해제되었습니다.')}`);
    else toast.error(res.message || t('연결 해제에 실패했습니다.'));
  };

  if (isLoading) return <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-xs text-neutral-400 animate-pulse">{t('카드사 연동 상태 확인 중...')}</div>;
  if (!state || !state.enabled || state.killSwitchOn) {
    return (
      <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl flex items-center justify-between text-xs text-neutral-500">
        <div className="flex items-center gap-2"><AlertCircle className="w-4 h-4 text-amber-500 shrink-0" /><span>{state?.killSwitchOn ? t('일시 점검 중') : t('자동 수집을 사용할 수 없습니다. 엑셀 업로드로 등록해 주세요.')}</span></div>
      </div>
    );
  }

  const connectedList = state.accounts || [];
  const orgNames = connectedList.map((a) => CARD_ORGANIZATION_NAMES[a.organization as SupportedCardOrganization] || a.organization).join(' · ');

  return (
    <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3 text-xs">
      {!state.connected ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><div className="font-bold text-neutral-800 dark:text-neutral-200">{t('카드사 계정을 연결하면 승인내역을 자동으로 가져옵니다.')}</div><div className="text-neutral-400 text-[11px] mt-0.5">{t('또는 엑셀 업로드 · 1건 직접 등록')}</div></div>
          <button onClick={() => setIsModalOpen(true)} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{t('카드사 연결하기')}</button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold"><span>{t('카드사 자동 수집')}</span><span className="flex items-center gap-1 text-emerald-500 text-[11px]"><span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />{t('연결됨')}</span><button type="button" onClick={() => setShowManage(!showManage)} className="text-neutral-700 dark:text-neutral-300 underline font-medium hover:text-blue-500">{orgNames}</button></div>
            <button onClick={() => setIsModalOpen(true)} className="px-2.5 py-1 text-xs bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-lg transition font-medium">{t('카드사 추가')}</button>
          </div>
          {showManage && (
            <div className="p-2.5 bg-neutral-50 dark:bg-neutral-950 rounded-xl space-y-2 border border-neutral-100 dark:border-neutral-800">
              {connectedList.map((acc) => (
                <div key={acc.organization} className="flex items-center justify-between text-xs">
                  <span>{CARD_ORGANIZATION_NAMES[acc.organization as SupportedCardOrganization] || acc.organization} ({acc.connected_at ? formatKstDateTime(acc.connected_at) : t('연결됨')})</span>
                  <button onClick={() => handleDisconnect(acc.organization)} disabled={isDisconnecting} className="text-rose-500 hover:text-rose-600 flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" />{t('연결 해제')}</button>
                </div>
              ))}
            </div>
          )}
          <div className="text-neutral-400 text-[11px]">
            {state.lastSync ? (
              <span>{t('마지막 동기화')} {formatKstDateTime(state.lastSync.finished_at)} (KST) · {t('새')} {state.lastSync.written}{t('건')} · {t('건너뜀')} {state.lastSync.skipped}{t('건')}</span>
            ) : <span>{t('아직 동기화 이력이 없습니다.')}</span>}
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-neutral-500">{t('오늘 남은 동기화')} {state.dailyRemaining}{t('회')}</span>
            <button onClick={handleSync} disabled={isSyncing} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-lg transition flex items-center gap-1.5">
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? t('동기화 중… (최대 몇 분)') : t('지금 동기화')}
            </button>
          </div>
        </>
      )}

      {isModalOpen && (
        <ModalPortal><div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 max-w-sm w-full space-y-3.5 text-xs shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-2.5">
              <h3 className="font-bold text-sm">{t('카드사 연결')}</h3>
              <button onClick={closeModal} disabled={isConnecting} className="text-neutral-400 hover:text-neutral-600"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleConnect} className="space-y-3">
              <div>
                <label className="block text-neutral-500 mb-1">{t('카드사')}</label>
                <select value={org} onChange={(e) => setOrg(e.target.value as SupportedCardOrganization)} disabled={isConnecting} className="w-full p-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg">
                  {SUPPORTED_CARD_ORGANIZATIONS.map((code) => {
                    const isConn = connectedList.some((c) => c.organization === code);
                    return <option key={code} value={code}>{CARD_ORGANIZATION_NAMES[code]}{isConn ? ` (${t('연결됨')})` : ''}</option>;
                  })}
                </select>
              </div>
              <div className="flex items-center gap-4 text-neutral-500">
                <label className="flex items-center gap-1"><input type="radio" checked readOnly />{t('아이디')}</label>
                <label className="flex items-center gap-1 text-neutral-300 dark:text-neutral-600 cursor-not-allowed"><input type="radio" disabled />{t('인증서 (준비 중)')}</label>
              </div>
              <div>
                <label className="block text-neutral-500 mb-1">{t('아이디')}</label>
                <input type="text" value={id} onChange={(e) => setId(e.target.value)} disabled={isConnecting} placeholder={t('카드사 웹사이트 아이디')} required className="w-full p-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg" />
              </div>
              <div>
                <label className="block text-neutral-500 mb-1">{t('비밀번호')}</label>
                <div className="relative">
                  <input type={showPw ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} disabled={isConnecting} autoComplete="off" placeholder={t('비밀번호')} required className="w-full p-2 pr-8 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg" />
                  <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-2.5 top-2.5 text-neutral-400">{showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}</button>
                </div>
              </div>
              {(org === '0306' || org === '0311') && (
                <div>
                  <label className="block text-neutral-500 mb-1">{t('로그인 구분')}</label>
                  <select value={loginTypeLevel} onChange={(e) => setLoginTypeLevel(e.target.value)} className="w-full p-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg"><option value="1">{t('총괄관리자')}</option><option value="2">{t('이용자')}</option></select>
                </div>
              )}
              {org === '0306' && (
                <div>
                  <label className="block text-neutral-500 mb-1">{t('회원 구분')}</label>
                  <select value={clientTypeLevel} onChange={(e) => setClientTypeLevel(e.target.value)} className="w-full p-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-lg"><option value="1">{t('신용카드회원')}</option><option value="2">{t('가맹점')}</option></select>
                </div>
              )}
              <CodefConsentSection value={consents} onChange={setConsents} disabled={isConnecting} />
              <div className="text-[10px] text-neutral-400 space-y-0.5 bg-neutral-50 dark:bg-neutral-950 p-2 rounded-lg">
                <p>ⓘ {t('비밀번호는 저장하지 않습니다. 카드사 연결 직후 폐기되며 연결 키만 암호화해 보관합니다.')}</p>
                <p>ⓘ {t('비밀번호를 여러 번 틀리면 카드사 계정이 잠길 수 있습니다.')}</p>
              </div>
              {modalErr && <div aria-live="polite" className="text-rose-500 text-[11px] font-medium">{modalErr}</div>}
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={closeModal} disabled={isConnecting} className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-lg font-medium">{t('취소')}</button>
                <button type="submit" disabled={isConnecting || !consents.collection || !consents.third_party || !id || !pw} className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold">{isConnecting ? t('연결 중…') : t('연결하기')}</button>
              </div>
            </form>
          </div>
        </div></ModalPortal>
      )}
    </div>
  );
}
