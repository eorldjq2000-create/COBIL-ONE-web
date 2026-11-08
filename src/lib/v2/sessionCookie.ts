export async function clearSessionCookie(token?: string | null): Promise<void> {
  if (!token) return;
  const response = await fetch('/api/v2/me/session', {
    method: 'DELETE', credentials: 'same-origin', keepalive: true,
    headers: { Authorization: `Bearer ${token}`, 'X-Cobil-Session': 'clear', 'Idempotency-Key': crypto.randomUUID() },
  });
  if (!response.ok) throw new Error('Session cleanup failed');
}
