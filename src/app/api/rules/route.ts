import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { authorizeRequest } from '@/lib/auth/session';
import { setGlobalEmergencyPause } from '@/lib/publishing/service';

const PolicyUpdateSchema = z.object({
  type: z.enum(['property_policy', 'emergency_pause']),
  actor: z.string().min(1).default('operator@iconic-spaces.co.uk'),
  propertyId: z.string().optional(),
  emergencyPause: z.boolean().optional(),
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
      const auth = authorizeRequest(req, 'emergency_pause');
      if (!auth.ok) {
        return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
      }
      const actor = auth.actor.authenticated ? auth.actor.email : input.actor;
      const state = await setGlobalEmergencyPause(Boolean(input.emergencyPause), actor);
      return NextResponse.json({ success: true, data: { emergencyPause: state } });
    }

    const ruleAuth = authorizeRequest(
      req,
      input.autoPublishEnabled !== undefined ? 'toggle_auto_publish' : 'manage_rules'
    );
    if (!ruleAuth.ok) {
      return NextResponse.json({ success: false, error: ruleAuth.error }, { status: ruleAuth.status });
    }

    if (!input.propertyId) {
      return NextResponse.json({ success: false, error: 'propertyId is required' }, { status: 400 });
    }

    const existing = await db.pricingPolicyConfig.findUnique({
      where: { propertyId: input.propertyId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Property policy not found' }, { status: 404 });
    }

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

    await db.auditEvent.create({
      data: {
        actor: input.actor,
        action: 'PRICING_POLICY_UPDATED',
        scopeType: 'Property',
        scopeId: input.propertyId,
        previousValue: JSON.stringify({
          minFloorRate: existing.minFloorRate,
          maxCeilingRate: existing.maxCeilingRate,
          autoPublishEnabled: existing.autoPublishEnabled,
        }),
        newValue: JSON.stringify({
          minFloorRate: updated.minFloorRate,
          maxCeilingRate: updated.maxCeilingRate,
          autoPublishEnabled: updated.autoPublishEnabled,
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

