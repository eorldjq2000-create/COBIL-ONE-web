export function geminiOk(fields: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(fields) }] } }] }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
}
