import { unavailable } from '@/server/trade/w4/types';

export function requireEdiOutbox(): never {
  // The generic outbox table is not the X lease/retry/DEAD/unknown-result contract.
  // Creating an independent queue here would break atomic confirmation and recovery.
  unavailable('EDI_OUTBOX_HANDOFF_REQUIRED');
}
