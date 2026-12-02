import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeActiveRequest, checkRateLimitAsync, getClientIp } from '@/lib/auth/session';
import { fetchPmsSnapshot, isPmsBridgeConfigured } from '@/lib/pms-client';

interface PmsSnapshotPayload {
  generatedAt: string;
  properties: Array<{
    id: string;
    code: string;
    name: string;
    type: string;
    city: string | null;
    bedrooms: number;
    bathrooms: number;
    maxGuests: number;
    baseRate: number;
    weekendRate: number | null;
    currency: string;
    status: string;
    isPublished: boolean;
    beds24Mapping: { beds24PropertyId?: number; beds24RoomId?: number } | null;
  }>;
}

export async function POST(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`sync-pms:${getClientIp(req)}`, 10, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const auth = await authorizeActiveRequest(req, 'sync_pms');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    if (!isPmsBridgeConfigured()) {
      return NextResponse.json(
        {
          success: false,
          error:
            'PMS bridge environment variables (PMS_BASE_URL, PMS_API_SECRET) are not configured. Using local backfilled database.',
        },
        { status: 503 }
      );
    }

    const snapshot = (await fetchPmsSnapshot()) as PmsSnapshotPayload;
    const props = snapshot.properties || [];

    for (const p of props) {
      const existing = await db.property.findUnique({
        where: { id: p.id },
        select: { organisationId: true },
      });
      if (existing && existing.organisationId !== orgId) {
        continue; // Prevent cross-tenant property overwrite
      }

      await db.property.upsert({
        where: { id: p.id },
        create: {
          id: p.id,
          organisationId: orgId,
          code: p.code,
          name: p.name,
          type: p.type,
          city: p.city || 'Cardiff',
          bedrooms: p.bedrooms,
          bathrooms: p.bathrooms,
          maxGuests: p.maxGuests,
          baseRate: p.baseRate,
          weekendRate: p.weekendRate,
          currency: p.currency || 'GBP',
          status: p.status,
          isPublished: p.isPublished,
          beds24Mapped: Boolean(p.beds24Mapping?.beds24RoomId),
          beds24PropertyId: p.beds24Mapping?.beds24PropertyId ?? null,
          beds24RoomId: p.beds24Mapping?.beds24RoomId ?? null,
          syncedAt: new Date(),
        },
        update: {
          name: p.name,
          baseRate: p.baseRate,
          weekendRate: p.weekendRate,
          status: p.status,
          isPublished: p.isPublished,
          beds24Mapped: Boolean(p.beds24Mapping?.beds24RoomId),
          beds24PropertyId: p.beds24Mapping?.beds24PropertyId ?? null,
          beds24RoomId: p.beds24Mapping?.beds24RoomId ?? null,
          syncedAt: new Date(),
        },
      });
    }

    await db.systemConfig.upsert({
      where: { key: `lastBackfillAt:${orgId}` },
      create: { key: `lastBackfillAt:${orgId}`, value: new Date().toISOString() },
      update: { value: new Date().toISOString() },
    });

    await db.auditEvent.create({
      data: {
        organisationId: orgId,
        actor: auth.actor.email,
        action: 'LIVE_PMS_SNAPSHOT_SYNCED',
        scopeType: 'PMS',
        scopeId: orgId,
        details: JSON.stringify({ propertiesSynced: props.length, generatedAt: snapshot.generatedAt }),
      },
    });

    return NextResponse.json({
      success: true,
      data: { propertiesSynced: props.length, syncedAt: new Date().toISOString() },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
