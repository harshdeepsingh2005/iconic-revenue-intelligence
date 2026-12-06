import crypto from 'crypto';
import { db } from '@/lib/db';
import { dispatchPmsPricingCommand, isPmsBridgeConfigured } from '@/lib/pms-client';

export async function isGlobalEmergencyPauseActive(organisationId = 'org_iconic_spaces'): Promise<boolean> {
  const scoped = await db.systemConfig.findUnique({ where: { key: `emergencyPause:${organisationId}` } });
  if (scoped) return scoped.value === 'true';
  if (organisationId === 'org_iconic_spaces') {
    const legacy = await db.systemConfig.findUnique({ where: { key: 'emergencyPause' } });
    return legacy?.value === 'true';
  }
  return false;
}

export async function setGlobalEmergencyPause(
  paused: boolean,
  actor: string,
  organisationId = 'org_iconic_spaces'
) {
  const prev = await isGlobalEmergencyPauseActive(organisationId);
  await db.systemConfig.upsert({
    where: { key: `emergencyPause:${organisationId}` },
    create: { key: `emergencyPause:${organisationId}`, value: String(paused) },
    update: { value: String(paused) },
  });
  if (organisationId === 'org_iconic_spaces') {
    await db.systemConfig.upsert({
      where: { key: 'emergencyPause' },
      create: { key: 'emergencyPause', value: String(paused) },
      update: { value: String(paused) },
    });
  }
  await db.auditEvent.create({
    data: {
      organisationId,
      actor,
      action: paused ? 'EMERGENCY_PAUSE_ENABLED' : 'EMERGENCY_PAUSE_CLEARED',
      scopeType: 'Global',
      scopeId: `publishing:${organisationId}`,
      previousValue: String(prev),
      newValue: String(paused),
    },
  });
  return paused;
}

export async function approveRecommendations(
  ids: string[],
  actor: string,
  organisationId = 'org_iconic_spaces'
) {
  if (ids.length === 0) return { updated: 0 };
  const recs = await db.pricingRecommendation.findMany({
    where: { id: { in: ids }, property: { organisationId } },
    include: { property: { include: { policy: true } } },
  });

  if (recs.length === 0) {
    throw new Error('No matching recommendations found for your organisation.');
  }

  const now = new Date();
  let updated = 0;

  for (const rec of recs) {
    const floor = rec.property.policy?.minFloorRate ?? 25;
    const ceiling = rec.property.policy?.maxCeilingRate ?? 5000;
    if (rec.recommendedRate < floor || rec.recommendedRate > ceiling) {
      throw new Error(
        `Recommendation ${rec.id} (£${rec.recommendedRate}) violates property bounds [£${floor}, £${ceiling}].`
      );
    }

    await db.pricingRecommendation.update({
      where: { id: rec.id },
      data: {
        lifecycleState: 'Approved',
        approvedRate: rec.recommendedRate,
        approvedBy: actor,
        approvedAt: now,
        rejectionReason: null,
      },
    });
    await db.auditEvent.create({
      data: {
        organisationId,
        actor,
        action: 'RECOMMENDATION_APPROVED',
        scopeType: 'Recommendation',
        scopeId: rec.id,
        previousValue: rec.lifecycleState,
        newValue: `Approved (£${rec.recommendedRate})`,
      },
    });
    updated++;
  }
  return { updated };
}

export async function editAndApproveRecommendation(
  id: string,
  newRate: number,
  actor: string,
  reason?: string,
  organisationId = 'org_iconic_spaces'
) {
  const rec = await db.pricingRecommendation.findFirst({
    where: { id, property: { organisationId } },
    include: { property: { include: { policy: true } } },
  });
  if (!rec) throw new Error('Recommendation not found for your organisation');

  const floor = rec.property.policy?.minFloorRate ?? 25;
  const ceiling = rec.property.policy?.maxCeilingRate ?? 5000;
  if (newRate < floor || newRate > ceiling) {
    throw new Error(`Edited rate £${newRate} violates policy bounds [£${floor}, £${ceiling}].`);
  }

  const updated = await db.pricingRecommendation.update({
    where: { id },
    data: {
      lifecycleState: 'EditedAndApproved',
      approvedRate: newRate,
      approvedBy: actor,
      approvedAt: new Date(),
      rejectionReason: reason || null,
    },
  });

  await db.auditEvent.create({
    data: {
      organisationId,
      actor,
      action: 'RECOMMENDATION_EDITED_AND_APPROVED',
      scopeType: 'Recommendation',
      scopeId: id,
      previousValue: `Recommended £${rec.recommendedRate}`,
      newValue: `EditedAndApproved £${newRate}`,
      details: reason,
    },
  });

  return updated;
}

export async function rejectRecommendation(
  id: string,
  actor: string,
  reason: string,
  organisationId = 'org_iconic_spaces'
) {
  const rec = await db.pricingRecommendation.findFirst({
    where: { id, property: { organisationId } },
  });
  if (!rec) throw new Error('Recommendation not found for your organisation');

  const updated = await db.pricingRecommendation.update({
    where: { id },
    data: {
      lifecycleState: 'Rejected',
      rejectionReason: reason || 'Rejected by operator',
    },
  });

  await db.auditEvent.create({
    data: {
      organisationId,
      actor,
      action: 'RECOMMENDATION_REJECTED',
      scopeType: 'Recommendation',
      scopeId: id,
      previousValue: rec.lifecycleState,
      newValue: 'Rejected',
      details: reason,
    },
  });

  return updated;
}

export type BulkAdjustMode = 'fixed' | 'pct_delta' | 'gbp_delta';

/**
 * Applies a uniform fixed rate, percentage adjustment, or GBP delta across multiple
 * recommendations while enforcing each property's [minFloorRate, maxCeilingRate] bounds.
 */
export async function bulkEditAndApproveRecommendations(
  ids: string[],
  mode: BulkAdjustMode,
  value: number,
  actor: string,
  reason?: string,
  organisationId = 'org_iconic_spaces'
) {
  if (ids.length === 0) return { updated: 0 };
  const recs = await db.pricingRecommendation.findMany({
    where: { id: { in: ids }, property: { organisationId } },
    include: { property: { include: { policy: true } } },
  });
  if (recs.length === 0) {
    throw new Error('No matching recommendations found for your organisation.');
  }

  const planned = recs.map((rec) => {
    const base = rec.approvedRate ?? rec.recommendedRate;
    const rawRate =
      mode === 'fixed'
        ? value
        : mode === 'pct_delta'
        ? base * (1 + value / 100)
        : base + value;
    const nextRate = Math.round(rawRate);
    const floor = rec.property.policy?.minFloorRate ?? 25;
    const ceiling = rec.property.policy?.maxCeilingRate ?? 5000;
    if (!Number.isFinite(nextRate) || nextRate < floor || nextRate > ceiling) {
      throw new Error(
        `Bulk rate £${nextRate} for ${rec.stayDate} violates policy bounds [£${floor}, £${ceiling}].`
      );
    }
    return { rec, base, nextRate };
  });

  const now = new Date();
  let updated = 0;
  for (const { rec, base, nextRate } of planned) {
    await db.pricingRecommendation.update({
      where: { id: rec.id },
      data: {
        lifecycleState: 'EditedAndApproved',
        approvedRate: nextRate,
        approvedBy: actor,
        approvedAt: now,
        rejectionReason: reason || null,
      },
    });
    await db.auditEvent.create({
      data: {
        organisationId,
        actor,
        action: 'RECOMMENDATION_EDITED_AND_APPROVED',
        scopeType: 'Recommendation',
        scopeId: rec.id,
        previousValue: `Rate £${base}`,
        newValue: `EditedAndApproved £${nextRate}`,
        details: reason || `Bulk ${mode} (${value})`,
      },
    });
    updated++;
  }
  return { updated };
}

/**
 * Upserts manual/operator rates across one or more (propertyId, stayDate) pairs,
 * including future "Base Policy" dates that do not yet have a PricingRecommendation row.
 */
export async function bulkUpsertPropertyOverrides(
  propertyId: string,
  items: Array<{ stayDate: string; rate: number }>,
  actor: string,
  reason?: string,
  organisationId = 'org_iconic_spaces'
) {
  if (items.length === 0) return { updated: 0 };
  const property = await db.property.findFirst({
    where: { id: propertyId, organisationId },
    include: { policy: true },
  });
  if (!property) {
    throw new Error('Property not found for your organisation.');
  }

  const floor = property.policy?.minFloorRate ?? 25;
  const ceiling = property.policy?.maxCeilingRate ?? 5000;
  for (const item of items) {
    const rounded = Math.round(item.rate);
    if (!Number.isFinite(rounded) || rounded < floor || rounded > ceiling) {
      throw new Error(
        `Rate £${rounded} for ${item.stayDate} violates policy bounds [£${floor}, £${ceiling}].`
      );
    }
  }

  let latestRun = await db.pricingRun.findFirst({
    where: { organisationId },
    orderBy: { startedAt: 'desc' },
  });
  if (!latestRun) {
    latestRun = await db.pricingRun.create({
      data: {
        organisationId,
        ruleSetVersion: 'manual-calendar-override',
        horizonDays: 120,
        status: 'Completed',
        propertyCount: 1,
        recommendationCount: items.length,
        notes: 'Created for manual calendar price override',
        completedAt: new Date(),
      },
    });
  }

  const now = new Date();
  const ops = items.map((item) => {
    const rounded = Math.round(item.rate);
    return db.pricingRecommendation.upsert({
      where: { propertyId_stayDate: { propertyId, stayDate: item.stayDate } },
      create: {
        runId: latestRun.id,
        propertyId,
        stayDate: item.stayDate,
        currency: property.currency,
        baseRate: property.baseRate,
        calculatedRate: rounded,
        recommendedRate: rounded,
        minStay: property.policy?.defaultMinStay ?? 2,
        explanation: reason || 'Manual rate set in calendar',
        confidenceScore: 1,
        dataQualityStatus: 'Valid',
        lifecycleState: 'EditedAndApproved',
        approvedRate: rounded,
        approvedBy: actor,
        approvedAt: now,
      },
      update: {
        lifecycleState: 'EditedAndApproved',
        approvedRate: rounded,
        approvedBy: actor,
        approvedAt: now,
        rejectionReason: reason || null,
      },
    });
  });

  for (let i = 0; i < ops.length; i += 25) {
    await db.$transaction(ops.slice(i, i + 25));
  }

  await db.auditEvent.create({
    data: {
      organisationId,
      actor,
      action: 'CALENDAR_BULK_OVERRIDE_SAVED',
      scopeType: 'Property',
      scopeId: propertyId,
      newValue: `Saved ${items.length} calendar overrides`,
      details: reason || 'Calendar Edit All / Base Policy override',
    },
  });

  return { updated: items.length };
}

/**
 * Rejects multiple recommendations in one operation with an audit trail per night.
 */
export async function bulkRejectRecommendations(
  ids: string[],
  actor: string,
  reason: string,
  organisationId = 'org_iconic_spaces'
) {
  if (ids.length === 0) return { updated: 0 };
  const recs = await db.pricingRecommendation.findMany({
    where: { id: { in: ids }, property: { organisationId } },
  });
  if (recs.length === 0) {
    throw new Error('No matching recommendations found for your organisation.');
  }

  let updated = 0;
  for (const rec of recs) {
    await db.pricingRecommendation.update({
      where: { id: rec.id },
      data: {
        lifecycleState: 'Rejected',
        rejectionReason: reason || 'Rejected in bulk review',
      },
    });
    await db.auditEvent.create({
      data: {
        organisationId,
        actor,
        action: 'RECOMMENDATION_REJECTED',
        scopeType: 'Recommendation',
        scopeId: rec.id,
        previousValue: rec.lifecycleState,
        newValue: 'Rejected',
        details: reason || 'Bulk reject',
      },
    });
    updated++;
  }
  return { updated };
}

/**
 * Dispatches Approved / EditedAndApproved recommendations back through Iconic PMS.
 * Enforces org + property auto-publish authorization, idempotency, read-back verification, and tenant isolation.
 */
export async function publishRecommendationsViaPms(options: {
  recommendationIds: string[];
  actor: string;
  publishToChannels: boolean;
  organisationId?: string;
}) {
  const organisationId = options.organisationId || 'org_iconic_spaces';
  if (await isGlobalEmergencyPauseActive(organisationId)) {
    throw new Error('Global emergency publishing pause is active. Clear pause before dispatching.');
  }

  const recs = await db.pricingRecommendation.findMany({
    where: {
      id: { in: options.recommendationIds },
      lifecycleState: { in: ['Approved', 'EditedAndApproved'] },
      property: { organisationId },
    },
    include: { property: { include: { policy: true } } },
  });

  if (recs.length === 0) {
    throw new Error('No Approved or EditedAndApproved recommendations found for your organisation.');
  }

  if (options.publishToChannels) {
    const org = await db.organisation.findUnique({
      where: { id: organisationId },
      select: { autoPublishEnabled: true },
    });
    if (!org?.autoPublishEnabled) {
      throw new Error(
        'Organisation-level automatic channel publishing is disabled. Enable organisation authorisation before channel dispatch.'
      );
    }
    const blockedProp = recs.find((r) => !r.property.policy?.autoPublishEnabled);
    if (blockedProp) {
      throw new Error(
        `Channel auto-publish is disabled on ${blockedProp.property.name}. Enable property policy permission or push to PMS staging only.`
      );
    }
    const lowQuality = recs.find((r) => r.dataQualityStatus === 'Insufficient' || r.confidenceScore < 0.4);
    if (lowQuality) {
      throw new Error(
        `Recommendation ${lowQuality.id} (${lowQuality.stayDate}) does not meet confidence/data-quality threshold for channel publishing.`
      );
    }
  }

  // Group by property for atomic PMS command calls
  const byProperty = new Map<string, typeof recs>();
  for (const r of recs) {
    const list = byProperty.get(r.propertyId) || [];
    list.push(r);
    byProperty.set(r.propertyId, list);
  }

  const results: Array<{ propertyId: string; status: string; count: number; error?: string }> = [];

  for (const [propertyId, items] of byProperty.entries()) {
    const digest = crypto
      .createHash('sha256')
      .update(
        items
          .map((i) => `${i.id}:${i.stayDate}:${i.approvedRate ?? i.recommendedRate}:${i.minStay}`)
          .sort()
          .join('|')
      )
      .digest('hex')
      .slice(0, 12);

    // Check recent duplicate in-flight/verified job to prevent duplicate publishing of same payload
    const windowStart = new Date(Date.now() - 10 * 60_000);
    const recentDup = await db.publishingJob.findFirst({
      where: {
        propertyId,
        recommendationId: { in: items.map((i) => i.id) },
        status: { in: ['Submitted', 'Accepted', 'Verified'] },
        createdAt: { gte: windowStart },
        intendedRate: items[0].approvedRate ?? items[0].recommendedRate,
      },
    });
    if (recentDup) {
      results.push({
        propertyId,
        status: 'Deduplicated',
        count: items.length,
        error: `Idempotent skip: matching job ${recentDup.id} already ${recentDup.status}.`,
      });
      continue;
    }

    const idempotencyKey = `rev_${propertyId}_${digest}_${Date.now().toString(36)}`;

    // Transition to Queued first
    await db.pricingRecommendation.updateMany({
      where: { id: { in: items.map((i) => i.id) } },
      data: { lifecycleState: 'Queued', pmsCommandKey: idempotencyKey },
    });

    if (!isPmsBridgeConfigured()) {
      for (const item of items) {
        const rate = item.approvedRate ?? item.recommendedRate;
        await db.publishingJob.create({
          data: {
            recommendationId: item.id,
            propertyId,
            stayDate: item.stayDate,
            idempotencyKey: `${idempotencyKey}_${item.stayDate}`,
            commandType: 'APPLY_RATES',
            intendedRate: rate,
            minStay: item.minStay,
            actor: options.actor,
            status: 'Queued',
            pmsStatus: 'PendingBridgeConfig',
            channelStatus: 'NotRequested',
            errorMessage: 'PMS_BASE_URL / PMS_API_SECRET not set; job queued locally.',
          },
        });
      }
      results.push({
        propertyId,
        status: 'Queued',
        count: items.length,
        error: 'PMS bridge credentials not configured in .env; queued locally.',
      });
      continue;
    }

    const response = await dispatchPmsPricingCommand({
      idempotencyKey,
      commandType: 'APPLY_RATES',
      actor: options.actor,
      recommendationId: items[0].id,
      publishToChannels: options.publishToChannels,
      verifyReadBack: true,
      items: items.map((i) => ({
        propertyId,
        date: i.stayDate,
        rate: i.approvedRate ?? i.recommendedRate,
        minStay: i.minStay,
        reason: `Iconic Revenue Intelligence (${i.id})`,
      })),
    });

    if (!response.success || !response.data) {
      await db.pricingRecommendation.updateMany({
        where: { id: { in: items.map((i) => i.id) } },
        data: {
          lifecycleState: 'Failed',
          verificationError: response.error || 'PMS dispatch failed',
        },
      });
      for (const item of items) {
        await db.publishingJob.create({
          data: {
            recommendationId: item.id,
            propertyId,
            stayDate: item.stayDate,
            idempotencyKey: `${idempotencyKey}_${item.stayDate}`,
            commandType: 'APPLY_RATES',
            intendedRate: item.approvedRate ?? item.recommendedRate,
            minStay: item.minStay,
            actor: options.actor,
            status: 'Failed',
            errorMessage: response.error || 'PMS dispatch failed',
          },
        });
      }
      results.push({ propertyId, status: 'Failed', count: items.length, error: response.error });
      continue;
    }

    const propOutcome = response.data.propertyOutcomes.find((o) => o.propertyId === propertyId);
    const channelStatus = propOutcome?.channelStatus || 'NotRequested';
    const nextState =
      channelStatus === 'Verified'
        ? 'Verified'
        : channelStatus === 'Failed' || channelStatus === 'VerificationMismatch'
        ? 'Failed'
        : 'Submitted';

    const rollbackByDate = new Map(
      response.data.rollbackItems
        .filter((rb) => rb.propertyId === propertyId)
        .map((rb) => [rb.date, rb])
    );

    for (const item of items) {
      const rate = item.approvedRate ?? item.recommendedRate;
      const rb = rollbackByDate.get(item.stayDate);
      const mismatch = propOutcome?.mismatches?.find((m) => m.date === item.stayDate);
      const itemState = mismatch ? 'Failed' : nextState;

      await db.pricingRecommendation.update({
        where: { id: item.id },
        data: {
          lifecycleState: itemState,
          channelStatus: mismatch ? 'VerificationMismatch' : channelStatus,
          lastSubmittedRate: rate,
          lastVerifiedRate: itemState === 'Verified' ? rate : mismatch?.observedRate ?? null,
          verificationError: mismatch
            ? `Expected £${mismatch.expectedRate}, observed £${mismatch.observedRate ?? 'null'}`
            : propOutcome?.error ?? null,
        },
      });

      await db.publishingJob.create({
        data: {
          recommendationId: item.id,
          propertyId,
          stayDate: item.stayDate,
          idempotencyKey: `${idempotencyKey}_${item.stayDate}`,
          commandType: 'APPLY_RATES',
          intendedRate: rate,
          minStay: item.minStay,
          actor: options.actor,
          status: itemState,
          pmsStatus: propOutcome?.pmsStatus ?? 'Applied',
          channelStatus: mismatch ? 'VerificationMismatch' : channelStatus,
          rollbackPayloadJson: rb ? JSON.stringify(rb) : null,
          responseJson: JSON.stringify(propOutcome),
          errorMessage: mismatch
            ? `Read-back mismatch: expected ${mismatch.expectedRate}, observed ${mismatch.observedRate}`
            : propOutcome?.error ?? null,
        },
      });
    }

    await db.auditEvent.create({
      data: {
        organisationId,
        actor: options.actor,
        action: 'PMS_PRICING_COMMAND_DISPATCHED',
        scopeType: 'Property',
        scopeId: propertyId,
        correlationId: idempotencyKey,
        newValue: `${nextState} (${channelStatus})`,
        details: JSON.stringify({ count: items.length, publishToChannels: options.publishToChannels }),
      },
    });

    results.push({ propertyId, status: nextState, count: items.length });
  }

  return results;
}

export async function rollbackPublishingJob(
  jobId: string,
  actor: string,
  organisationId = 'org_iconic_spaces'
) {
  const job = await db.publishingJob.findFirst({
    where: { id: jobId, property: { organisationId } },
    include: { property: true },
  });
  if (!job) throw new Error('Publishing job not found for your organisation');
  if (!job.rollbackPayloadJson) {
    throw new Error('No previous-rate rollback snapshot recorded for this job.');
  }

  const rb = JSON.parse(job.rollbackPayloadJson) as {
    propertyId: string;
    date: string;
    previousRate: number | null;
    previousMinStay?: number;
    previousReason?: string;
  };

  const restoreRate = rb.previousRate ?? job.property.baseRate;
  const idempotencyKey = `rollback_${job.id}_${crypto.randomUUID().slice(0, 8)}`;

  const response = await dispatchPmsPricingCommand({
    idempotencyKey,
    commandType: 'ROLLBACK_RATES',
    actor,
    publishToChannels: job.channelStatus !== 'NotRequested',
    verifyReadBack: true,
    items: [
      {
        propertyId: rb.propertyId,
        date: rb.date,
        rate: restoreRate,
        minStay: rb.previousMinStay,
        reason: `Rollback from job ${job.id}`,
      },
    ],
  });

  if (!response.success) {
    throw new Error(response.error || 'PMS rollback command failed');
  }

  const rollbackJob = await db.publishingJob.create({
    data: {
      recommendationId: job.recommendationId,
      propertyId: rb.propertyId,
      stayDate: rb.date,
      idempotencyKey,
      commandType: 'ROLLBACK_RATES',
      intendedRate: restoreRate,
      minStay: rb.previousMinStay ?? job.minStay,
      actor,
      status: 'Verified',
      pmsStatus: 'Applied',
      channelStatus: response.data?.propertyOutcomes[0]?.channelStatus ?? 'Applied',
      responseJson: JSON.stringify(response.data),
    },
  });

  await db.auditEvent.create({
    data: {
      organisationId,
      actor,
      action: 'RATE_ROLLBACK_EXECUTED',
      scopeType: 'PublishingJob',
      scopeId: job.id,
      previousValue: `£${job.intendedRate}`,
      newValue: `£${restoreRate}`,
      correlationId: idempotencyKey,
    },
  });

  return rollbackJob;
}
