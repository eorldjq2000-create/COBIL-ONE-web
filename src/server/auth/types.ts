export interface AuthUser {
  id: string;
  email?: string;
  role?: string;
  payload: Record<string, unknown>;
}
