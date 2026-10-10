import { describe, it, expect, vi, beforeEach } from 'vitest';
import { toast } from 'sonner';
import { confirmChargeToast } from './confirmChargeToast';

vi.mock('sonner', () => ({
  toast: vi.fn(),
}));

describe('confirmChargeToast', () => {
  const dummyT = (key: string) => key;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves true on action click', async () => {
    const promise = confirmChargeToast(5, dummyT);
    const options = vi.mocked(toast).mock.calls[0][1] as any;

    options.action.onClick();
    const result = await promise;
    expect(result).toBe(true);
  });

  it('resolves false on cancel click', async () => {
    const promise = confirmChargeToast(5, dummyT);
    const options = vi.mocked(toast).mock.calls[0][1] as any;

    options.cancel.onClick();
    const result = await promise;
    expect(result).toBe(false);
  });

  it('resolves false on dismiss', async () => {
    const promise = confirmChargeToast(5, dummyT);
    const options = vi.mocked(toast).mock.calls[0][1] as any;

    options.onDismiss();
    const result = await promise;
    expect(result).toBe(false);
  });

  it('resolves false on autoClose', async () => {
    const promise = confirmChargeToast(5, dummyT);
    const options = vi.mocked(toast).mock.calls[0][1] as any;

    options.onAutoClose();
    const result = await promise;
    expect(result).toBe(false);
  });

  it('maintains true when onDismiss is called after action click', async () => {
    const promise = confirmChargeToast(5, dummyT);
    const options = vi.mocked(toast).mock.calls[0][1] as any;

    options.action.onClick();
    options.onDismiss();
    const result = await promise;
    expect(result).toBe(true);
  });

  it('maintains false when action click is called after onDismiss', async () => {
    const promise = confirmChargeToast(5, dummyT);
    const options = vi.mocked(toast).mock.calls[0][1] as any;

    options.onDismiss();
    options.action.onClick();
    const result = await promise;
    expect(result).toBe(false);
  });

  it('replaces {k} with value in toast message and leaves no placeholder', async () => {
    confirmChargeToast(7, dummyT);
    const msg = vi.mocked(toast).mock.calls[0][0] as string;
    expect(msg).toBe('이번 조회는 7코인입니다');
    expect(msg).not.toContain('{k}');
  });

  it('uses customMessage when provided', async () => {
    confirmChargeToast(null, dummyT, 'custom message');
    const msg = vi.mocked(toast).mock.calls[0][0] as string;
    expect(msg).toBe('custom message');
  });
});
