import { defineConfig } from 'vitest/config';

// Only this folder's tests. cdk.out holds a copy of the frontend source for the container image, with its own tests.
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
