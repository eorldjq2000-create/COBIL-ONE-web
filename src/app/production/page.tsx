"use client";
import React, { useState, useEffect, Suspense, useMemo } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, orderBy, getDocs, addDoc, updateDoc, doc, serverTimestamp, runTransaction, writeBatch } from 'firebase/firestore';
import { Box, Plus, X, ChevronRight, Package, Layers, Lock, ArrowRightLeft, FolderOpen, Play, CheckCircle, Search, Download, Building2, Upload } from "lucide-react";
import { toast } from 'sonner';
import { useSearchParams, useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { parseExcelFile, downloadModuleExcelTemplate } from '@/lib/excelUtils';

function ProductionContent() {
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewProduction !== false;
  const isDirectorOrAbove = appUser?.role === 'master' || appUser?.rank === '대표' || appUser?.rank === '이사';
  const myBranch = (appUser as any)?.branch || '본사';
  // 내 지점에 속한 창고만 필터링 (대표/이사는 전체)
  const getMyWarehouseIds = () => {
    if (isDirectorOrAbove) return null; // null이면 전체
    return warehouses.filter(w => !w.branch_id || w.branch_id === myBranch || w.branch_id === 'ALL').map((w: any) => w.id);
  };
  
  const tab = (searchParams.get('tab') as 'bom' | 'orders') || 'bom';
  const switchTab = (t: string) => router.push(`/production?tab=${t}`, { scroll: false });
  
  const [boms, setBoms] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [showBomForm, setShowBomForm] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState<{ id: string, warehouse_ids: string[] } | null>(null);
  const [moveModalSelectedIds, setMoveModalSelectedIds] = useState<string[]>([]);
  const [showOrderMoveModal, setShowOrderMoveModal] = useState<{ id: string, current_warehouse: string } | null>(null);
  
  const [expandedBom, setExpandedBom] = useState<string | null>(null);
  const [activeBomWarehouseTab, setActiveBomWarehouseTab] = useState<string>('all');
  const [bomSearchQuery, setBomSearchQuery] = useState('');
  // 생산지시 현황 필터
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [orderWarehouseFilter, setOrderWarehouseFilter] = useState<string>('all');
  const [expandedOrderSections, setExpandedOrderSections] = useState<Record<string, boolean>>({});

  // BOM 폼
  const [bomForm, setBomForm] = useState({ product_name: '', product_code: '', unit: '개', warehouse_ids: [] as string[], materials: [{ name: '', qty: '', unit: 'kg' }] });
  // 생산지시 폼
  const [orderForm, setOrderForm] = useState({ bom_id: '', bom_name: '', qty: '', planned_date: '', warehouse_id: '', memo: '' });

  useEffect(() => { 
    if (appUser?.company_code) { 
      loadAll();
    } 
  }, [appUser]);

  const loadAll = async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    const cc = appUser.company_code;
    try {
      const [whSnap, bomSnap, orderSnap] = await Promise.all([
        getDocs(collection(db, 'Companies', cc, 'Inventory_Lists')),
        getDocs(collection(db, 'Companies', cc, 'BOM')),
        getDocs(collection(db, 'Companies', cc, 'ProductionOrders'))
      ]);

      const fetchedWarehouses = whSnap.docs.map(d => ({ id: d.id, name: d.data().list_name || '이름 없음', ...d.data() }));
      fetchedWarehouses.sort((a, b) => a.name.localeCompare(b.name));
      setWarehouses(fetchedWarehouses);

      const bomsData = bomSnap.docs.map(d => ({ id: d.id, ...d.data() }));
      bomsData.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setBoms(bomsData);

      let ordersData = orderSnap.docs.map(d => ({ id: d.id, ...d.data() })) as any[];
      ordersData.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      
      // 지점별 권한 필터링 (대표/이사가 아니면 본인 지점 창고의 생산지시만)
      if (!isDirectorOrAbove) {
        const myWIds = fetchedWarehouses.filter(w => !w.branch_id || w.branch_id === myBranch || w.branch_id === 'ALL').map((w: any) => w.id);
        if (myWIds.length > 0) ordersData = ordersData.filter(o => myWIds.includes(o.warehouse_id));
      }
      setOrders(ordersData);
    } catch (err) {
      console.error("Production loadAll error:", err);
      toast.error("생산 데이터 로드 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  };

  // 기존 개별 로드 보완용 래퍼 (이후 추가/변경 시 재조회용)
  const loadWarehouses = () => loadAll();
  const loadBoms = () => loadAll();
  const loadOrders = () => loadAll();

  const handleBomAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const validMaterials = bomForm.materials.filter(m => m.name && m.qty);
    if (!bomForm.product_name || validMaterials.length === 0) { toast.error('제품명과 최소 1개 자재를 입력해주세요.'); return; }
    if (bomForm.warehouse_ids.length === 0) { toast.error('창고를 1개 이상 선택해주세요.'); return; }
    
    try {
      const cc = appUser!.company_code;
      const isAll = bomForm.warehouse_ids.includes('ALL');
      const whNames = isAll ? '전체 공용' : warehouses.filter(w => bomForm.warehouse_ids.includes(w.id)).map(w => w.name).join(', ');
      
      await addDoc(collection(db, 'Companies', cc, 'BOM'), {
        product_name: bomForm.product_name,
        product_code: bomForm.product_code,
        unit: bomForm.unit,
        warehouse_ids: bomForm.warehouse_ids,
        warehouse_name: whNames,
        materials: validMaterials.map(m => ({ name: m.name, qty: Number(m.qty), unit: m.unit })),
        created_at: serverTimestamp(),
        created_by: appUser!.uid,
      });
      toast.success('BOM이 등록되었습니다.');
      setShowBomForm(false);
      setBomForm({ product_name: '', product_code: '', unit: '개', warehouse_ids: [], materials: [{ name: '', qty: '', unit: 'kg' }] });
      loadBoms();
    } catch (e) { console.error(e); toast.error('등록 실패'); }
  };

  const handleOrderCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderForm.bom_id || !orderForm.qty || !orderForm.planned_date || !orderForm.warehouse_id) { 
      toast.error('필수 항목(제품, 수량, 창고, 일자)을 모두 입력해주세요.'); 
      return; 
    }
    
    const bom = boms.find(b => b.id === orderForm.bom_id);
    const whName = warehouses.find(w => w.id === orderForm.warehouse_id)?.name || '';
    
    // 소요량 자동 역산
    const requiredMaterials = bom?.materials?.map((m: any) => ({
      ...m, required_qty: m.qty * Number(orderForm.qty)
    }));
    
    try {
      const cc = appUser!.company_code;
      await addDoc(collection(db, 'Companies', cc, 'ProductionOrders'), {
        bom_id: orderForm.bom_id,
        product_name: bom?.product_name,
        planned_qty: Number(orderForm.qty),
        planned_date: orderForm.planned_date,
        warehouse_id: orderForm.warehouse_id,
        warehouse_name: whName,
        memo: orderForm.memo,
        required_materials: requiredMaterials,
        status: 'PLANNED',
        created_at: serverTimestamp(),
        created_by: appUser!.uid,
        creator_name: appUser!.user_name || '관리자',
      });
      toast.success('생산지시가 창고와 함께 등록되었습니다.');
      setShowOrderForm(false);
      setOrderForm({ bom_id: '', bom_name: '', qty: '', planned_date: '', warehouse_id: '', memo: '' });
      loadOrders();
    } catch (e) { console.error(e); toast.error('등록 실패'); }
  };

  const handleBomMove = async (bomId: string, targetWarehouseIds: string[]) => {
    if (!targetWarehouseIds || targetWarehouseIds.length === 0) {
      toast.error('창고를 1개 이상 선택하거나 전체 공용을 선택해주세요.');
      return;
    }
    try {
      const cc = appUser!.company_code;
      const isAll = targetWarehouseIds.includes('ALL');
      const whNames = isAll ? '전체 공용' : warehouses.filter(w => targetWarehouseIds.includes(w.id)).map(w => w.name).join(', ');
      
      await updateDoc(doc(db, 'Companies', cc, 'BOM', bomId), {
        warehouse_ids: targetWarehouseIds,
        warehouse_name: whNames,
        updated_at: serverTimestamp()
      });
      toast.success('BOM 창고 설정이 변경되었습니다.');
      setShowMoveModal(null);
      loadBoms();
    } catch (e) {
      console.error(e);
      toast.error('이동 실패');
    }
  };

  const handleOrderMove = async (orderId: string, targetWarehouseId: string) => {
    if (!targetWarehouseId) return;
    try {
      const cc = appUser!.company_code;
      const whName = warehouses.find(w => w.id === targetWarehouseId)?.name || '';
      await updateDoc(doc(db, 'Companies', cc, 'ProductionOrders', orderId), {
        warehouse_id: targetWarehouseId,
        warehouse_name: whName,
        updated_at: serverTimestamp()
      });
      toast.success('생산지시의 작업 창고가 변경되었습니다.');
      setShowOrderMoveModal(null);
      loadOrders();
    } catch (e) {
      console.error(e);
      toast.error('창고 변경 실패');
    }
  };

  const handleStatusChange = async (order: any, currentStatus: string) => {
    const next = currentStatus === 'PLANNED' ? 'IN_PROGRESS' : currentStatus === 'IN_PROGRESS' ? 'COMPLETED' : null;
    if (!next) return;
    
    const cc = appUser!.company_code;

    // 생산 완료 처리 시 -> API 서버로 이관 (보안 및 무결성 강화)
    if (next === 'COMPLETED') {
      const whId = order.warehouse_id;
      if (!whId) {
         toast.error("창고가 지정되지 않은 생산지시입니다. 관리자에게 문의하세요.");
         return;
      }

      toast.loading("서버에서 재고 검증 및 생산 처리 중...", { id: "production_process" });

      try {
        const response = await fetch('/api/production/complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: order.id,
            companyCode: cc,
            uid: appUser!.uid,
            userName: appUser!.user_name
          })
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || '생산 처리 중 서버 오류가 발생했습니다.');
        }

        toast.success(`생산이 안전하게 완료되었습니다! 자재 차감 및 완제품 입고 완료.`, { id: "production_process" });
        loadOrders();
      } catch (error: any) {
         console.error("생산 트랜잭션 오류:", error);
         toast.error(error.message || "생산 처리 중 오류가 발생했습니다.", { id: "production_process" });
      }
    } else {
       // IN_PROGRESS 로 변경 (트랜잭션 불필요)
       await updateDoc(doc(db, 'Companies', cc, 'ProductionOrders', order.id), { status: next, updated_at: serverTimestamp() });
       toast.success('생산이 시작되었습니다.');
       loadOrders();
    }
  };

  const STATUS_MAP: Record<string, string> = { PLANNED: '계획(대기)', IN_PROGRESS: '생산 중', COMPLETED: '완료' };
  const STATUS_COLOR: Record<string, string> = { PLANNED: 'bg-gray-100 text-gray-600', IN_PROGRESS: 'bg-blue-100 text-blue-700 font-bold', COMPLETED: 'bg-green-100 text-green-700 font-bold' };


  const handleProductionExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      const data = await parseExcelFile(e);
      if (!data || data.length === 0) {
        toast.error("업로드할 데이터가 없습니다.");
        return;
      }
      
      let successCount = 0;
      const cc = appUser!.company_code;
      const batch = writeBatch(db);
      
      data.forEach((row) => {
        const product_name = String(row['제품명'] || row['product_name'] || '').trim();
        const quantity = Number(row['계획수량'] || row['quantity']) || 0;
        const warehouse_id = String(row['창고아이디'] || row['warehouse_id'] || '').trim();
        const status = String(row['상태'] || row['status'] || 'PLANNED').trim();

        if (product_name && quantity > 0) {
          const docRef = doc(collection(db, 'Companies', cc, 'ProductionOrders'));
          batch.set(docRef, {
            product_name,
            product_code: '', // 기본값
            warehouse_id,
            warehouse_name: warehouse_id === 'ALL' ? '전체 공용' : '',
            unit: '개',
            quantity,
            status,
            materials: [],
            created_by: appUser!.uid,
            creator_name: appUser!.user_name || '관리자',
            created_at: serverTimestamp()
          });
          successCount++;
        }
      });
      
      if (successCount > 0) {
        await batch.commit();
        toast.success(`총 ${successCount}건의 데이터가 업로드되었습니다.`);
        loadOrders();
      } else {
        toast.error("유효한 데이터(제품명, 계획수량)를 찾을 수 없습니다.");
      }
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.");
    }
  };

  // 엑셀 다운로드 함수
  const downloadOrdersExcel = () => {
    const rows = orders.map(o => ({
      제품명: o.product_name,
      '생산라인/창고': o.warehouse_name || '미지정',
      계획수량: o.planned_qty,
      계획일: o.planned_date,
      상태: STATUS_MAP[o.status] || o.status,
      메모: o.memo || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '생산지시');
    XLSX.writeFile(wb, `생산지시_${new Date().toISOString().slice(0,10)}.xlsx`);
    toast.success('엑셀 파일이 다운로드되었습니다.');
  };

  // 필터링된 BOM 리스트
  const filteredBoms = useMemo(() => {
    let result = boms;
    if (activeBomWarehouseTab !== 'all') {
      result = result.filter(b => b.warehouse_ids?.includes('ALL') || b.warehouse_ids?.includes(activeBomWarehouseTab));
    }
    if (bomSearchQuery.trim() !== '') {
      const q = bomSearchQuery.toLowerCase();
      result = result.filter(b => 
        (b.product_name || '').toLowerCase().includes(q) || 
        (b.product_code || '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [boms, activeBomWarehouseTab, bomSearchQuery]);

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br/>
          최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <Box className="text-indigo-500" /> 생산 & 다단계 BOM
          </h1>
          <div className="flex gap-2">
            {tab === 'orders' && (
              <><button onClick={() => downloadModuleExcelTemplate('PRODUCTION')} className="flex items-center gap-2 px-4 py-2 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-sm font-medium transition-colors">               <Download className="w-4 h-4" /> 양식             </button>             <label className="flex items-center gap-2 px-4 py-2 border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 cursor-pointer rounded-lg text-sm font-medium transition-colors">               <Upload className="w-4 h-4" /> 업로드               <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleProductionExcelUpload} />             </label></>
            )}
            <button onClick={() => setShowBomForm(true)} className="flex items-center gap-2 px-4 py-2 border border-indigo-600 text-indigo-600 hover:bg-indigo-50 rounded-lg text-sm font-medium transition-colors">
              <Layers className="w-4 h-4" /> BOM 등록
            </button>
            <button onClick={() => setShowOrderForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm">
              <Plus className="w-4 h-4" /> 생산지시
            </button>
          </div>
        </div>

        {/* 메인 탭 */}
        <div className="flex gap-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg w-fit">
          {(['bom', 'orders'] as const).map(t => (
            <button key={t} onClick={() => switchTab(t)}
              className={`px-5 py-2 rounded-md text-sm font-medium transition-all ${tab === t ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600 scale-100' : 'text-gray-500 hover:text-gray-700 scale-95'}`}>
              {t === 'bom' ? '📋 BOM (폴더 관리)' : '🏭 생산지시 현황'}
            </button>
          ))}
        </div>

        {/* BOM 목록 영역 */}
        {tab === 'bom' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row justify-between gap-4">
              <div className="relative w-full sm:w-64">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Search className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  type="text"
                  placeholder="제품명 / 코드 검색"
                  value={bomSearchQuery}
                  onChange={(e) => setBomSearchQuery(e.target.value)}
                  className="pl-10 w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setActiveBomWarehouseTab('all')}
                className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === 'all' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30' : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-neutral-700 dark:text-gray-300'}`}
              >
                <FolderOpen className="w-4 h-4" /> 전체 보기
              </button>
              {warehouses.map(w => (
                <button
                  key={w.id}
                  onClick={() => setActiveBomWarehouseTab(w.id)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === w.id ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30' : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-neutral-700 dark:text-gray-300'}`}
                >
                  <FolderOpen className="w-4 h-4" /> {w.name}
                </button>
              ))}
            </div>

            {loading ? <div className="py-12 text-center text-gray-400">불러오는 중...</div> :
              filteredBoms.length === 0 ? <div className="py-12 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border border-dashed border-gray-300">이 폴더(창고)에는 아직 등록된 BOM이 없습니다.</div> :
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredBoms.map(bom => (
                  <div key={bom.id} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow transition-shadow group">
                    <div className="p-4 flex items-start justify-between">
                      <div 
                        className="flex items-start gap-3 cursor-pointer flex-1"
                        onClick={() => setExpandedBom(expandedBom === bom.id ? null : bom.id)}
                      >
                        <div className="p-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 rounded-lg">
                          <Package className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="font-bold text-gray-900 dark:text-white text-lg">{bom.product_name}</p>
                          <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                            <span className="bg-gray-100 dark:bg-neutral-800 px-2 py-0.5 rounded text-gray-600 font-medium max-w-[200px] truncate" title={bom.warehouse_name}>
                              {bom.warehouse_ids?.includes('ALL') ? '전체 공용' : (bom.warehouse_ids?.length > 1 ? `${warehouses.find(w => w.id === bom.warehouse_ids[0])?.name || '창고'} 외 ${bom.warehouse_ids.length - 1}곳` : (bom.warehouse_name || '미지정'))}
                            </span>
                            <span>{bom.product_code}</span>
                            <span>· 자재 {bom.materials?.length || 0}종</span>
                          </div>
                        </div>
                      </div>
                      
                      {/* 폴더 이동 버튼 */}
                      <button 
                        onClick={(e) => { 
                          e.stopPropagation(); 
                          const ids = bom.warehouse_ids || [];
                          setShowMoveModal({ id: bom.id, warehouse_ids: ids }); 
                          setMoveModalSelectedIds(ids); 
                        }}
                        className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors tooltip-trigger relative group/btn"
                        title="다른 창고로 이동"
                      >
                        <ArrowRightLeft className="w-5 h-5" />
                      </button>
                    </div>

                    {expandedBom === bom.id && (
                      <div className="border-t border-gray-100 dark:border-neutral-800 p-4 bg-gray-50/50 dark:bg-neutral-800/30">
                        <div className="flex justify-between items-start sm:items-center flex-col sm:flex-row gap-2 mb-3">
                          <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1"><Layers className="w-3 h-3"/> 투입 자재 목록 (1{bom.unit} 기준)</p>
                          <div className="text-xs text-indigo-500/80 dark:text-indigo-400/80 flex items-center gap-1 flex-wrap text-right">
                            <FolderOpen className="w-3 h-3" />
                            {bom.warehouse_ids?.includes('ALL') ? '전체 공용' : (bom.warehouse_ids?.length > 0 ? warehouses.filter(w => bom.warehouse_ids.includes(w.id)).map(w => w.name).join(', ') : '소속 창고 미지정')}
                          </div>
                        </div>
                        <div className="space-y-2">
                          {bom.materials?.map((m: any, i: number) => (
                            <div key={i} className="flex justify-between items-center text-sm p-2 bg-white dark:bg-neutral-800 rounded border border-gray-100 dark:border-neutral-700">
                              <span className="text-gray-700 dark:text-gray-300 font-medium">{m.name}</span>
                              <span className="font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2 py-0.5 rounded">{m.qty} {m.unit}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            }
          </div>
        )}

        {/* 생산지시 목록 */}
        {tab === 'orders' && (() => {
          // 필터링
          const filteredOrders = orders.filter(o => {
            if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
            if (orderWarehouseFilter !== 'all' && o.warehouse_id !== orderWarehouseFilter) return false;
            return true;
          });

          // 생산지시에 등장하는 창고들
          const orderWarehouses = Array.from(new Set(orders.map(o => o.warehouse_id).filter(Boolean)));
          const getWarehouseName = (id: string) => warehouses.find(w => w.id === id)?.name || id || '미지정';

          // 생산지시를 창고별로 그룹핑
          const grouped: Record<string, typeof orders> = {};
          if (orderWarehouseFilter !== 'all') {
            grouped[orderWarehouseFilter] = filteredOrders;
          } else {
            filteredOrders.forEach(o => {
              const key = o.warehouse_id || '__none__';
              if (!grouped[key]) grouped[key] = [];
              grouped[key].push(o);
            });
          }

          return (
            <div className="space-y-4">
              {/* 필터 컨트롤 */}
              <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-gray-500">상태:</span>
                  {[{v:'all',l:'전체'},{v:'PLANNED',l:'계획'},{v:'IN_PROGRESS',l:'생산중'},{v:'COMPLETED',l:'완료'}].map(({v,l}) => (
                    <button key={v} onClick={() => setOrderStatusFilter(v)}
                      className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                        orderStatusFilter === v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-neutral-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-neutral-700 hover:border-indigo-400'
                      }`}>{l}</button>
                  ))}
                </div>
                <div className="flex items-center gap-2 ml-4">
                  <span className="text-xs font-semibold text-gray-500">생산라인:</span>
                  <select value={orderWarehouseFilter} onChange={e => setOrderWarehouseFilter(e.target.value)}
                    className="px-3 py-1 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent">
                    <option value="all">전체 그룹별</option>
                    {orderWarehouses.map(id => (
                      <option key={id} value={id}>{getWarehouseName(id)}</option>
                    ))}
                  </select>
                </div>
                <div className="ml-auto text-xs text-gray-400">{filteredOrders.length}건</div>
              </div>

              {/* 창고생산라인별 섹션 */}
              {filteredOrders.length === 0 ? (
                <div className="py-12 text-center text-gray-400">조건에 맞는 생산지시 내역이 없습니다.</div>
              ) : (
                Object.entries(grouped).map(([warehouseId, groupOrders]) => {
                  const warehouseName = warehouseId === '__none__' ? '미지정' : getWarehouseName(warehouseId);
                  const isExpanded = expandedOrderSections[warehouseId] !== false;
                  const inProgress = groupOrders.filter(o => o.status === 'IN_PROGRESS').length;
                  const planned = groupOrders.filter(o => o.status === 'PLANNED').length;
                  const completed = groupOrders.filter(o => o.status === 'COMPLETED').length;
                  return (
                    <div key={warehouseId} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
                      {/* 섹션 헤더 */}
                      <button
                        className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
                        onClick={() => setExpandedOrderSections(prev => ({...prev, [warehouseId]: prev[warehouseId] === false}))}
                      >
                        <div className="flex items-center gap-3">
                          <FolderOpen className="w-4 h-4 text-indigo-500" />
                          <span className="font-bold text-gray-800 dark:text-gray-100">{warehouseName}</span>
                          <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{groupOrders.length}건</span>
                          {inProgress > 0 && <span className="px-2 py-0.5 bg-blue-100 text-blue-700 text-xs font-semibold rounded-full">생산중 {inProgress}</span>}
                          {planned > 0 && <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-xs font-semibold rounded-full">대기 {planned}</span>}
                          {completed > 0 && <span className="px-2 py-0.5 bg-green-100 text-green-700 text-xs font-semibold rounded-full">완료 {completed}</span>}
                        </div>
                        <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${!isExpanded ? '' : 'rotate-90'}`} />
                      </button>

                      {/* 테이블 */}
                      {isExpanded && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm text-left">
                            <thead className="bg-gray-50/50 dark:bg-neutral-800/50 text-xs text-gray-500 border-b border-gray-200 dark:border-neutral-700">
                              <tr>
                                <th className="px-5 py-3 font-semibold">제품명</th>
                                <th className="px-5 py-3 font-semibold text-center">계획수량</th>
                                <th className="px-5 py-3 font-semibold">계획일</th>
                                <th className="px-5 py-3 font-semibold text-center">현재 상태</th>
                                <th className="px-5 py-3 font-semibold">소요량 요약</th>
                                <th className="px-5 py-3 font-semibold text-center">상태 진행</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                              {groupOrders.map(o => (
                                <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors">
                                  <td className="px-5 py-4">
                                    <p className="font-bold text-gray-900 dark:text-white">{o.product_name}</p>
                                    {o.status !== 'COMPLETED' && (
                                      <button
                                        onClick={() => setShowOrderMoveModal({ id: o.id, current_warehouse: o.warehouse_id || '' })}
                                        className="text-xs text-indigo-500 hover:text-indigo-700 flex items-center gap-1 mt-0.5"
                                      >
                                        <ArrowRightLeft className="w-3 h-3" /> 작업 창고 변경
                                      </button>
                                    )}
                                  </td>
                                  <td className="px-5 py-4 text-center font-bold text-lg">{o.planned_qty}</td>
                                  <td className="px-5 py-4 text-gray-500">{o.planned_date}</td>
                                  <td className="px-5 py-4 text-center">
                                    <span className={`px-3 py-1 rounded-full text-xs border ${STATUS_COLOR[o.status] || ''}`}>
                                      {STATUS_MAP[o.status] || o.status}
                                    </span>
                                  </td>
                                  <td className="px-5 py-4">
                                    <div className="flex flex-wrap gap-1">
                                      {o.required_materials?.map((m: any, i: number) => (
                                        <span key={i} className="text-[11px] bg-gray-100 dark:bg-neutral-800 px-2 py-1 rounded text-gray-600 dark:text-gray-300">
                                          {m.name}: <strong className="text-gray-900 dark:text-white">{m.required_qty}{m.unit}</strong>
                                        </span>
                                      ))}
                                    </div>
                                  </td>
                                  <td className="px-5 py-4 text-center">
                                    {o.status === 'PLANNED' && (
                                      <button onClick={() => handleStatusChange(o, o.status)}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-xs font-bold shadow-sm">
                                        <Play className="w-3 h-3 fill-current" /> 생산 시작
                                      </button>
                                    )}
                                    {o.status === 'IN_PROGRESS' && (
                                      <button onClick={() => handleStatusChange(o, o.status)}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg text-xs font-bold shadow-sm">
                                        <CheckCircle className="w-4 h-4" /> 생산 완료
                                      </button>
                                    )}
                                    {o.status === 'COMPLETED' && (
                                      <span className="text-xs font-semibold text-gray-400">처리됨</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          );
        })()}

        {/* 창고 이동 모달 */}
        {showMoveModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
              <div className="p-5 border-b border-gray-100 dark:border-neutral-800 bg-gray-50/50 dark:bg-neutral-800/30">
                <h2 className="font-bold text-lg text-gray-900 dark:text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-indigo-500" /> BOM 소속 창고 변경
                </h2>
              </div>
              <div className="p-5">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">창고를 중복 선택할 수 있습니다.</label>
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${moveModalSelectedIds.includes('ALL') ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                    <input type="checkbox" className="w-5 h-5 text-indigo-600 rounded" 
                      checked={moveModalSelectedIds.includes('ALL')}
                      onChange={(e) => {
                         if (e.target.checked) setMoveModalSelectedIds(['ALL']);
                         else setMoveModalSelectedIds([]);
                      }}
                    />
                    <span className="font-bold text-gray-800 dark:text-white flex items-center gap-2">전체 공용 (모든 창고)</span>
                  </label>
                  {warehouses.map(w => (
                    <label key={w.id} className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${moveModalSelectedIds.includes(w.id) ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                      <input type="checkbox" className="w-5 h-5 text-indigo-600 rounded"
                        checked={moveModalSelectedIds.includes(w.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setMoveModalSelectedIds(prev => [...prev.filter(id => id !== 'ALL'), w.id]);
                          } else {
                            setMoveModalSelectedIds(prev => prev.filter(id => id !== w.id));
                          }
                        }}
                      />
                      <span className="text-gray-700 dark:text-gray-300 flex items-center gap-2"><FolderOpen className="w-4 h-4"/> {w.name}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="p-4 border-t border-gray-100 dark:border-neutral-800 flex justify-end gap-2">
                <button onClick={() => setShowMoveModal(null)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">취소</button>
                <button onClick={() => handleBomMove(showMoveModal.id, moveModalSelectedIds)} className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors">저장</button>
              </div>
            </div>
          </div>
        )}

        {/* 생산지시 창고 수정 모달 */}
        {showOrderMoveModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
              <div className="p-5 border-b border-gray-100 dark:border-neutral-800 bg-gray-50/50 dark:bg-neutral-800/30">
                <h2 className="font-bold text-lg text-gray-900 dark:text-white flex items-center gap-2">
                  <ArrowRightLeft className="w-5 h-5 text-indigo-500" /> 생산지시 창고 변경
                </h2>
              </div>
              <div className="p-5">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">변경할 대상 창고를 선택하세요</label>
                <div className="space-y-2">
                  {warehouses.map(w => (
                    <button
                      key={w.id}
                      onClick={() => handleOrderMove(showOrderMoveModal.id, w.id)}
                      disabled={w.id === showOrderMoveModal.current_warehouse}
                      className={`w-full text-left px-4 py-3 rounded-xl border flex items-center justify-between transition-colors ${w.id === showOrderMoveModal.current_warehouse ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed' : 'bg-white border-gray-200 hover:border-indigo-500 hover:bg-indigo-50 text-gray-700'}`}
                    >
                      <span className="flex items-center gap-2"><FolderOpen className="w-4 h-4"/> {w.name}</span>
                      {w.id === showOrderMoveModal.current_warehouse && <span className="text-xs font-semibold">현재 지정됨</span>}
                    </button>
                  ))}
                </div>
              </div>
              <div className="p-4 border-t border-gray-100 dark:border-neutral-800 flex justify-end">
                <button onClick={() => setShowOrderMoveModal(null)} className="px-4 py-2 text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors">취소</button>
              </div>
            </div>
          </div>
        )}

        {/* BOM 등록 모달 */}
        {showBomForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-neutral-800 bg-gray-50/50 dark:bg-neutral-800/30">
                <h2 className="font-bold text-lg flex items-center gap-2"><Layers className="w-5 h-5 text-indigo-500"/> BOM (자재명세서) 등록</h2>
                <button onClick={() => setShowBomForm(false)} className="p-1 hover:bg-gray-200 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
              </div>
              <form onSubmit={handleBomAdd} className="p-5 space-y-5">
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-2 block">소속 창고 지정 (중복 선택 가능) *</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto p-1">
                    <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes('ALL') ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                      <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded" 
                        checked={bomForm.warehouse_ids.includes('ALL')}
                        onChange={(e) => {
                           if (e.target.checked) setBomForm(f => ({ ...f, warehouse_ids: ['ALL'] }));
                           else setBomForm(f => ({ ...f, warehouse_ids: [] }));
                        }}
                      />
                      <span className="font-bold text-xs text-gray-800 dark:text-white">전체 공용</span>
                    </label>
                    {warehouses.map(w => (
                      <label key={w.id} className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes(w.id) ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                        <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded"
                          checked={bomForm.warehouse_ids.includes(w.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setBomForm(f => ({ ...f, warehouse_ids: [...f.warehouse_ids.filter(id => id !== 'ALL'), w.id] }));
                            } else {
                              setBomForm(f => ({ ...f, warehouse_ids: f.warehouse_ids.filter(id => id !== w.id) }));
                            }
                          }}
                        />
                        <span className="text-xs text-gray-700 dark:text-gray-300 truncate">{w.name}</span>
                      </label>
                    ))}
                  </div>
                  {bomForm.warehouse_ids.length === 0 && <p className="text-xs text-red-500 mt-1">* 1개 이상의 창고를 선택하거나 전체 공용을 선택하세요.</p>}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-bold text-gray-700 dark:text-gray-300">제품명 *</label>
                    <input required value={bomForm.product_name} onChange={e => setBomForm(f => ({ ...f, product_name: e.target.value }))} className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" placeholder="예: 스마트 의자 A형" />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-gray-700 dark:text-gray-300">제품 코드</label>
                    <input value={bomForm.product_code} onChange={e => setBomForm(f => ({ ...f, product_code: e.target.value }))} className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" placeholder="예: CHAIR-A001" />
                  </div>
                </div>
                <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-sm font-bold text-gray-700 dark:text-gray-300">투입 자재 (1개 생산 기준)</label>
                    <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: [...f.materials, { name: '', qty: '', unit: 'kg' }] }))}
                      className="text-xs text-indigo-600 font-bold bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors"><Plus className="w-3 h-3" />자재 열 추가</button>
                  </div>
                  <div className="space-y-2">
                    {bomForm.materials.map((m, i) => (
                      <div key={i} className="flex gap-2 items-center bg-white dark:bg-neutral-900 p-2 rounded-lg border border-gray-200 dark:border-neutral-700 shadow-sm">
                        <input placeholder="자재명 (정확히 입력)" value={m.name} onChange={e => { const ms = [...bomForm.materials]; ms[i].name = e.target.value; setBomForm(f => ({ ...f, materials: ms })); }}
                          className="flex-1 px-3 py-2 border-none rounded text-sm bg-transparent focus:ring-1 focus:ring-indigo-500 outline-none" />
                        <div className="w-px h-6 bg-gray-200"></div>
                        <input placeholder="수량" type="number" step="0.01" value={m.qty} onChange={e => { const ms = [...bomForm.materials]; ms[i].qty = e.target.value; setBomForm(f => ({ ...f, materials: ms })); }}
                          className="w-20 px-3 py-2 border-none rounded text-sm bg-transparent text-right font-medium focus:ring-1 focus:ring-indigo-500 outline-none" />
                        <select value={m.unit} onChange={e => { const ms = [...bomForm.materials]; ms[i].unit = e.target.value; setBomForm(f => ({ ...f, materials: ms })); }}
                          className="w-20 px-2 py-2 border-none rounded text-sm bg-transparent font-medium text-gray-500 focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer">
                          {['kg', 'g', 'L', 'mL', '개', 'm', 'EA'].map(u => <option key={u}>{u}</option>)}
                        </select>
                        {bomForm.materials.length > 1 && <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: f.materials.filter((_, j) => j !== i) }))} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"><X className="w-4 h-4" /></button>}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3 pt-4">
                  <button type="button" onClick={() => setShowBomForm(false)} className="flex-1 py-3 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors">취소</button>
                  <button type="submit" className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-[0.98]">BOM 등록 확정</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 생산지시 모달 */}
        {showOrderForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
              <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
                <h2 className="font-bold text-lg flex items-center gap-2"><Plus className="w-5 h-5 text-indigo-500"/> 생산지시 발령</h2>
                <button onClick={() => setShowOrderForm(false)} className="p-1 hover:bg-gray-200 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
              </div>
              <form onSubmit={handleOrderCreate} className="p-5 space-y-4">
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">대상 창고 지정 *</label>
                  <select required value={orderForm.warehouse_id} onChange={e => setOrderForm(f => ({ ...f, warehouse_id: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-gray-50 dark:bg-neutral-800 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer">
                    <option value="">-- 창고 선택 --</option>
                    {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                  <p className="text-xs text-gray-500 mt-1 pl-1">* 이 창고에서 자재가 출고되고 완성품이 입고됩니다.</p>
                </div>
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">생산할 제품 (BOM 선택) *</label>
                  <select required value={orderForm.bom_id} 
                    onChange={e => {
                      const selBom = boms.find(b => b.id === e.target.value);
                      setOrderForm(f => ({ ...f, bom_id: e.target.value, warehouse_id: selBom?.warehouse_id || f.warehouse_id }));
                    }}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none">
                    <option value="">BOM을 선택하세요</option>
                    {boms.map(b => <option key={b.id} value={b.id}>[{b.warehouse_name || '미지정'}] {b.product_name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">생산 수량 *</label>
                    <input required type="number" min="1" value={orderForm.qty} onChange={e => setOrderForm(f => ({ ...f, qty: e.target.value }))}
                      className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-indigo-600" placeholder="예: 100" />
                  </div>
                  <div>
                    <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">완료 목표일 *</label>
                    <input required type="date" value={orderForm.planned_date} onChange={e => setOrderForm(f => ({ ...f, planned_date: e.target.value }))}
                      className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </div>
                </div>
                
                {orderForm.bom_id && (() => {
                  const bom = boms.find(b => b.id === orderForm.bom_id);
                  if (!bom || !orderForm.qty) return null;
                  return (
                    <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-100 dark:border-blue-800">
                      <p className="text-sm font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-1">📊 필요 자재 역산 결과 ({orderForm.qty}개 기준)</p>
                      <div className="grid grid-cols-2 gap-2">
                        {bom.materials?.map((m: any, i: number) => (
                          <div key={i} className="text-xs bg-white dark:bg-neutral-800 px-2 py-1.5 rounded shadow-sm border border-blue-50 dark:border-neutral-700">
                            <span className="text-gray-500">{m.name}:</span> <strong className="text-gray-900 dark:text-white ml-1">{m.qty * Number(orderForm.qty)}{m.unit}</strong>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                <div className="flex gap-3 pt-4">
                  <button type="button" onClick={() => setShowOrderForm(false)} className="flex-1 py-3 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors">취소</button>
                  <button type="submit" className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-[0.98]">지시 확정하기</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}

export default function ProductionModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <ProductionContent />
    </Suspense>
  );
}
