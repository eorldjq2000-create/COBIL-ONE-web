"use client"

import { useState } from "react"
import type { Item } from "@/hooks/useItemTable"

export function useItemTableModalState() {
  const [transactionItem, setTransactionItem] = useState<Item | null>(null)
  const [transactionType, setTransactionType] = useState<"IN" | "OUT" | null>(null)
  const [txQty, setTxQty] = useState("")
  const [txMemo, setTxMemo] = useState("")
  const [reasonCode, setReasonCode] = useState("")

  const [orderItem, setOrderItem] = useState<Item | null>(null)
  const [orderQty, setOrderQty] = useState("")
  const [orderClient, setOrderClient] = useState("")

  const [historyItem, setHistoryItem] = useState<Item | null>(null)

  const openTx = (item: Item, type: "IN" | "OUT") => {
    setTransactionItem(item)
    setTransactionType(type)
    setTxQty("")
    setTxMemo("")
    setReasonCode("")
  }

  const openOrder = (item: Item) => {
    setOrderItem(item)
    setOrderQty("")
    setOrderClient(item.target_client || "")
  }

  return {
    transactionItem,
    setTransactionItem,
    transactionType,
    setTransactionType,
    txQty,
    setTxQty,
    txMemo,
    setTxMemo,
    reasonCode,
    setReasonCode,
    openTx,
    orderItem,
    setOrderItem,
    orderQty,
    setOrderQty,
    orderClient,
    setOrderClient,
    openOrder,
    historyItem,
    setHistoryItem,
  }
}
