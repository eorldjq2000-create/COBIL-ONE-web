import { getAdminDb } from '@/lib/firebase-admin';
import {
  getSeatTable,
  tallySeats,
  type SeatTable,
  type ModuleUsageTally,
  type ModuleId,
  type UserLike,
  type InviteLike,
  type CompanyLike,
} from './seatPolicy';

export interface LoadedSeatState {
  companyDoc: FirebaseFirestore.DocumentSnapshot | null;
  companyData: CompanyLike | null;
  pricing: Record<string, unknown>;
  table: SeatTable;
  tally: Record<ModuleId, ModuleUsageTally>;
  users: UserLike[];
  rawUserDocs: FirebaseFirestore.QueryDocumentSnapshot[];
  invites: InviteLike[];
  headcount: number;
  seatModules: ModuleId[];
}

function isTransaction(obj?: unknown): obj is FirebaseFirestore.Transaction {
  return Boolean(obj && 'get' in (obj as Record<string, unknown>) && !('collection' in (obj as Record<string, unknown>)));
}

export async function getPricingConfig(
  dbOrTx?: FirebaseFirestore.Firestore | FirebaseFirestore.Transaction
): Promise<Record<string, unknown>> {
  try {
    const adminDb = getAdminDb();
    const pricingRef = adminDb.collection('SystemConfig').doc('Pricing');

    let snap: FirebaseFirestore.DocumentSnapshot;
    if (isTransaction(dbOrTx)) {
      snap = await dbOrTx.get(pricingRef);
    } else {
      snap = await pricingRef.get();
    }

    if (!snap.exists) return {};
    return (snap.data() || {}) as Record<string, unknown>;
  } catch (error: unknown) {
    console.error('getPricingConfig fail-closed error:', error);
    throw new Error('PRICING_CONFIG_FETCH_ERROR');
  }
}

export async function loadSeatState(
  dbOrTx: FirebaseFirestore.Firestore | FirebaseFirestore.Transaction,
  company_code: string,
  nowMs: number = Date.now()
): Promise<LoadedSeatState> {
  const adminDb = getAdminDb();
  const cleanCode = company_code.trim().toUpperCase();
  const companyRef = adminDb.collection('Companies').doc(cleanCode);

  const isTx = isTransaction(dbOrTx);

  let companySnap: FirebaseFirestore.DocumentSnapshot;
  if (isTx) {
    companySnap = await dbOrTx.get(companyRef);
  } else {
    companySnap = await companyRef.get();
  }

  const companyData = (companySnap.exists ? companySnap.data() || {} : null) as CompanyLike | null;
  const pricing = await getPricingConfig(dbOrTx);

  const usersQuery = adminDb.collection('Users').where('company_code', '==', cleanCode);
  const usersSnap = isTx
    ? await (dbOrTx as FirebaseFirestore.Transaction).get(usersQuery)
    : await usersQuery.get();

  const rawUserDocs = usersSnap.docs || [];
  const nonWithdrawnUsers: UserLike[] = [];

  for (const doc of rawUserDocs) {
    const data = doc.data() as UserLike;
    if (data.status === 'WITHDRAWN' || data.is_withdrawn === true) continue;
    nonWithdrawnUsers.push({
      uid: doc.id,
      role: data.role,
      moduleAccess: data.moduleAccess,
      status: data.status,
      is_withdrawn: data.is_withdrawn,
      created_at: data.created_at || (data as Record<string, unknown>)['createdAt'],
    });
  }

  const invitesQuery = adminDb.collection('Companies').doc(cleanCode).collection('StaffInvites').where('status', '==', 'PENDING');
  const invitesSnap = isTx
    ? await (dbOrTx as FirebaseFirestore.Transaction).get(invitesQuery)
    : await invitesQuery.get();

  const rawInviteDocs = invitesSnap.docs || [];
  const validInvites: InviteLike[] = [];

  for (const doc of rawInviteDocs) {
    const data = doc.data() as InviteLike;
    validInvites.push({
      id: doc.id,
      status: data.status,
      module_access: data.module_access,
      expires_at: data.expires_at,
      expiresAt: data.expiresAt,
    });
  }

  const safeCompany = companyData || {};
  const table = getSeatTable(safeCompany, pricing, nowMs);
  const tally = tallySeats(nonWithdrawnUsers, validInvites, table.seatModules, safeCompany, nowMs);

  return {
    companyDoc: companySnap,
    companyData,
    pricing,
    table,
    tally,
    users: nonWithdrawnUsers,
    rawUserDocs,
    invites: validInvites,
    headcount: nonWithdrawnUsers.length,
    seatModules: table.seatModules,
  };
}
