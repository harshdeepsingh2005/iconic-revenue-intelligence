import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { authorizeActiveRequest } from '@/lib/auth/session';

const CreateEventSchema = z.object({
  name: z.string().min(2).max(120),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  city: z.enum(['Cardiff', 'London', 'All']).default('Cardiff'),
  category: z.enum(['Festival', 'Concert', 'Sports', 'Conference', 'Holiday']).default('Festival'),
  ticketSignal: z.enum(['Medium', 'High', 'SoldOut']).default('High'),
});

function expandDates(startStr: string, endStr?: string): string[] {
  const s = new Date(`${startStr}T00:00:00.000Z`);
  const e = new Date(`${endStr || startStr}T00:00:00.000Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
    return [startStr];
  }
  const out: string[] = [];
  for (let i = 0; i < 31; i++) {
    const cur = new Date(s.getTime() + i * 86400000);
    if (cur > e) break;
    out.push(cur.toISOString().slice(0, 10));
  }
  return out.length > 0 ? out : [startStr];
}

export async function GET(req: NextRequest) {
  const auth = await authorizeActiveRequest(req, 'view');
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }
  const events = await db.localEvent.findMany({
    where: { source: { not: 'uk_bank_holiday' } },
    orderBy: { startAt: 'asc' },
    take: 100,
  });
  return NextResponse.json({ success: true, data: events });
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeActiveRequest(req, 'edit_rates');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const body = await req.json().catch(() => null);
    const parsed = CreateEventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }

    const { name, startDate, endDate, city, category, ticketSignal } = parsed.data;
    const dates = expandDates(startDate, endDate);
    const startAt = new Date(`${dates[0]}T00:00:00.000Z`);
    const endAt = new Date(`${dates[dates.length - 1]}T23:59:59.000Z`);
    const externalEventId = `manual_${dates[0]}_${crypto.randomBytes(4).toString('hex')}`;

    const created = await db.localEvent.create({
      data: {
        source: 'manual_festival',
        externalEventId,
        name: name.trim(),
        category,
        venueName: city === 'All' ? 'Cardiff & London Portfolio' : `${city} Market`,
        city,
        startAt,
        endAt,
        affectedNightsJson: JSON.stringify(dates),
        ticketSignal,
        sourceConfidence: 1.0,
        isProxySignal: false,
      },
    });

    await db.auditEvent.create({
      data: {
        organisationId: auth.actor.organisationId,
        actor: auth.actor.email,
        action: 'MANUAL_FESTIVAL_CREATED',
        scopeType: 'LocalEvent',
        scopeId: created.id,
        newValue: `${created.name} (${dates[0]}..${dates[dates.length - 1]}, ${city}, ${ticketSignal})`,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await authorizeActiveRequest(req, 'edit_rates');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const id = new URL(req.url).searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Event id required' }, { status: 400 });
    }
    const existing = await db.localEvent.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
    }
    await db.localEvent.delete({ where: { id } });
    await db.auditEvent.create({
      data: {
        organisationId: auth.actor.organisationId,
        actor: auth.actor.email,
        action: 'MANUAL_FESTIVAL_DELETED',
        scopeType: 'LocalEvent',
        scopeId: id,
        previousValue: existing.name,
      },
    });
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
