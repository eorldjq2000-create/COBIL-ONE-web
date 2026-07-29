"use client";

import { useState, useCallback, useEffect } from "react";
import { collection, query, where, orderBy, limit, startAfter, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Item } from "./useItemTable";
import { toast } from "sonner";

export function useItemPagination(companyCode: string | undefined, listId: string, folderId: string) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [lastVisible, setLastVisible] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [indexError, setIndexError] = useState<string | null>(null);

  const ITEMS_PER_PAGE = 50;

  const fetchItems = useCallback(async (isLoadMore = false) => {
    if (!companyCode || !listId || !folderId) return;

    if (isLoadMore) {
      if (!hasMore || loadingMore) return;
      setLoadingMore(true);
    } else {
      setLoading(true);
      setIndexError(null);
      // We don't clear items immediately here to avoid UI flicker while refreshing,
      // but we need to reset the cursor.
      setHasMore(true);
      setLastVisible(null);
    }

    try {
      const itemsRef = collection(db, "Companies", companyCode, "Lists", listId, "Items");
      
      let q = query(
        itemsRef,
        where("isDeleted", "==", false),
        orderBy("created_at", "desc"),
        limit(ITEMS_PER_PAGE)
      );

      if (folderId !== "all") {
        q = query(
          itemsRef,
          where("folder_id", "==", folderId),
          where("isDeleted", "==", false),
          orderBy("created_at", "desc"),
          limit(ITEMS_PER_PAGE)
        );
      }

      if (isLoadMore && lastVisible) {
        if (folderId !== "all") {
          q = query(
            itemsRef,
            where("folder_id", "==", folderId),
            where("isDeleted", "==", false),
            orderBy("created_at", "desc"),
            startAfter(lastVisible),
            limit(ITEMS_PER_PAGE)
          );
        } else {
          q = query(
            itemsRef,
            where("isDeleted", "==", false),
            orderBy("created_at", "desc"),
            startAfter(lastVisible),
            limit(ITEMS_PER_PAGE)
          );
        }
      }

      const snapshot = await getDocs(q);
      
      const newItems = snapshot.docs.map(doc => ({
        item_id: doc.id,
        ...doc.data()
      })) as Item[];

      if (snapshot.docs.length < ITEMS_PER_PAGE) {
        setHasMore(false);
      }
      
      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
      }

      if (isLoadMore) {
        setItems(prev => {
          // Prevent duplicates by checking item_id
          const existingIds = new Set(prev.map(p => p.item_id));
          const uniqueNew = newItems.filter(n => !existingIds.has(n.item_id));
          return [...prev, ...uniqueNew];
        });
      } else {
        setItems(newItems);
      }
    } catch (error: any) {
      console.error(error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      } else {
        toast.error("데이터를 불러오는 중 오류가 발생했습니다.");
      }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [companyCode, listId, folderId, hasMore, loadingMore, lastVisible]);

  useEffect(() => {
    fetchItems(false);
  }, [companyCode, listId, folderId]);

  return {
    items,
    loading,
    loadingMore,
    hasMore,
    indexError,
    loadMore: () => fetchItems(true),
    refresh: () => fetchItems(false),
    setItems
  };
}
