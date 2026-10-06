export interface BuyerProfile {
  type: 'CONSUMER' | 'BUSINESS';
  brn?: string;
}

export function validateBrnChecksum(brn: string): boolean {
  if (!/^\d{10}$/.test(brn)) return false;
  const digits = brn.split('').map(Number);
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += digits[i] * weights[i];
  }
  sum += Math.floor((digits[8] * 5) / 10);
  const checkDigit = (10 - (sum % 10)) % 10;
  return checkDigit === digits[9];
}

export function parseBuyer(userData: any, reqBody?: { is_business?: boolean; brn?: string }): BuyerProfile {
  if (userData?.role === 'personal') {
    return { type: 'CONSUMER' };
  }
  
  if (userData?.role === 'master' && reqBody?.is_business && reqBody.brn) {
    const brn = reqBody.brn.replace(/[^0-9]/g, '');
    if (validateBrnChecksum(brn)) {
      return { type: 'BUSINESS', brn };
    }
    throw new Error('INVALID_BRN');
  }
  
  return { type: 'CONSUMER' };
}
