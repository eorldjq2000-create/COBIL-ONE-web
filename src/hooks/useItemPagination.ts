"use client";

import { useState, useEffect } from "react";
import { collection, query, where, orderBy, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { isLocalInstallMode } from "@/lib/local/localMode";
import type { Item } from "./item/types";
import { toast } from "sonner";

export function useItemPagination(company_code: string | undefined, listId: string, folderId: string) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);

  useEffect(() => {
    if (isLocalInstallMode() || !db || !company_code || !listId || !folderId) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setIndexError(null);

    const itemsRef = collection(db, "Companies", company_code, "Lists", listId, "Items");
    
    let q = query(
      itemsRef,
      where("is_deleted", "==", false),
      orderBy("created_at", "desc")
    );

    if (folderId !== "all") {
      q = query(
        itemsRef,
        where("folder_id", "==", folderId),
        where("is_deleted", "==", false),
        orderBy("created_at", "desc")
      );
    }

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newItems = snapshot.docs.map(doc => ({
        item_id: doc.id,
        ...doc.data()
      })) as Item[];

      setItems(newItems);
      setLoading(false);
    }, (error: any) => {
      console.error(error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      } else {
        toast.error("데이터를 불러오는 중 오류가 발생했습니다.");
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [company_code, listId, folderId]);

  return {
    items,
    loading,
    indexError,
    refresh: () => {}, 
    setItems 
  };
}
