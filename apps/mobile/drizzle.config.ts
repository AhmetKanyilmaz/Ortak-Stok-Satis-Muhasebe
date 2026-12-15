import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  driver: 'expo',
  schema: './src/shared/infrastructure/db/schema.ts',
  out: './src/shared/infrastructure/db/migrations',
});
