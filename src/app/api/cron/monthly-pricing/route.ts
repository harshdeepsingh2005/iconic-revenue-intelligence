import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { runPricingEngine } from '@/lib/pricing-engine/runner';

function isAuthorizedCron(req: NextRequest): boolean {
  const expected = process.env.CRON_SECRET || process.env.SESSION_SECRET;
  if (!expected || expected.length < 16) return false;
  const provided = req.headers.get('x-cron-secret') || '';
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const CronRunSchema = z.object({
  propertyId: z.string().min(1),
  startOffsetDays: z.number().int().min(0).max(150).default(0),
  horizonDays: z.number().int().min(1).max(60).default(30),
  organisationId: z.string().min(1).default('org_iconic_spaces'),
});

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ success: false, error: 'Unauthorized cron request' }, { status: 401 });
  }
  const props = await db.property.findMany({
    where: { organisationId: 'org_iconic_spaces', status: 'Active' },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return NextResponse.json({ success: true, data: { properties: props } });
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ success: false, error: 'Unauthorized cron request' }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => null);
    const parsed = CronRunSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }
    const run = await runPricingEngine({
      propertyId: parsed.data.propertyId,
      startOffsetDays: parsed.data.startOffsetDays,
      horizonDays: parsed.data.horizonDays,
      organisationId: parsed.data.organisationId,
      actor: 'cron:monthly-4m-generator',
    });
    return NextResponse.json({ success: true, data: run });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
