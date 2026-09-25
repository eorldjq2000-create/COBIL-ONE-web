import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, beforeAll, afterAll } from 'vitest';
import { initializeTestEnvironment, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

describe('Firestore Rules - server_private isolation', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [envHost, envPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-cobil-rules',
      firestore: {
        rules: readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8'),
        host: envHost || '127.0.0.1',
        port: Number(envPort || 8080),
      },
    });

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('Users').doc('codef_master_a').set({
        role: 'master',
        company_code: 'COMPANY_CODEF_A',
      });
      await db.collection('Users').doc('codef_staff_a').set({
        role: 'staff',
        company_code: 'COMPANY_CODEF_A',
      });
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  // 23. Same company master cannot read or write server_private/codef_card
  it('23. should deny read and write on server_private/codef_card for same company master', async () => {
    const masterContext = testEnv.authenticatedContext('codef_master_a');
    const masterDb = masterContext.firestore();

    const targetDocRef = masterDb
      .collection('Companies')
      .doc('COMPANY_CODEF_A')
      .collection('server_private')
      .doc('codef_card');

    await assertFails(targetDocRef.get());
    await assertFails(targetDocRef.set({ test: 'forbidden' }));
    await assertFails(targetDocRef.update({ test: 'forbidden' }));
    await assertFails(targetDocRef.delete());
  });

  it('should deny read and write on server_private/codef_card for staff and unauthenticated users', async () => {
    const staffContext = testEnv.authenticatedContext('codef_staff_a');
    const staffRef = staffContext.firestore()
      .collection('Companies')
      .doc('COMPANY_CODEF_A')
      .collection('server_private')
      .doc('codef_card');

    await assertFails(staffRef.get());
    await assertFails(staffRef.set({ test: 'forbidden' }));

    const unauthContext = testEnv.unauthenticatedContext();
    const unauthRef = unauthContext.firestore()
      .collection('Companies')
      .doc('COMPANY_CODEF_A')
      .collection('server_private')
      .doc('codef_card');

    await assertFails(unauthRef.get());
    await assertFails(unauthRef.set({ test: 'forbidden' }));
  });
});
