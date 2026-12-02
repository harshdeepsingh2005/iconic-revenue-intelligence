import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeRequest, checkRateLimit } from '@/lib/auth/session';
import { runPricingEngine } from '@/lib/pricing-engine/runner';

const RunSchema = z.object({
  propertyId: z.string().optional(),
  propertyIds: z.array(z.string()).optional(),
  horizonDays: z.number().int().min(1).max(90).optional(),
  actor: z.string().min(1).max(120).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for') || 'local';
    if (!checkRateLimit(`pricing-run:${ip}`, 30, 60000)) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }
    const auth = authorizeRequest(req, 'run_pricing');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => ({}));
    const parsed = RunSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }

    const run = await runPricingEngine({
      ...parsed.data,
      actor: auth.actor.authenticated ? auth.actor.email : parsed.data.actor,
    });
    return NextResponse.json({ success: true, data: run });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

