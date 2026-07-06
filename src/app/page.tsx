"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { Package, ShieldCheck, Zap, BarChart, ChevronDown, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

declare global {
  interface Window {
    IMP?: any;
  }
}

export default function LandingPage() {
  const { appUser } = useAuth();
  const [isSignupMenuOpen, setIsSignupMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsSignupMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handlePayment = (planName: string, amount: number) => {
    if (typeof window !== 'undefined' && window.IMP) {
      const { IMP } = window;
      // PortOne 테스트용 상점고객사 식별코드 (심사 통과 후 실 발급 ID로 변경 필요)
      IMP.init('imp00000000'); 
      
      IMP.request_pay({
        pg: 'html5_inicis.INIpayTest', // 테스트 환경 PG
        pay_method: 'card',
        merchant_uid: `mid_${new Date().getTime()}`,
        name: planName,
        amount: amount,
        buyer_email: 'test@portone.io',
        buyer_name: '결제심사역',
        buyer_tel: '010-0000-0000',
      }, (rsp: any) => {
        if (rsp.success) {
          toast.success('테스트 결제가 완료되었습니다. (실제 과금되지 않음)');
        } else {
          toast.info(`결제 취소 또는 실패: ${rsp.error_msg}`);
        }
      });
    } else {
      toast.error('결제 모듈을 불러오지 못했습니다.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-black text-gray-900 dark:text-gray-100">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-white/80 dark:bg-black/80 backdrop-blur-md border-b border-gray-200 dark:border-gray-800">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <Link href="/">
            <Image src="/logo.png" alt="COBIL-ONE" width={140} height={40} className="object-contain h-8 w-auto" />
          </Link>
          <div className="flex items-center gap-4">
            {appUser ? (
              <>
                <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400">
                  {appUser.user_name}님
                </span>
                <Link href="/dashboard" className="text-sm font-medium bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors">
                  대시보드
                </Link>
              </>
            ) : (
              <>
                <Link href="/login" className="text-sm font-medium hover:text-blue-600 transition-colors">
                  로그인
                </Link>
                <div className="relative" ref={menuRef}>
                  <button 
                    onClick={() => setIsSignupMenuOpen(!isSignupMenuOpen)} 
                    className="flex items-center gap-1 text-sm font-medium bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    회원가입
                    <ChevronDown className={`w-4 h-4 transition-transform ${isSignupMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  
                  {isSignupMenuOpen && (
                    <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl py-2 animate-in fade-in slide-in-from-top-2 duration-200 z-50">
                      <Link 
                        href="/register" 
                        className="block px-4 py-3 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 transition-colors"
                        onClick={() => setIsSignupMenuOpen(false)}
                      >
                        새로운 회사 등록 (대표자)
                      </Link>
                      <Link 
                        href="/register-staff" 
                        className="block px-4 py-3 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-900/30 transition-colors"
                        onClick={() => setIsSignupMenuOpen(false)}
                      >
                        초대 코드로 가입 (직원용)
                      </Link>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="py-20 md:py-32 bg-gradient-to-b from-blue-50 to-white dark:from-neutral-900 dark:to-black">
          <div className="container mx-auto px-4 text-center">
            <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6">
              복잡한 재고관리를 <br className="hidden md:block" />
              <span className="text-blue-600">가장 단순하게</span>
            </h1>
            <p className="text-lg md:text-xl text-gray-600 dark:text-gray-400 mb-10 max-w-2xl mx-auto">
              어디서나 실시간으로 재고를 파악하고, 팀원들과 손쉽게 협업하세요. 
              코빌원이 당신의 비즈니스 효율을 극대화합니다.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              {appUser ? (
                <Link href="/dashboard" className="w-full sm:w-auto px-8 py-4 bg-blue-600 text-white text-lg font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-lg hover:shadow-xl">
                  대시보드로 이동
                </Link>
              ) : (
                <>
                  <Link href="/register" className="w-full sm:w-auto px-8 py-4 bg-blue-600 text-white text-lg font-bold rounded-xl hover:bg-blue-700 transition-colors shadow-lg hover:shadow-xl">
                    무료로 시작하기
                  </Link>
                  <Link href="/login" className="w-full sm:w-auto px-8 py-4 bg-white dark:bg-neutral-800 text-gray-900 dark:text-white text-lg font-bold rounded-xl border border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-700 transition-colors">
                    로그인
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="py-20 container mx-auto px-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10">
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center mb-6">
                <Zap className="w-8 h-8 text-blue-600" />
              </div>
              <h3 className="text-xl font-bold mb-3">실시간 동기화</h3>
              <p className="text-gray-600 dark:text-gray-400">어떤 기기에서든 최신 재고 상태를 실시간으로 확인하고 수정할 수 있습니다.</p>
            </div>
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 bg-orange-100 dark:bg-orange-900/30 rounded-2xl flex items-center justify-center mb-6">
                <WifiOff className="w-8 h-8 text-orange-600" />
              </div>
              <h3 className="text-xl font-bold mb-3">오프라인 지원</h3>
              <p className="text-gray-600 dark:text-gray-400">네트워크 연결이 끊겨도 안심하세요. 오프라인 작업 후 온라인 연결 시 자동 동기화됩니다.</p>
            </div>
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-2xl flex items-center justify-center mb-6">
                <ShieldCheck className="w-8 h-8 text-green-600" />
              </div>
              <h3 className="text-xl font-bold mb-3">강력한 권한 관리</h3>
              <p className="text-gray-600 dark:text-gray-400">직급별, 역할별로 세밀하게 접근 권한을 설정하여 데이터를 안전하게 보호하세요.</p>
            </div>
            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900/30 rounded-2xl flex items-center justify-center mb-6">
                <BarChart className="w-8 h-8 text-purple-600" />
              </div>
              <h3 className="text-xl font-bold mb-3">자동화된 리포트</h3>
              <p className="text-gray-600 dark:text-gray-400">부족한 재고, 유통기한 임박 상품 등을 한눈에 파악할 수 있는 대시보드를 제공합니다.</p>
            </div>
          </div>
        </section>

        {/* Menu Explanations */}
        <section className="py-20 bg-white dark:bg-black border-t border-gray-200 dark:border-neutral-800" id="menus">
          <div className="container mx-auto px-4">
            <h2 className="text-3xl font-bold text-center mb-4">제공되는 전체 기능 목록</h2>
            <p className="text-center text-gray-600 dark:text-gray-400 mb-16">회원가입 후 사이드바에서 이용할 수 있는 코빌원의 강력한 메뉴들입니다.</p>
            
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
                  <BarChart className="w-6 h-6 text-blue-600" />
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">대시보드</h3>
                  <p className="text-gray-600 dark:text-gray-400">재고 현황, 입출고 요약, 유통기한 임박 상품 등을 한눈에 파악할 수 있는 종합 요약 화면입니다.</p>
                </div>
              </div>

              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-indigo-100 dark:bg-indigo-900/30 rounded-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 8h2a2 2 0 012 2v6a2 2 0 01-2 2h-2v4l-4-4H9a1.994 1.994 0 01-1.414-.586m0 0L11 14h4a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2v4l.586-.586z" /></svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">사내톡 (AI 요약)</h3>
                  <p className="text-gray-600 dark:text-gray-400">조직 내 실시간 채팅 및 소통 공간입니다. 긴 대화 내용을 AI가 자동으로 요약하여 업무 효율을 높여줍니다.</p>
                </div>
              </div>

              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center">
                  <Package className="w-6 h-6 text-green-600" />
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">창고 목록 (재고 관리)</h3>
                  <p className="text-gray-600 dark:text-gray-400">여러 개의 창고(폴더)를 생성하여 바코드/QR 스캐너로 쉽고 빠르게 재고 수량을 등록하고 관리합니다.</p>
                </div>
              </div>

              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-purple-100 dark:bg-purple-900/30 rounded-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">입출고 내역</h3>
                  <p className="text-gray-600 dark:text-gray-400">모든 물품의 입고 및 출고 기록이 시간순으로 상세히 저장되어 추적 및 관리가 용이합니다.</p>
                </div>
              </div>

              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-orange-100 dark:bg-orange-900/30 rounded-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">거래처 관리</h3>
                  <p className="text-gray-600 dark:text-gray-400">자주 거래하는 거래처의 정보(주소, 연락처 등)를 등록하고 발주 시 편리하게 불러옵니다.</p>
                </div>
              </div>

              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
                  <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">발주 관리 시스템</h3>
                  <p className="text-gray-600 dark:text-gray-400">부족한 재고에 대해 직원들이 발주를 신청하고, 관리자가 이를 승인 및 처리 내역을 관리합니다.</p>
                </div>
              </div>

              <div className="flex gap-4 p-6 rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 hover:shadow-md transition-shadow">
                <div className="w-12 h-12 shrink-0 bg-teal-100 dark:bg-teal-900/30 rounded-full flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6 text-teal-600" />
                </div>
                <div>
                  <h3 className="text-xl font-bold mb-2">직원 권한 설정</h3>
                  <p className="text-gray-600 dark:text-gray-400">대표님이 직접 직원들을 초대하고 직급 부여 및 접근할 수 있는 메뉴 권한을 개별적으로 통제합니다.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section className="py-20 bg-gray-50 dark:bg-neutral-900 border-t border-gray-200 dark:border-neutral-800" id="pricing">
          <div className="container mx-auto px-4">
            <h2 className="text-3xl font-bold text-center mb-4">서비스 요금제</h2>
            <p className="text-center text-gray-600 dark:text-gray-400 mb-12">합리적인 가격으로 스마트한 재고관리를 경험하세요.</p>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
              {/* 프리 */}
              <div className="bg-white dark:bg-black rounded-3xl p-8 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col">
                <h3 className="text-2xl font-bold mb-2">프리 플랜</h3>
                <p className="text-gray-500 mb-6">코빌원의 기능을 무료로 체험</p>
                <div className="mb-2">
                  <span className="text-4xl font-extrabold">무료</span>
                </div>
                <p className="text-sm text-gray-500 mb-6">1개월 무료 체험</p>
                <ul className="space-y-3 mb-8 flex-1 text-gray-600 dark:text-gray-400">
                  <li className="flex items-center gap-2">✓ 창고(폴더) 1개 생성 제한</li>
                  <li className="flex items-center gap-2">✓ 사용자 1명 (추가 불가)</li>
                  <li className="flex items-center gap-2">✓ 기본 입출고 내역 제공</li>
                  <li className="flex items-center gap-2">✓ 데이터 암호화 백업</li>
                </ul>
                <Link href="/register" className="w-full block text-center py-3 px-6 rounded-xl border-2 border-blue-600 text-blue-600 font-bold hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors">
                  무료로 시작하기
                </Link>
              </div>

              {/* 베이직 */}
              <div className="bg-white dark:bg-black rounded-3xl p-8 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col">
                <h3 className="text-2xl font-bold mb-2">베이직 플랜</h3>
                <p className="text-gray-500 mb-6">스마트한 재고관리 시작</p>
                <div className="mb-2">
                  <span className="text-4xl font-extrabold">₩25,000</span><span className="text-gray-500">/월</span>
                </div>
                <p className="text-sm text-blue-600 font-medium mb-1">연간 결제 시 ₩240,000</p>
                <p className="text-sm text-gray-500 mb-6">(VAT 포함, 20% 할인)</p>
                <ul className="space-y-3 mb-8 flex-1 text-gray-600 dark:text-gray-400">
                  <li className="flex items-center gap-2">✓ 창고(폴더) 최대 3개 생성</li>
                  <li className="flex items-center gap-2">✓ 사용자 5명 초대 가능</li>
                  <li className="flex items-center gap-2">✓ 엑셀 일괄 업로드 지원</li>
                  <li className="flex items-center gap-2">✓ 거래처 관리 (기본)</li>
                  <li className="flex items-center gap-2">✓ 대표님 전용 캘린더</li>
                </ul>
                <Link href="/register" className="w-full block text-center py-3 px-6 rounded-xl border border-gray-200 dark:border-neutral-700 font-bold hover:bg-gray-50 dark:hover:bg-neutral-800 transition-colors">
                  베이직 시작하기
                </Link>
              </div>

              {/* 프로 */}
              <div className="bg-blue-600 rounded-3xl p-8 shadow-xl text-white flex flex-col relative transform lg:-translate-y-4">
                <div className="absolute top-0 right-8 transform -translate-y-1/2">
                  <span className="bg-gradient-to-r from-amber-400 to-amber-500 text-black text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wide">Most Popular</span>
                </div>
                <h3 className="text-2xl font-bold mb-2">프로 플랜</h3>
                <p className="text-blue-100 mb-6">강력한 기능으로 효율적 관리</p>
                <div className="mb-2">
                  <span className="text-4xl font-extrabold">₩40,000</span><span className="text-blue-200">/월</span>
                </div>
                <p className="text-sm text-amber-300 font-medium mb-1">연간 결제 시 ₩384,000</p>
                <p className="text-sm text-blue-200 mb-6">(VAT 포함, 20% 할인)</p>
                <ul className="space-y-3 mb-8 flex-1 text-blue-100">
                  <li className="flex items-center gap-2">✓ 창고(폴더) 최대 10개 생성</li>
                  <li className="flex items-center gap-2">✓ 사용자 10명 초대 가능</li>
                  <li className="flex items-center gap-2">✓ 발주 시스템 지원</li>
                  <li className="flex items-center gap-2">✓ 사내톡 (AI 요약 월 4회)</li>
                  <li className="flex items-center gap-2">✓ 거래처 무제한 & 직원 권한 제어</li>
                  <li className="flex items-center gap-2">✓ 스캐너 & 엑셀 완벽 지원</li>
                </ul>
                <Link href="/register" className="w-full block text-center py-3 px-6 rounded-xl bg-white text-blue-600 font-bold hover:bg-gray-50 transition-colors">
                  프로 시작하기
                </Link>
              </div>

              {/* 프리미엄 */}
              <div className="bg-white dark:bg-black rounded-3xl p-8 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col">
                <h3 className="text-2xl font-bold mb-2">프리미엄 플랜</h3>
                <p className="text-gray-500 mb-6">제한 없는 활용과 최고의 지원</p>
                <div className="mb-2">
                  <span className="text-4xl font-extrabold">₩80,000</span><span className="text-gray-500">/월</span>
                </div>
                <p className="text-sm text-blue-600 font-medium mb-1">연간 결제 시 ₩768,000</p>
                <p className="text-sm text-gray-500 mb-6">(VAT 포함, 20% 할인)</p>
                <ul className="space-y-3 mb-8 flex-1 text-gray-600 dark:text-gray-400">
                  <li className="flex items-center gap-2">✓ 창고(폴더) 최대 25개 생성</li>
                  <li className="flex items-center gap-2">✓ 사용자 15명 초대 가능</li>
                  <li className="flex items-center gap-2">✓ 발주 시스템 지원</li>
                  <li className="flex items-center gap-2">✓ 사내톡 (AI 요약 무제한)</li>
                  <li className="flex items-center gap-2">✓ 대표 전용 고급 통계 대시보드</li>
                  <li className="flex items-center gap-2">✓ 직원 상세 권한 제어 및 우선 지원</li>
                </ul>
                <Link href="/register" className="w-full block text-center py-3 px-6 rounded-xl border border-gray-200 dark:border-neutral-700 font-bold hover:bg-gray-50 dark:hover:bg-neutral-800 transition-colors">
                  프리미엄 시작하기
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-400 py-12 text-sm">
        <div className="container mx-auto px-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8 border-b border-gray-800 pb-8">
            <div className="col-span-1 md:col-span-2">
              <div className="flex items-center gap-2 text-white mb-4 bg-white/10 w-fit px-3 py-1.5 rounded-xl">
                <img src="/logo.png" alt="COBIL-ONE" className="h-8 object-contain dark:invert dark:hue-rotate-180" />
              </div>
              <p className="mb-2">상호명: 코빌(COBIL)</p>
              <p className="mb-2">대표자명: 정지우 | 사업자등록번호: 143-29-02140</p>
              <p className="mb-2">주소: 부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)</p>
              <p>통신판매업신고번호: 신청중</p>
            </div>
            
            <div>
              <h4 className="text-white font-bold mb-4">고객센터</h4>
              <p className="mb-2">전화: 010-9275-9991</p>
              <p className="mb-2">이메일: eorldjq2000@gmail.com</p>
              <p>운영시간: 평일 10시~17시 (주말 및 공휴일 휴무)</p>
            </div>

            <div>
              <h4 className="text-white font-bold mb-4">정책 및 약관</h4>
              <ul className="space-y-2">
                <li><Link href="/terms" className="hover:text-white transition-colors">이용약관</Link></li>
                <li><Link href="/privacy" className="hover:text-white transition-colors font-bold text-gray-300">개인정보처리방침</Link></li>
                <li><Link href="/refund" className="hover:text-white transition-colors">환불정책</Link></li>
              </ul>
            </div>
          </div>
          
          <div className="text-center">
            <p>&copy; {new Date().getFullYear()} COBIL. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
