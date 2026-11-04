"use client"

import { useState, useEffect } from "react"
import { auth, db } from "@/lib/firebase"
import { doc, onSnapshot } from "firebase/firestore"
import { toast } from "sonner"

export function usePricingSettings(appUser: any) {
  const [priceCore, setPriceCore] = useState(10000)
  const [discountCore, setDiscountCore] = useState(0)
  const [priceScm, setPriceScm] = useState(20000)
  const [discountScm, setDiscountScm] = useState(0)
  const [priceFinance, setPriceFinance] = useState(30000)
  const [discountFinance, setDiscountFinance] = useState(0)
  const [priceSales, setPriceSales] = useState(20000)
  const [discountSales, setDiscountSales] = useState(0)
  const [priceProduction, setPriceProduction] = useState(25000)
  const [discountProduction, setDiscountProduction] = useState(0)
  const [priceHr, setPriceHr] = useState(20000)
  const [discountHr, setDiscountHr] = useState(0)
  const [priceApproval, setPriceApproval] = useState(15000)
  const [discountApproval, setDiscountApproval] = useState(0)
  const [pricePerToken, setPricePerToken] = useState(1.5)
  const [discountToken1k, setDiscountToken1k] = useState(10)
  const [discountToken3k, setDiscountToken3k] = useState(20)
  const [discountToken5k, setDiscountToken5k] = useState(30)
  const [globalDiscount, setGlobalDiscount] = useState(0)
  const [isSavingPricing, setIsSavingPricing] = useState(false)

  const applyGlobalDiscount = () => {
    setDiscountCore(globalDiscount)
    setDiscountScm(globalDiscount)
    setDiscountFinance(globalDiscount)
    setDiscountSales(globalDiscount)
    setDiscountProduction(globalDiscount)
    setDiscountHr(globalDiscount)
    setDiscountApproval(globalDiscount)
    toast.success(`모든 모듈에 ${globalDiscount}% 할인이 일괄 적용되었습니다. (저장 버튼을 눌러야 반영됩니다)`)
  }

  useEffect(() => {
    if (!appUser) return
    const pricingRef = doc(db, 'SystemConfig', 'Pricing')
    const unsubscribePricing = onSnapshot(pricingRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data()
        setPriceCore(data.priceCore ?? 10000)
        setDiscountCore(data.discountCore ?? 0)
        setPriceScm(data.priceScm ?? 20000)
        setDiscountScm(data.discountScm ?? 0)
        setPriceFinance(data.priceFinance ?? 30000)
        setDiscountFinance(data.discountFinance ?? 0)
        setPriceSales(data.priceSales ?? 20000)
        setDiscountSales(data.discountSales ?? 0)
        setPriceProduction(data.priceProduction ?? 25000)
        setDiscountProduction(data.discountProduction ?? 0)
        setPriceHr(data.priceHr ?? 20000)
        setDiscountHr(data.discountHr ?? 0)
        setPriceApproval(data.priceApproval ?? 15000)
        setDiscountApproval(data.discountApproval ?? 0)
        setPricePerToken(data.pricePerToken ?? 1.5)
        setDiscountToken1k(data.discountToken1k ?? 10)
        setDiscountToken3k(data.discountToken3k ?? 20)
        setDiscountToken5k(data.discountToken5k ?? 30)
      }
    })
    return () => unsubscribePricing()
  }, [appUser])

  const handleSavePricing = async () => {
    setIsSavingPricing(true)
    try {
      const token = await auth.currentUser?.getIdToken()
      const pricingData = {
        priceCore: Number(priceCore),
        discountCore: Number(discountCore),
        priceScm: Number(priceScm),
        discountScm: Number(discountScm),
        priceFinance: Number(priceFinance),
        discountFinance: Number(discountFinance),
        priceSales: Number(priceSales),
        discountSales: Number(discountSales),
        priceProduction: Number(priceProduction),
        discountProduction: Number(discountProduction),
        priceHr: Number(priceHr),
        discountHr: Number(discountHr),
        priceApproval: Number(priceApproval),
        discountApproval: Number(discountApproval),
        pricePerToken: Number(pricePerToken),
        discountToken1k: Number(discountToken1k),
        discountToken3k: Number(discountToken3k),
        discountToken5k: Number(discountToken5k),
      }
      const res = await fetch('/api/admin/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(pricingData)
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || '요금제 설정 저장에 실패했습니다.')
      }
      toast.success('요금제 설정이 저장되었습니다.')
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || '요금제 설정 저장에 실패했습니다.')
    } finally {
      setIsSavingPricing(false)
    }
  }

  return {
    priceCore, setPriceCore, discountCore, setDiscountCore,
    priceScm, setPriceScm, discountScm, setDiscountScm,
    priceFinance, setPriceFinance, discountFinance, setDiscountFinance,
    priceSales, setPriceSales, discountSales, setDiscountSales,
    priceProduction, setPriceProduction, discountProduction, setDiscountProduction,
    priceHr, setPriceHr, discountHr, setDiscountHr,
    priceApproval, setPriceApproval, discountApproval, setDiscountApproval,
    pricePerToken, setPricePerToken,
    discountToken1k, setDiscountToken1k,
    discountToken3k, setDiscountToken3k,
    discountToken5k, setDiscountToken5k,
    globalDiscount, setGlobalDiscount,
    isSavingPricing, applyGlobalDiscount, handleSavePricing
  }
}
