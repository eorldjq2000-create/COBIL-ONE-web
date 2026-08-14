import { useEffect, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { AiTokenPackage, DEFAULT_AI_TOKEN_PACKAGES, getConfiguredAiTokenPackages } from './packageData'

export function useAiTokenPackages() {
  const [aiTokenPackages, setAiTokenPackages] = useState<AiTokenPackage[]>(DEFAULT_AI_TOKEN_PACKAGES)

  useEffect(() => onSnapshot(doc(db, 'SystemConfig', 'Pricing'), snapshot => {
    if (!snapshot.exists()) return
    setAiTokenPackages(getConfiguredAiTokenPackages(snapshot.data()))
  }), [])

  return aiTokenPackages
}
