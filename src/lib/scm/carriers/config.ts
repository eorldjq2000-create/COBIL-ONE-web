import crypto from 'crypto'
import { db } from '@/lib/firebase'
import { doc, getDoc } from 'firebase/firestore'

const MASTER_SECRET = process.env.CARRIER_ENCRYPTION_SECRET;
if (!MASTER_SECRET) {
  throw new Error('CARRIER_ENCRYPTION_SECRET is not configured');
}

/**
 * 테넌트(기업)별 Carrier API Key AES-256-CBC 암호화 / 복호화 유틸
 */
export function encryptCarrierKey(plainText: string): string {
  if (!plainText) return ''
  const iv = crypto.randomBytes(16)
  const key = crypto.scryptSync(MASTER_SECRET, 'salt', 32)
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv)
  let encrypted = cipher.update(plainText, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  return `${iv.toString('hex')}:${encrypted}`
}

export function decryptCarrierKey(encryptedText: string): string {
  if (!encryptedText || !encryptedText.includes(':')) return encryptedText
  try {
    const [ivHex, cipherHex] = encryptedText.split(':')
    const iv = Buffer.from(ivHex, 'hex')
    const key = crypto.scryptSync(MASTER_SECRET, 'salt', 32)
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv)
    let decrypted = decipher.update(cipherHex, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
  } catch (err) {
    console.error('Carrier Key Decrypt Error:', err)
    return ''
  }
}

export async function getTenantCarrierKey(companyId: string, carrierCode: 'dhl' | 'fedex'): Promise<string> {
  try {
    const docRef = doc(db, 'Companies', companyId, 'Settings', 'APIs')
    const snap = await getDoc(docRef)
    if (!snap.exists()) return ''
    const data = snap.data()
    const rawKey = data.carrier_apis?.[carrierCode]?.api_key || ''
    return decryptCarrierKey(rawKey)
  } catch (err) {
    console.error('getTenantCarrierKey Error:', err)
    return ''
  }
}
