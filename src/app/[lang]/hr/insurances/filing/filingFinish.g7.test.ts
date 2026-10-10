import { describe, it, expect } from 'vitest';
import { actionsFor, type FilingBatchFinishTarget } from './filingFinish.logic';

describe('filingFinish actionsFor (HF-7)', () => {
  it('shows [CREATE_FILE] in DRAFT only when errorCount is 0', () => {
    const draftBatch: FilingBatchFinishTarget = { status: 'DRAFT', kind: 'ACQ' };

    expect(actionsFor(draftBatch, { errorCount: 0 })).toContain('CREATE_FILE');
    expect(actionsFor(draftBatch, 0)).toContain('CREATE_FILE');

    expect(actionsFor(draftBatch, { errorCount: 1 })).not.toContain('CREATE_FILE');
    expect(actionsFor(draftBatch, 2)).not.toContain('CREATE_FILE');
    expect(actionsFor(draftBatch)).not.toContain('CREATE_FILE');
  });

  it('shows [CREATE_FILE] in GENERATED only when errorCount is 0', () => {
    const genBatch: FilingBatchFinishTarget = { status: 'GENERATED', kind: 'ACQ' };

    expect(actionsFor(genBatch, { errorCount: 0 })).toContain('CREATE_FILE');
    expect(actionsFor(genBatch, 0)).toContain('CREATE_FILE');

    expect(actionsFor(genBatch, { errorCount: 1 })).not.toContain('CREATE_FILE');
    expect(actionsFor(genBatch, 3)).not.toContain('CREATE_FILE');
    expect(actionsFor(genBatch)).not.toContain('CREATE_FILE');
  });

  it('shows [RE_DOWNLOAD] in FILED status', () => {
    const filedBatch: FilingBatchFinishTarget = { status: 'FILED', kind: 'ACQ', agency_result: 'NO_ERROR' };
    const actions = actionsFor(filedBatch, { errorCount: 0 });
    expect(actions).toContain('RE_DOWNLOAD');
  });

  it('hides [CREATE_FILE] and [RE_DOWNLOAD] when kind is WITHHOLDING_STATEMENT and user has no ledger access', () => {
    const withholdingDraft: FilingBatchFinishTarget = {
      status: 'DRAFT',
      kind: 'WITHHOLDING_STATEMENT',
    };
    const withholdingFiled: FilingBatchFinishTarget = {
      status: 'FILED',
      kind: 'WITHHOLDING_STATEMENT',
      agency_result: 'NO_ERROR',
    };

    const staffUser = { role: 'staff', custom_permissions: {} };
    const adminUser = { rank: '대표' };
    const payrollUser = { role: 'staff', custom_permissions: { canViewAllPayroll: true } };

    // Staff without permission
    expect(actionsFor(withholdingDraft, { errorCount: 0, user: staffUser })).not.toContain('CREATE_FILE');
    expect(actionsFor(withholdingFiled, { user: staffUser })).not.toContain('RE_DOWNLOAD');

    // Admin with permission
    expect(actionsFor(withholdingDraft, { errorCount: 0, user: adminUser })).toContain('CREATE_FILE');
    expect(actionsFor(withholdingFiled, { user: adminUser })).toContain('RE_DOWNLOAD');

    // Payroll user with permission
    expect(actionsFor(withholdingDraft, { errorCount: 0, user: payrollUser })).toContain('CREATE_FILE');
    expect(actionsFor(withholdingFiled, { user: payrollUser })).toContain('RE_DOWNLOAD');
  });
});
