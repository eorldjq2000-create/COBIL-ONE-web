"use client";
import React, { useState, useEffect, Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import {
  collection, query, where, orderBy, getDocs, addDoc, updateDoc,
  doc, serverTimestamp, onSnapshot, writeBatch, deleteDoc
} from 'firebase/firestore';
import { CreditCard, Plus, Search, ArrowRight, Package, ClipboardList, TrendingUp, X, FileCheck, Mail, CheckCircle2, XCircle, Clock, Lock, AlertCircle, Building2, ChevronUp, ChevronDown, Camera, Download, FileText, Upload, Coins, Trash2, History } from "lucide-react";
import { toast } from 'sonner';
import { useSearchParams, useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { parseExcelFile, downloadModuleExcelTemplate } from '@/lib/excelUtils';

type OrderStatus = 'QUOTE' | 'ORDER' | 'SHIPPING' | 'DELIVERED' | 'CANCELED';
const STATUS_LABELS: Record<OrderStatus, { label: string; color: string }> = {
  QUOTE:     { label: '견적',    color: 'bg-gray-100 text-gray-600' },
  ORDER:     { label: '주문확정', color: 'bg-blue-100 text-blue-700' },
  SHIPPING:  { label: '출하중',  color: 'bg-yellow-100 text-yellow-700' },
  DELIVERED: { label: '납품완료', color: 'bg-green-100 text-green-700' },
  CANCELED:  { label: '취소',    color: 'bg-red-100 text-red-700' },
};
const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  QUOTE: 'ORDER', ORDER: 'SHIPPING', SHIPPING: 'DELIVERED',
};

function SalesContent() {
  const { appUser, currentViewBranchId } = useAuth();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hasCustomPermission = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewSales !== false;
  const canWrite = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canWriteSales !== false;
  const canApproveOrders = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canApproveOrders === true;
  
  const tab = (searchParams.get('tab') as 'sales' | 'orders' | 'order-approvals' | 'approved-orders' | 'collections') || 'sales';
  const switchTab = (t: string) => router.push(`/sales?tab=${t}`, { scroll: false });
  const [salesOrders, setSalesOrders] = useState<any[]>([]);
  const [inventoryOrders, setInventoryOrders] = useState<any[]>([]);
  const [inventoryAlarms, setInventoryAlarms] = useState<any[]>([]);
  const [allItems, setAllItems] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showCollectionForm, setShowCollectionForm] = useState(false);
  const [colForm, setColForm] = useState({ client: '', amount: '', date: new Date().toISOString().slice(0, 10), memo: '', method: '통장입금' });
  const [isSubmittingCollection, setIsSubmittingCollection] = useState(false);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [form, setForm] = useState({ client: '', title: '', amount: '', memo: '', type: 'SALE' as 'SALE' | 'PURCHASE' });
  // 발주 신청 폼
  const [selectedItemKey, setSelectedItemKey] = useState('');
  const [orderQty, setOrderQty] = useState<number | ''>('');
  const [selectedClient, setSelectedClient] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // OCR 상태
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [ocrImage, setOcrImage] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrParsed, setOcrParsed] = useState({ client: '', title: '', amount: '', memo: '' });

  // 현재 필터링할 지점 ID 구하기 (HQ/ALL 이면 undefined)
  const getFilterBranch = () => {
    if (appUser?.role === 'master' || appUser?.branch === 'HQ' || appUser?.branch === '본사' || appUser?.rank === '대표' || appUser?.rank === '이사' || appUser?.rank === '부장') {
      return (currentViewBranchId === 'ALL' || currentViewBranchId === 'HQ' || !currentViewBranchId) ? null : currentViewBranchId;
    }
    return appUser?.branch || '본사';
  };

  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  const toggleBranch = (branch: string) => setExpandedBranches(prev => ({ ...prev, [branch]: !prev[branch] }));

  const BranchSection = ({ branch, count, children }: { branch: string, count: number, children: React.ReactNode }) => {
    const isExpanded = expandedBranches[branch] !== false;
    return (
      <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden mb-4 bg-white dark:bg-neutral-900">
        <button
          onClick={() => toggleBranch(branch)}
          className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Building2 className="w-4 h-4 text-indigo-500" />
            <span className="font-bold text-gray-800 dark:text-gray-100">{branch}</span>
            <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{count}건</span>
          </div>
          {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
        </button>
        {isExpanded && <div>{children}</div>}
      </div>
    );
  };

  useEffect(() => {
    if (appUser?.company_code) {
      loadSalesOrders();
      loadInventoryOrders();
      loadClientsAndItems();
      loadInventoryAlarms();
      loadCollections();
    }
  }, [appUser, currentViewBranchId]);

  const loadCollections = async () => {
    if (!appUser?.company_code) return;
    try {
      const cc = appUser.company_code;
      const snap = await getDocs(collection(db, 'Companies', cc, 'Collections'));
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a: any, b: any) => {
        const da = a.date || '';
        const db = b.date || '';
        return db.localeCompare(da);
      });
      setCollections(data);
    } catch (e) {
      console.error("Failed to load collections", e);
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colForm.client || !colForm.amount || !colForm.date) {
      toast.error('필수 항목을 입력해주세요.');
      return;
    }
    setIsSubmittingCollection(true);
    try {
      const cc = appUser!.company_code;
      await addDoc(collection(db, 'Companies', cc, 'Collections'), {
        client: colForm.client,
        amount: Number(colForm.amount),
        date: colForm.date,
        method: colForm.method,
        memo: colForm.memo,
        created_by: appUser!.uid,
        creator_name: appUser!.user_name || '관리자',
        created_at: serverTimestamp()
      });
      toast.success('수금 기록이 성공적으로 등록되었습니다.');
      setShowCollectionForm(false);
      setColForm({ client: '', amount: '', date: new Date().toISOString().slice(0, 10), memo: '', method: '통장입금' });
      await loadCollections();
    } catch (e) {
      console.error(e);
      toast.error('등록 실패');
    } finally {
      setIsSubmittingCollection(false);
    }
  };

  const handleDeleteCollection = async (id: string) => {
    if (!confirm('이 수금 기록을 삭제하시겠습니까?')) return;
    try {
      const cc = appUser!.company_code;
      await deleteDoc(doc(db, 'Companies', cc, 'Collections', id));
      toast.success('수금 기록이 삭제되었습니다.');
      await loadCollections();
    } catch (e) {
      console.error(e);
      toast.error('삭제 실패');
    }
  };

  const clientReceivables = React.useMemo(() => {
    const map: Record<string, { totalSales: number; totalCollected: number }> = {};
    clients.forEach(c => {
      map[c.name] = { totalSales: 0, totalCollected: 0 };
    });
    salesOrders.forEach(o => {
      if (o.type === 'SALE' && o.status !== 'CANCELED') {
        const clientName = o.client || '기타';
        if (!map[clientName]) map[clientName] = { totalSales: 0, totalCollected: 0 };
        map[clientName].totalSales += o.amount || 0;
      }
    });
    collections.forEach(c => {
      const clientName = c.client || '기타';
      if (!map[clientName]) map[clientName] = { totalSales: 0, totalCollected: 0 };
      map[clientName].totalCollected += c.amount || 0;
    });
    return Object.entries(map).map(([name, data]) => ({
      name,
      totalSales: data.totalSales,
      totalCollected: data.totalCollected,
      receivable: data.totalSales - data.totalCollected
    })).sort((a, b) => b.receivable - a.receivable);
  }, [clients, salesOrders, collections]);

  const loadSalesOrders = async () => {
    setLoading(true);
    try {
      const cc = appUser!.company_code;
      const bFilter = getFilterBranch();
      let q = collection(db, 'Companies', cc, 'SalesOrders') as any;
      if (bFilter) q = query(q, where('branch_id', '==', bFilter));
      
      const snap = await getDocs(q);
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setSalesOrders(data);
    } catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const loadInventoryOrders = () => {
    const cc = appUser!.company_code;
    const bFilter = getFilterBranch();
    let q = collection(db, 'Companies', cc, 'Orders') as any;
    if (bFilter) q = query(q, where('branch_id', '==', bFilter));

    onSnapshot(q, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() })) as any[];
      data.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setInventoryOrders(data);
    });
  };

  const loadInventoryAlarms = () => {
    const cc = appUser!.company_code;
    const bFilter = getFilterBranch();
    let q = query(collection(db, 'Companies', cc, 'Inventory_Transactions'), where('is_alarm', '==', true));
    if (bFilter) {
      q = query(collection(db, 'Companies', cc, 'Inventory_Transactions'), where('is_alarm', '==', true), where('branch_id', '==', bFilter));
    }
    onSnapshot(q, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setInventoryAlarms(data);
    });
  };

  const loadClientsAndItems = async () => {
    const cc = appUser!.company_code;
    // 거래처
    onSnapshot(query(collection(db, 'Companies', cc, 'Clients')), snap => {
      setClients(snap.docs.map(d => ({ id: d.id, name: d.data().client_name, email: d.data().email })));
    });
    // 재고 품목 (창고 리스트 및 소속 자재 품목들을 Promise.all 병렬화)
    try {
      const listsSnap = await getDocs(query(collection(db, 'Companies', cc, 'Inventory_Lists')));
      const listsDocs = listsSnap.docs;

      // 모든 창고의 품목 서브컬렉션을 한꺼번에 병렬로 가져옵니다.
      const itemSnaps = await Promise.all(
        listsDocs.map(ld => getDocs(collection(db, 'Companies', cc, 'Lists', ld.id, 'Items')))
      );

      const items: any[] = [];
      listsDocs.forEach((ld, idx) => {
        const snap = itemSnaps[idx];
        snap.forEach(id => items.push({ list_id: ld.id, item_id: id.id, ...id.data() }));
      });

      setAllItems(items.sort((a, b) => (a.item_name || '').localeCompare(b.item_name || '')));
    } catch (err) {
      console.error("Sales loadClientsAndItems error:", err);
    }
  };

  const handleCreateSalesOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.client || !form.title || !form.amount) { toast.error('필수 항목을 입력해주세요.'); return; }
    try {
      const cc = appUser!.company_code;
      await addDoc(collection(db, 'Companies', cc, 'SalesOrders'), {
        ...form, amount: Number(form.amount), status: 'PENDING', branch_id: appUser!.branch || '본사',
        created_by: appUser!.uid, creator_name: appUser!.user_name || '관리자',
        created_at: serverTimestamp()
      });
      toast.success('주문이 등록되었습니다.');
      setShowForm(false);
      setForm({ client: '', title: '', amount: '', memo: '', type: 'SALE' });
      loadSalesOrders();
    } catch (e) { console.error(e); toast.error('등록 실패'); }
  };


  const handleSalesExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
        const type = String(row['구분'] || row['type'] || 'SALE').trim();
        const client = String(row['거래처명'] || row['client'] || '').trim();
        const title = String(row['주문명'] || row['title'] || '').trim();
        const amount = Number(row['금액'] || row['amount']) || 0;
        const status = String(row['상태'] || row['status'] || 'PENDING').trim();
        const memo = String(row['메모'] || row['memo'] || '').trim();

        if (client && title && amount > 0) {
          const docRef = doc(collection(db, 'Companies', cc, 'SalesOrders'));
          batch.set(docRef, {
            type,
            client,
            title,
            amount,
            status,
            memo,
            branch_id: appUser!.branch || '본사',
            created_by: appUser!.uid,
            creator_name: appUser!.user_name || '관리자',
            created_at: serverTimestamp(),
            source: 'EXCEL'
          });
          successCount++;
        }
      });
      
      if (successCount > 0) {
        await batch.commit();
        toast.success(`총 ${successCount}건의 데이터가 성공적으로 업로드되었습니다.`);
        loadSalesOrders();
      } else {
        toast.error("유효한 데이터(거래처명, 주문명, 금액)를 찾을 수 없습니다.");
      }
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱 중 오류가 발생했습니다.");
    }
  };

  const handleSalesStatusChange = async (id: string, currentStatus: OrderStatus) => {
    const next = NEXT_STATUS[currentStatus];
    if (!next) return;
    const cc = appUser!.company_code;
    await updateDoc(doc(db, 'Companies', cc, 'SalesOrders', id), { status: next, updated_at: serverTimestamp() });
    toast.success(`"${STATUS_LABELS[next].label}"(으)로 변경되었습니다.`);
    loadSalesOrders();
  };

  const handleSubmitInventoryOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemKey || !orderQty || !selectedClient.trim()) return;
    const [listId, itemId] = selectedItemKey.split('|');
    const item = allItems.find(i => i.list_id === listId && i.item_id === itemId);
    if (!item) { toast.error('자재 정보를 찾을 수 없습니다.'); return; }
    setIsSubmitting(true);
    try {
      const now = new Date().toISOString();
      await addDoc(collection(db, 'Companies', appUser!.company_code, 'Orders'), {
        company_code: appUser!.company_code, list_id: listId, item_id: itemId,
        item_name: item.item_name, sku_code: item.sku_code || '', unit: item.unit || '개',
        quantity: Number(orderQty), target_client: selectedClient.trim(),
        requester_uid: appUser!.uid, requester_name: appUser!.user_name,
        requester_rank: appUser!.rank || '사원', status: 'PENDING',
        created_at: serverTimestamp(), month: now.slice(0, 7), date: now.slice(0, 10),
      });
      toast.success('발주 기안이 상신되었습니다.');
      setSelectedItemKey(''); setOrderQty(''); setSelectedClient('');
    } catch { toast.error('발주 기안 상신에 실패했습니다.'); } finally { setIsSubmitting(false); }
  };

  // OCR 실행
  const handleOcr = async () => {
    if (!ocrImage) return;
    setOcrLoading(true);
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('kor+eng');
      const { data: { text } } = await worker.recognize(ocrImage);
      await worker.terminate();
      setOcrText(text);
      // 간단한 파싱: 숫자 패턴으로 금액 추출
      const amountMatch = text.match(/([\d,]+)\s*원/);
      const amount = amountMatch ? amountMatch[1].replace(/,/g, '') : '';
      setOcrParsed(prev => ({ ...prev, amount, memo: text.slice(0, 100) }));
      toast.success('OCR 인식이 완료되었습니다. 내용을 확인하고 수정해주세요.');
    } catch (e) {
      console.error(e);
      toast.error('OCR 처리 중 오류가 발생했습니다.');
    } finally {
      setOcrLoading(false);
    }
  };

  // OCR 결과로 주문 등록
  const handleOcrRegister = async () => {
    if (!ocrParsed.client || !ocrParsed.title || !ocrParsed.amount) {
      toast.error('필수 항목(거래처, 제목, 금액)을 입력해주세요.'); return;
    }
    try {
      const cc = appUser!.company_code;
      await addDoc(collection(db, 'Companies', cc, 'SalesOrders'), {
        ...ocrParsed, amount: Number(ocrParsed.amount), status: 'PENDING',
        type: 'PURCHASE', branch_id: appUser!.branch || '본사',
        created_by: appUser!.uid, creator_name: appUser!.user_name || '관리자',
        created_at: serverTimestamp(), source: 'OCR',
      });
      toast.success('영수증 데이터가 구매 내역으로 등록되었습니다.');
      setShowOcrModal(false);
      setOcrImage(null); setOcrText(''); setOcrParsed({ client: '', title: '', amount: '', memo: '' });
      loadSalesOrders();
    } catch (e) { toast.error('등록 실패'); }
  };

  // 엑셀 다운로드
  const downloadSalesExcel = () => {
    const rows = filtered.map(o => ({
      거래처: o.client,
      제목: o.title,
      유형: o.type === 'SALE' ? '영업' : '구매',
      금액: o.amount,
      상태: o.status,
      메모: o.memo || '',
      등록일: o.created_at?.toDate?.()?.toLocaleDateString('ko-KR') || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '영업구매주문');
    XLSX.writeFile(wb, `영업구매_${new Date().toISOString().slice(0,10)}.xlsx`);
    toast.success('엑셀 파일이 다운로드되었습니다.');
  };

  const handleApproveOrder = async (orderId: string, action: 'APPROVED' | 'REJECTED') => {
    try {
      await updateDoc(doc(db, 'Companies', appUser!.company_code, 'Orders', orderId), {
        status: action, approved_by: appUser!.user_name || '관리자', updated_at: serverTimestamp()
      });
      toast.success(action === 'APPROVED' ? '발주가 승인되었습니다.' : '발주가 반려되었습니다.');
    } catch (e) {
      console.error(e);
      toast.error('승인 처리 실패');
    }
  };

  const handleSendGroupEmail = async (clientName: string, clientOrders: any[]) => {
    const clientEmail = clients.find(c => c.name === clientName)?.email || '';
    const subject = encodeURIComponent(`[발주서] ${clientName} 발주 요청 건`);
    const toParam = clientEmail ? `&to=${encodeURIComponent(clientEmail)}` : '';
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1${toParam}&su=${subject}`;
    try {
      const rows = clientOrders.map((o, i) => `<tr><td style="border:1px solid #ddd;padding:8px">${i+1}</td><td style="border:1px solid #ddd;padding:8px">${o.item_name}</td><td style="border:1px solid #ddd;padding:8px">${o.quantity}</td><td style="border:1px solid #ddd;padding:8px">${o.unit}</td></tr>`).join('');
      const html = `<div><h2>발주서</h2><table style="border-collapse:collapse;width:100%"><thead><tr><th style="border:1px solid #ddd;padding:8px;background:#1e3a5f;color:white">No</th><th style="border:1px solid #ddd;padding:8px;background:#1e3a5f;color:white">품명</th><th style="border:1px solid #ddd;padding:8px;background:#1e3a5f;color:white">수량</th><th style="border:1px solid #ddd;padding:8px;background:#1e3a5f;color:white">단위</th></tr></thead><tbody>${rows}</tbody></table></div>`;
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([clientName], { type: 'text/plain' }) })]);
      toast.success('발주서가 클립보드에 복사되었습니다. Gmail 창에 붙여넣기 하세요.');
    } catch { }
    window.open(gmailUrl, '_blank');
  };

  const TABS = [
    { key: 'sales',           label: '📊 영업/구매 주문', show: true },
    { key: 'collections',     label: '💰 수금/미수금 관리', show: true },
    { key: 'orders',          label: '📋 발주 신청함', show: true },
    { key: 'order-approvals', label: '✅ 발주 결재함', show: canApproveOrders },
    { key: 'approved-orders', label: '📦 확정 발주 관리', show: canApproveOrders },
  ].filter(t => t.show);

  const totalSale = salesOrders.filter(o => o.type === 'SALE' && o.status !== 'CANCELED').reduce((s, o) => s + (o.amount || 0), 0);
  const pendingCount = inventoryOrders.filter(o => o.status === 'PENDING').length;
  const filtered = salesOrders.filter(o => {
    const ms = o.client?.includes(search) || o.title?.includes(search);
    const mf = filterStatus === 'ALL' || o.status === filterStatus;
    return ms && mf;
  });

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
    <SubscriptionGuard moduleId="sales">
      <div className="p-6 max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
            <CreditCard className="text-indigo-500" /> 영업 & 구매 사이클
          </h1>
          <div className="flex items-center gap-2">
            {tab === 'sales' && (
              <>
                <button onClick={downloadSalesExcel} className="flex items-center gap-2 px-3 py-2 border border-green-600 text-green-600 hover:bg-green-50 rounded-lg text-sm font-medium transition-colors">
                  <Download className="w-4 h-4" /> 엑셀
                </button>
                <button onClick={() => setShowOcrModal(true)} className="flex items-center gap-2 px-3 py-2 border border-orange-500 text-orange-500 hover:bg-orange-50 rounded-lg text-sm font-medium transition-colors">
                  <Camera className="w-4 h-4" /> 영수증 OCR
                </button>
              </>
            )}
            {tab === 'sales' && canWrite && (
              <button onClick={() => setShowForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">
                <Plus className="w-4 h-4" /> 주문 등록
              </button>
            )}
            {tab === 'collections' && canWrite && (
              <button onClick={() => setShowCollectionForm(true)} className="flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-medium">
                <Plus className="w-4 h-4" /> 수금 등록
              </button>
            )}
          </div>
        </div>

        {/* 탭 */}
        <div className="flex gap-1 bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg flex-wrap">
          {TABS.map(t => (
            <button key={t.key} onClick={() => switchTab(t.key as any)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition flex items-center gap-1 ${tab === t.key ? 'bg-white dark:bg-neutral-900 shadow text-indigo-600' : 'text-gray-500 hover:text-gray-700'}`}>
              {t.label}
              {t.key === 'order-approvals' && pendingCount > 0 && (
                <span className="ml-1 px-1.5 py-0.5 bg-red-500 text-white rounded-full text-xs">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>

                {/* 공통 스마트 알림 패널 (주문 탭에서만 노출) */}
        {tab === 'sales' && inventoryAlarms.length > 0 && (
          <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-xl border border-red-200 dark:border-red-900/30">
            <h3 className="text-red-700 dark:text-red-400 font-bold flex items-center gap-2 mb-3">
              <AlertCircle className="w-5 h-5" /> 스마트 알림 (부족 재고 / 유통기한 임박)
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-2">
              {inventoryAlarms.map(alarm => {
                const item = allItems.find(i => i.item_id === alarm.item_id);
                return (
                  <div key={alarm.id} className="flex items-center justify-between bg-white dark:bg-neutral-900 p-3 rounded-lg border border-red-100 dark:border-red-900/30">
                    <div>
                      <p className="font-medium text-neutral-900 dark:text-white">
                        {item?.item_name || alarm.item_name || alarm.item_id}
                        <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
                          {alarm.branch_id || '본사'}
                        </span>
                      </p>
                      <p className="text-xs text-red-600 dark:text-red-400 mt-1">{alarm.alarm_message || '이상 상태 감지'}</p>
                    </div>
                    <button 
                      onClick={() => {
                        if (item) setSelectedItemKey(`${item.list_id}|${item.item_id}`);
                        switchTab('orders');
                        toast.success('발주 폼에 자재가 세팅되었습니다. 수량과 거래처를 입력하세요.');
                      }}
                      className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg transition-colors shrink-0"
                    >
                      발주하기
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {(() => {
          const uniqueBranches = Array.from(new Set([
            ...salesOrders.map(o => o.branch_id || '본사'),
            ...inventoryOrders.map(o => o.branch_id || '본사')
          ]));
          const visibleBranches = getFilterBranch() ? [getFilterBranch()!] : uniqueBranches;
          return (
            <>

        {/* ===== TAB: 영업/구매 주문 ===== */}
        {tab === 'sales' && (
          <>
            <div className="grid grid-cols-3 gap-4">
              {[
                { label: '전체 건수', value: `${salesOrders.length}건`, icon: ClipboardList },
                { label: '총 매출액', value: `${totalSale.toLocaleString()}원`, icon: TrendingUp },
                { label: '총 매입액', value: `${salesOrders.filter(o=>o.type==='PURCHASE'&&o.status!=='CANCELED').reduce((s,o)=>s+(o.amount||0),0).toLocaleString()}원`, icon: Package },
              ].map(c => (
                <div key={c.label} className="bg-white dark:bg-neutral-900 rounded-xl p-4 border border-gray-200 dark:border-neutral-800 flex items-center gap-4">
                  <div className="p-3 rounded-lg bg-gray-50 dark:bg-neutral-800"><c.icon className="w-5 h-5 text-gray-500" /></div>
                  <div><p className="text-xs text-gray-500">{c.label}</p><p className="text-lg font-bold">{c.value}</p></div>
                </div>
              ))}
            </div>
            <div className="flex gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="거래처명, 품목명 검색..." className="w-full pl-9 pr-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
              </div>
              <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                <option value="ALL">전체 상태</option>
                {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
            <div className="space-y-4">
              {visibleBranches.map(branch => {
                const branchOrders = filtered.filter(o => (o.branch_id || '본사') === branch);
                return (
                  <BranchSection key={branch} branch={branch} count={branchOrders.length}>
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                        <tr><th className="px-4 py-3 text-left">구분</th><th className="px-4 py-3 text-left">거래처</th><th className="px-4 py-3 text-left">건명</th><th className="px-4 py-3 text-right">금액</th><th className="px-4 py-3 text-center">상태</th><th className="px-4 py-3 text-center">다음 단계</th></tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                        {loading ? <tr><td colSpan={6} className="py-8 text-center text-gray-400">로딩 중...</td></tr> :
                          branchOrders.length === 0 ? <tr><td colSpan={6} className="py-8 text-center text-gray-400">등록된 주문이 없습니다.</td></tr> :
                          branchOrders.map(order => {
                            const st = STATUS_LABELS[order.status as OrderStatus] || STATUS_LABELS.QUOTE;
                            const next = NEXT_STATUS[order.status as OrderStatus];
                            return (
                              <tr key={order.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                                <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-xs font-medium ${order.type === 'SALE' ? 'bg-blue-50 text-blue-700' : 'bg-orange-50 text-orange-700'}`}>{order.type === 'SALE' ? '매출' : '매입'}</span></td>
                                <td className="px-4 py-3 font-medium">{order.client}</td>
                                <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{order.title}</td>
                                <td className="px-4 py-3 text-right font-semibold">{(order.amount || 0).toLocaleString()}원</td>
                                <td className="px-4 py-3 text-center"><span className={`px-2.5 py-1 rounded-full text-xs font-medium ${st.color}`}>{st.label}</span></td>
                                <td className="px-4 py-3 text-center">
                                  {next ? <button onClick={() => handleSalesStatusChange(order.id, order.status)} className="flex items-center gap-1 mx-auto text-xs text-indigo-600 hover:text-indigo-800 font-medium">{STATUS_LABELS[next].label} <ArrowRight className="w-3 h-3" /></button> : <span className="text-xs text-gray-300">-</span>}
                                </td>
                              </tr>
                            );
                          })
                        }
                      </tbody>
                    </table>
                  </BranchSection>
                );
              })}
            </div>
          </>
        )}

        {/* ===== TAB: 발주 신청함 ===== */}
        {tab === 'orders' && (
          <div className="space-y-6">
            {/* 발주 폼 영역 */}
            <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-gray-200 dark:border-neutral-800">
              <h2 className="font-bold mb-4 flex items-center gap-2"><Plus className="w-4 h-4 text-indigo-500" />새 발주 기안</h2>
              <form onSubmit={handleSubmitInventoryOrder} className="flex flex-col md:flex-row gap-3 items-end">
                <div className="flex-1">
                  <label className="text-xs font-bold text-gray-500 mb-1 block">자재 선택 *</label>
                  <select required value={selectedItemKey} onChange={e => setSelectedItemKey(e.target.value)}
                    className="w-full p-2.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900">
                    <option value="">발주할 자재를 선택하세요</option>
                    {allItems.map(item => <option key={`${item.list_id}|${item.item_id}`} value={`${item.list_id}|${item.item_id}`}>{item.item_name} {item.sku_code ? `(${item.sku_code})` : ''}</option>)}
                  </select>
                </div>
                <div className="w-28">
                  <label className="text-xs font-bold text-gray-500 mb-1 block">수량 *</label>
                  <input type="number" min="1" required value={orderQty} onChange={e => setOrderQty(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full p-2.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm text-right bg-transparent" placeholder="0" />
                </div>
                <div className="flex-1">
                  <label className="text-xs font-bold text-gray-500 mb-1 block">요청 거래처 *</label>
                  <input type="text" list="client_list" required value={selectedClient} onChange={e => setSelectedClient(e.target.value)} placeholder="거래처 검색 또는 입력"
                    className="w-full p-2.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                  <datalist id="client_list">{clients.map(c => <option key={c.id} value={c.name} />)}</datalist>
                </div>
                <button type="submit" disabled={isSubmitting || !selectedItemKey || !orderQty || !selectedClient}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">
                  {isSubmitting ? '처리중...' : '결재 올리기'}
                </button>
              </form>
            </div>
            {/* 내 발주 내역 (지점별 분리 적용) */}
            <div className="space-y-4">
              {visibleBranches.map(branch => {
                const myBranchOrders = inventoryOrders.filter(o => o.requester_uid === appUser?.uid && (o.branch_id || '본사') === branch);
                if (myBranchOrders.length === 0) return null; // 빈 섹션은 숨김 처리
                return (
                  <BranchSection key={branch} branch={branch} count={myBranchOrders.length}>
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                        <tr><th className="px-4 py-3 text-left">자재명</th><th className="px-4 py-3 text-center">수량</th><th className="px-4 py-3 text-left">거래처</th><th className="px-4 py-3 text-center">상태</th><th className="px-4 py-3 text-left">신청자</th></tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                        {myBranchOrders.map(o => (
                          <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                            <td className="px-4 py-3 font-medium">{o.item_name}</td>
                            <td className="px-4 py-3 text-center">{o.quantity} {o.unit}</td>
                            <td className="px-4 py-3 text-gray-500">{o.target_client}</td>
                            <td className="px-4 py-3 text-center">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${o.status === 'APPROVED' ? 'bg-green-100 text-green-700' : o.status === 'REJECTED' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'}`}>
                                {o.status === 'APPROVED' ? '승인' : o.status === 'REJECTED' ? '반려' : '검토중'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-gray-500 text-xs">{o.requester_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </BranchSection>
                );
              })}
              {inventoryOrders.filter(o => o.requester_uid === appUser?.uid).length === 0 && (
                <div className="py-6 text-center text-gray-400 bg-white dark:bg-neutral-900 border rounded-xl">내 발주 기안이 없습니다.</div>
              )}
            </div>
          </div>
        )}

        {/* ===== TAB: 발주 결재함 ===== */}
        {tab === 'order-approvals' && (
          <div className="space-y-4">
            {visibleBranches.map(branch => {
              const approvalOrders = inventoryOrders.filter(o => o.requester_uid !== appUser?.uid && (o.branch_id || '본사') === branch);
              if (approvalOrders.length === 0) return null;
              return (
                <BranchSection key={branch} branch={branch} count={approvalOrders.length}>
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                      <tr><th className="px-4 py-3 text-left">자재명</th><th className="px-4 py-3 text-center">수량</th><th className="px-4 py-3 text-left">거래처</th><th className="px-4 py-3 text-left">신청자</th><th className="px-4 py-3 text-center">상태</th><th className="px-4 py-3 text-center">결재 처리</th></tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                      {approvalOrders.map(o => (
                        <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                          <td className="px-4 py-3 font-medium">{o.item_name}</td>
                          <td className="px-4 py-3 text-center">{o.quantity} {o.unit}</td>
                          <td className="px-4 py-3 text-gray-500">{o.target_client}</td>
                          <td className="px-4 py-3 text-gray-500">{o.requester_name} ({o.requester_rank})</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${o.status === 'APPROVED' ? 'bg-green-100 text-green-700' : o.status === 'REJECTED' ? 'bg-red-100 text-red-600' : 'bg-yellow-100 text-yellow-700'}`}>
                              {o.status === 'APPROVED' ? '승인' : o.status === 'REJECTED' ? '반려' : '검토중'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {o.status === 'PENDING' && (
                              <div className="flex gap-1 justify-center">
                                <button onClick={() => handleApproveOrder(o.id, 'APPROVED')} className="px-2 py-1 text-xs bg-green-500 hover:bg-green-600 text-white rounded flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />승인</button>
                                <button onClick={() => handleApproveOrder(o.id, 'REJECTED')} className="px-2 py-1 text-xs bg-red-500 hover:bg-red-600 text-white rounded flex items-center gap-1"><XCircle className="w-3 h-3" />반려</button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </BranchSection>
              );
            })}
            {inventoryOrders.filter(o => o.requester_uid !== appUser?.uid).length === 0 && (
              <div className="py-6 text-center text-gray-400 bg-white dark:bg-neutral-900 border rounded-xl">결재할 발주가 없습니다.</div>
            )}
          </div>
        )}

        {/* ===== TAB: 수금/미수금 관리 ===== */}
        {tab === 'collections' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { label: '누적 매출액 (Canceled 제외)', value: `${totalSale.toLocaleString()}원`, icon: TrendingUp, color: 'text-indigo-600' },
                { label: '누적 수금액 (총 수금완료)', value: `${collections.reduce((s,c)=>s+(c.amount||0), 0).toLocaleString()}원`, icon: Coins, color: 'text-green-600' },
                { label: '현재 미수금 잔액 (외상매출)', value: `${(totalSale - collections.reduce((s,c)=>s+(c.amount||0), 0)).toLocaleString()}원`, icon: AlertCircle, color: 'text-red-500' },
              ].map(c => (
                <div key={c.label} className="bg-white dark:bg-neutral-900 rounded-xl p-4 border border-gray-200 dark:border-neutral-800 flex items-center gap-4 shadow-sm">
                  <div className="p-3 rounded-lg bg-gray-50 dark:bg-neutral-850"><c.icon className={`w-5 h-5 ${c.color}`} /></div>
                  <div><p className="text-xs text-gray-500">{c.label}</p><p className="text-lg font-bold">{c.value}</p></div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 거래처별 미수금 현황 */}
              <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-5 space-y-4">
                <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-500" />
                  거래처별 미수금 현황
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 dark:bg-neutral-800 text-xs font-bold text-gray-500">
                      <tr>
                        <th className="p-3">거래처명</th>
                        <th className="p-3 text-right">총 매출액</th>
                        <th className="p-3 text-right">총 수금액</th>
                        <th className="p-3 text-right">미수금 잔액</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-150 dark:divide-neutral-800 font-medium">
                      {clientReceivables.length === 0 ? (
                        <tr><td colSpan={4} className="p-6 text-center text-gray-400">등록된 거래처가 없습니다.</td></tr>
                      ) : (
                        clientReceivables.map(item => (
                          <tr key={item.name} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                            <td className="p-3 font-semibold text-gray-800 dark:text-white">{item.name}</td>
                            <td className="p-3 text-right text-gray-600 dark:text-gray-400">{item.totalSales.toLocaleString()}원</td>
                            <td className="p-3 text-right text-green-600">{item.totalCollected.toLocaleString()}원</td>
                            <td className={`p-3 text-right font-bold ${item.receivable > 0 ? 'text-red-500' : 'text-gray-400'}`}>
                              {item.receivable.toLocaleString()}원
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 최근 수금 내역 */}
              <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-5 space-y-4">
                <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <History className="w-5 h-5 text-green-500" />
                  최근 수금 내역
                </h3>
                <div className="overflow-x-auto max-h-[350px] overflow-y-auto custom-scrollbar">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-gray-50 dark:bg-neutral-800 text-xs font-bold text-gray-500">
                      <tr>
                        <th className="p-3">수금일</th>
                        <th className="p-3">거래처</th>
                        <th className="p-3 text-right">수금액</th>
                        <th className="p-3 text-center">수단</th>
                        <th className="p-3 text-center">작업</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-150 dark:divide-neutral-800 font-medium">
                      {collections.length === 0 ? (
                        <tr><td colSpan={5} className="p-6 text-center text-gray-400">수금 내역이 존재하지 않습니다.</td></tr>
                      ) : (
                        collections.map(col => (
                          <tr key={col.id} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                            <td className="p-3 text-gray-500 font-mono text-xs">{col.date}</td>
                            <td className="p-3 font-semibold text-gray-800 dark:text-white truncate max-w-[120px]">{col.client}</td>
                            <td className="p-3 text-right text-green-600 font-bold">{col.amount.toLocaleString()}원</td>
                            <td className="p-3 text-center text-xs"><span className="px-2 py-0.5 rounded-full bg-green-55 dark:bg-green-900/30 text-green-700 dark:text-green-300 font-bold">{col.method}</span></td>
                            <td className="p-3 text-center">
                              {canWrite && (
                                <button 
                                  onClick={() => handleDeleteCollection(col.id)} 
                                  className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                  title="수금 삭제"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===== TAB: 확정 발주 관리 (이메일 발송) ===== */}
        {tab === 'approved-orders' && (
          <div className="space-y-4">
            {visibleBranches.map(branch => {
              const approved = inventoryOrders.filter(o => o.status === 'APPROVED' && (o.branch_id || '본사') === branch);
              if (approved.length === 0) return null;
              
              const grouped = approved.reduce((acc, o) => { if (!acc[o.target_client]) acc[o.target_client] = []; acc[o.target_client].push(o); return acc; }, {} as Record<string, any[]>);
              
              return (
                <BranchSection key={branch} branch={branch} count={approved.length}>
                  <div className="space-y-4 p-4">
                    {Object.entries(grouped).map(([clientName, orders]) => (
                      <div key={clientName} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden">
                        <div className="flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-800 border-b border-gray-200 dark:border-neutral-700">
                          <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" />{clientName} <span className="text-sm font-normal text-gray-500">({(orders as any[]).length}건)</span></h3>
                          <button onClick={() => handleSendGroupEmail(clientName, orders as any[])} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg font-medium"><Mail className="w-4 h-4" />이메일 일괄 발송</button>
                        </div>
                        <div className="divide-y divide-gray-100 dark:divide-neutral-800">
                          {(orders as any[]).map(o => (
                            <div key={o.id} className="p-4 flex items-center justify-between">
                              <div>
                                <p className="font-medium text-gray-900 dark:text-white">{o.item_name}</p>
                                <p className="text-xs text-gray-400">승인자: {o.approved_by || '시스템'}</p>
                              </div>
                              <div className="flex items-center gap-4">
                                <span className="font-bold text-indigo-600">{o.quantity} {o.unit}</span>
                                <button 
                                  onClick={() => handleSendGroupEmail(clientName, [o])} 
                                  className="px-3 py-1.5 text-xs font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                                >
                                  개별 발송
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </BranchSection>
              );
            })}
            {inventoryOrders.filter(o => o.status === 'APPROVED').length === 0 && (
              <div className="py-8 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border">승인된 발주 내역이 없습니다.</div>
            )}
          </div>
        )}
        
        {(() => {
          return null;
        })()}
        </>
      );
    })()}

        {/* 영업/구매 주문 등록 모달 */}
        {showForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800">
              <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-neutral-800">
                <h2 className="text-lg font-bold">주문 / 견적 등록</h2>
                <button onClick={() => setShowForm(false)}><X className="w-5 h-5 text-gray-400" /></button>
              </div>
              <form onSubmit={handleCreateSalesOrder} className="p-5 space-y-4">
                <div className="flex gap-2">
                  {(['SALE', 'PURCHASE'] as const).map(t => (
                    <button type="button" key={t} onClick={() => setForm(f => ({ ...f, type: t }))}
                      className={`flex-1 py-2 rounded-lg text-sm font-medium border ${form.type === t ? 'bg-indigo-600 text-white border-indigo-600' : 'border-gray-300 dark:border-neutral-700 text-gray-600'}`}>
                      {t === 'SALE' ? '📤 매출 (판매)' : '📥 매입 (구매)'}
                    </button>
                  ))}
                </div>
                {[{ label: '거래처명 *', key: 'client', placeholder: '예: (주)코빌테크', type: 'text' },
                  { label: '품목 / 건명 *', key: 'title', placeholder: '예: 에어컨 설치 용역', type: 'text' },
                  { label: '금액 (원) *', key: 'amount', placeholder: '예: 1500000', type: 'number' },
                  { label: '메모', key: 'memo', placeholder: '기타 참고사항', type: 'text' },
                ].map(f => (
                  <div key={f.key}>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{f.label}</label>
                    <input type={f.type} placeholder={f.placeholder} value={(form as any)[f.key]}
                      onChange={e => setForm(prev => ({ ...prev, [f.key]: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                  </div>
                ))}
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowForm(false)} className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm">취소</button>
                  <button type="submit" className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium">등록하기</button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* 수금 등록 모달 */}
        {showCollectionForm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden animate-in zoom-in-95">
              <div className="flex items-center justify-between p-5 border-b border-gray-100 dark:border-neutral-800 bg-green-50/50 dark:bg-green-900/20">
                <h2 className="text-lg font-bold text-green-800 dark:text-green-300 flex items-center gap-2">
                  <Coins className="w-5 h-5 text-green-600" />
                  수금 내역 등록
                </h2>
                <button onClick={() => setShowCollectionForm(false)} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-full">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              <form onSubmit={handleCreateCollection} className="p-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">수금 거래처 *</label>
                  <input 
                    type="text" 
                    list="col_client_list" 
                    required 
                    value={colForm.client} 
                    onChange={e => setColForm(prev => ({ ...prev, client: e.target.value }))} 
                    placeholder="수금한 거래처 입력"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" 
                  />
                  <datalist id="col_client_list">{clients.map(c => <option key={c.id} value={c.name} />)}</datalist>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">수금액 (원) *</label>
                    <input 
                      type="number" 
                      min="1" 
                      required 
                      value={colForm.amount} 
                      onChange={e => setColForm(prev => ({ ...prev, amount: e.target.value }))} 
                      placeholder="예: 1000000"
                      className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-right" 
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">수금 방법 *</label>
                    <select 
                      value={colForm.method} 
                      onChange={e => setColForm(prev => ({ ...prev, method: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900"
                    >
                      <option value="통장입금">통장입금</option>
                      <option value="카드결제">카드결제</option>
                      <option value="현금수금">현금수금</option>
                      <option value="어음수금">어음수금</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">수금 일자 *</label>
                  <input 
                    type="date" 
                    required 
                    value={colForm.date} 
                    onChange={e => setColForm(prev => ({ ...prev, date: e.target.value }))} 
                    className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" 
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">참고 메모</label>
                  <input 
                    type="text" 
                    value={colForm.memo} 
                    onChange={e => setColForm(prev => ({ ...prev, memo: e.target.value }))} 
                    placeholder="수금 관련 세부내용 적재"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" 
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowCollectionForm(false)} className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm font-semibold">취소</button>
                  <button type="submit" disabled={isSubmittingCollection} className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-sm font-bold disabled:opacity-50">
                    {isSubmittingCollection ? '등록 중...' : '등록 완료'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {showOcrModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
              <div className="p-5 border-b border-gray-100 dark:border-neutral-800 bg-gray-50/50 dark:bg-neutral-800/30 flex items-center justify-between">
                <h2 className="font-bold text-lg text-gray-900 dark:text-white flex items-center gap-2">
                  <Camera className="w-5 h-5 text-orange-500" /> 종이영수증 OCR 판독
                </h2>
                <button onClick={() => setShowOcrModal(false)} className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-full">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {/* 이미지 업로드 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">영수증 이미지 업로드</label>
                  <input type="file" accept="image/*" onChange={e => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = ev => setOcrImage(ev.target?.result as string);
                    reader.readAsDataURL(file);
                  }} className="w-full text-sm text-gray-600" />
                  {ocrImage && <img src={ocrImage} alt="영수증" className="mt-2 max-h-40 rounded-lg object-contain border border-gray-200" />}
                </div>
                <button onClick={handleOcr} disabled={!ocrImage || ocrLoading}
                  className="w-full py-2.5 bg-orange-500 hover:bg-orange-600 text-white rounded-lg text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2">
                  {ocrLoading ? <><span className="animate-spin w-4 h-4 border-2 border-white border-t-transparent rounded-full"></span> 인식 중...</> : <><FileText className="w-4 h-4" /> OCR 텍스트 인식</>}
                </button>
                {ocrText && (
                  <div className="bg-gray-50 dark:bg-neutral-800 rounded-lg p-3 text-xs text-gray-600 dark:text-gray-300 max-h-28 overflow-y-auto border border-gray-200 dark:border-neutral-700">
                    <p className="font-semibold mb-1 text-gray-700 dark:text-gray-200">인식된 원문:</p>
                    <pre className="whitespace-pre-wrap">{ocrText}</pre>
                  </div>
                )}
                {/* 파싱 결과 폼 */}
                {ocrText && (
                  <div className="space-y-2">
                    <p className="text-sm font-semibold text-gray-700 dark:text-gray-200">거래 정보 확인 및 수정</p>
                    {[
                      { label: '거래처 *', key: 'client', placeholder: '거래처명' },
                      { label: '제목 *', key: 'title', placeholder: '거래 내용' },
                      { label: '금액 (원) *', key: 'amount', placeholder: '숫자만 입력', type: 'number' },
                      { label: '메모', key: 'memo', placeholder: '기타' },
                    ].map(f => (
                      <div key={f.key}>
                        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-0.5">{f.label}</label>
                        <input type={f.type || 'text'} value={(ocrParsed as any)[f.key]} placeholder={f.placeholder}
                          onChange={e => setOcrParsed(prev => ({ ...prev, [f.key]: e.target.value }))}
                          className="w-full px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent" />
                      </div>
                    ))}
                    <button onClick={handleOcrRegister}
                      className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold mt-2">
                      구매 내역으로 등록
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}

export default function SalesModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <SalesContent />
    </Suspense>
  );
}
