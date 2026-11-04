import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import type { AppUserData } from '@/lib/api-auth';
import type { RentalContract, ContractKind, ContractType } from '@/lib/rental/types';
import { getContractCollectionName, extractActorBranchUid, formatContractNo } from './rentalCommon';
import { calculateNextBillingDate } from '@/lib/rental/rentalCalculations';
import { toKstDateTimeString } from '@/lib/kst';
import { logAuditAction } from '@/utils/auditLogger';

export interface CreateContractInput {
  kind: ContractKind;
  asset_id: string;
  asset_name: string;
  client_id: string;
  client_name: string;
  start_date: string;
  end_date: string;
  monthly_fee: number;
  deposit: number;
  billing_day: number;
  contract_type?: ContractType;
  notes?: string;
}

export async function createRentalContract(
  db: Firestore,
  company_code: string,
  uid: string,
  userData: AppUserData,
  input: CreateContractInput
): Promise<RentalContract> {
  const colName = getContractCollectionName(input.kind);
  const colRef = db.collection('Companies').doc(company_code).collection(colName);
  const snap = await colRef.get();
  const nextNo = formatContractNo(input.kind, snap.size + 1);

  const branchUid = extractActorBranchUid(userData);
  const nextBilling = calculateNextBillingDate(input.start_date, input.billing_day);
  const nowKst = toKstDateTimeString();

  const docRef = colRef.doc();
  const contractData: Omit<RentalContract, 'id'> = {
    contract_no: nextNo,
    kind: input.kind,
    asset_id: input.asset_id,
    asset_name: input.asset_name,
    client_id: input.client_id,
    client_name: input.client_name,
    start_date: input.start_date,
    end_date: input.end_date,
    monthly_fee: input.monthly_fee,
    deposit: input.deposit,
    billing_day: input.billing_day,
    status: 'DRAFT',
    next_billing_date: nextBilling,
    branch_uid: branchUid,
    contract_type: input.contract_type || 'PeriodicRent',
    notes: input.notes || '',
    created_at: nowKst,
    created_by: uid,
    updated_at: nowKst,
    updated_by: uid,
  };

  await docRef.set({
    ...contractData,
    server_timestamp: FieldValue.serverTimestamp(),
  });

  const histRef = docRef.collection('History').doc();
  await histRef.set({
    contract_id: docRef.id,
    action: 'CREATE',
    to_status: 'DRAFT',
    note: '계약 등록 (초안)',
    performed_by: userData.name || userData.user_name || uid,
    performed_at: nowKst,
  });

  logAuditAction(null, db, {
    company_code,
    branchCode: userData.branch_code || 'HQ',
    uid,
    name: userData.name || userData.user_name || '관리자',
    rank: userData.position_name || userData.rank || '사원',
    module: colName,
    action: 'CREATE',
    documentId: docRef.id,
    afterData: contractData,
  });

  return { id: docRef.id, ...contractData };
}

export async function updateRentalContract(
  db: Firestore,
  company_code: string,
  uid: string,
  userData: AppUserData,
  contractId: string,
  kind: ContractKind,
  updates: Partial<Pick<CreateContractInput, 'monthly_fee' | 'deposit' | 'billing_day' | 'notes'>>
): Promise<void> {
  const colName = getContractCollectionName(kind);
  const docRef = db.collection('Companies').doc(company_code).collection(colName).doc(contractId);
  const nowKst = toKstDateTimeString();

  await docRef.update({
    ...updates,
    updated_at: nowKst,
    updated_by: uid,
  });
}
