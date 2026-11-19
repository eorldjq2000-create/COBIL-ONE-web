import fs from 'node:fs';
import path from 'node:path';

// 지도의 상태 줄 라벨 → 테이블
const STATE_LABELS: Record<string, string> = {
  직원: 'employee',
  휴가: 'leave_request',
  평가: 'evaluation',
  평가주기: 'evaluation_cycle',
  지원: 'application',
  교육신청: 'education_registration',
  퇴직: 'resignation',
  퇴직금: 'severance_pay',
  인스턴스: 'approval_instance',
  단계: 'approval_step_instance',
};
const mapPath = path.resolve(__dirname, '../../../docs/design/pg-rebuild/01_domain_map.md');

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

export const mapTables = [21, 23].flatMap((n) =>
  [...sectionLine('- 테이블:', n).matchAll(/`([a-z_]+)`/g)].map((m) => m[1])
);

export function mapEdges(): Set<string> {
  const edges = new Set<string>();
  for (const n of [21, 23]) {
    const line = sectionLine('- 상태:', n);
    for (const m of line.matchAll(/([가-힣]+)\s*`([^`]+)`/g)) {
      const table = STATE_LABELS[m[1]];
      if (!table) throw new Error(`알 수 없는 상태 라벨: ${m[1]}`);
      const chain = m[2].split('→').map((t) => t.trim().split('/'));
      for (let i = 0; i < chain.length - 1; i++)
        for (const a of chain[i])
          for (const b of chain[i + 1]) edges.add(`${table}:${a}>${b}`);
    }
  }
  return edges;
}
