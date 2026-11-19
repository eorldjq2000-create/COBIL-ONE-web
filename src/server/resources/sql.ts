import type { ResourceDef } from './types';

const IDENT_REGEX = /^[a-z_][a-z0-9_]*$/;

export function quoteIdent(name: string): string {
  if (!IDENT_REGEX.test(name)) {
    throw new Error(`올바르지 않은 식별자입니다: ${name}`);
  }
  return `"${name}"`;
}

export function buildList(
  def: ResourceDef,
  filters: Record<string, any>,
  offset: number,
  limit: number,
  options?: { includeCancelled?: boolean }
): { text: string; values: any[] } {
  const statusCol = def.statusColumn ?? 'status';
  const hasStatus = Boolean(
    def.transitions ||
      def.statusColumn ||
      def.initialStatus ||
      def.editableStatuses ||
      def.filters?.includes(statusCol) ||
      def.listColumns?.includes(statusCol)
  );
  const autoCols = hasStatus
    ? ['id', statusCol, 'row_version']
    : ['id', 'row_version'];
  const cols = Array.from(
    new Set([...autoCols, ...def.listColumns])
  );
  const selectCols = cols.map((c) => quoteIdent(c)).join(', ');

  const whereClauses: string[] = [];
  const values: any[] = [];

  if (!options?.includeCancelled) {
    whereClauses.push('"cancelled_at" IS NULL');
  }

  for (const [col, val] of Object.entries(filters)) {
    if (!hasStatus && col === statusCol) {
      continue;
    }
    whereClauses.push(`${quoteIdent(col)} = $${values.length + 1}`);
    values.push(val);
  }

  const limitParam = `$${values.length + 1}`;
  values.push(limit);
  const offsetParam = `$${values.length + 1}`;
  values.push(offset);

  const whereStr =
    whereClauses.length > 0 ? ` WHERE ${whereClauses.join(' AND ')}` : '';
  const text = `SELECT ${selectCols} FROM app.${quoteIdent(
    def.table
  )}${whereStr} ORDER BY "created_at" DESC, "id" DESC LIMIT ${limitParam} OFFSET ${offsetParam}`;

  return { text, values };
}

export function buildGet(def: ResourceDef): { text: string } {
  return {
    text: `SELECT * FROM app.${quoteIdent(def.table)} WHERE "id" = $1`,
  };
}

export function buildInsert(
  def: ResourceDef,
  cols: string[]
): { text: string } {
  const fixedCols = ['company_id', 'created_by', 'branch_id'];
  const allCols = [...fixedCols, ...cols];
  const quotedCols = allCols.map((c) => quoteIdent(c)).join(', ');

  const valuePlaceholders = [
    'app.current_company_id()',
    '$1',
    '$2',
    ...cols.map((_, i) => `$${i + 3}`),
  ].join(', ');

  return {
    text: `INSERT INTO app.${quoteIdent(
      def.table
    )} (${quotedCols}) VALUES (${valuePlaceholders}) RETURNING *`,
  };
}

export function buildUpdate(
  def: ResourceDef,
  cols: string[]
): { text: string } {
  const setClauses = cols.map((col, i) => `${quoteIdent(col)} = $${i + 1}`);
  const updatedByParam = `$${cols.length + 1}`;
  const idParam = `$${cols.length + 2}`;
  const rowVersionParam = `$${cols.length + 3}`;

  setClauses.push('"row_version" = "row_version" + 1');
  setClauses.push('"updated_at" = clock_timestamp()');
  setClauses.push(`"updated_by" = ${updatedByParam}`);

  return {
    text: `UPDATE app.${quoteIdent(def.table)} SET ${setClauses.join(
      ', '
    )} WHERE "id" = ${idParam} AND "row_version" = ${rowVersionParam} RETURNING *`,
  };
}

export function buildTransition(def: ResourceDef): { text: string } {
  const statusCol = def.statusColumn ?? 'status';
  return {
    text: `UPDATE app.${quoteIdent(
      def.table
    )} SET ${quoteIdent(
      statusCol
    )} = $1, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $2 WHERE "id" = $3 AND ${quoteIdent(
      statusCol
    )} = $4 AND "cancelled_at" IS NULL RETURNING *`,
  };
}

export function buildCancel(def: ResourceDef): { text: string } {
  const col = quoteIdent(def.statusColumn ?? 'status');
  const setStatus = def.cancelSetsStatus ? `, ${col} = 'CANCELLED'` : '';
  // 상태 허용목록: 없으면 제한 없음, [] 이면 범용 취소 막음(재조회가 404·409 를 가른다), 있으면 그 상태만(PGR119)
  const guard = !def.cancelStatuses ? '' : def.cancelStatuses.length ? ` AND ${col} = ANY($4::text[])` : ' AND false';
  return {
    text: `UPDATE app.${quoteIdent(
      def.table
    )} SET "cancelled_at" = clock_timestamp(), "cancelled_by" = $1, "cancel_reason" = $2, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $1${setStatus} WHERE "id" = $3 AND "cancelled_at" IS NULL${guard} RETURNING *`,
  };
}
