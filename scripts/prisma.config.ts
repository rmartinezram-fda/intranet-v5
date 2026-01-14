
// prisma.config.ts
import { defineConfig } from '@prisma/config';

export default defineConfig({
  migrations: {
    // Elige un runner:
    // Si usas Node con TypeScript vía ts-node:
    // seed: 'ts-node ./prisma/seed.ts',

    // Si usas Node con TS transpile previo (seed.js):
    // seed: 'node ./prisma/seed.js',

    // Si usas Bun:
    // seed: 'bun ./prisma/seed.ts',

    // Si usas Node ESM con ts-node/esm:
    // seed: 'node --loader ts-node/esm ./prisma/seed.ts',

    // Si usas tsx:
    seed: 'tsx ./prisma/seed.ts',
  },
  datasource: {
    // Asegúrate de tener DATABASE_URL en .env
    url: process.env.DATABASE_URL ?? 'postgresql://user:pass@localhost:5432/dbname?schema=public',
  },
});
