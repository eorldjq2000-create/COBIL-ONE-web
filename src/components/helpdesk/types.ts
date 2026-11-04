import {
  HelpdeskCategory,
  HelpdeskPriority,
  HelpdeskStatus,
  InternalTicket,
  TicketStats,
  HelpdeskFaq,
} from '@/lib/helpdesk/types';

export interface HelpdeskFilterState {
  status: HelpdeskStatus | 'ALL';
  category: HelpdeskCategory | 'ALL';
  priority: HelpdeskPriority | 'ALL';
  search: string;
}

export interface HelpdeskMainProps {
  initialTickets?: InternalTicket[];
  initialStats?: TicketStats;
  initialFaqs?: HelpdeskFaq[];
}
