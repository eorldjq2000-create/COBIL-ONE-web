import type { Firestore } from 'firebase-admin/firestore';
import type { AppUserData } from '@/lib/api-auth';
import type { RentalContract, RentalBillingRecord, ContractKind } from '@/lib/rental/types';
import { getContractCollectionName, extractActorBranchUid } from './rentalCommon';
import { calculateBillingAmounts, calculateNextBillingDate } from '@/lib/rental/rentalCalculations';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { toKstDateTimeString } from '@/lib/kst';
import { logAuditAction } from '@/utils/auditLogger';

export class BillingError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status = 400) {
    super(message);
    this.name = 'BillingError';
    this.code = code;
    this.status = status;
  }
}

export interface ExecuteBillingInput {
  contractId: string;
  kind: ContractKind;
  billingMonth: string;
  billingDate?: string;
}

export async function executeMonthlyBilling(
  db: Firestore,
  company_code: string,
  uid: string,
  userData: AppUserData,
  input: ExecuteBillingInput
): Promise<RentalBillingRecord> {
  const colName = getContractCollectionName(input.kind);
  const contractRef = db.collection('Companies').doc(company_code).collection(colName).doc(input.contractId);
  const billingDate = input.billingDate || `${input.billingMonth}-25`;

  return db.runTransaction(async (tx) => {
    // 1. 회계 월 마감 잠금 검사 (SPEC 필수)
    await assertMonthOpen(db, company_code, billingDate, tx);

    const cSnap = await tx.get(contractRef);
    if (!cSnap.exists) {
      throw new BillingError('계약을 찾을 수 없습니다.', 'CONTRACT_NOT_FOUND', 404);
    }
    const contract = cSnap.data() as RentalContract;

    const billingId = `RB-${input.contractId}-${input.billingMonth}`;
    const billingRef = db.collection('Companies').doc(company_code).collection('RentalBillings').doc(billingId);
    const existingBill = await tx.get(billingRef);
    if (existingBill.exists) {
      throw new BillingError('해당 월 청구가 이미 존재합니다.', 'BILLING_ALREADY_EXISTS', 409);
    }

    const { amount, vat, totalAmount } = calculateBillingAmounts(contract.monthly_fee);
    const nowKst = toKstDateTimeString();
    const branchUid = extractActorBranchUid(userData);

    // 2. 전표 (JournalEntries) 생성
    const voucherRef = db.collection('Companies').doc(company_code).collection('JournalEntries').doc();
    const isRental = input.kind === 'RENTAL';
    const voucherData = {
      date: billingDate,
      description: `[${isRental ? '렌탈청구' : '리스지급'}] ${contract.contract_no} ${contract.asset_name}`,
      status: 'POSTED',
      branch_uid: branchUid,
      created_by: uid,
      created_at: nowKst,
      entries: isRental
        ? [
            { account_code: '108', account_name: '외상매출금', debit: totalAmount, credit: 0 },
            { account_code: '404', account_name: '렌탈매출', debit: 0, credit: amount },
            { account_code: '255', account_name: '부가세예수금', debit: 0, credit: vat },
          ]
        : [
            { account_code: '819', account_name: '지급임차료', debit: amount, credit: 0 },
            { account_code: '135', account_name: '부가세대급금', debit: vat, credit: 0 },
            { account_code: '253', account_name: '미지급금', debit: 0, credit: totalAmount },
          ],
    };
    tx.set(voucherRef, voucherData);

    // 3. 청구 내역 저장
    const record: RentalBillingRecord = {
      id: billingId,
      contract_id: input.contractId,
      contract_no: contract.contract_no,
      kind: input.kind,
      billing_month: input.billingMonth,
      billing_date: billingDate,
      amount,
      vat,
      total_amount: totalAmount,
      status: 'BILLED',
      voucher_id: voucherRef.id,
      branch_uid: branchUid,
      created_at: nowKst,
    };
    tx.set(billingRef, record);

    // 4. 다음 청구일 갱신 및 이력
    const nextBilling = calculateNextBillingDate(contract.start_date, contract.billing_day, billingDate);
    tx.update(contractRef, {
      next_billing_date: nextBilling,
      updated_at: nowKst,
      updated_by: uid,
    });

    const histRef = contractRef.collection('History').doc();
    tx.set(histRef, {
      contract_id: input.contractId,
      action: 'BILLING',
      to_status: contract.status,
      note: `월 청구 완료 (${input.billingMonth}): ${totalAmount} 원`,
      performed_by: userData.name || userData.user_name || uid,
      performed_at: nowKst,
    });

    logAuditAction(tx, db, {
      company_code,
      branchCode: userData.branch_code || 'HQ',
      uid,
      name: userData.name || userData.user_name || '관리자',
      rank: userData.position_name || userData.rank || '사원',
      module: 'RentalBillings',
      action: 'CREATE',
      documentId: billingId,
      afterData: record,
    });

    return record;
  });
}
