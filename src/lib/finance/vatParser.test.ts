import { describe, expect, it, beforeEach } from 'vitest';
import { calculateVatSummary, encryptSecret, decryptSecret, VatTransactionItem } from './vatParser';

describe('finance/vatParser', () => {
  beforeEach(() => {
    process.env.VAT_ENCRYPTION_SECRET = 'super-secret-vat-encryption-key-32b';
  });

  it('encrypts and decrypts API secrets using AES-256-GCM symmetrically', () => {
    const rawSecret = 'popbill-secret-key-123456';
    const encrypted = encryptSecret(rawSecret);

    expect(encrypted.split(':').length).toBe(3);
    expect(encrypted).not.toBe(rawSecret);

    const decrypted = decryptSecret(encrypted);
    expect(decrypted).toBe(rawSecret);
  });

  it('decrypts legacy AES-256-CBC encrypted strings correctly', () => {
    // Generate legacy CBC format: iv:ciphertext
    const crypto = require('crypto');
    const secretKey = 'super-secret-vat-encryption-key-32b';
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(secretKey.padEnd(32).slice(0, 32)), iv);
    let encrypted = cipher.update('legacy-cbc-secret');
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    const legacyEncrypted = iv.toString('hex') + ':' + encrypted.toString('hex');

    expect(legacyEncrypted.split(':').length).toBe(2);
    expect(decryptSecret(legacyEncrypted)).toBe('legacy-cbc-secret');
  });

  it('calculates VAT summary accurately for sales and purchases', () => {
    const items: VatTransactionItem[] = [
      {
        id: 'vat-1',
        type: 'SALES',
        taxType: 'TAXABLE',
        supplyAmount: 1000000,
        vatAmount: 100000,
        totalAmount: 1100000,
        businessName: 'Customer A',
        businessNumber: '111-22-33333',
        date: '2026-08-18',
        source: 'MANUAL_EXCEL',
      },
      {
        id: 'vat-2',
        type: 'PURCHASE',
        taxType: 'TAXABLE',
        supplyAmount: 500000,
        vatAmount: 50000,
        totalAmount: 550000,
        businessName: 'Supplier B',
        businessNumber: '222-33-44444',
        date: '2026-08-18',
        source: 'AUTO_SCRAPING',
      },
      {
        id: 'vat-3',
        type: 'SALES',
        taxType: 'ZERO_RATE',
        supplyAmount: 2000000,
        vatAmount: 0,
        totalAmount: 2000000,
        businessName: 'Export Client',
        businessNumber: '333-44-55555',
        date: '2026-08-18',
        source: 'MANUAL_EXCEL',
      },
    ];

    const summary = calculateVatSummary(items);

    // Sales Taxable: 1,000,000 + 2,000,000 = 3,000,000, Sales Vat: 100,000
    expect(summary.salesTaxable).toBe(3000000);
    expect(summary.salesVat).toBe(100000);

    // Purchase Taxable: 500,000, Purchase Vat: 50,000
    expect(summary.purchaseTaxable).toBe(500000);
    expect(summary.purchaseVat).toBe(50000);

    // Estimated Net Vat Payable: 100,000 - 50,000 = 50,000
    expect(summary.netVatPayable).toBe(50000);
  });
});
