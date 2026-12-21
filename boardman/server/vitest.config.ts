import { defineConfig } from 'vitest/config';

// Each worker gets its own database (see test/env.ts), so files run in parallel.
export default defineConfig({
  test: {
    setupFiles: ['./test/env.ts'], testTimeout: 30_000, hookTimeout: 60_000,
    env: { PAYSTACK_SECRET_KEY: 'sk_test_unit', FLUTTERWAVE_SECRET_KEY: 'flw_unit', FLUTTERWAVE_WEBHOOK_HASH: 'flw_hash' },
  },
});
