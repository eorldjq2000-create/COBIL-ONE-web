"use client";
import React, { useState, useEffect, Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, where, orderBy, getDocs, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore';
import { Box, Plus, X, ChevronRight, Package, Layers, AlertCircle, CheckCircle2, Lock } from "lucide-react";
import { toast } from 'sonner';
import { useSearchParams, useRouter } from 'next/navigation';

function ProductionContent() {
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewProduction !== false;
  
  const tab = (searchParams.get('tab') as 'bom' | 'orders') || 'bom';
  const switchTab = (t: string) => router.push(`/production?tab=${t}`, { scroll: false });
  const [boms, setBoms] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showBomForm, setShowBomForm] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [expandedBom, setExpandedBom] = useState<string | null>(null);

  // BOM 폼
  const [bomForm, setBomForm] = useState({ product_name: '', product_code: '', unit: '개', materials: [{ name: '', qty: '', unit: 'kg' }] });
  // 생산지시 폼
  const [orderForm, setOrderForm] = useState({ bom_id: '', bom_name: '', qty: '', planned_date: '', memo: '' });

  useEffect(() => { if (appUser?.company_code) { loadBoms(); loadOrders(); } }, [appUser]);

  const loadBoms = async () => {
    const cc = appUser!.company_code;
    const snap = await getDocs(collection(db, 'Companies', cc, 'BOM'));
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
    setBoms(data);
    setLoading(false);
  };

  const loadOrders = async () => {
    const cc = appUser!.company_code;
    const snap = await getDocs(collection(db, 'Companies', cc, 'ProductionOrders'));
    const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
    setOrders(data);
  };

  const handleBomAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const validMaterials = bomForm.materials.filter(m => m.name && m.qty);
    if (!bomForm.product_name || validMaterials.length === 0) { toast.error('제품명과 최소 1개 자재를 입력해주세요.'); return; }
    try {
      const cc = appUser!.company_code;
      await addDoc(collection(db, 'Companies', cc, 'BOM'), {
        product_name: bomForm.product_name,
        product_code: bomForm.product_code,
        unit: bomForm.unit,
        materials: validMaterials.map(m => ({ name: m.name, qty: Number(m.qty), unit: m.unit })),
        created_at: serverTimestamp(),
        created_by: appUser!.uid,
      });
      toast.success('BOM이 등록되었습니다.');
      setShowBomForm(false);
      setBomForm({ product_name: '', product_code: '', unit: '개', materials: [{ name: '', qty: '', unit: 'kg' }] });
      loadBoms();
    } catch (e) { console.error(e); toast.error('등록 실패'); }
  };

  const handleOrderCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderForm.bom_id || !orderForm.qty || !orderForm.planned_date) { toast.error('필수 항목을 입력해주세요.'); return; }
    const bom = boms.find(b => b.id === orderForm.bom_id);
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
        memo: orderForm.memo,
        required_materials: requiredMaterials,
        status: 'PLANNED',
        created_at: serverTimestamp(),
        created_by: appUser!.uid,
        creator_name: appUser!.name || '관리자',
      });
      toast.success('생산지시가 등록되었습니다. 소요량이 자동 계산되었습니다.');
      setShowOrderForm(false);
      setOrderForm({ bom_id: '', bom_name: '', qty: '', planned_date: '', memo: '' });
      loadOrders();
    } catch (e) { console.error(e); toast.error('등록 실패'); }
  };

  const handleStatusChange = async (id: string, status: string) => {
    const next = status === 'PLANNED' ? 'IN_PROGRESS' : status === 'IN_PROGRESS' ? 'COMPLETED' : null;
    if (!next) return;
    const cc = appUser!.company_code;
    await updateDoc(doc(db, 'Companies', cc, 'ProductionOrders', id), { status: next, updated_at: serverTimestamp() });
    toast.success('생산 상태가 변경되었습니다.');
    loadOrders();
  };

  const STATUS_MAP: Record<string, string> = { PLANNED: '계획', IN_PROGRESS: '생산중', COMPLETED: '완료' };
  const STATUS_COLOR: Record<string, string> = { PLANNED: 'bg-gray-100 text-gray-600', IN_PROGRESS: 'bg-yellow-100 text-yellow-700', COMPLETED: 'bg-green-100 text-green-700' };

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
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <Box className="text-indigo-500" /> 생산 & 다단계 BOM
          </h1>
          <div className="flex gap-2">
            <button onClick={() => setShowBomForm(true)} className="flex items-center gap-2 px-4 py-2 border border-indigo-600 text-indigo-600 hover:bg-indigo-50 rounded-lg text-sm font-medium">
              <Layers className="w-4 h-4" /> BOM 등록
            </button>
            <button onClick={() => setShowOrderForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
              <Plus className="w-4 h-4" /> 생산지시
            </button>
          </div>
        </div>

        {/* 탭 */}
        <div className="flex gap-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg w-fit">
          {(['bom', 'orders'] as const).map(t => (
            <button key={t} onClick={() => switchTab(t)}
              className={`px-5 py-2 rounded-md text-sm font-medium transition ${tab === t ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500 hover:text-gray-700'}`}>
              {t === 'bom' ? '📋 BOM 목록' : '🏭 생산지시 현황'}
            </button>
          ))}
        </div>

        {/* BOM 목록 */}
        {tab === 'bom' && (
          <div className="space-y-3">
            {loading ? <div className="py-8 text-center text-gray-400">불러오는 중...</div> :
              boms.length === 0 ? <div className="py-8 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border">BOM이 없습니다. 먼저 BOM을 등록하세요.</div> :
              boms.map(bom => (
                <div key={bom.id} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
                  <button className="w-full flex items-center justify-between p-4 hover:bg-gray-50 dark:hover:bg-neutral-800/50"
                    onClick={() => setExpandedBom(expandedBom === bom.id ? null : bom.id)}>
                    <div className="flex items-center gap-3">
                      <Package className="w-5 h-5 text-indigo-500" />
                      <div className="text-left">
                        <p className="font-semibold text-gray-900 dark:text-white">{bom.product_name}</p>
                        <p className="text-xs text-gray-400">{bom.product_code} · {bom.materials?.length || 0}개 자재</p>
                      </div>
                    </div>
                    <ChevronRight className={`w-4 h-4 text-gray-400 transition ${expandedBom === bom.id ? 'rotate-90' : ''}`} />
                  </button>
                  {expandedBom === bom.id && (
                    <div className="border-t border-gray-100 dark:border-neutral-800 p-4">
                      <p className="text-xs font-semibold text-gray-400 uppercase mb-2">투입 자재 목록</p>
                      <div className="space-y-1">
                        {bom.materials?.map((m: any, i: number) => (
                          <div key={i} className="flex justify-between text-sm py-1 border-b border-gray-50 dark:border-neutral-800">
                            <span className="text-gray-700 dark:text-gray-300">{m.name}</span>
                            <span className="font-medium text-indigo-600">{m.qty} {m.unit}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))
            }
          </div>
        )}

        {/* 생산지시 목록 */}
        {tab === 'orders' && (
          <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3 text-left">제품명</th>
                  <th className="px-4 py-3 text-center">계획수량</th>
                  <th className="px-4 py-3 text-left">계획일</th>
                  <th className="px-4 py-3 text-center">상태</th>
                  <th className="px-4 py-3 text-center">진행</th>
                  <th className="px-4 py-3 text-left">소요량 역산</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                {orders.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-gray-400">생산지시 없음</td></tr>
                ) : orders.map(o => (
                  <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">{o.product_name}</td>
                    <td className="px-4 py-3 text-center">{o.planned_qty}</td>
                    <td className="px-4 py-3 text-gray-500">{o.planned_date}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[o.status] || ''}`}>{STATUS_MAP[o.status] || o.status}</span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {o.status !== 'COMPLETED' && (
                        <button onClick={() => handleStatusChange(o.id, o.status)} className="text-xs text-indigo-600 hover:underline">
                          {o.status === 'PLANNED' ? '생산 시작 →' : '완료 처리 →'}
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {o.required_materials?.map((m: any, i: number) => (
                        <span key={i} className="mr-2">{m.name}: <b>{m.required_qty}{m.unit}</b></span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* BOM 등록 모달 */}
        {showBomForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-neutral-800">
                <h2 className="font-bold text-lg">BOM (자재명세서) 등록</h2>
                <button onClick={() => setShowBomForm(false)}><X className="w-5 h-5 text-gray-400" /></button>
              </div>
              <form onSubmit={handleBomAdd} className="p-5 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">제품명 *</label>
                    <input required value={bomForm.product_name} onChange={e => setBomForm(f => ({ ...f, product_name: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: 스마트 의자 A형" />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">제품 코드</label>
                    <input value={bomForm.product_code} onChange={e => setBomForm(f => ({ ...f, product_code: e.target.value }))} className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: CHAIR-A001" />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">투입 자재 (1개 생산 기준)</label>
                    <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: [...f.materials, { name: '', qty: '', unit: 'kg' }] }))}
                      className="text-xs text-indigo-600 font-medium flex items-center gap-1"><Plus className="w-3 h-3" />자재 추가</button>
                  </div>
                  <div className="space-y-2">
                    {bomForm.materials.map((m, i) => (
                      <div key={i} className="flex gap-2">
                        <input placeholder="자재명" value={m.name} onChange={e => { const ms = [...bomForm.materials]; ms[i].name = e.target.value; setBomForm(f => ({ ...f, materials: ms })); }}
                          className="flex-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                        <input placeholder="수량" type="number" value={m.qty} onChange={e => { const ms = [...bomForm.materials]; ms[i].qty = e.target.value; setBomForm(f => ({ ...f, materials: ms })); }}
                          className="w-24 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                        <select value={m.unit} onChange={e => { const ms = [...bomForm.materials]; ms[i].unit = e.target.value; setBomForm(f => ({ ...f, materials: ms })); }}
                          className="w-20 px-2 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                          {['kg', 'g', 'L', 'mL', '개', 'm', 'EA'].map(u => <option key={u}>{u}</option>)}
                        </select>
                        {bomForm.materials.length > 1 && <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: f.materials.filter((_, j) => j !== i) }))}><X className="w-4 h-4 text-red-400" /></button>}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowBomForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">BOM 등록</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 생산지시 모달 */}
        {showOrderForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b">
                <h2 className="font-bold text-lg">생산지시 등록</h2>
                <button onClick={() => setShowOrderForm(false)}><X className="w-5 h-5 text-gray-400" /></button>
              </div>
              <form onSubmit={handleOrderCreate} className="p-5 space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">제품 (BOM 선택) *</label>
                  <select required value={orderForm.bom_id} onChange={e => setOrderForm(f => ({ ...f, bom_id: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                    <option value="">BOM을 선택하세요</option>
                    {boms.map(b => <option key={b.id} value={b.id}>{b.product_name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">생산 수량 *</label>
                  <input required type="number" min="1" value={orderForm.qty} onChange={e => setOrderForm(f => ({ ...f, qty: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" placeholder="예: 100" />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">완료 계획일 *</label>
                  <input required type="date" value={orderForm.planned_date} onChange={e => setOrderForm(f => ({ ...f, planned_date: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                </div>
                {orderForm.bom_id && (() => {
                  const bom = boms.find(b => b.id === orderForm.bom_id);
                  if (!bom || !orderForm.qty) return null;
                  return (
                    <div className="bg-indigo-50 dark:bg-indigo-900/20 rounded-lg p-3">
                      <p className="text-xs font-semibold text-indigo-600 mb-1">📊 자동 소요량 역산 결과 ({orderForm.qty}개 기준)</p>
                      {bom.materials?.map((m: any, i: number) => (
                        <p key={i} className="text-xs text-gray-600 dark:text-gray-400">{m.name}: {m.qty * Number(orderForm.qty)} {m.unit}</p>
                      ))}
                    </div>
                  );
                })()}
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowOrderForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">지시 등록</button>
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
