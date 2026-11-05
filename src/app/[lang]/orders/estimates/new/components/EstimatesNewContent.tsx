"use client";

import React, { useState, useEffect } from "react";
import { collection, getDocs, query, limit, collectionGroup, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Client, Item, SelectedItem } from "../types";
import { EstimateBasicInfo } from "./EstimateBasicInfo";
import { EstimateItemsTable } from "./EstimateItemsTable";

export default function EstimatesNewContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const router = useLocalizedRouter();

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

    const loadData = async () => {
      try {
        const [clientsSnap, itemsSnap] = await Promise.all([
          getDocs(query(collection(db, "Companies", cc, "Clients"), limit(100))),
          getDocs(query(collectionGroup(db, 'Items'), where('company_code', '==', cc), limit(300))),
        ]);

        setClients(clientsSnap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as any) })));
        setItems(itemsSnap.docs.filter(d => d.ref.path.includes('/Lists/') && d.data().is_deleted !== true).map(d => ({ id: d.id, ...(d.data() as any) })));
      } catch (err) {
        console.error("데이터 로드 실패:", err);
        toast.error("기초 데이터를 불러오는 데 실패했습니다.");
      }
    };

    loadData();

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const rand = Math.floor(1000 + Math.random() * 9000);
    setEstimateNo(`EST-${dateStr}-${rand}`);

    const exp = new Date();
    exp.setDate(exp.getDate() + 7);
    setExpiryDate(exp.toISOString().slice(0, 10));
  }, [appUser]);

  const handleAddItem = () => {
    setSelectedItems([
      ...selectedItems,
      { item_id: "", item_name: "", qty: 1, estimated_price: 0 },
    ]);
  };

  const handleRemoveItem = (index: number) => {
    setSelectedItems(selectedItems.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, itemId: string) => {
    const match = items.find((it) => it.id === itemId);
    if (!match) return;

    const newItems = [...selectedItems];
    newItems[index] = {
      ...newItems[index],
      item_id: itemId,
      item_name: match.item_name,
      estimated_price: match.price || 0,
    };
    setSelectedItems(newItems);
  };

  const handleValueChange = (index: number, key: "qty" | "estimated_price", val: number) => {
    const newItems = [...selectedItems];
    newItems[index] = {
      ...newItems[index],
      [key]: val,
    };
    setSelectedItems(newItems);
  };

  const calculateTotal = () => {
    return selectedItems.reduce((sum, item) => sum + item.qty * item.estimated_price, 0);
  };

  const handleSubmit = async () => {
    if (!selectedClientId) {
      toast.error("거래처를 선택해 주세요.");
      return;
    }
    if (selectedItems.length === 0 || selectedItems.some((it) => !it.item_id)) {
      toast.error("견적 품목을 올바르게 추가해 주세요.");
      return;
    }

    const token = localStorage.getItem("cobil_auth_token") || "";
    const clientName = clients.find((c) => c.id === selectedClientId)?.client_name || "";

    try {
      const res = await fetch("/api/scm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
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
              status: "DRAFT",
            },
            items: selectedItems,
          },
        }),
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
        <button
          onClick={() => router.back()}
          className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
        >
          <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
        </button>
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">
          {t("공급업체 견적 등록")}
        </h2>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        <EstimateBasicInfo
          estimateNo={estimateNo}
          selectedClientId={selectedClientId}
          setSelectedClientId={setSelectedClientId}
          clients={clients}
          expiryDate={expiryDate}
          setExpiryDate={setExpiryDate}
          memo={memo}
          setMemo={setMemo}
        />

        <EstimateItemsTable
          items={items}
          selectedItems={selectedItems}
          onAddItem={handleAddItem}
          onRemoveItem={handleRemoveItem}
          onItemChange={handleItemChange}
          onValueChange={handleValueChange}
          totalAmount={calculateTotal()}
          onSubmit={handleSubmit}
        />
      </div>
    </div>
  );
}
