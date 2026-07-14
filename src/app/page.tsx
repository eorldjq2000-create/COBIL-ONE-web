"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { Package, ShieldCheck, Zap, BarChart, ChevronDown, WifiOff, Users, MessageSquare, Sun, Moon, Info, Calendar } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "next-themes";
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";

declare global {
  interface Window {
    IMP?: any;
  }
}

export default function LandingPage() {
  const { appUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [isSignupMenuOpen, setIsSignupMenuOpen] = useState(false);
  const [expandedFeature, setExpandedFeature] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [pricing, setPricing] = useState({
    monthlyBasic: 25000,
    monthlyPro: 40000,
    monthlyPremium: 80000,
    salePercentage: 0
  });

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'SystemConfig', 'Pricing'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPricing({
          monthlyBasic: data.monthlyBasic || 25000,
          monthlyPro: data.monthlyPro || 40000,
          monthlyPremium: data.monthlyPremium || 80000,
          salePercentage: data.salePercentage || 0
        });
      }
    });
    return () => unsub();
  }, []);

  const getFinalPrice = (basePrice: number) => {
    if (pricing.salePercentage > 0) {
      return basePrice * (1 - pricing.salePercentage / 100);
    }
    return basePrice;
  };

  useEffect(() => {
    setMounted(true);
  }, []);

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
          <Link 
            href="/"
            onClick={(e) => {
              if (window.location.pathname === '/') {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
          >
            <Image src="/logo_transparent.png" alt="COBIL-ONE" width={180} height={48} className="object-contain h-12 w-auto block dark:hidden" />
            <Image src="/logo_transparent_white.png" alt="COBIL-ONE" width={180} height={48} className="object-contain h-12 w-auto hidden dark:block" />
          </Link>
          <div className="flex items-center gap-4">
            {mounted && (
              <button
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="p-2 text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800 rounded-full transition-colors"
                aria-label="Toggle Dark Mode"
              >
                {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            )}
            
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
              <p className="text-gray-600 dark:text-gray-400">네트워크 연결이 끊겨도 방문했던 창고는 재고 수정/추가가 가능하며, 온라인 연결 시 자동 동기화됩니다.</p>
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
            
            <div className="max-w-4xl mx-auto space-y-4">
              {[
                {
                  id: "dashboard",
                  title: "대시보드",
                  description: "재고 현황, 입출고 요약, 유통기한 임박 상품 등을 한눈에 파악할 수 있는 종합 요약 화면입니다.",
                  icon: <BarChart className="w-6 h-6 text-blue-600" />,
                  bg: "bg-blue-100 dark:bg-blue-900/30"
                },
                {
                  id: "calendar",
                  title: "회사 통합 캘린더",
                  description: "개인 업무 일정을 관리하는 '내 캘린더'와 모든 직원이 주요 일정을 함께 공유할 수 있는 '통합 캘린더'를 제공합니다.",
                  icon: <Calendar className="w-6 h-6 text-yellow-600" />,
                  bg: "bg-yellow-100 dark:bg-yellow-900/30"
                },
                {
                  id: "chat",
                  title: "사내톡",
                  description: "조직 내 실시간 채팅 및 소통 공간입니다. 부서 및 팀원 간 빠르고 정확한 업무 지시와 소통을 지원합니다.",
                  icon: <MessageSquare className="w-6 h-6 text-indigo-600" />,
                  bg: "bg-indigo-100 dark:bg-indigo-900/30"
                },
                {
                  id: "meetings",
                  title: "온라인 회의 (AI 요약)",
                  description: "원격 화상 회의를 진행하고, 긴 대화 내용과 회의록을 AI가 자동으로 요약하여 업무 효율을 대폭 높여줍니다.",
                  icon: <Users className="w-6 h-6 text-pink-600" />,
                  bg: "bg-pink-100 dark:bg-pink-900/30"
                },
                {
                  id: "warehouse",
                  title: "창고 목록 (재고 관리)",
                  description: "여러 개의 창고(폴더)를 생성하여 바코드/QR 스캐너로 쉽고 빠르게 재고 수량을 등록하고 관리합니다.",
                  icon: <Package className="w-6 h-6 text-green-600" />,
                  bg: "bg-green-100 dark:bg-green-900/30"
                },
                {
                  id: "transactions",
                  title: "입출고 내역",
                  description: "모든 물품의 입고 및 출고 기록이 시간순으로 상세히 저장되어 추적 및 관리가 용이합니다.",
                  icon: <svg className="w-6 h-6 text-purple-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" /></svg>,
                  bg: "bg-purple-100 dark:bg-purple-900/30"
                },
                {
                  id: "clients",
                  title: "거래처 관리",
                  description: "자주 거래하는 거래처의 정보(주소, 연락처 등)를 등록하고 발주 시 편리하게 불러옵니다.",
                  icon: <svg className="w-6 h-6 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>,
                  bg: "bg-orange-100 dark:bg-orange-900/30"
                },
                {
                  id: "orders",
                  title: "발주 관리 시스템",
                  description: "부족한 재고에 대해 직원들이 발주를 신청하고, 관리자가 이를 승인 및 처리 내역을 관리합니다.",
                  icon: <svg className="w-6 h-6 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>,
                  bg: "bg-red-100 dark:bg-red-900/30"
                },
                {
                  id: "staff",
                  title: "직원 권한 설정",
                  description: "대표님이 직접 직원들을 초대하고 직급 부여 및 접근할 수 있는 메뉴 권한을 개별적으로 통제합니다.",
                  icon: <ShieldCheck className="w-6 h-6 text-teal-600" />,
                  bg: "bg-teal-100 dark:bg-teal-900/30"
                }
              ].map((menu) => (
                <div key={menu.id} className="rounded-2xl bg-gray-50 dark:bg-neutral-900 border border-gray-100 dark:border-neutral-800 overflow-hidden">
                  <button
                    onClick={() => setExpandedFeature(expandedFeature === menu.id ? null : menu.id)}
                    className="w-full flex items-center justify-between p-6 hover:bg-gray-100 dark:hover:bg-neutral-800/50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-4">
                      <div className={`w-12 h-12 shrink-0 rounded-full flex items-center justify-center ${menu.bg}`}>
                        {menu.icon}
                      </div>
                      <h3 className="text-xl font-bold">{menu.title}</h3>
                    </div>
                    <ChevronDown className={`w-5 h-5 text-gray-500 transition-transform duration-300 ${expandedFeature === menu.id ? "rotate-180" : ""}`} />
                  </button>
                  <div
                    className={`transition-all duration-300 ease-in-out ${expandedFeature === menu.id ? "max-h-40 opacity-100" : "max-h-0 opacity-0"} overflow-hidden`}
                  >
                    <div className="p-6 pt-0 ml-16 text-gray-600 dark:text-gray-400">
                      <p>{menu.description}</p>
                    </div>
                  </div>
                </div>
              ))}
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
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>창고(폴더) 1개 생성 제한</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          단일 공간에서만 재고 관리가 가능합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>사용자 1명 (추가 불가)</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          추가 직원을 초대할 수 없는 1인 전용 요금제입니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>기본 입출고 내역 제공</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          재고의 입고 및 출고 내역을 기본적으로 기록하고 조회할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>데이터 암호화 백업</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          모든 재고 데이터는 안전하게 암호화되어 클라우드에 백업됩니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>내 캘린더 전용 (통합 제외)</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          개인 일정만 볼 수 있습니다. 회사 통합 캘린더 탭은 베이직 플랜 이상부터 지원합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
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
                  {pricing.salePercentage > 0 && (
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm text-red-500 line-through">
                        ₩{pricing.monthlyBasic.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-white bg-red-500 px-2 py-0.5 rounded-full">
                        {pricing.salePercentage}% 할인
                      </span>
                    </div>
                  )}
                  <span className="text-4xl font-extrabold">₩{getFinalPrice(pricing.monthlyBasic).toLocaleString()}</span><span className="text-gray-500">/월</span>
                </div>
                <p className="text-sm text-gray-500 mb-6">매월 정기 결제 (VAT 포함)</p>
                <ul className="space-y-3 mb-8 flex-1 text-gray-600 dark:text-gray-400">
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>창고(폴더) 최대 3개 생성</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          재고를 3개의 독립된 공간(창고/폴더)으로 분리하여 관리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>사용자 5명 초대 가능</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          직원을 5명까지 초대하여 함께 재고를 관리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>엑셀 일괄 업로드 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          기존에 엑셀로 관리하던 재고 데이터를 클릭 한 번에 시스템으로 불러옵니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>거래처 관리 (기본)</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          상품을 공급하거나 납품받는 거래처 정보를 등록하고 관리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>회사 통합 캘린더 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          직원들이 등록한 모든 주요 입출고 및 발주 일정을 한눈에 파악할 수 있는 회사 통합 캘린더 탭을 제공합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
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
                  {pricing.salePercentage > 0 && (
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm text-blue-300 line-through">
                        ₩{pricing.monthlyPro.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-white bg-red-500 px-2 py-0.5 rounded-full shadow-sm">
                        {pricing.salePercentage}% 할인
                      </span>
                    </div>
                  )}
                  <span className="text-4xl font-extrabold">₩{getFinalPrice(pricing.monthlyPro).toLocaleString()}</span><span className="text-blue-200">/월</span>
                </div>
                <p className="text-sm text-blue-200 mb-6">매월 정기 결제 (VAT 포함)</p>
                <ul className="space-y-3 mb-8 flex-1 text-blue-100">
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>창고(폴더) 최대 10개 생성</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          재고를 10개의 독립된 공간(창고/폴더)으로 분리하여 관리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>사용자 10명 초대 가능</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          직원을 10명까지 초대하여 함께 재고를 관리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>발주 시스템 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          재고가 부족할 때 공급처(거래처)로 바로 보낼 수 있는 발주서를 시스템 내에서 생성 및 관리합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>사내톡 & 온라인 회의 (AI 요약 월 4회)</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          화상 회의 내용을 AI가 자동으로 요약하고 주요 결정 사항을 정리해 줍니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>회사 통합 캘린더 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          직원들이 등록한 모든 주요 입출고 및 발주 일정을 한눈에 파악할 수 있는 회사 통합 캘린더 탭을 제공합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>거래처 무제한 & 직원 권한 제어</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          거래처를 무제한으로 등록하고, 직원마다 접근 가능한 메뉴와 권한을 상세하게 설정할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>스캐너 & 엑셀 완벽 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          스마트폰 카메라로 바코드를 스캔하여 입출고를 손쉽게 처리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>지점 간 다이렉트 재고 이동</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-blue-300 hover:text-white cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-white text-blue-900 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          창고(지점) 간 재고 수량을 클릭 한 번으로 즉시 전송할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-white"></div>
                        </div>
                      </div>
                    </div>
                  </li>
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
                  {pricing.salePercentage > 0 && (
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm text-red-500 line-through">
                        ₩{pricing.monthlyPremium.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold text-white bg-red-500 px-2 py-0.5 rounded-full">
                        {pricing.salePercentage}% 할인
                      </span>
                    </div>
                  )}
                  <span className="text-4xl font-extrabold">₩{getFinalPrice(pricing.monthlyPremium).toLocaleString()}</span><span className="text-gray-500">/월</span>
                </div>
                <p className="text-sm text-gray-500 mb-6">매월 정기 결제 (VAT 포함)</p>
                <ul className="space-y-3 mb-8 flex-1 text-gray-600 dark:text-gray-400">
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>창고(폴더) 최대 25개 생성</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          대규모 사업장을 위해 최대 25개의 독립된 창고(폴더)를 생성할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>사용자 15명 초대 가능</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          직원을 15명까지 초대하여 다수의 인원이 함께 재고를 관리할 수 있습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>AI 스마트 수요 예측 및 자동 발주</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          과거 재고 소진 데이터를 분석하여 언제 품절될지 예측하고, 적정 수량의 발주 초안을 AI가 자동으로 추천해 줍니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>사내톡 & 온라인 회의 (AI 요약 무제한)</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          무제한 회의 요약과 사내 메신저를 통해 강력한 협업 환경을 구축합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>회사 통합 캘린더 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          직원들이 등록한 모든 주요 입출고 및 발주 일정을 한눈에 파악할 수 있는 회사 통합 캘린더 탭을 제공합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>다중 지점 간 배송중(In-Transit) 추적</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          본사에서 지점으로 재고 이동 시 '배송 중' 상태를 지원하여, 도착 지점에서 입고 승인 전까지 재고 분실을 완벽 방지합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>대표 전용 고급 통계 대시보드</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          회사의 총 자산 가치, 입출고 흐름 및 핵심 지표를 한눈에 볼 수 있는 CEO 전용 대시보드를 제공합니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>스마트 바코드/QR & 엑셀 완벽 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          고급 바코드 및 QR코드 스캔 입출고 기능을 지원하며, 엑셀 데이터 연동에 어떠한 제약도 없습니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                  <li className="flex items-start gap-2 group relative">
                    <span className="shrink-0">✓</span>
                    <div className="flex-1 flex items-center gap-1.5">
                      <span>직원 상세 권한 제어 및 우선 지원</span>
                      <div className="relative flex items-center justify-center">
                        <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                        <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                          지점별, 메뉴별 세밀한 권한 설정이 가능하며 고객센터 문의 시 최우선으로 지원해 드립니다.
                          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                        </div>
                      </div>
                    </div>
                  </li>
                </ul>
                <Link href="/register" className="w-full block text-center py-3 px-6 rounded-xl border border-gray-200 dark:border-neutral-700 font-bold hover:bg-gray-50 dark:hover:bg-neutral-800 transition-colors">
                  프리미엄 시작하기
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
