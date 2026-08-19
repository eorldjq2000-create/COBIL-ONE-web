import crypto from 'crypto';

export interface VatApiConfig {
  enabled: boolean;
  provider: 'POPBILL' | 'HOMETAX_DIRECT' | 'CARD_SCRAPING';
  apiKey?: string;
  apiSecretEncrypted?: string;
}

function getEncryptionKey(): string {
  const key = process.env.VAT_ENCRYPTION_SECRET;
  if (!key) {
    throw new Error("VAT_ENCRYPTION_SECRET environment variable is missing.");
  }
  return key;
}
const IV_LENGTH = 16;

export function encryptSecret(text: string): string {
  const secretKey = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(secretKey.padEnd(32).slice(0, 32)), iv);
  let encrypted = cipher.update(text);
  encrypted = Buffer.concat([encrypted, cipher.final()]);
  const authTag = cipher.getAuthTag();
  return iv.toString('hex') + ':' + authTag.toString('hex') + ':' + encrypted.toString('hex');
}

export function decryptSecret(text: string): string {
  const secretKey = getEncryptionKey();
  const parts = text.split(':');
  
  if (parts.length === 3) {
    // AES-256-GCM (iv:authTag:ciphertext)
    const [ivHex, authTagHex, encryptedHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const encryptedText = Buffer.from(encryptedHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(secretKey.padEnd(32).slice(0, 32)), iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
  }

  // Fallback to AES-256-CBC (iv:ciphertext)
  const iv = Buffer.from(parts.shift()!, 'hex');
  const encryptedText = Buffer.from(parts.join(':'), 'hex');
  const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(secretKey.padEnd(32).slice(0, 32)), iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]);
  return decrypted.toString();
}

export interface VatTransactionItem {
  id: string;
  type: 'SALES' | 'PURCHASE'; // 매출 vs 매입
  taxType: 'TAXABLE' | 'ZERO_RATE' | 'EXEMPT'; // 과세, 영세, 면세
  supplyAmount: number;
  vatAmount: number;
  totalAmount: number;
  businessName: string;
  businessNumber: string;
  date: string;
  source: 'MANUAL_EXCEL' | 'AUTO_SCRAPING';
}

// 부가세 자동 계산 및 집계 헬퍼
export function calculateVatSummary(items: VatTransactionItem[]) {
  let salesTaxable = 0;
  let salesVat = 0;
  let purchaseTaxable = 0;
  let purchaseVat = 0;

  for (const item of items) {
    if (item.type === 'SALES') {
      salesTaxable += item.supplyAmount || 0;
      salesVat += item.vatAmount || 0;
    } else {
      purchaseTaxable += item.supplyAmount || 0;
      purchaseVat += item.vatAmount || 0;
    }
  }

  const netVatPayable = salesVat - purchaseVat; // 납부(환급) 예정 부가세

  return {
    salesTaxable,
    salesVat,
    purchaseTaxable,
    purchaseVat,
    netVatPayable,
  };
}
