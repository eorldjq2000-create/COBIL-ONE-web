import crypto from 'crypto'


function getMasterSecret(): string {
  const secret = process.env.CARRIER_ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error('CARRIER_ENCRYPTION_SECRET is not configured');
  }
  return secret;
}

/**
 * 테넌트(기업)별 Carrier API Key AES-256-CBC 암호화 / 복호화 유틸
 */
export function encryptCarrierKey(plainText: string): string {
  if (!plainText) return ''
  const iv = crypto.randomBytes(16)
  const key = crypto.scryptSync(getMasterSecret(), 'salt', 32)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  let encrypted = cipher.update(plainText, 'utf8', 'hex')
  encrypted += cipher.final('hex')
  const authTag = cipher.getAuthTag().toString('hex')
  return `${iv.toString('hex')}:${authTag}:${encrypted}`
}

export function decryptCarrierKey(encryptedText: string): string {
  if (!encryptedText || !encryptedText.includes(':')) return encryptedText
  try {
    const parts = encryptedText.split(':')
    const key = crypto.scryptSync(getMasterSecret(), 'salt', 32)

    if (parts.length === 3) {
      // AES-256-GCM (iv:authTag:ciphertext)
      const [ivHex, authTagHex, cipherHex] = parts
      const iv = Buffer.from(ivHex, 'hex')
      const authTag = Buffer.from(authTagHex, 'hex')
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
      decipher.setAuthTag(authTag)
      let decrypted = decipher.update(cipherHex, 'hex', 'utf8')
      decrypted += decipher.final('utf8')
      return decrypted
    }

    // Fallback to AES-256-CBC (iv:ciphertext)
    const [ivHex, cipherHex] = parts
    const iv = Buffer.from(ivHex, 'hex')
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv)
    let decrypted = decipher.update(cipherHex, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
  } catch (err) {
    console.error('Carrier Key Decrypt Error:', err)
    return ''
  }
}

export async function getTenantCarrierKey(
  companyId: string,
  carrierCode: 'dhl' | 'fedex',
  adminDb: FirebaseFirestore.Firestore
): Promise<string> {
  try {
    const docRef = adminDb.collection('Companies').doc(companyId).collection('Settings').doc('APIs')
    const snap = await docRef.get()
    if (!snap.exists) return ''
    const data = snap.data()
    const rawKey = data?.carrier_apis?.[carrierCode]?.api_key || ''
    return decryptCarrierKey(rawKey)
  } catch (err) {
    console.error('getTenantCarrierKey Error:', err)
    return ''
  }
}
