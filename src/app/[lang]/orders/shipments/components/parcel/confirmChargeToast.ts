import { toast } from 'sonner';

export function confirmChargeToast(
  k: number | null,
  t: (key: string) => string,
  customMessage?: string
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (v: boolean) => {
      if (settled) return;
      settled = true;
      resolve(v);
    };

    const message =
      customMessage !== undefined
        ? customMessage
        : t('이번 조회는 {k}코인입니다').replace('{k}', String(k ?? 0));

    toast(message, {
      duration: 15000,
      action: {
        label: t('조회'),
        onClick: () => settle(true),
      },
      cancel: {
        label: t('취소'),
        onClick: () => settle(false),
      },
      onDismiss: () => settle(false),
      onAutoClose: () => settle(false),
    });
  });
}
