import type { Firestore } from 'firebase-admin/firestore';
import type { RentalContract, RentalHistoryItem, RentalBillingRecord, ContractKind, RentalStatus } from '@/lib/rental/types';
import { getContractCollectionName } from './rentalCommon';
import { scopeAdminQuery } from '@/lib/branch/serverScope';

export interface ListContractsOptions {
  kind?: ContractKind;
  status?: RentalStatus;
  search?: string;
  scope?: 'ALL' | string[];
}

export async function listRentalContracts(
  db: Firestore,
  company_code: string,
  options: ListContractsOptions = {}
): Promise<RentalContract[]> {
  const kind = options.kind || 'RENTAL';
  const colName = getContractCollectionName(kind);
  const baseRef = db.collection('Companies').doc(company_code).collection(colName);
  const scopedRef = options.scope && options.scope !== 'ALL'
    ? scopeAdminQuery(baseRef, options.scope)
    : baseRef;

  const snap = await scopedRef.get();
  let list: RentalContract[] = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<RentalContract, 'id'>),
  }));

  if (options.status) {
    list = list.filter((item) => item.status === options.status);
  }

  if (options.search) {
    const q = options.search.toLowerCase();
    list = list.filter(
      (item) =>
        item.contract_no?.toLowerCase().includes(q) ||
        item.asset_name?.toLowerCase().includes(q) ||
        item.client_name?.toLowerCase().includes(q)
    );
  }

  return list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

export async function getRentalContract(
  db: Firestore,
  company_code: string,
  contractId: string,
  kind: ContractKind = 'RENTAL'
): Promise<RentalContract | null> {
  const colName = getContractCollectionName(kind);
  const docRef = db.collection('Companies').doc(company_code).collection(colName).doc(contractId);
  const snap = await docRef.get();
  if (!snap.exists) return null;
  return { id: snap.id, ...(snap.data() as Omit<RentalContract, 'id'>) };
}

export async function listRentalHistory(
  db: Firestore,
  company_code: string,
  contractId: string,
  kind: ContractKind = 'RENTAL'
): Promise<RentalHistoryItem[]> {
  const colName = getContractCollectionName(kind);
  const histRef = db
    .collection('Companies')
    .doc(company_code)
    .collection(colName)
    .doc(contractId)
    .collection('History');

  const snap = await histRef.orderBy('performed_at', 'desc').get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RentalHistoryItem, 'id'>) }));
}

export interface ListBillingsOptions {
  contractId?: string;
  billingMonth?: string;
  scope?: 'ALL' | string[];
}

export async function listRentalBillings(
  db: Firestore,
  company_code: string,
  options: ListBillingsOptions = {}
): Promise<RentalBillingRecord[]> {
  const colRef = db.collection('Companies').doc(company_code).collection('RentalBillings');
  const scopedRef = options.scope && options.scope !== 'ALL'
    ? scopeAdminQuery(colRef, options.scope)
    : colRef;

  const snap = await scopedRef.get();
  let list: RentalBillingRecord[] = snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<RentalBillingRecord, 'id'>),
  }));

  if (options.contractId) {
    list = list.filter((b) => b.contract_id === options.contractId);
  }
  if (options.billingMonth) {
    list = list.filter((b) => b.billing_month === options.billingMonth);
  }

  return list.sort((a, b) => (b.billing_date || '').localeCompare(a.billing_date || ''));
}
