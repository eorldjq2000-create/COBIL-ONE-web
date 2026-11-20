import { v2List } from '@/lib/v2/client';

// PGR147: 옛 /api/finance/initial-data(Firebase 토큰 전용) 대신 v2 목록 3개를 읽어 옛 응답 모양으로 바꾼다.
type Row = Record<string, any>;
const PAGE = 200;
const MAX_ROWS = 2000; // ponytail: 목록당 2000행 상한, 넘는 회사가 생기면 서버 묶음 조회로

async function listAll(resource: string, filters?: Record<string, string>): Promise<Row[]> {
  const out: Row[] = [];
  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const page = await v2List<Row>(resource, { limit: PAGE, offset, ...(filters ? { filters } : {}) });
    out.push(...page.rows);
    if (page.rows.length < PAGE) break;
  }
  return out;
}

export async function loadJournalInitialData() {
  const [accounts, parties, projects] = await Promise.all([
    listAll('accounts', { status: 'ACTIVE' }),
    listAll('parties'),
    listAll('projects'),
  ]);
  return {
    accounts: accounts
      .map((a): Row => ({ ...a, active: a.status === 'ACTIVE' }))
      .sort((a, b) => String(a.code ?? '').localeCompare(String(b.code ?? ''))) as any[],
    clients: parties.map((p) => ({ id: p.id, client_name: p.legal_name })),
    projects: projects.map((p) => ({ id: p.id, project_name: p.name })),
  };
}
