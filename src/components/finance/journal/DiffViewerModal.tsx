import React, { useMemo, useState, useEffect } from 'react';
import { X, CheckCircle, AlertTriangle, User, Clock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';

interface DiffViewerModalProps {
  serverData: any;
  clientData: any;
  onClose: () => void;
  onMerge: (mergedData: any) => void;
}

export default function DiffViewerModal({ serverData, clientData, onClose, onMerge }: DiffViewerModalProps) {
  const { t } = useLanguage();
  const [selectedChanges, setSelectedChanges] = useState<Record<string, 'server' | 'client'>>({});
  const [delta, setDelta] = useState<any>({});
  const [isDiffLoading, setIsDiffLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    import('jsondiffpatch').then(mod => {
      if (isMounted) {
        setDelta(mod.diff(serverData, clientData) || {});
        setIsDiffLoading(false);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [serverData, clientData]);

  const changedKeys = useMemo(() => {
    return Object.keys(delta).filter(key => key !== 'updated_at' && key !== 'version' && key !== 'last_modified_by');
  }, [delta]);

  const handleApply = () => {
    const merged = { ...serverData };
    changedKeys.forEach(key => {
      // If user selected 'client' or hasn't selected (default to client if we want, but let's default to server to be safe, actually let's default to client for their own edits)
      const choice = selectedChanges[key] || 'client';
      if (choice === 'client') {
        merged[key] = clientData[key];
      }
    });
    onMerge(merged);
  };

  const formatValue = (val: any) => {
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-gray-200 dark:border-neutral-800 flex justify-between items-center bg-gray-50 dark:bg-neutral-800/50">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-6 h-6 text-orange-500" />
            {t('데이터 충돌 감지 (Optimistic Lock)')}
          </h2>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-full hover:bg-gray-200 dark:hover:bg-neutral-700 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          <div className="p-4 bg-orange-50 dark:bg-orange-900/20 text-orange-800 dark:text-orange-300 rounded-xl text-sm flex flex-col gap-2">
            <p><strong>{t('저장 실패:')}</strong> {t('다른 사용자가 방금 이 전표를 수정했습니다. 변경 사항을 대조하고 병합할 데이터를 선택해 주세요.')}</p>
            {serverData.last_modified_by && (
              <div className="flex items-center gap-4 text-xs font-medium opacity-80 mt-2">
                <span className="flex items-center gap-1"><User className="w-4 h-4" /> {t('최종 수정자')}: {serverData.last_modified_by}</span>
                <span className="flex items-center gap-1"><Clock className="w-4 h-4" /> {t('수정 일시')}: {new Date(serverData.updated_at).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })}</span>
              </div>
            )}
          </div>

          <div className="border border-gray-200 dark:border-neutral-700 rounded-xl overflow-hidden">
            <div className="overflow-x-auto"><table className="w-full text-sm text-left">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-gray-300">
                <tr>
                  <th className="px-4 py-3">{t('항목')}</th>
                  <th className="px-4 py-3 text-red-600 dark:text-red-400">{t('서버 데이터 (현재)')}</th>
                  <th className="px-4 py-3 text-green-600 dark:text-green-400">{t('내 수정 데이터')}</th>
                  <th className="px-4 py-3 text-center">{t('선택')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                {changedKeys.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-gray-500">{t('의미 있는 변경 사항이 없습니다.')}</td>
                  </tr>
                ) : changedKeys.map(key => {
                  const sVal = serverData[key];
                  const cVal = clientData[key];
                  const choice = selectedChanges[key] || 'client';

                  return (
                    <tr key={key} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                      <td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-200">{key}</td>
                      <td className={`px-4 py-3 ${choice === 'server' ? 'bg-red-50 dark:bg-red-900/20 font-bold' : 'text-gray-500 line-through'}`}>
                        {formatValue(sVal)}
                      </td>
                      <td className={`px-4 py-3 ${choice === 'client' ? 'bg-green-50 dark:bg-green-900/20 font-bold' : 'text-gray-500 line-through'}`}>
                        {formatValue(cVal)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <select 
                          className="bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 text-gray-900 dark:text-white text-xs rounded-lg focus:ring-blue-500 focus:border-blue-500 block w-full p-2"
                          value={choice}
                          onChange={(e) => setSelectedChanges(prev => ({ ...prev, [key]: e.target.value as 'server'|'client' }))}
                        >
                          <option value="client">{t('내 데이터 유지')}</option>
                          <option value="server">{t('서버 데이터 덮어쓰기')}</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-gray-200 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-800/50 flex justify-end gap-3">
          <button onClick={onClose} className="px-5 py-2.5 text-sm font-bold text-gray-700 dark:text-gray-300 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-xl hover:bg-gray-50 dark:hover:bg-neutral-700 transition">
            {t('취소')}
          </button>
          <button onClick={handleApply} className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition">
            <CheckCircle className="w-4 h-4" />
            {t('병합 후 다시 저장')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
