import { PrismaClient } from '@prisma/client';
import { PrismaD1 } from '@prisma/adapter-d1';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  d1Clients: WeakMap<object, PrismaClient> | undefined;
};

function getPrismaInstance(): PrismaClient {
  try {
    // Dynamic require so local Node/Vitest never fails if Cloudflare runtime is absent
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getCloudflareContext } = require('@opennextjs/cloudflare');
    const ctx = getCloudflareContext({ async: false });
    if (ctx?.env?.DB) {
      if (!globalForPrisma.d1Clients) {
        globalForPrisma.d1Clients = new WeakMap<object, PrismaClient>();
      }
      let cached = globalForPrisma.d1Clients.get(ctx.env.DB);
      if (!cached) {
        const adapter = new PrismaD1(ctx.env.DB);
        cached = new PrismaClient({ adapter });
        globalForPrisma.d1Clients.set(ctx.env.DB, cached);
      }
      return cached;
    }
  } catch {
    // Not in Cloudflare Worker runtime (local Node.js, build, or Vitest)
  }

  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    });
  }
  return globalForPrisma.prisma;
}

export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrismaInstance();
    if (prop === '$transaction') {
      return async (arg: unknown, options?: unknown) => {
        if (typeof arg === 'function') {
          // Cloudflare D1 does not support interactive transactions over HTTP; run sequentially on client
          return await (arg as (tx: PrismaClient) => Promise<unknown>)(client);
        }
        return await (client.$transaction as (arg: unknown, options?: unknown) => Promise<unknown>)(
          arg,
          options
        );
      };
    }
    const value = (client as unknown as Record<string | symbol, unknown>)[prop];
    if (typeof value === 'function') {
      return (value as (...args: unknown[]) => unknown).bind(client);
    }
    return value;
  },
});
