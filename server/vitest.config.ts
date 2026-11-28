import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    fileParallelism: false,
    hookTimeout: 60000,
    testTimeout: 30000,
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-test-secret-test-secret-123456',
      // Integration tests only run when DATABASE_URL_TEST is set (use a separate, empty database!)
      DATABASE_URL: process.env.DATABASE_URL_TEST || 'postgresql://user:pass@localhost:5432/unused',
    },
  },
});
