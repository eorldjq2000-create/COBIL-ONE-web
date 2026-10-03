/* eslint-disable @typescript-eslint/no-explicit-any */
// POST /api/qms/specs 트랜잭션 내부의 규격 문서 구성부 (동작 불변 분리)
export function buildSpecRecord(body: any, version: number, uid: string, user_name: string | undefined) {
  const matchKeys = Array.from(new Set([body.item_key.trim(), ...(Array.isArray(body.match_keys) ? body.match_keys : [])])).filter(Boolean);

  const normalizedItems = body.items.map((it: any, idx: number) => ({
    item_no: Number(it.item_no ?? idx + 1),
    name: String(it.name).trim(),
    type: it.type,
    critical: Boolean(it.critical),
    unit: it.unit ? String(it.unit).trim() : null,
    method: it.method ? String(it.method).trim() : null,
    lower: typeof it.lower === 'number' ? it.lower : null,
    upper: typeof it.upper === 'number' ? it.upper : null,
    target: typeof it.target === 'number' ? it.target : null,
  }));

  const specRecord = {
    item_key: body.item_key.trim(),
    match_keys: matchKeys,
    item_name: body.item_name.trim(),
    inspection_type: body.inspection_type,
    version,
    active: true,
    supersedes: body.supersedes || null,
    superseded_by: null,
    aql_level: body.aql_level || 'II',
    aql_value: Number(body.aql_value || 2.5),
    items: normalizedItems,
    change_note: body.change_note?.trim() || '',
    created_by: uid,
    created_by_name: user_name || '검사원',
    created_at: new Date().toISOString(),
  };
  return specRecord;
}
