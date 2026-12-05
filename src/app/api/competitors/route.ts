import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { authorizeActiveRequest, checkRateLimitAsync, getClientIp } from '@/lib/auth/session';

const CreateCompetitorSchema = z.object({
  competitorName: z.string().min(2).max(120),
  propertyId: z.string().min(1),
  submarket: z.string().min(2).max(80).optional(),
  stayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  observedRate: z.number().finite().positive().max(25000),
  available: z.boolean().default(true),
  minStay: z.number().int().min(1).max(30).optional(),
  source: z.string().min(2).max(60).default('Manual Operator Observation'),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeActiveRequest(req, 'view');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    const [observations, properties, recs] = await Promise.all([
      db.competitorObservation.findMany({
        where: { organisationId: orgId },
        orderBy: [{ stayDate: 'asc' }, { observedAt: 'desc' }],
        take: 250,
      }),
      db.property.findMany({
        where: { organisationId: orgId },
        select: { id: true, name: true, code: true, city: true, baseRate: true, bedrooms: true },
      }),
      db.pricingRecommendation.findMany({
        where: { property: { organisationId: orgId } },
        select: {
          propertyId: true,
          stayDate: true,
          recommendedRate: true,
          approvedRate: true,
          shadowModelRate: true,
          lifecycleState: true,
        },
        take: 600,
      }),
    ]);

    const propMap = new Map(properties.map((p) => [p.id, p]));
    const recMap = new Map(recs.map((r) => [`${r.propertyId}::${r.stayDate}`, r]));

    const enriched = observations.map((obs) => {
      const prop = obs.propertyId ? propMap.get(obs.propertyId) : undefined;
      const rec = obs.propertyId ? recMap.get(`${obs.propertyId}::${obs.stayDate}`) : undefined;
      const iconicDynamicRate = rec ? rec.approvedRate ?? rec.recommendedRate : null;
      const compareRate = iconicDynamicRate ?? prop?.baseRate ?? null;
      const variancePct =
        compareRate !== null && obs.observedRate > 0
          ? Number((((compareRate - obs.observedRate) / obs.observedRate) * 100).toFixed(1))
          : null;

      return {
        ...obs,
        iconicPropertyName: prop?.name ?? null,
        iconicPropertyCode: prop?.code ?? null,
        iconicBaseRate: prop?.baseRate ?? null,
        iconicDynamicRate,
        iconicShadowRate: rec?.shadowModelRate ?? null,
        iconicLifecycleState: rec?.lifecycleState ?? null,
        variancePct,
      };
    });

    return NextResponse.json({ success: true, data: enriched });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`competitors:${getClientIp(req)}`, 45, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const auth = await authorizeActiveRequest(req, 'edit_rates');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    const body = await req.json().catch(() => null);
    const parsed = CreateCompetitorSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }
    const input = parsed.data;

    const property = await db.property.findFirst({
      where: { id: input.propertyId, organisationId: orgId },
      select: { id: true, city: true, currency: true, name: true },
    });
    if (!property) {
      return NextResponse.json({ success: false, error: 'Property not found in your organisation' }, { status: 404 });
    }

    const submarket = input.submarket || (property.city?.toLowerCase().includes('london') ? 'London Greenwich' : 'Cardiff Metro');
    const now = new Date();

    const existing = await db.competitorObservation.findFirst({
      where: {
        organisationId: orgId,
        propertyId: property.id,
        competitorName: input.competitorName.trim(),
        stayDate: input.stayDate,
      },
      select: { id: true },
    });

    const record = existing
      ? await db.competitorObservation.update({
          where: { id: existing.id },
          data: {
            observedRate: input.observedRate,
            available: input.available,
            minStay: input.minStay ?? null,
            source: input.source,
            confidenceScore: 0.9,
            observedAt: now,
          },
        })
      : await db.competitorObservation.create({
          data: {
            organisationId: orgId,
            propertyId: property.id,
            submarket,
            competitorName: input.competitorName.trim(),
            stayDate: input.stayDate,
            observedRate: input.observedRate,
            available: input.available,
            minStay: input.minStay ?? null,
            currency: property.currency || 'GBP',
            source: input.source,
            confidenceScore: 0.9,
            observedAt: now,
          },
        });

    await db.auditEvent.create({
      data: {
        organisationId: orgId,
        actor: auth.actor.email,
        action: 'COMPETITOR_OBSERVATION_LOGGED',
        scopeType: 'Property',
        scopeId: property.id,
        newValue: `${input.competitorName.trim()} @ £${input.observedRate} (${input.stayDate})`,
      },
    });

    return NextResponse.json({ success: true, data: record });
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
      return NextResponse.json({ success: false, error: 'id query parameter required' }, { status: 400 });
    }
    const existing = await db.competitorObservation.findFirst({
      where: { id, organisationId: auth.actor.organisationId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Competitor observation not found' }, { status: 404 });
    }
    await db.competitorObservation.delete({ where: { id: existing.id } });
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
