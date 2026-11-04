import { writeSeed } from './writeSeed';

async function main() {
  console.log('[writeSeedCli] Starting seed...');
  const result = await writeSeed();
  console.log(`[writeSeedCli] Successfully seeded company: ${result.companyCode}`);
}

main().catch((err) => {
  console.error('[writeSeedCli] Seed failed:', err);
  process.exit(1);
});
