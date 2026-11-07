// PostgreSQL leave_request.units is authoritative: numeric(10,4), not binary float.
// Legacy leaveTypes.ts:116-149 computes request hours before approval; this engine
// posts the already approved quantity in the policy's units, without reconversion.
export function calculateLeaveDebit(units: string): string {
  if (!/^\d{1,6}(\.\d{1,4})?$/.test(units)) throw new Error('INVALID_LEAVE_UNITS');
  const [whole, fraction = ''] = units.split('.');
  const scaled = BigInt(whole) * BigInt(10000) + BigInt(fraction.padEnd(4, '0'));
  if (scaled <= BigInt(0) || scaled > BigInt('9999999999')) throw new Error('INVALID_LEAVE_UNITS');
  return `-${scaled / BigInt(10000)}.${(scaled % BigInt(10000)).toString().padStart(4, '0')}`;
}
