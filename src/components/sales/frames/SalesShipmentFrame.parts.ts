import { toast } from "sonner";

export async function downloadEdi856(
  apiFetch: any,
  orderId: string,
  t: (key: string) => string
): Promise<void> {
  try {
    const res = await apiFetch('/api/scm/edi856/sftp', { method: 'POST', body: JSON.stringify({ orderId }) });
    const data = await res.json();
    if (!res.ok || !data.success) {
      toast.error(data.error || 'EDI 856 처리 실패');
      return;
    }
    if (data.mode === 'auto') {
      toast.success(t('거래처 SFTP로 자동 전송되었습니다.'));
      return;
    }
    const blob = new Blob([data.ediText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EDI856_ASN_${orderId}.edi`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(t('ASN 파일이 다운로드되었습니다.'));
  } catch (err: any) {
    toast.error(err.message || 'EDI 856 요청 실패');
  }
}
