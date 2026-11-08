export interface HelpdeskTicketRow {
  id: string; ticket_no: string; requester_id: string; subject: string; content: string | null;
  priority: string; status: string; sla_due_at: string | null; created_at: string; row_version: number;
}
export interface HelpdeskCommentRow {
  id: string; ticket_id: string; author_id: string; body: string; is_internal: boolean; created_at: string;
}
export interface HelpdeskFaqRow { id: string; question: string; answer: string; status: string }
export interface TicketCreate {
  ticket_no: string; requester_id: string; subject: string; priority: string; content: string | null; sla_due_at: string | null;
}
