import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'

export function useLandingPrice() {
  const [basePrice, setBasePrice] = useState(10000)

  useEffect(() => onSnapshot(doc(db, 'SystemConfig', 'Pricing'), snapshot => {
    if (!snapshot.exists()) {
      setBasePrice(10000)
      return
    }

    const pricing = snapshot.data()
    const price = pricing.priceCore ?? 10000
    const discount = pricing.discountCore ?? 0
    setBasePrice(Math.floor(price * (1 - discount / 100)))
  }), [])

  return basePrice
}
