import { describe, it, expect, beforeAll } from 'vitest';
import { initializeApp, getApps, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore, FieldValue, Timestamp } from 'firebase-admin/firestore';

const isEmu = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

describe.runIf(isEmu)('serials emulator integration test', () => {
  let db: Firestore;
  const cc = 'COMP_SERIAL_EMU';

  beforeAll(() => {
    const projectId = process.env.GCLOUD_PROJECT || 'demo-cobil-lot';
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    process.env.GCLOUD_PROJECT = projectId;

    const existingApp = getApps().find((a: App) => a.name === 'serial-emu');
    const app = existingApp || initializeApp({ projectId }, 'serial-emu');
    db = getFirestore(app);
  });

  it('Firestore rejects serverTimestamp inside array/arrayUnion', () => {
    const docRef = db.collection('Companies').doc(cc).collection('SerialLedger').doc('TEST__FAIL');
    expect(() => {
      docRef.set({
        history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), action: 'FAIL' }),
      }, { merge: true });
    }).toThrow(/cannot be used inside of an array|serverTimestamp/i);
  });

  it('Firestore accepts Timestamp.now() inside arrayUnion and appends history', async () => {
    const docRef = db.collection('Companies').doc(cc).collection('SerialLedger').doc('TEST__OK');
    await docRef.delete();

    // First write: IN
    await docRef.set({
      item_id: 'ITEM_OK',
      serial: 'SN-OK',
      status: 'IN',
      updated_at: FieldValue.serverTimestamp(),
      history: FieldValue.arrayUnion({ at: Timestamp.now(), action: 'RECEIVED', by: 'u1' }),
    }, { merge: true });

    // Second write: SHIPPED
    await docRef.set({
      status: 'SHIPPED',
      updated_at: FieldValue.serverTimestamp(),
      history: FieldValue.arrayUnion({ at: Timestamp.now(), action: 'SHIPPED', by: 'u2' }),
    }, { merge: true });

    const snap = await docRef.get();
    expect(snap.exists).toBe(true);
    const data = snap.data();
    expect(data?.status).toBe('SHIPPED');
    expect(data?.history).toHaveLength(2);
    expect(data?.history[0].action).toBe('RECEIVED');
    expect(data?.history[1].action).toBe('SHIPPED');
    expect(data?.history[0].at instanceof Timestamp).toBe(true);
  });
});
