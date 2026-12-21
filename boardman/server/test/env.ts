// Runs before any server module is loaded, because the pool reads DATABASE_URL on import.
const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://boardman:boardman@localhost:5432/boardman_test');
process.env.TEST_ADMIN_URL = url.href;
url.pathname += `_${process.env.VITEST_POOL_ID ?? '0'}`;
process.env.DATABASE_URL = url.href;
