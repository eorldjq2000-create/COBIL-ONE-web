import { InternalTicket, TicketListOptions, TicketStats } from '@/lib/helpdesk/types';

export async function getTicketList(
  db: any,
  company_code: string,
  options: TicketListOptions = {}
): Promise<InternalTicket[]> {
  const collectionRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets');

  let query: any = collectionRef;

  if (options.branch_uid) {
    query = query.where('branch_uid', '==', options.branch_uid);
  }
  if (options.status && options.status !== 'ALL') {
    query = query.where('status', '==', options.status);
  }
  if (options.category && options.category !== 'ALL') {
    query = query.where('category', '==', options.category);
  }
  if (options.priority && options.priority !== 'ALL') {
    query = query.where('priority', '==', options.priority);
  }

  const limitCount = options.limit || 100;
  const snapshot = await query.limit(limitCount).get();

  let tickets: InternalTicket[] = [];
  snapshot.forEach((doc: any) => {
    tickets.push({ id: doc.id, ...doc.data() });
  });

  // 클라이언트 검색어 필터링
  if (options.search) {
    const term = options.search.toLowerCase().trim();
    tickets = tickets.filter((t) => {
      const matchNo = t.ticket_no?.toLowerCase().includes(term);
      const matchTitle = t.title?.toLowerCase().includes(term);
      const matchContent = t.content?.toLowerCase().includes(term);
      const matchReq = t.requester?.name?.toLowerCase().includes(term);
      const matchAss = t.assignee?.name?.toLowerCase().includes(term);
      return matchNo || matchTitle || matchContent || matchReq || matchAss;
    });
  }

  // 생성일 최신순 정렬
  tickets.sort(
    (a, b) =>
      new Date(b.created_at || 0).getTime() -
      new Date(a.created_at || 0).getTime()
  );

  return tickets;
}

export async function getTicketById(
  db: any,
  company_code: string,
  ticketId: string
): Promise<InternalTicket | null> {
  const ticketRef = db
    .collection('Companies')
    .doc(company_code)
    .collection('InternalTickets')
    .doc(ticketId);

  const snap = await ticketRef.get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as InternalTicket;
}

export async function getTicketStats(
  db: any,
  company_code: string,
  branch_uid?: string
): Promise<TicketStats> {
  const tickets = await getTicketList(db, company_code, {
    branch_uid,
    limit: 500,
  });

  const nowMs = Date.now();
  const stats: TicketStats = {
    total: tickets.length,
    open: 0,
    assigned: 0,
    in_progress: 0,
    resolved: 0,
    closed: 0,
    breached: 0,
  };

  for (const t of tickets) {
    if (t.status === 'OPEN') stats.open++;
    else if (t.status === 'ASSIGNED') stats.assigned++;
    else if (t.status === 'IN_PROGRESS' || t.status === 'REOPENED')
      stats.in_progress++;
    else if (t.status === 'RESOLVED') stats.resolved++;
    else if (t.status === 'CLOSED') stats.closed++;

    // 미해결 상태에서 SLA 초과 여부
    if (
      t.status !== 'CLOSED' &&
      t.status !== 'RESOLVED' &&
      t.status !== 'CANCELLED'
    ) {
      if (t.sla_due && new Date(t.sla_due).getTime() < nowMs) {
        stats.breached++;
      }
    }
  }

  return stats;
}
