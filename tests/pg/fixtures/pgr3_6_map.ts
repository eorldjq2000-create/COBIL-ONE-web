import { readFileSync } from 'node:fs';

export const excludedTables: string[] = [];
export const transitionExceptions: Record<string, string[]> = {};
const entities: Record<string, string> = {
  bank_transaction: '은행거래', fixed_asset: '자산', budget: '예산',
  expense_claim: '경비', card_transaction: '카드거래', payroll_run: '급여런',
  withholding_filing: '신고', insurance_event: '보험사건',
};

export function readDomainMap() {
  const content = readFileSync('docs/design/pg-rebuild/01_domain_map.md', 'utf8');
  const sections = content.split(/(?=^## )/m).filter((section) =>
    /^## (17|18|22)\./.test(section));
  const tables: string[] = [];
  const states: Record<string, { initial: string; edges: string[] }> = {};
  for (const section of sections) {
    const tableLine = section.match(/^- 테이블: (.+)$/m);
    if (!tableLine) throw new Error('도메인 지도 테이블 목록이 없습니다');
    const sectionTables = [...tableLine[1].matchAll(/`([a-z_]+)`/g)]
      .map((match) => match[1]);
    tables.push(...sectionTables);
    const statusLine = section.match(/^- 상태: (.+)$/m)?.[1] ?? '';
    for (const table of sectionTables) {
      if (!entities[table]) continue;
      const entity = statusLine.split(';').find((part) =>
        part.trim().startsWith(`${entities[table]} `));
      const path = entity?.match(/`([^`]+)`/)?.[1];
      if (!path) throw new Error(`도메인 지도 상태가 없습니다: ${table}`);
      const steps = path.split('→').map((step) => step.trim().split('/'));
      const edges: string[] = [];
      for (let index = 0; index < steps.length - 1; index++) {
        for (const from of steps[index]) {
          for (const to of steps[index + 1]) edges.push(`${from}->${to}`);
        }
      }
      states[table] = { initial: steps[0][0], edges: edges.sort() };
    }
  }
  return { sections, tables, states };
}
