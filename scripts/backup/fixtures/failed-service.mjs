import { registerHooks } from 'node:module';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/src/server/backup/restoreService.ts')) {
      return { format: 'module', shortCircuit: true, source: `
        export async function runRestoreDrill() {
          return { status: process.env.PGR13_TEST_STATUS, verificationReport: { allMatched: false } };
        }` };
    }
    return nextLoad(url, context);
  },
});
