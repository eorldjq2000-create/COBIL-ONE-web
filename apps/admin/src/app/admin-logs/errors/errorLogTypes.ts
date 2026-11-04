import { Timestamp } from "firebase/firestore";

export interface ErrorLog {
  id: string;
  errorHash: string;
  message: string;
  stack: string;
  url: string;
  ip: string;
  userAgent: string;
  userId: string;
  company_code?: string;
  ['companyCode']?: string;
  count: number;
  createdAt: Timestamp;
  lastSeenAt: Timestamp;
}
