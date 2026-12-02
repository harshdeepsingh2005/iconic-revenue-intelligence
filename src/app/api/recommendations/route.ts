import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { authorizeActiveRequest } from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeActiveRequest(req, 'view');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    const orgId = auth.actor.organisationId;

    const { searchParams } = new URL(req.url);
    const propertyId = searchParams.get('propertyId') || undefined;
    const state = searchParams.get('state') || undefined;
    const limit = Math.min(500, Math.max(1, Number(searchParams.get('limit') || '200')));

    const recommendations = await db.pricingRecommendation.findMany({
      where: {
        property: { organisationId: orgId },
        ...(propertyId && propertyId !== 'ALL' ? { propertyId } : {}),
        ...(state && state !== 'ALL' ? { lifecycleState: state } : {}),
      },
      include: {
        property: {
          select: {
            id: true,
            name: true,
            code: true,
            city: true,
            beds24Mapped: true,
          },
        },
      },
      orderBy: [{ stayDate: 'asc' }, { propertyId: 'asc' }],
      take: limit,
    });

    return NextResponse.json({ success: true, data: recommendations });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
