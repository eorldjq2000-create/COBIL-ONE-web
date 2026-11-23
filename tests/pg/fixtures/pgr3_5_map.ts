import { readFileSync } from 'node:fs';

export const excludedTables: string[] = [];
export const transitionExceptions: Record<string, string[]> = {
  quality_inspection: [
    'FAILED->CONCESSION',
    'IN_PROGRESS->CONCESSION',
    'IN_PROGRESS->FAILED',
    'IN_PROGRESS->PASSED',
    'PLANNED->IN_PROGRESS',
  ],
};

const entities: Record<string, string[]> = {
  검사: ['quality_inspection'],
  NCR: ['nonconformance'],
  CAPA: ['capa'],
  클레임: ['quality_claim'],
  전표: ['journal_entry'],
  기간: ['fiscal_year', 'accounting_period'],
  세금계산서: ['tax_invoice'],
  신고: ['vat_return'],
};

const statePattern = new RegExp(
  `(${Object.keys(entities).join('|')})\\s*\`([^\`]*→[^\`]*)\``,
  'g'
);

export function domainMap() {
  const source = readFileSync('docs/design/pg-rebuild/01_domain_map.md', 'utf8');
  const sections = [...source.matchAll(/^## (14|15|16)\.[\s\S]*?(?=^## |$(?![\s\S]))/gm)];
  if (sections.length !== 3) throw new Error('도메인 지도 14·15·16절이 모두 필요합니다');
  const tables: string[] = [];
  const edges: Record<string, string[]> = {};
  const seen = new Set<string>();
  for (const [section] of sections) {
    const tableLine = section.match(/^- 테이블:\s*(.+)$/m);
    const stateLine = section.match(/^- 상태:\s*(.+)$/m);
    if (!tableLine || !stateLine) throw new Error('테이블 또는 상태 선언이 없습니다');
    tables.push(...[...tableLine[1].matchAll(/`([a-z_]+)`/g)].map((match) => match[1]));
    for (const [, label, states] of stateLine[1].matchAll(statePattern)) {
      seen.add(label);
      const chain = states.split('→').map((part) => part.trim().split('/'));
      const entityEdges: string[] = [];
      for (let index = 0; index < chain.length - 1; index++) {
        for (const from of chain[index]) {
          for (const to of chain[index + 1]) entityEdges.push(`${from}->${to}`);
        }
      }
      for (const table of entities[label]) edges[table] = entityEdges.sort();
    }
  }
  for (const label of Object.keys(entities)) {
    if (!seen.has(label)) throw new Error(`상태 선언을 찾지 못했습니다: ${label}`);
  }
  return { tables, edges };
}
