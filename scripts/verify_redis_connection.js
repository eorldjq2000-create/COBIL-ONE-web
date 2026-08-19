const dotenv = require('dotenv');
const path = require('path');
const { Redis } = require('@upstash/redis');

// Load environment variables from .env.local and .env
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

async function verifyRedis() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  console.log('[Redis Verification] URL Present:', !!url);
  console.log('[Redis Verification] Token Present:', !!token);

  if (!url || !token) {
    console.warn('[Redis Verification] Upstash Redis credentials not set. In-memory fallback will be active.');
    return;
  }

  try {
    const redis = new Redis({ url, token });
    const pingResult = await redis.ping();
    console.log('✅ [Redis Verification Success] Ping Response:', pingResult);

    // Test a basic set and get with TTL
    await redis.set('cobil_test_key', 'OK', { ex: 10 });
    const getResult = await redis.get('cobil_test_key');
    console.log('✅ [Redis Verification Success] Set/Get Test:', getResult === 'OK' ? 'PASS' : 'FAIL');
  } catch (error) {
    console.error('❌ [Redis Verification Failed]:', error.message || error);
    if (String(error).includes('WRONGPASS')) {
      console.error('⚠️ [WRONGPASS DETECTED] The provided REST token does not match the Upstash Redis instance password.');
    }
  }
}

verifyRedis();
