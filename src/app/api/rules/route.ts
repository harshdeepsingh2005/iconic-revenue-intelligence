import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { authorizeActiveRequest, checkRateLimitAsync, getClientIp } from '@/lib/auth/session';
import { setGlobalEmergencyPause } from '@/lib/publishing/service';

const PolicyUpdateSchema = z.object({
  type: z.enum(['property_policy', 'emergency_pause', 'organisation_settings']),
  actor: z.string().min(1).optional(),
  propertyId: z.string().optional(),
  emergencyPause: z.boolean().optional(),
  orgName: z.string().min(2).max(120).optional(),
  timezone: z.string().min(2).max(64).optional(),
  currency: z.string().length(3).optional(),
  minFloorRate: z.number().positive().optional(),
  maxCeilingRate: z.number().positive().optional(),
  maxDailyChangePct: z.number().min(1).max(100).optional(),
  weekendMultiplier: z.number().min(0.5).max(3).optional(),
  defaultMinStay: z.number().int().min(1).max(30).optional(),
  autoPublishEnabled: z.boolean().optional(),
  autoApproveMaxChangePct: z.number().min(0).max(50).optional(),
  isCalibrated: z.boolean().optional(),
  excludedDatesJson: z.string().optional(),
});

export async function PUT(req: NextRequest) {
  try {
    const rl = await checkRateLimitAsync(`rules:${getClientIp(req)}`, 45, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit exceeded' }, { status: 429 });
    }

    const body = await req.json().catch(() => null);
    const parsed = PolicyUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues.map((i) => i.message).join('; ') },
        { status: 400 }
      );
    }

    const input = parsed.data;
    if (input.type === 'emergency_pause') {
      const auth = await authorizeActiveRequest(req, 'emergency_pause');
      if (!auth.ok) {
        return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      }
      const actor = auth.actor.authenticated ? auth.actor.email : input.actor || auth.actor.email;
      const state = await setGlobalEmergencyPause(
        Boolean(input.emergencyPause),
        actor,
        auth.actor.organisationId
      );
      return NextResponse.json({ success: true, data: { emergencyPause: state } });
    }

    if (input.type === 'organisation_settings') {
      const auth = await authorizeActiveRequest(
        req,
        input.autoPublishEnabled !== undefined ? 'toggle_auto_publish' : 'manage_rules'
      );
      if (!auth.ok) {
        return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      }
      const existingOrg = await db.organisation.findUnique({
        where: { id: auth.actor.organisationId },
      });
      if (!existingOrg) {
        return NextResponse.json({ success: false, error: 'Organisation not found' }, { status: 404 });
      }
      const updatedOrg = await db.organisation.update({
        where: { id: existingOrg.id },
        data: {
          name: input.orgName ?? existingOrg.name,
          timezone: input.timezone ?? existingOrg.timezone,
          currency: input.currency ? input.currency.toUpperCase() : existingOrg.currency,
          autoPublishEnabled: input.autoPublishEnabled ?? existingOrg.autoPublishEnabled,
        },
      });
      await db.auditEvent.create({
        data: {
          organisationId: auth.actor.organisationId,
          actor: auth.actor.email,
          action: 'ORGANISATION_SETTINGS_UPDATED',
          scopeType: 'Organisation',
          scopeId: updatedOrg.id,
          newValue: JSON.stringify({
            name: updatedOrg.name,
            timezone: updatedOrg.timezone,
            currency: updatedOrg.currency,
            autoPublishEnabled: updatedOrg.autoPublishEnabled,
          }),
        },
      });
      return NextResponse.json({ success: true, data: updatedOrg });
    }

    const ruleAuth = await authorizeActiveRequest(
      req,
      input.autoPublishEnabled !== undefined ? 'toggle_auto_publish' : 'manage_rules'
    );
    if (!ruleAuth.ok) {
      return NextResponse.json({ success: false, error: ruleAuth.error }, { status: ruleAuth.status });
    }

    if (!input.propertyId) {
      return NextResponse.json({ success: false, error: 'propertyId is required' }, { status: 400 });
    }

    // Tenant isolation: verify property belongs to caller's organisation
    const property = await db.property.findFirst({
      where: { id: input.propertyId, organisationId: ruleAuth.actor.organisationId },
      include: { policy: true },
    });
    if (!property || !property.policy) {
      return NextResponse.json({ success: false, error: 'Property policy not found' }, { status: 404 });
    }

    const existing = property.policy;
    const nextFloor = input.minFloorRate ?? existing.minFloorRate;
    const nextCeiling = input.maxCeilingRate ?? existing.maxCeilingRate;
    if (nextFloor > nextCeiling) {
      return NextResponse.json(
        { success: false, error: 'minFloorRate cannot exceed maxCeilingRate' },
        { status: 400 }
      );
    }

    const updated = await db.pricingPolicyConfig.update({
      where: { propertyId: input.propertyId },
      data: {
        minFloorRate: nextFloor,
        maxCeilingRate: nextCeiling,
        maxDailyChangePct: input.maxDailyChangePct ?? existing.maxDailyChangePct,
        weekendMultiplier: input.weekendMultiplier ?? existing.weekendMultiplier,
        defaultMinStay: input.defaultMinStay ?? existing.defaultMinStay,
        autoPublishEnabled: input.autoPublishEnabled ?? existing.autoPublishEnabled,
        autoApproveMaxChangePct: input.autoApproveMaxChangePct ?? existing.autoApproveMaxChangePct,
        isCalibrated: input.isCalibrated ?? existing.isCalibrated,
        excludedDatesJson: input.excludedDatesJson ?? existing.excludedDatesJson,
      },
    });

    const actor = ruleAuth.actor.authenticated
      ? ruleAuth.actor.email
      : input.actor || ruleAuth.actor.email;

    await db.auditEvent.create({
      data: {
        organisationId: ruleAuth.actor.organisationId,
        actor,
        action: 'PRICING_POLICY_UPDATED',
        scopeType: 'Property',
        scopeId: input.propertyId,
        previousValue: JSON.stringify({
          floor: existing.minFloorRate,
          ceiling: existing.maxCeilingRate,
          autoPublish: existing.autoPublishEnabled,
        }),
        newValue: JSON.stringify({
          floor: updated.minFloorRate,
          ceiling: updated.maxCeilingRate,
          autoPublish: updated.autoPublishEnabled,
        }),
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
