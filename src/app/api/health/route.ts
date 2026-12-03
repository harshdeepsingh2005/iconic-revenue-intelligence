import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getRateLimiterHealth, isAuthEnforced } from '@/lib/auth/session';
import { isPmsBridgeConfigured } from '@/lib/pms-client';

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({
      status: 'ok',
      db: 'connected',
      authEnforced: isAuthEnforced(),
      pmsBridgeConfigured: isPmsBridgeConfigured(),
      rateLimiter: getRateLimiterHealth(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        status: 'degraded',
        db: 'unreachable',
        error: err instanceof Error ? err.message : 'Database health check failed',
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
