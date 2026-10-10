'use client';

import React, { useState, useEffect } from 'react';
import { X, Building2, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import ModalPortal from '@/components/common/ModalPortal';
import { useClientsData } from '@/hooks/clients/useClientsData';
import { validateConnection, buildCreateBody, ediMessageFor } from './ediPartner.logic';

interface EdiPartnerCreateDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (body: Record<string, any>, idemKey: string) => Promise<{ ok: boolean; error?: string; partner_id?: string }>;
  onCreated: (partnerId: string) => void;
}

export default function EdiPartnerCreateDialog({
  isOpen, onClose, onCreate, onCreated,
}: EdiPartnerCreateDialogProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { serverClients } = useClientsData({
    company_code: appUser?.company_code,
    rank: appUser?.rank,
    role: appUser?.role,
    branch: appUser?.branch,
  });

  const [idemKey, setIdemKey] = useState('');
  const [clientId, setClientId] = useState('');
  const [transport, setTransport] = useState<'SFTP' | 'PORTAL' | 'VAN'>('SFTP');
  const [senderId, setSenderId] = useState('');
  const [receiverId, setReceiverId] = useState('');
  const [format, setFormat] = useState<'X12_004010' | 'CUSTOM'>('X12_004010');
  const [requireLot, setRequireLot] = useState(false);
  const [sftp, setSftp] = useState({
    host: '', port: 22, user: '', path_in: '', path_out: '', host_key_sha256: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIdemKey(crypto.randomUUID());
      setClientId('');
      setTransport('SFTP');
      setSenderId('');
      setReceiverId('');
      setFormat('X12_004010');
      setRequireLot(false);
      setSftp({ host: '', port: 22, user: '', path_in: '', path_out: '', host_key_sha256: '' });
      setErrors({});
      setGeneralError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      setErrors({ client_id: 'INVALID_INPUT' });
      return;
    }
    const form = { client_id: clientId, transport, sender_id: senderId, receiver_id: receiverId, format, require_lot: requireLot, sftp };
    const validationErrors = validateConnection(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setIsSubmitting(true);
    setGeneralError(null);
    try {
      const body = buildCreateBody(form);
      const res = await onCreate(body, idemKey);
      if (res.ok && res.partner_id) {
        onCreated(res.partner_id);
        onClose();
      } else {
        setGeneralError(res.error || 'INVALID_INPUT');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
        <div className="w-full max-w-lg bg-white dark:bg-zinc-900 rounded-2xl shadow-xl border border-zinc-200 dark:border-zinc-800 max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between p-4 border-b border-zinc-200 dark:border-zinc-800">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-600" />
              {t('거래처 추가')}
            </h3>
            <button type="button" onClick={onClose} className="p-1 min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-zinc-600">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1">
            {generalError && (
              <div className="p-3 text-xs rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 border border-red-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{ediMessageFor(generalError)}</span>
              </div>
            )}
            <div>
              <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('거래처 선택')}</label>
              <select
                value={clientId} onChange={(e) => setClientId(e.target.value)}
                className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800"
              >
                <option value="">{t('거래처 선택')}</option>
                {serverClients.map((c) => (
                  <option key={c.id} value={c.id}>{c.client_name || c.id}</option>
                ))}
              </select>
              {errors.client_id && <p className="text-xs text-red-500 mt-1">{t('거래처를 찾을 수 없습니다')}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('전송 방식')}</label>
                <select value={transport} onChange={(e) => setTransport(e.target.value as any)} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800">
                  <option value="SFTP">SFTP</option>
                  <option value="PORTAL">{t('포털 양식')}</option>
                  <option value="VAN">VAN</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('형식')}</label>
                <select value={format} onChange={(e) => setFormat(e.target.value as any)} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800">
                  <option value="X12_004010">{t('표준 X12 004010')}</option>
                  <option value="CUSTOM">{t('사용자 정의')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('우리 ID')}</label>
                <input type="text" value={senderId} onChange={(e) => setSenderId(e.target.value)} placeholder={t('15자 이내')} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                {errors.sender_id && <p className="text-xs text-red-500 mt-1">{t('입력값이 올바르지 않습니다')}</p>}
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{t('거래처 ID')}</label>
                <input type="text" value={receiverId} onChange={(e) => setReceiverId(e.target.value)} placeholder={t('15자 이내')} className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                {errors.receiver_id && <p className="text-xs text-red-500 mt-1">{t('입력값이 올바르지 않습니다')}</p>}
              </div>
            </div>

            <div className="flex items-center gap-2 min-h-[44px]">
              <input type="checkbox" id="create_lot" checked={requireLot} onChange={(e) => setRequireLot(e.target.checked)} className="w-4 h-4 text-indigo-600 rounded" />
              <label htmlFor="create_lot" className="text-sm font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">{t('LOT 필수')}</label>
            </div>

            {transport === 'SFTP' && (
              <div className="p-3 bg-zinc-50 dark:bg-zinc-800/60 rounded-xl border border-zinc-200 dark:border-zinc-700 space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input type="text" placeholder={t('호스트')} value={sftp.host} onChange={(e) => setSftp({ ...sftp, host: e.target.value })} className="px-2 py-1.5 min-h-[44px] text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                  <input type="number" placeholder={t('포트')} value={sftp.port} onChange={(e) => setSftp({ ...sftp, port: Number(e.target.value) })} className="px-2 py-1.5 min-h-[44px] text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                  <input type="text" placeholder={t('계정')} value={sftp.user} onChange={(e) => setSftp({ ...sftp, user: e.target.value })} className="px-2 py-1.5 min-h-[44px] text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" placeholder={t('받는 폴더')} value={sftp.path_in} onChange={(e) => setSftp({ ...sftp, path_in: e.target.value })} className="px-2 py-1.5 min-h-[44px] text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                  <input type="text" placeholder={t('보내는 폴더')} value={sftp.path_out} onChange={(e) => setSftp({ ...sftp, path_out: e.target.value })} className="px-2 py-1.5 min-h-[44px] text-xs rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
                </div>
                <input type="text" placeholder="SHA256:..." value={sftp.host_key_sha256} onChange={(e) => setSftp({ ...sftp, host_key_sha256: e.target.value })} className="w-full px-2 py-1.5 min-h-[44px] text-xs font-mono rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800" />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <button type="button" onClick={onClose} className="px-4 py-2 min-h-[44px] text-sm rounded-lg border border-zinc-300 text-zinc-700 dark:text-zinc-300">{t('취소')}</button>
              <button type="submit" disabled={isSubmitting} className="px-5 py-2 min-h-[44px] text-sm font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50">
                {isSubmitting ? '...' : t('저장')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
