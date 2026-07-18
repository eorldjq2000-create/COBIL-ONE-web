'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { SubscriptionGuard } from '@/components/SubscriptionGuard';
import Sidebar from '@/components/Sidebar';
import Header from '@/components/Header';
import { ExternalLink, UploadCloud, FileSpreadsheet, CheckCircle2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';

export default function VATManagementPage() {
  const { appUser } = useAuth();
  const [isApiConnected, setIsApiConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    // 실무에서는 /api/finance/settings 등에서 테넌트별 API 연동 상태를 가져옴
    // 여기서는 테스트를 위해 기본적으로 false (수동 폴백 모드) 상태로 시뮬레이션
    setTimeout(() => {
      setIsApiConnected(false);
      setIsLoading(false);
    }, 500);
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    
    // 실무에서는 엑셀 파서 로직(readXlsx 등)을 통해 JSON 변환 후 API 전송
    // 여기서는 UI 및 creation_channel 메타데이터 로깅 시뮬레이션
    try {
      // 엑셀 파싱 딜레이 시뮬레이션
      await new Promise(r => setTimeout(r, 1500));
      
      const payload = {
        fileName: file.name,
        creation_channel: "MANUAL", // [필수] 사후 세무 조사 시 수동 파싱 경로 증명용
        data: [] // 파싱된 전표 배열 (Chunking 대상)
      };

      console.log('Sending to VAT manual upload API:', payload);
      
      toast.success(`[수동 연동] ${file.name} 엑셀 전표 파싱 및 적재가 완료되었습니다. (채널: MANUAL)`);
    } catch (error) {
      toast.error('엑셀 전표 업로드 중 오류가 발생했습니다.');
    } finally {
      setIsUploading(false);
      // reset file input
      e.target.value = '';
    }
  };

  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewFinance !== false;

  if (!hasCustomPermission) {
    return (
      <div className="flex h-screen bg-gray-50">
        <Sidebar activeTab="finance" />
        <div className="flex-1 flex flex-col">
          <Header />
          <div className="p-8 flex items-center justify-center h-full">
            <div className="bg-white p-8 rounded-xl shadow-sm text-center">
              <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
              <h2 className="text-xl font-bold text-gray-800 mb-2">접근 권한이 없습니다</h2>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="flex h-screen bg-gray-50 dark:bg-neutral-900 transition-colors">
        <Sidebar activeTab="finance" />
        <div className="flex-1 flex flex-col overflow-hidden">
          <Header />
          <main className="flex-1 overflow-y-auto p-6 lg:p-8">
            <div className="max-w-4xl mx-auto space-y-6">
              
              <div className="flex justify-between items-center">
                <div>
                  <h1 className="text-2xl font-bold text-gray-900 dark:text-white">고정자산 및 부가세 관리</h1>
                  <p className="text-gray-500 mt-1">세금계산서 대사 및 홈택스 스크래핑 내역 관리</p>
                </div>
                
                {/* 하이브리드 폴백 뱃지 UI */}
                {!isLoading && (
                  isApiConnected ? (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full text-sm font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      바로빌 API 연동 중
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 rounded-full text-sm font-semibold shadow-sm" title="수동 조회 및 폴백 모드 활성화됨">
                      <AlertTriangle className="w-4 h-4" />
                      수동 조회 및 폴백 모드 활성화됨
                    </div>
                  )
                )}
              </div>

              {isLoading ? (
                <div className="h-40 flex items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
                </div>
              ) : (
                <div className="bg-white dark:bg-neutral-800 rounded-2xl p-8 shadow-sm border border-gray-100 dark:border-neutral-700/50">
                  {isApiConnected ? (
                    <div className="text-center py-12">
                      <CheckCircle2 className="w-16 h-16 text-green-500 mx-auto mb-4" />
                      <h2 className="text-xl font-bold text-gray-900 dark:text-white">바로빌 스크래핑 파이프라인 가동 중</h2>
                      <p className="text-gray-500 mt-2">매일 새벽 4~6시 사이 백그라운드 스케줄러를 통해 국세청 데이터가 자동 수합됩니다.</p>
                    </div>
                  ) : (
                    <div className="space-y-8">
                      <div className="text-center">
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">국세청 공동인증서 미등록 상태입니다</h2>
                        <p className="text-gray-500 text-sm max-w-lg mx-auto">
                          초기 온보딩 단계 또는 API 연동 오류로 인해 자동 스크래핑이 중단되었습니다. <br/>
                          아래 폴백(Fallback) 프로세스를 통해 세무 대사 업무를 지속할 수 있습니다.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Step 1: 국세청 바로가기 */}
                        <div className="p-6 rounded-xl border-2 border-dashed border-gray-200 dark:border-neutral-700 hover:border-indigo-500 dark:hover:border-indigo-400 transition flex flex-col items-center text-center">
                          <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-900/30 rounded-full flex items-center justify-center mb-4">
                            <ExternalLink className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                          </div>
                          <h3 className="font-bold text-gray-900 dark:text-white mb-2">Step 1. 국세청 홈택스 접속</h3>
                          <p className="text-xs text-gray-500 mb-4">홈택스에서 세금계산서 합계표 엑셀을 다운로드합니다.</p>
                          <a 
                            href="https://www.hometax.go.kr" 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="mt-auto inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-600 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-neutral-700 transition shadow-sm"
                          >
                            국세청 홈택스 바로가기
                          </a>
                        </div>

                        {/* Step 2: 엑셀 드롭존 */}
                        <div className="p-6 rounded-xl border-2 border-dashed border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-900/10 flex flex-col items-center text-center relative group">
                          <div className="w-12 h-12 bg-indigo-100 dark:bg-indigo-800/50 rounded-full flex items-center justify-center mb-4">
                            <UploadCloud className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
                          </div>
                          <h3 className="font-bold text-gray-900 dark:text-white mb-2">Step 2. 엑셀 수동 파서 (업로드)</h3>
                          <p className="text-xs text-gray-500 mb-4">다운로드한 엑셀 파일을 여기에 끌어다 놓으세요.</p>
                          
                          <input 
                            type="file" 
                            accept=".xlsx, .xls, .csv" 
                            onChange={handleFileUpload}
                            disabled={isUploading}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                          />
                          
                          <div className="mt-auto inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium shadow-sm group-hover:bg-indigo-700 transition">
                            {isUploading ? (
                              <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div> 파싱 중...</>
                            ) : (
                              <><FileSpreadsheet className="w-4 h-4" /> 엑셀 파일 선택</>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
                        <div className="text-xs text-blue-800 dark:text-blue-300">
                          <strong>감사 채널 추적 안내:</strong> 수동으로 업로드된 모든 전표 데이터는 사후 세무 감사 시 출처 증빙을 위해 <code>creation_channel: "MANUAL"</code> 속성이 영구적으로 메타데이터에 박혀 기록됩니다.
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </SubscriptionGuard>
  );
}
