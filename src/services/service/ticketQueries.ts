import { ServiceTicket, ServiceTicketStatus, TicketStats } from '@/lib/service/types';

export interface GetTicketListOptions {
  status?: ServiceTicketStatus;
  branch_uid?: string;
  search?: string;
  limit?: number;
}

export async function getTicketList(
  db: any,
  company_code: string,
  options: GetTicketListOptions = {}
): Promise<ServiceTicket[]> {
  const colRef = db.collection('Companies').doc(company_code).collection('ServiceTickets');
  let query: any = colRef;

  if (options.status) {
    query = query.where('status', '==', options.status);
  }
  if (options.branch_uid) {
    query = query.where('branch_uid', '==', options.branch_uid);
  }

  const snap = await query.get();
  let tickets: ServiceTicket[] = snap.docs.map((d: any) => ({
    id: d.id,
    ...d.data(),
  }));

  // 메모리 검색 보조
  if (options.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    tickets = tickets.filter((t) => {
      return (
        (t.no && t.no.toLowerCase().includes(q)) ||
        (t.client_name && t.client_name.toLowerCase().includes(q)) ||
        (t.item_name && t.item_name.toLowerCase().includes(q)) ||
        (t.serial && t.serial.toLowerCase().includes(q)) ||
        (t.symptom && t.symptom.toLowerCase().includes(q))
      );
    });
  }

  // 최신순 정렬
  tickets.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

  if (options.limit && options.limit > 0) {
    tickets = tickets.slice(0, options.limit);
  }

  return tickets;
}

export async function getTicketById(
  db: any,
  company_code: string,
  ticketId: string
): Promise<ServiceTicket | null> {
  const docRef = db.collection('Companies').doc(company_code).collection('ServiceTickets').doc(ticketId);
  const snap = await docRef.get();
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() } as ServiceTicket;
}

export async function getTicketStats(
  db: any,
  company_code: string,
  options: { branch_uid?: string } = {}
): Promise<TicketStats> {
  const allTickets = await getTicketList(db, company_code, { branch_uid: options.branch_uid });

  const status_counts: Record<ServiceTicketStatus, number> = {
    RECEIVED: 0,
    ASSIGNED: 0,
    IN_REPAIR: 0,
    DONE: 0,
    CLOSED: 0,
    CANCELLED: 0,
  };

  const symptomMap = new Map<string, number>();
  let recurrent_count = 0;

  for (const t of allTickets) {
    if (status_counts[t.status] !== undefined) {
      status_counts[t.status]++;
    }
    if (t.is_recurrent) {
      recurrent_count++;
    }
    const symptomKey = (t.symptom || '기타 증상').trim().slice(0, 30);
    symptomMap.set(symptomKey, (symptomMap.get(symptomKey) || 0) + 1);
  }

  const symptom_breakdown = Array.from(symptomMap.entries())
    .map(([symptom, count]) => ({ symptom, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const total_count = allTickets.length;
  const recurrent_rate = total_count > 0 ? Math.round((recurrent_count / total_count) * 1000) / 10 : 0;

  return {
    total_count,
    recurrent_count,
    recurrent_rate,
    status_counts,
    symptom_breakdown,
  };
}
