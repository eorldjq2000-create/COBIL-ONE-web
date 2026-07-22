 "use client";

import { useState, useEffect } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Plus, Trash2, Save, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface Client {
  id: string;
  client_name: string;
}

interface Item {
  id: string;
  item_name: string;
  price?: number;
  safety_stock?: number;
}

interface SelectedItem {
  item_id: string;
  item_name: string;
  qty: number;
  estimated_price: number;
}

export default function NewCustomerEstimatePage() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useRouter();

  const [clients, setClients] = useState<Client[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  
  const [selectedClientId, setSelectedClientId] = useState("");
  const [estimateNo, setEstimateNo] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [memo, setMemo] = useState("");

  const [selectedItems, setSelectedItems] = useState<SelectedItem[]>([]);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;

    // 1. 거래처 및 자재 목록 로딩
    const loadData = async () => {
      try {
        const [clientsSnap, itemsSnap] = await Promise.all([
          getDocs(collection(db, "Companies", cc, "Clients")),
          getDocs(collection(db, "Companies", cc, "Items"))
        ]);

        setClients(clientsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
        setItems(itemsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })));
      } catch (err) {
        console.error("데이터 로드 실패:", err);
        toast.error("기초 데이터를 불러오는 데 실패했습니다.");
      }
    };

    loadData();

    // 견적 번호 임시 생성
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const rand = Math.floor(1000 + Math.random() * 9000);
    setEstimateNo(`EST-${dateStr}-${rand}`);
    
    // 만료일 기본 일주일 뒤 설정
    const exp = new Date();
    exp.setDate(exp.getDate() + 7);
    setExpiryDate(exp.toISOString().slice(0, 10));
  }, [appUser]);

  const handleAddItem = () => {
    setSelectedItems([
      ...selectedItems,
      { item_id: "", item_name: "", qty: 1, estimated_price: 0 }
    ]);
  };

  const handleRemoveItem = (index: number) => {
    setSelectedItems(selectedItems.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, itemId: string) => {
    const match = items.find(it => it.id === itemId);
    if (!match) return;

    const newItems = [...selectedItems];
    newItems[index] = {
      ...newItems[index],
      item_id: itemId,
      item_name: match.item_name,
      estimated_price: match.price || 0
    };
    setSelectedItems(newItems);
  };

  const handleValueChange = (index: number, key: "qty" | "estimated_price", val: number) => {
    const newItems = [...selectedItems];
    newItems[index] = {
      ...newItems[index],
      [key]: val
    };
    setSelectedItems(newItems);
  };

  const calculateTotal = () => {
    return selectedItems.reduce((sum, item) => sum + (item.qty * item.estimated_price), 0);
  };

  const handleSubmit = async () => {
    if (!selectedClientId) {
      toast.error("거래처를 선택해 주세요.");
      return;
    }
    if (selectedItems.length === 0 || selectedItems.some(it => !it.item_id)) {
      toast.error("견적 품목을 올바르게 추가해 주세요.");
      return;
    }

    const token = localStorage.getItem("cobil_auth_token") || "";
    const clientName = clients.find(c => c.id === selectedClientId)?.client_name || "";

    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "CREATE_ESTIMATE",
          payload: {
            estimateData: {
              estimate_number: estimateNo,
              client_id: selectedClientId,
              client_name: clientName,
              expiry_date: expiryDate,
              memo,
              total_amount: calculateTotal(),
              status: "DRAFT"
            },
            items: selectedItems
          }
        })
      });

      if (res.ok) {
        toast.success("견적서가 성공적으로 발행되었습니다.");
        router.push("/orders/estimates");
      } else {
        const data = await res.json();
        toast.error(data.error || "견적서 발행에 실패했습니다.");
      }
    } catch (err) {
      toast.error("서버와 통신 중 오류가 발생했습니다.");
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex items-center space-x-3">
        <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">{t('신규 견적서 작성')}</h2>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('견적 번호')}</label>
            <input 
              type="text" 
              value={estimateNo} 
              readOnly 
              className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-2.5 font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('거래처 선택')}</label>
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            >
              <option value="">{t('거래처를 선택해 주세요')}</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.client_name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('만료 일자')}</label>
            <input 
              type="date" 
              value={expiryDate} 
              onChange={(e) => setExpiryDate(e.target.value)} 
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t('비고 (Memo)')}</label>
            <input 
              type="text" 
              value={memo} 
              onChange={(e) => setMemo(e.target.value)} 
              placeholder={t('특이사항을 입력하세요')}
              className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* 품목 입력 그리드 */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t('견적 대상 품목')}</h3>
            <button 
              onClick={handleAddItem}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50 rounded-xl text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-950/40 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{t('품목 추가')}</span>
            </button>
          </div>

          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                <th className="py-2">{t('품목명')}</th>
                <th className="py-2 w-28">{t('수량')}</th>
                <th className="py-2 w-40">{t('견적 단가')}</th>
                <th className="py-2 w-40">{t('합계')}</th>
                <th className="py-2 w-16"></th>
              </tr>
            </thead>
            <tbody>
              {selectedItems.map((item, index) => (
                <tr key={index} className="border-b border-slate-50 dark:border-slate-800/50">
                  <td className="py-3 pr-4">
                    <select
                      value={item.item_id}
                      onChange={(e) => handleItemChange(index, e.target.value)}
                      className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1.5 text-sm"
                    >
                      <option value="">{t('품목을 선택하세요')}</option>
                      {items.map(it => (
                        <option key={it.id} value={it.id}>{it.item_name} {t('(표준가:')}{(it.price || 0).toLocaleString()}{t('원)')}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 pr-4">
                    <input
                      type="number"
                      value={item.qty}
                      min={1}
                      onChange={(e) => handleValueChange(index, "qty", Number(e.target.value))}
                      className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1.5 text-sm"
                    />
                  </td>
                  <td className="py-3 pr-4">
                    <input
                      type="number"
                      value={item.estimated_price}
                      min={0}
                      onChange={(e) => handleValueChange(index, "estimated_price", Number(e.target.value))}
                      className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1.5 text-sm"
                    />
                  </td>
                  <td className="py-3 font-semibold text-slate-800 dark:text-white">
                    {(item.qty * item.estimated_price).toLocaleString()}{t('원')}</td>
                  <td className="py-3 text-center">
                    <button 
                      onClick={() => handleRemoveItem(index)}
                      className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {selectedItems.length === 0 && (
            <div className="text-center py-12 text-slate-400">
              {t('추가된 견적 대상 품목이 없습니다. 우측 상단의 \'품목 추가\' 단추를 눌러주세요.')}</div>
          )}
        </div>

        <div className="flex justify-between items-center border-t border-slate-100 dark:border-slate-800 pt-6">
          <div>
            <span className="text-sm text-slate-400">{t('총 견적 금액')}</span>
            <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
              {calculateTotal().toLocaleString()}{t('원')}</div>
          </div>
          <button 
            onClick={handleSubmit}
            className="flex items-center space-x-2 px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-md shadow-indigo-600/10 hover:bg-indigo-700 transition-colors"
          >
            <Save className="w-5 h-5" />
            <span>{t('견적서 발행')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
