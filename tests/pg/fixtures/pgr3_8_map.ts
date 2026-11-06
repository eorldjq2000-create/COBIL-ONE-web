import fs from 'node:fs';
import path from 'node:path';

// 지도의 상태 줄 라벨 → 테이블
const STATE_LABELS: Record<string, string> = {
  게시글: 'board_post',
  문서: 'doc_document',
  계약: 'rental_contract',
  청구: 'rental_billing_schedule',
  사고: 'ehs_incident',
  위험: 'ehs_risk',
};

const mapPath = path.resolve(
  __dirname,
  '../../../docs/design/pg-rebuild/01_domain_map.md'
);

function sectionLine(prefix: string, sectionNo: number): string {
  const lines = fs.readFileSync(mapPath, 'utf8').split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## ${sectionNo}. `));
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  const body = end === -1 ? rest : rest.slice(0, end);
  const hit = body.find((l) => l.startsWith(prefix));
  if (!hit) throw new Error(`${sectionNo}절에 ${prefix} 줄이 없습니다`);
  return hit;
}

export const mapTables = [24, 25, 26, 27, 28].flatMap((n) =>
  [...sectionLine('- 테이블:', n).matchAll(/`([a-z_]+)`/g)].map((m) => m[1])
);

export function mapEdges(): Set<string> {
  const edges = new Set<string>();
  for (const n of [24, 25, 26, 27, 28]) {
    const line = sectionLine('- 상태:', n);
    if (n === 25) {
      const match = line.match(/`([^`]+)`/);
      if (match) {
        const chain = match[1].split('→').map((t) => t.trim().split('/'));
        for (let i = 0; i < chain.length - 1; i++) {
          for (const a of chain[i]) {
            for (const b of chain[i + 1]) {
              edges.add(`helpdesk_ticket:${a}>${b}`);
            }
          }
        }
      }
    } else if (n === 26) {
      const match = line.match(/`([^`]+)`/);
      if (match) {
        const chain = match[1].split('→').map((t) => t.trim().split('/'));
        for (let i = 0; i < chain.length - 1; i++) {
          for (const a of chain[i]) {
            for (const b of chain[i + 1]) {
              edges.add(`service_ticket:${a}>${b}`);
            }
          }
        }
      }
    } else {
      for (const m of line.matchAll(/([가-힣]+)\s*`([^`]+)`/g)) {
        const table = STATE_LABELS[m[1]];
        if (!table) continue;
        const chain = m[2].split('→').map((t) => t.trim().split('/'));
        for (let i = 0; i < chain.length - 1; i++) {
          for (const a of chain[i]) {
            for (const b of chain[i + 1]) {
              edges.add(`${table}:${a}>${b}`);
            }
          }
        }
      }
    }
  }
  return edges;
}
