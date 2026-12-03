import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { verifyPmsWebhookSignature } from '@/lib/pms-client';
import { enqueuePmsDomainEvent, processPendingPmsEvents } from '@/lib/events/pms-inbox';

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const webhookSecret = process.env.PMS_WEBHOOK_SECRET || '';
    const sigHeader = req.headers.get('x-pms-signature');

    // Fail-closed when webhook secret is configured or in production
    if (webhookSecret || process.env.NODE_ENV === 'production') {
      if (!verifyPmsWebhookSignature(webhookSecret, rawBody, sigHeader)) {
        return NextResponse.json({ success: false, error: 'Unauthorized PMS webhook signature' }, { status: 401 });
      }
    }

    const payload = JSON.parse(rawBody) as {
      eventId?: string;
      event?: string;
      propertyIds?: string[];
      timestamp?: string;
    };

    const eventId =
      payload.eventId ||
      `pms_${payload.event || 'unknown'}_${payload.timestamp || new Date().toISOString()}`;

    const enqueued = await enqueuePmsDomainEvent({
      eventId,
      eventType: payload.event || 'unknown',
      propertyIds: payload.propertyIds || [],
      payload: payload as Record<string, unknown>,
    });

    const orgId = enqueued.inboxItem.organisationId;
    if (!enqueued.deduplicated) {
      await processPendingPmsEvents(1, orgId, enqueued.inboxItem.id);
    }

    await db.systemConfig.upsert({
      where: { key: `lastPmsWebhookAt:${orgId}` },
      create: { key: `lastPmsWebhookAt:${orgId}`, value: new Date().toISOString() },
      update: { value: new Date().toISOString() },
    });
    if (orgId === 'org_iconic_spaces') {
      await db.systemConfig.upsert({
        where: { key: 'lastPmsWebhookAt' },
        create: { key: 'lastPmsWebhookAt', value: new Date().toISOString() },
        update: { value: new Date().toISOString() },
      });
    }

    await db.auditEvent.create({
      data: {
        organisationId: orgId,
        actor: 'pms:webhook',
        action: `PMS_WEBHOOK_${(payload.event || 'unknown').toUpperCase()}`,
        scopeType: 'PMS',
        scopeId: (payload.propertyIds || []).join(',') || orgId,
        correlationId: eventId,
        details: `${enqueued.deduplicated ? '[DEDUPLICATED] ' : ''}${rawBody.slice(0, 450)}`,
      },
    });

    return NextResponse.json({
      success: true,
      received: payload.event || 'unknown',
      eventId,
      deduplicated: enqueued.deduplicated,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
