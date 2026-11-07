import { CrpInputError } from './types';

export function decimal(value: string, scale: number): bigint {
  if (typeof value !== 'string' || !new RegExp(`^\\d+(?:\\.\\d{1,${scale}})?$`).test(value)) {
    throw new CrpInputError();
  }
  const [whole, fraction = ''] = value.split('.');
  const scaled = BigInt(whole) * BigInt(10) ** BigInt(scale) + BigInt(fraction.padEnd(scale, '0'));
  if (scaled >= BigInt(10) ** BigInt(20)) throw new CrpInputError();
  return scaled;
}

export function roundHalfUp(value: bigint, divisor: bigint): bigint {
  return (value + divisor / BigInt(2)) / divisor;
}

export function checkedMinutes(value: bigint): string {
  if (value < BigInt(0) || value > BigInt('9999999999999999')) throw new CrpInputError();
  return value.toString();
}
