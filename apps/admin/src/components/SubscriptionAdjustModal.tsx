import React, { useState, useEffect } from 'react';
import { X, Calendar, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { logAdminAction } from '@/lib/auditLogger';
import { formatKstDate } from '@/lib/kst';
import ModuleSeatsEditor from '@/components/subscription/ModuleSeatsEditor';

export interface ModuleConfig {
  status?: string;
  [key: string]: unknown;
}

export interface SubscriptionTargetData {
  id?: string;
  uid?: string;
  company_code?: string;
  company_name?: string;
  user_name?: string;
  email?: string;
  subscriptionStatus?: string | null;
  maxUsers?: number;
  maxStaff?: number;
  staffLimit?: number;
  serviceCredits?: number;
  activeModules?: Record<string, ModuleConfig | boolean>;
  subscription_end_date?: { seconds?: number; toDate?: () => Date } | Date | string | null;
}

interface SubscriptionAdjustModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetData: SubscriptionTargetData | null;
  targetType: 'company' | 'user';
  onSuccess?: () => void;
}

export function resolveInitialSubscriptionStatus(currentStatus?: string | null): string {
  return currentStatus === 'ACTIVE' ? 'ACTIVE' : 
    currentStatus === 'TRIAL' ? 'TRIAL' : 
    (currentStatus === 'CANCELED' || currentStatus === 'CANCELLED') ? 'CANCELED' : 'EXPIRED';
}

export default function SubscriptionAdjustModal({ isOpen, onClose, targetData, targetType, onSuccess }: SubscriptionAdjustModalProps) {
  const { appUser, currentUser } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState('EXPIRED');
  const [endDate, setEndDate] = useState<string>('');
  const [maxUsers, setMaxUsers] = useState<number>(5);
  const [serviceCredits, setServiceCredits] = useState<number>(0);
  const [activeModules, setActiveModules] = useState<Record<string, boolean>>({});
  const [moduleSeats, setModuleSeats] = useState<Record<string, { extra: number }>>({});

  const MODULES = [
    { id: 'core', name: '기본 (창고·재고·거래처·캘린더·사내톡)' },
    { id: 'scm', name: '스마트 SCM & 물류' },
    { id: 'finance', name: '스마트 회계 & 세무' },
    { id: 'sales', name: '영업 & 구매 사이클' },
    { id: 'production', name: '생산 & 다단계 BOM' },
    { id: 'hr', name: '인사 & 급여 관리' },
    { id: 'approval', name: '전자결재 & 통제' },
    { id: 'qms', name: '품질 관리 (QMS)' },
  ];

  useEffect(() => {
    if (isOpen && targetData) {
      setSubscriptionStatus(resolveInitialSubscriptionStatus(targetData.subscriptionStatus));

      const limit = targetData.maxUsers || targetData.maxStaff || targetData.staffLimit || 5;
      setMaxUsers(limit);
      setServiceCredits(targetData.serviceCredits || 0);
      setModuleSeats({});
      if (targetData.activeModules) {
        const currentSelection: Record<string, boolean> = {};
        Object.entries(targetData.activeModules).forEach(([key, val]) => {
          if (typeof val === 'object' && val !== null && (val.status === 'ACTIVE' || val.status === 'TRIAL')) {
            currentSelection[key] = true;
          } else if (val === true) {
            currentSelection[key] = true;
          }
        });
        setActiveModules(currentSelection);
      } else {
        setActiveModules({ core: true, scm: true });
      }
      if (targetData.subscription_end_date) {
        setEndDate(formatKstDate(targetData.subscription_end_date));
      } else {
        setEndDate('');
      }
    }
  }, [isOpen, targetData]);

  if (!isOpen || !targetData) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm('구독 정보, 인원 한도 및 크레딧을 정말로 변경하시겠습니까?')) return;
    
    setIsLoading(true);
    
    try {
      const token = await currentUser?.getIdToken();
      const response = await fetch('/api/admin/update-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          targetType,
          targetId: targetData.id,
          activeModules,
          billingCycle: 'MONTHLY', // 100% 월간 단일 결제
          maxUsers: Number(maxUsers),
          serviceCredits: Number(serviceCredits),
          subscriptionStatus,
          subscription_end_date: endDate || null,
          moduleSeats: Object.keys(moduleSeats).length ? moduleSeats : undefined,
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to update subscription');
      }
      
      const targetName = targetType === 'company' ? targetData.company_name : targetData.user_name || targetData.email;
      await logAdminAction(
        'UPDATE_SUBSCRIPTION', 
        targetData.id, 
        `${targetName}의 구독/인원한도 변경 (월간, 인원한도: ${maxUsers}명)`
      );

      toast.success('구독 정보 및 인원 한도가 성공적으로 변경되었습니다.');
      if (onSuccess) onSuccess();
      onClose();
    } catch (error: any) {
      console.error(error);
      toast.error(`오류 발생: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-md shadow-2xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-neutral-800">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">구독 & 인원한도 정보 조정</h2>
          <button onClick={onClose} className="p-2 text-gray-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <span className="block text-xs font-bold text-gray-500 mb-1">대상</span>
            <div className="px-3 py-2 bg-gray-50 dark:bg-neutral-800 rounded-lg text-xs font-bold text-gray-900 dark:text-gray-100">
              {targetType === 'company' ? targetData.company_name : targetData.user_name || targetData.email} ({targetData.id})
            </div>
          </div>

          <div>
            <label htmlFor="adjust-max-users" className="block text-xs font-bold text-gray-500 mb-1.5 flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-indigo-500" /> 최대 허용 인원 수 (maxUsers) *
            </label>
            <input 
              id="adjust-max-users"
              type="number"
              min="1"
              max="9999"
              value={maxUsers}
              onChange={(e) => setMaxUsers(Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 text-sm font-bold text-indigo-600 dark:text-indigo-400 focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-[10px] text-gray-400 mt-1 pl-1">* 인원 한도 초과 시 고객용 앱에서 추가 계정 생성이 제한됩니다.</p>
          </div>

          <div>
            <label htmlFor="adjust-service-credits" className="block text-xs font-bold text-gray-500 mb-1.5 flex items-center gap-1">
              <span>💳</span> 보유 SLA 서비스 크레딧 (원)
            </label>
            <input 
              id="adjust-service-credits"
              type="number"
              min="0"
              step="1000"
              value={serviceCredits}
              onChange={(e) => setServiceCredits(Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-neutral-900 text-sm font-bold text-emerald-600 dark:text-emerald-400 focus:ring-2 focus:ring-emerald-500"
            />
            <p className="text-[10px] text-gray-400 mt-1 pl-1">* 장애 보상 또는 수동 지급 크레딧 (다음 구독 결제 시 자동으로 상계 처리됨)</p>
          </div>

          <div>
            <span className="block text-xs font-bold text-gray-500 mb-1.5">활성 프리미엄 모듈 (Modules)</span>
            <div className="space-y-1.5 bg-gray-50 dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 p-3 rounded-xl max-h-40 overflow-y-auto">
              {MODULES.map(mod => (
                <label key={mod.id} htmlFor={`module-toggle-${mod.id}`} className="flex items-center gap-2.5 cursor-pointer p-1 hover:bg-white dark:hover:bg-neutral-800 rounded-lg transition">
                  <input 
                    id={`module-toggle-${mod.id}`}
                    type="checkbox" 
                    checked={activeModules[mod.id] || false}
                    onChange={(e) => setActiveModules(prev => ({ ...prev, [mod.id]: e.target.checked }))}
                    className="w-4 h-4 text-indigo-600 focus:ring-indigo-500 rounded border-gray-300 dark:border-neutral-600"
                  />
                  <span className="text-xs font-medium text-gray-800 dark:text-gray-200">
                    {mod.name}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <ModuleSeatsEditor
            companyCode={targetData.company_code || (targetType === 'company' ? targetData.id : undefined)}
            selected={activeModules}
            onChange={setModuleSeats}
          />
          <div>
            <label htmlFor="adjust-subscription-status" className="block text-xs font-bold text-gray-500 mb-1">상태 (Status)</label>
            <select 
              id="adjust-subscription-status"
              value={subscriptionStatus} 
              onChange={(e) => setSubscriptionStatus(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-neutral-900 text-xs font-bold text-gray-900 dark:text-white"
            >
              <option value="ACTIVE">활성 (ACTIVE)</option>
              <option value="TRIAL">무료체험 (TRIAL)</option>
              <option value="EXPIRED">만료됨 (EXPIRED)</option>
              <option value="CANCELED">해지예약 (CANCELED)</option>
            </select>
          </div>

          <div>
            <label htmlFor="adjust-end-date" className="block text-xs font-bold text-gray-500 mb-1">만료일 (End Date)</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input 
                id="adjust-end-date"
                type="date" 
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-white dark:bg-neutral-900 text-xs font-medium text-gray-900 dark:text-white"
              />
            </div>
          </div>
          
          <div className="flex gap-3 pt-3 border-t border-gray-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="flex-1 px-4 py-2 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:text-gray-300 rounded-lg transition-colors"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isLoading}
              className="flex-1 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-50"
            >
              {isLoading ? '저장 중...' : '저장하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
