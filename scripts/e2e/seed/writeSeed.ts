import { getAdminDb, getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { buildSeed, type BuildSeedOptions } from './buildSeed';

export interface WriteSeedDeps {
  db?: any;
  auth?: any;
}

export async function writeSeed(options?: BuildSeedOptions, deps?: WriteSeedDeps) {
  const db = deps?.db || getAdminDb();
  const auth = deps?.auth || getAuth(getAdminApp());
  const seed = buildSeed(options);
  const cc = seed.company.company_code;
  const companyRef = db.collection('Companies').doc(cc);

  await companyRef.set(seed.company, { merge: true });

  for (const branch of seed.branches) {
    await companyRef.collection('Branches').doc(branch.branch_code).set(branch, { merge: true });
  }

  for (const wh of seed.warehouses) {
    await companyRef.collection('Lists').doc(wh.list_id).set(wh, { merge: true });
  }

  const batchSize = 100;
  for (let i = 0; i < seed.items.length; i += batchSize) {
    const chunk = seed.items.slice(i, i + batchSize);
    const batch = db.batch();
    for (const item of chunk) {
      batch.set(companyRef.collection('Items').doc(item.item_id), item, { merge: true });
      if (item.is_lot_managed && item.lot_number) {
        const lotRef = companyRef.collection('InventoryLots').doc(`LOT-${item.item_id}`);
        batch.set(lotRef, {
          lot_number: item.lot_number,
          sku_code: item.sku_code,
          item_name: item.item_name,
          quantity: item.quantity,
          hold_qty: 0,
          quality_status: 'RELEASED',
          created_at: new Date().toISOString(),
          company_code: cc,
        }, { merge: true });
      }
    }
    await batch.commit();
  }

  for (const partner of seed.partners) {
    await companyRef.collection('Clients').doc(partner.id).set(partner, { merge: true });
  }

  for (const supplier of seed.suppliers) {
    await companyRef.collection('Clients').doc(supplier.id).set(supplier, { merge: true });
  }

  for (const bom of seed.boms) {
    await companyRef.collection('ProductionBoms').doc(bom.id).set(bom, { merge: true });
  }

  for (const routing of seed.routings) {
    await companyRef.collection('Production_Routings').doc(routing.id).set(routing, { merge: true });
  }

  for (const acc of seed.accounts) {
    await companyRef.collection('Accounts').doc(acc.code).set(acc, { merge: true });
  }

  for (const emp of seed.employees) {
    await companyRef.collection('Employees').doc(emp.id).set(emp, { merge: true });
  }

  await companyRef.collection('Settings').doc('HR').set({ leave_policy: seed.leavePolicy }, { merge: true });
  await companyRef.collection('Settings').doc('approval_policy').set(seed.approvalLine, { merge: true });

  for (const u of seed.users) {
    const { password, ...userDocData } = u;
    await db.collection('Users').doc(u.uid).set(userDocData, { merge: true });

    if (auth && typeof auth.createUser === 'function') {
      try {
        await auth.updateUser(u.uid, {
          email: u.email,
          password: password,
          displayName: u.user_name,
          emailVerified: true,
        });
      } catch (err: any) {
        if (err.code === 'auth/user-not-found') {
          await auth.createUser({
            uid: u.uid,
            email: u.email,
            password: password,
            displayName: u.user_name,
            emailVerified: true,
          });
        }
      }
    }
  }

  return { seed, companyCode: cc };
}
