# REPORT_BRB1: 지점 초대 코드 직접 읽기·인사이동 직접 생성 차단 (규칙)

## 1. 바꾼 규칙 줄 전후

### firestore.rules: BranchCodes
```firestore-rules
    // BranchCodes Collection
    match /BranchCodes/{code} {
      allow read: if false;
    }
```

### firestore.rules: BranchTransfers
```firestore-rules
      match /BranchTransfers/{transferId} {
        allow read: if isAuthenticated() && belongsToCompany(companyCode);
        allow create: if false;
        allow update, delete: if false;
      }
```

## 2. 바꾼 테스트 2건

### tests/rules/security.rules.test.ts
```ts
    it('거부: 같은 회사 사용자의 BranchCodes get(서버 API 전용)', async () => {
      const aMasterDb = testEnv.authenticatedContext('master_a').firestore();
      await assertFails(aMasterDb.collection('BranchCodes').doc('code_a').get());
    });
```

### tests/rules/viewMatrix.rules.test.ts
```ts
  it('거부: 직원의 BranchTransfers 직접 생성(서버 API 전용)', async () => {
    await assertFails(getDb('vm_staff_a').collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_new').set({
      staff_uid: 'vm_staff_a_custom_false',
      staff_name: '직원',
      from_branch: 'HQ',
      to_branch: 'B2',
      status: 'PENDING',
      requested_at: firebase.firestore.FieldValue.serverTimestamp(),
      requested_by_name: '신청자',
      requested_by_uid: 'vm_staff_a',
    }));
    await testEnv.withSecurityRulesDisabled(async (c) => {
      const snap = await c.firestore().collection('Companies').doc('VM_COMP_A').collection('BranchTransfers').doc('t_new').get();
      expect(snap.exists).toBe(false);
    });
  });
```

## 3. verify (npm run test:rules) 출력 끝 10줄

```
 Test Files  7 passed (7)
      Tests  235 passed (235)
   Start at  06:23:12
   Duration  9.01s (transform 209ms, setup 0ms, import 2.75s, tests 42.53s, environment 1ms)

+  Script exited successfully (code 0)
i  emulators: Shutting down emulators.
i  firestore: Stopping Firestore Emulator
!  Firestore Emulator has exited upon receiving signal: SIGINT
i  hub: Stopping emulator hub
i  logging: Stopping Logging Emulator
```
