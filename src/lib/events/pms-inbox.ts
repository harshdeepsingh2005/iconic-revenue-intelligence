import { db } from '@/lib/db';
import { buildPropertyDateFeatures } from '@/lib/demand/features';

export interface PmsDomainEventInput {
  organisationId?: string;
  eventId: string;
  eventType: string;
  propertyIds?: string[];
  payload: Record<string, unknown>;
}

/**
 * Enqueues a canonical PMS domain event durably with strict idempotency on `eventId`.
 * Duplicate deliveries return `deduplicated: true` without mutating state twice.
 */
export async function enqueuePmsDomainEvent(input: PmsDomainEventInput) {
  const existing = await db.pmsDomainEventInbox.findUnique({
    where: { eventId: input.eventId },
  });
  if (existing) {
    return { inboxItem: existing, deduplicated: true };
  }

  let resolvedOrgId = input.organisationId?.trim();
  if (!resolvedOrgId && input.propertyIds && input.propertyIds.length > 0) {
    const prop = await db.property.findUnique({
      where: { id: input.propertyIds[0] },
      select: { organisationId: true },
    });
    resolvedOrgId = prop?.organisationId;
  }

  const inboxItem = await db.pmsDomainEventInbox.create({
    data: {
      organisationId: resolvedOrgId || 'org_iconic_spaces',
      eventId: input.eventId,
      eventType: input.eventType,
      propertyIdsJson: JSON.stringify(input.propertyIds || []),
      payloadJson: JSON.stringify(input.payload),
      status: 'Pending',
      attempts: 0,
    },
  });

  return { inboxItem, deduplicated: false };
}

/**
 * Processes pending/retryable inbox events with bounded exponential backoff
 * and dead-letter transition after 3 failed attempts.
 */
export async function processPendingPmsEvents(
  limit = 25,
  organisationId?: string,
  onlyId?: string
) {
  const now = new Date();
  const candidates = await db.pmsDomainEventInbox.findMany({
    where: {
      ...(onlyId ? { id: onlyId } : {}),
      ...(organisationId ? { organisationId } : {}),
      status: { in: ['Pending', 'Failed'] },
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    orderBy: { receivedAt: 'asc' },
    take: onlyId ? 1 : limit,
  });

  let processed = 0;
  let failed = 0;
  let deadLettered = 0;

  for (const item of candidates) {
    const attempt = item.attempts + 1;
    try {
      let propertyIds: string[] = [];
      try {
        propertyIds = JSON.parse(item.propertyIdsJson);
      } catch {}

      if (propertyIds.length > 0) {
        for (const propId of propertyIds) {
          const exists = await db.property.findFirst({
            where: { id: propId, organisationId: item.organisationId },
            select: { id: true, organisationId: true },
          });
          if (exists) {
            await buildPropertyDateFeatures({
              organisationId: exists.organisationId,
              propertyId: propId,
              horizonDays: 30,
              asOfDate: now,
            });
          }
        }
      }

      await db.pmsDomainEventInbox.update({
        where: { id: item.id },
        data: {
          status: 'Processed',
          attempts: attempt,
          processedAt: new Date(),
          lastError: null,
        },
      });
      processed++;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const isDead = attempt >= 3;
      const backoffMs = 30000 * Math.pow(2, attempt - 1);
      await db.pmsDomainEventInbox.update({
        where: { id: item.id },
        data: {
          status: isDead ? 'DeadLetter' : 'Failed',
          attempts: attempt,
          lastError: errMsg.slice(0, 400),
          nextRetryAt: isDead ? null : new Date(Date.now() + backoffMs),
        },
      });
      if (isDead) deadLettered++;
      else failed++;
    }
  }

  return { scanned: candidates.length, processed, failed, deadLettered };
}

export async function replayPmsEvent(id: string, organisationId?: string) {
  const existing = await db.pmsDomainEventInbox.findFirst({
    where: { id, ...(organisationId ? { organisationId } : {}) },
  });
  if (!existing) {
    throw new Error('PMS inbox event not found for your organisation.');
  }
  const updated = await db.pmsDomainEventInbox.update({
    where: { id: existing.id },
    data: { status: 'Pending', nextRetryAt: null, lastError: null },
  });
  const result = await processPendingPmsEvents(1, existing.organisationId, existing.id);
  return { replayedId: updated.id, result };
}

