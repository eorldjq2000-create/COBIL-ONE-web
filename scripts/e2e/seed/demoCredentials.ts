import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateRandomTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let secret = '';
  for (let i = 0; i < 32; i++) {
    secret += BASE32_ALPHABET[bytes[i % 20] & 31];
  }
  return secret;
}

export function generateRandomPassword(): string {
  const rand = crypto.randomBytes(16).toString('base64url');
  return `Dp#${rand}9!`;
}
