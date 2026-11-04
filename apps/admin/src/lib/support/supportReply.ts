export type TicketStatus = 'open' | 'closed';
export type TicketStatusFilter = 'open' | 'closed' | 'all';

export interface SupportTicketItem {
  id: string;
  uid: string;
  email: string;
  user_name: string;
  company_code?: string | null;
  company_name?: string | null;
  title: string;
  content: string;
  status: TicketStatus | string;
  reply?: string | null;
  created_at_ms: number;
  replied_at_ms?: number | null;
  replied_by_email?: string | null;
  first_replied_at_ms?: number | null;
}

export interface ListQueryFilter {
  status: TicketStatusFilter;
  company: string | null;
}

export type ValidationResult<T> =
  | { valid: true; value: T; error?: undefined }
  | { valid: false; value?: undefined; error: string };

export type QueryResult =
  | { valid: true; filter: ListQueryFilter; error?: undefined }
  | { valid: false; filter?: undefined; error: string };

export function validateReply(reply: unknown): ValidationResult<string> {
  if (typeof reply !== 'string') {
    return { valid: false, error: '답변 내용은 문자열이어야 합니다.' };
  }
  const trimmed = reply.trim();
  if (trimmed.length === 0) {
    return { valid: false, error: '답변 내용을 입력해주세요.' };
  }
  if (trimmed.length > 2000) {
    return { valid: false, error: '답변은 최대 2000자까지 작성 가능합니다.' };
  }
  return { valid: true, value: trimmed };
}

export function validateTicketId(id: unknown): ValidationResult<string> {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) {
    return { valid: false, error: '유효하지 않은 문의 ID 형식입니다.' };
  }
  return { valid: true, value: id };
}

export function parseListQuery(
  searchParams: URLSearchParams | Record<string, string | null | undefined>
): QueryResult {
  let statusRaw: string | null | undefined;
  let companyRaw: string | null | undefined;

  if (searchParams instanceof URLSearchParams) {
    statusRaw = searchParams.get('status');
    companyRaw = searchParams.get('company');
  } else {
    statusRaw = searchParams.status;
    companyRaw = searchParams.company;
  }

  let status: TicketStatusFilter = 'all';
  if (statusRaw !== undefined && statusRaw !== null && statusRaw !== '') {
    if (statusRaw === 'open' || statusRaw === 'closed' || statusRaw === 'all') {
      status = statusRaw;
    } else {
      return { valid: false, error: '유효하지 않은 status 파라미터입니다 (all, open, closed 허용).' };
    }
  }

  let company: string | null = null;
  if (companyRaw !== undefined && companyRaw !== null) {
    const trimmedCompany = companyRaw.trim();
    if (trimmedCompany.length > 50) {
      return { valid: false, error: 'company 검색어는 50자 이하여야 합니다.' };
    }
    if (trimmedCompany.length > 0) {
      company = trimmedCompany;
    }
  }

  return { valid: true, filter: { status, company } };
}

export function filterTickets(
  tickets: SupportTicketItem[],
  filter: ListQueryFilter
): SupportTicketItem[] {
  return tickets.filter((ticket) => {
    // 1. Status Filter
    if (filter.status === 'open' && ticket.status !== 'open') return false;
    if (filter.status === 'closed' && ticket.status !== 'closed') return false;

    // 2. Company Filter
    if (filter.company) {
      if (filter.company === '__none__') {
        // 개인 문의: company_code null 또는 빈 값
        if (ticket.company_code && ticket.company_code.trim() !== '') return false;
      } else {
        const queryTerm = filter.company.toLowerCase();
        const nameMatch = ticket.company_name?.toLowerCase().includes(queryTerm);
        // SPEC §7: "회사코드 완전일치(부분일치 아님)"
        const codeMatch = ticket.company_code?.toLowerCase() === queryTerm;
        if (!nameMatch && !codeMatch) return false;
      }
    }

    return true;
  });
}

export function buildReplyNotification(ticketId: string, title: string) {
  const truncatedTitle = (title || '').slice(0, 40);
  const body = `"${truncatedTitle}" 문의에 운영자 답변이 등록되었습니다. 고객센터에서 확인하세요.`;
  return {
    docId: `support_reply_${ticketId}`,
    data: {
      type: 'support_reply' as const,
      title: '1:1 문의 답변이 도착했습니다',
      body,
      message: body,
      is_read: false as const,
      status: 'unread' as const,
      payload_data: { ticketId },
    },
  };
}
