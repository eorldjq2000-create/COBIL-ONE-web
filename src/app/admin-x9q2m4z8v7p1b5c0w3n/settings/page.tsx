'use client';

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { doc, getDoc, updateDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { Settings, AlertTriangle, Save } from 'lucide-react';
import { toast } from 'sonner';

export default function AdminSettings() {
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, "system_config", "maintenance"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setIsMaintenance(data.is_active || false);
        setMaintenanceMsg(data.message || '');
      } else {
        setIsMaintenance(false);
        setMaintenanceMsg('');
      }
      setIsLoading(false);
    }, (error) => {
      console.error('Failed to fetch config:', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const ref = doc(db, 'system_config', 'maintenance');
      const snap = await getDoc(ref);
      
      const payload = {
        is_active: isMaintenance,
        message: maintenanceMsg,
        updated_at: new Date()
      };

      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, payload);
      }
      
      toast.success('시스템 설정이 저장되었습니다.');
    } catch (error) {
      console.error('Save error', error);
      toast.error('설정 저장에 실패했습니다.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in max-w-4xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Settings className="w-6 h-6 text-indigo-600" />
          시스템 설정
        </h1>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-200 dark:border-neutral-700 overflow-hidden">
        <div className="p-6 border-b border-gray-100 dark:border-neutral-800">
          <div className="flex items-center gap-3 mb-1">
            <AlertTriangle className="w-5 h-5 text-orange-500" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">긴급 점검 모드 설정</h2>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 ml-8">
            점검 모드를 켜면 관리자 계정을 제외한 모든 일반/기업 고객의 접근이 차단되며, 
            설정하신 점검 안내 메시지가 화면에 노출됩니다.
          </p>
        </div>

        <div className="p-6 space-y-6">
          {isLoading ? (
            <div className="py-8 text-center text-gray-500 dark:text-gray-400">설정 정보를 불러오는 중입니다...</div>
          ) : (
            <>
              <div className="flex items-center justify-between bg-gray-50 dark:bg-neutral-800 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                <div>
                  <div className="font-bold text-gray-900 dark:text-white">점검 모드 활성화</div>
                  <div className="text-sm text-gray-500 dark:text-gray-400 mt-1">이 스위치를 켜는 즉시 서비스 접근이 차단됩니다.</div>
                </div>
                
                {/* Toggle Switch */}
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    type="checkbox" 
                    className="sr-only peer"
                    checked={isMaintenance}
                    onChange={(e) => setIsMaintenance(e.target.checked)}
                  />
                  <div className="w-14 h-7 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white dark:bg-neutral-900 after:border-gray-300 after:border after:rounded-full after:h-6 after:w-6 after:transition-all peer-checked:bg-orange-500"></div>
                </label>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-2">점검 안내 메시지 (커스텀)</label>
                <textarea
                  value={maintenanceMsg}
                  onChange={(e) => setMaintenanceMsg(e.target.value)}
                  placeholder="예: 현재 시스템 안정화 및 업데이트를 위해 긴급 점검을 진행하고 있습니다. (점검 예상 시간: 오후 3시까지)"
                  rows={4}
                  className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow resize-none bg-white dark:bg-neutral-900"
                />
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                  * 비워두시면 기본 메시지가 노출됩니다. (현재 시스템 안정화 및 업데이트를 위해...)
                </p>
              </div>
            </>
          )}
        </div>
        
        <div className="p-6 bg-gray-50 dark:bg-neutral-800 border-t border-gray-100 dark:border-neutral-800 flex justify-end">
          <button
            onClick={handleSave}
            disabled={isSaving || isLoading}
            className="flex items-center gap-2 px-6 py-2.5 font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 transition-colors shadow-sm disabled:opacity-50"
          >
            {isSaving ? (
              '저장 중...'
            ) : (
              <>
                <Save className="w-4 h-4" /> 설정 저장
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
