import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET as getCustomers, POST as createCustomer } from './customers/route';
import { GET as getLeads, POST as createLead } from './leads/route';
import { GET as getOpportunities, POST as createOpportunity, PATCH as updateOpportunityStage } from './opportunities/route';

describe('Sales CRM API Suite', () => {
  let fakeFirestore: any;
  let mockCollection: any;
  let mockDoc: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockDoc = {
      id: 'doc-auto-123',
      set: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue({
        exists: true,
        id: 'opp-1',
        data: () => ({ stage: 'LEAD', opportunity_name: 'Big Deal' }),
      }),
    };

    mockCollection = {
      doc: vi.fn().mockReturnValue(mockDoc),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({
        docs: [
          { id: '1', data: () => ({ name: 'Test Entity', created_at: '2026-08-20T00:00:00Z' }) }
        ],
      }),
    };

    fakeFirestore = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: vi.fn().mockReturnValue(mockCollection),
        }),
      }),
      runTransaction: vi.fn(async (callback) => {
        return callback({
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
          update: vi.fn(),
        });
      }),
    };

    mocks.getAdminDb.mockReturnValue(fakeFirestore);
  });

  describe('CRM Customers API', () => {
    it('returns 403 when sales module is not entitled', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-1', role: 'STAFF' },
      });
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'Plan upgrade required' });

      const res = await getCustomers(new NextRequest('http://localhost:3000/api/sales/crm/customers'));
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toBe('Plan upgrade required');
    });

    it('creates a new customer record successfully', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-1', role: 'ADMIN', uid: 'user-1', user_name: 'Manager' },
      });
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

      const res = await createCustomer(
        new NextRequest('http://localhost:3000/api/sales/crm/customers', {
          method: 'POST',
          body: JSON.stringify({
            company_name: 'Acme Corp',
            contact_name: 'John Doe',
            contact_email: 'john@acme.com',
            credit_limit: 10000000,
          }),
        })
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.customer.company_name).toBe('Acme Corp');
    });
  });

  describe('CRM Leads API', () => {
    it('rejects lead creation when company_name or contact_name is missing', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-1', role: 'ADMIN', uid: 'user-1' },
      });
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

      const res = await createLead(
        new NextRequest('http://localhost:3000/api/sales/crm/leads', {
          method: 'POST',
          body: JSON.stringify({ company_name: '' }),
        })
      );

      expect(res.status).toBe(400);
    });

    it('creates a lead successfully with generated lead number', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-1', role: 'ADMIN', uid: 'user-1', user_name: 'Sales Rep' },
      });
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

      const res = await createLead(
        new NextRequest('http://localhost:3000/api/sales/crm/leads', {
          method: 'POST',
          body: JSON.stringify({
            company_name: 'Beta LLC',
            contact_name: 'Jane Smith',
            interest_item: 'ERP Custom Pack',
          }),
        })
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.lead.status).toBe('NEW');
    });
  });

  describe('CRM Opportunities API & FSM State Transitions', () => {
    it('updates opportunity stage according to valid state machine', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-1', role: 'ADMIN', uid: 'user-1', user_name: 'Sales Rep' },
      });
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

      const res = await updateOpportunityStage(
        new NextRequest('http://localhost:3000/api/sales/crm/opportunities', {
          method: 'PATCH',
          body: JSON.stringify({
            opportunityId: 'opp-1',
            nextStage: 'QUALIFIED',
          }),
        })
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.opportunity.stage).toBe('QUALIFIED');
      expect(data.opportunity.win_probability).toBe(40);
    });
  });
});
