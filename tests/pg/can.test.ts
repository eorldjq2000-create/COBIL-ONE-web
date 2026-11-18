import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { can, PermissionGrant, ActorContext, ResourceContext } from '../../src/server/authz/can';

describe('src/server/authz/can.ts', () => {
  const companyA = crypto.randomUUID();
  const companyB = crypto.randomUUID();
  const branchA1 = crypto.randomUUID();
  const branchA2 = crypto.randomUUID();
  const memberId = crypto.randomUUID();

  const actor: ActorContext = {
    id: memberId,
    companyId: companyA,
    branchId: branchA1,
  };

  const sampleGrants: PermissionGrant[] = [
    {
      company_id: companyA,
      member_id: memberId,
      action: 'read',
      resource_type: 'sales_order',
      scope_type: 'COMPANY',
      scope_id: null,
      valid_from: new Date(Date.now() - 60000),
      valid_to: null,
    },
    {
      company_id: companyA,
      member_id: memberId,
      action: 'write',
      resource_type: 'sales_order',
      scope_type: 'BRANCH',
      scope_id: branchA1,
      valid_from: new Date(Date.now() - 60000),
      valid_to: null,
    },
    {
      company_id: companyA,
      member_id: memberId,
      action: 'confirm',
      resource_type: 'sales_order',
      scope_type: 'SELF',
      scope_id: null,
      valid_from: new Date(Date.now() - 60000),
      valid_to: null,
    },
  ];

  it('회사 범위 권한 허용 (read sales_order in Company A)', () => {
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyA,
      branchId: branchA2,
    };
    expect(can(actor, 'read', resource, sampleGrants)).toBe(true);
  });

  it('지점 범위 권한 허용 (write sales_order in branchA1)', () => {
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyA,
      branchId: branchA1,
    };
    expect(can(actor, 'write', resource, sampleGrants)).toBe(true);
  });

  it('지점 범위 권한 거부 (write sales_order in other branch branchA2)', () => {
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyA,
      branchId: branchA2,
    };
    expect(can(actor, 'write', resource, sampleGrants)).toBe(false);
  });

  it('권한 없는 액션 거부 (delete sales_order)', () => {
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyA,
      branchId: branchA1,
    };
    expect(can(actor, 'delete', resource, sampleGrants)).toBe(false);
  });

  it('다른 회사 자원 거부 (resource in Company B)', () => {
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyB,
    };
    expect(can(actor, 'read', resource, sampleGrants)).toBe(false);
  });

  it('만료된 권한 거부', () => {
    const expiredGrants: PermissionGrant[] = [
      {
        company_id: companyA,
        member_id: memberId,
        action: 'export',
        resource_type: 'sales_order',
        scope_type: 'COMPANY',
        scope_id: null,
        valid_from: new Date(Date.now() - 100000),
        valid_to: new Date(Date.now() - 50000),
      },
    ];
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyA,
    };
    expect(can(actor, 'export', resource, expiredGrants)).toBe(false);
  });

  it('취소된 권한(cancelled_at) 거부', () => {
    const cancelledGrants: PermissionGrant[] = [
      {
        company_id: companyA,
        member_id: memberId,
        action: 'print',
        resource_type: 'sales_order',
        scope_type: 'COMPANY',
        scope_id: null,
        valid_from: new Date(Date.now() - 100000),
        cancelled_at: new Date(Date.now() - 1000),
      },
    ];
    const resource: ResourceContext = {
      type: 'sales_order',
      companyId: companyA,
    };
    expect(can(actor, 'print', resource, cancelledGrants)).toBe(false);
  });

  it('manage 권한은 read·create·cancel 을 허용하고 approve·grant 는 거부한다', () => {
    const grants: PermissionGrant[] = [{
      company_id: companyA, member_id: memberId, action: 'manage', resource_type: 'journal_entry',
      scope_type: 'COMPANY', scope_id: null, valid_from: new Date(Date.now() - 60000), valid_to: null,
    }];
    const resource: ResourceContext = { type: 'journal_entry', companyId: companyA };
    expect(can(actor, 'read', resource, grants)).toBe(true);
    expect(can(actor, 'create', resource, grants)).toBe(true);
    expect(can(actor, 'cancel', resource, grants)).toBe(true);
    expect(can(actor, 'approve', resource, grants)).toBe(false);
    expect(can(actor, 'grant', resource, grants)).toBe(false);
  });

  it('admin 권한은 같은 자원의 모든 행위를 허용하고 다른 자원은 거부한다', () => {
    const grants: PermissionGrant[] = [{
      company_id: companyA, member_id: memberId, action: 'admin', resource_type: 'sales_order',
      scope_type: 'COMPANY', scope_id: null, valid_from: new Date(Date.now() - 60000), valid_to: null,
    }];
    const resource: ResourceContext = { type: 'sales_order', companyId: companyA };
    expect(can(actor, 'approve', resource, grants)).toBe(true);
    expect(can(actor, 'delete', resource, grants)).toBe(true);
    expect(can(actor, 'read', { type: 'purchase_order', companyId: companyA }, grants)).toBe(false);
  });

  it('다른 회사의 manage 권한은 쓰이지 않는다', () => {
    const grants: PermissionGrant[] = [{
      company_id: companyB, member_id: memberId, action: 'manage', resource_type: 'journal_entry',
      scope_type: 'COMPANY', scope_id: null, valid_from: new Date(Date.now() - 60000), valid_to: null,
    }];
    expect(can(actor, 'read', { type: 'journal_entry', companyId: companyA }, grants)).toBe(false);
  });
});
