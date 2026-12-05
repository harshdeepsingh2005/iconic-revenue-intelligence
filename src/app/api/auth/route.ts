import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  authorizeActiveRequest,
  checkRateLimitAsync,
  ensureDefaultOrgAndUsers,
  getClientIp,
  hashPassword,
  isAuthEnforced,
  isDevRoleSwitchAllowed,
  isValidUserRole,
  resolveRequestActor,
  signSessionToken,
  UserRole,
  verifyPassword,
} from '@/lib/auth/session';

function cookieFlags() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 7 * 86400,
  };
}

export async function GET(req: NextRequest) {
  try {
    await ensureDefaultOrgAndUsers();
    const actor = resolveRequestActor(req);

    if (!actor && isAuthEnforced()) {
      return NextResponse.json(
        {
          success: true,
          data: {
            actor: null,
            users: [],
            enforceAuth: true,
            devRoleSwitchAllowed: false,
          },
        },
        { status: 200 }
      );
    }

    const orgId = actor?.organisationId || 'org_iconic_spaces';
    const users = actor
      ? await db.user.findMany({
          where: { organisationId: orgId },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            isActive: true,
            lastActiveAt: true,
          },
          orderBy: { role: 'asc' },
        })
      : [];

    return NextResponse.json({
      success: true,
      data: {
        actor,
        users,
        enforceAuth: isAuthEnforced(),
        devRoleSwitchAllowed: isDevRoleSwitchAllowed(),
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Authentication check failed' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
  const clientIp = getClientIp(req);
  const rl = await checkRateLimitAsync(`auth:${clientIp}`, 15, 60000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: 'Too many authentication requests. Please retry shortly.' },
      { status: 429 }
    );
  }

  await ensureDefaultOrgAndUsers();
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    email?: string;
    password?: string;
    name?: string;
    role?: string;
    targetUserId?: string;
    isActive?: boolean;
  };

  if (body.action === 'logout') {
    const res = NextResponse.json({ success: true });
    res.cookies.set('iconic_session', '', { ...cookieFlags(), maxAge: 0 });
    return res;
  }

  if (body.action === 'login') {
    if (!body.email || !body.password) {
      return NextResponse.json({ success: false, error: 'Email and password required' }, { status: 400 });
    }
    const emailNorm = body.email.toLowerCase().trim();
    const loginRl = await checkRateLimitAsync(`auth_login:${clientIp}:${emailNorm}`, 10, 60000);
    if (!loginRl.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many failed or repeated login attempts.' },
        { status: 429 }
      );
    }

    const user = await db.user.findUnique({ where: { email: emailNorm } });
    if (!user || !user.isActive || !verifyPassword(body.password, user.passwordHash)) {
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }
    if (!isValidUserRole(user.role)) {
      return NextResponse.json({ success: false, error: 'Account role invalid' }, { status: 403 });
    }

    try {
      await db.user.update({ where: { id: user.id }, data: { lastActiveAt: new Date() } });
    } catch {
      // Non-critical telemetry update must not block operator login
    }
    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organisationId: user.organisationId,
    });
    const res = NextResponse.json({
      success: true,
      data: {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        organisationId: user.organisationId,
      },
    });
    res.cookies.set('iconic_session', token, cookieFlags());
    return res;
  }

  if (body.action === 'switch_role') {
    if (!isDevRoleSwitchAllowed()) {
      return NextResponse.json(
        {
          success: false,
          error: 'Role switching is disabled in production or when ENFORCE_AUTH is active.',
        },
        { status: 403 }
      );
    }
    const targetRole = body.role || 'Operator';
    if (!isValidUserRole(targetRole)) {
      return NextResponse.json({ success: false, error: 'Invalid role requested' }, { status: 400 });
    }
    const user = await db.user.findFirst({
      where: { role: targetRole, isActive: true, organisationId: 'org_iconic_spaces' },
    });
    if (!user) {
      return NextResponse.json({ success: false, error: `No active user found for role ${targetRole}` }, { status: 404 });
    }
    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      organisationId: user.organisationId,
    });
    await db.auditEvent.create({
      data: {
        actor: user.email,
        action: 'OPERATOR_SESSION_SWITCHED',
        scopeType: 'Security',
        scopeId: user.id,
        newValue: `${user.role} (${user.email})`,
      },
    });
    const res = NextResponse.json({
      success: true,
      data: {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        organisationId: user.organisationId,
      },
    });
    res.cookies.set('iconic_session', token, cookieFlags());
    return res;
  }

  if (body.action === 'create_user') {
    const auth = await authorizeActiveRequest(req, 'manage_users');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!body.email || !body.name || !body.password || body.password.length < 8) {
      return NextResponse.json(
        { success: false, error: 'email, name, and password (min 8 chars) required' },
        { status: 400 }
      );
    }
    const requestedRole = body.role || 'Viewer';
    if (!isValidUserRole(requestedRole)) {
      return NextResponse.json({ success: false, error: 'Invalid role. Allowed: Admin, RevenueManager, Operator, Viewer' }, { status: 400 });
    }

    const emailNorm = body.email.toLowerCase().trim();
    const existing = await db.user.findUnique({ where: { email: emailNorm } });
    if (existing) {
      return NextResponse.json({ success: false, error: 'Email already registered' }, { status: 409 });
    }

    const created = await db.user.create({
      data: {
        organisationId: auth.actor.organisationId,
        email: emailNorm,
        name: body.name.trim(),
        role: requestedRole,
        passwordHash: hashPassword(body.password),
      },
      select: { id: true, email: true, name: true, role: true, organisationId: true },
    });

    await db.auditEvent.create({
      data: {
        actor: auth.actor.email,
        action: 'USER_CREATED',
        scopeType: 'Security',
        scopeId: created.id,
        newValue: `${created.email} (${created.role})`,
      },
    });

    return NextResponse.json({ success: true, data: created });
  }

  if (body.action === 'set_user_status') {
    const auth = await authorizeActiveRequest(req, 'manage_users');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!body.targetUserId || typeof body.isActive !== 'boolean') {
      return NextResponse.json({ success: false, error: 'targetUserId and isActive boolean required' }, { status: 400 });
    }
    // Enforce organisation boundary
    const target = await db.user.findFirst({
      where: { id: body.targetUserId, organisationId: auth.actor.organisationId },
    });
    if (!target) {
      return NextResponse.json({ success: false, error: 'User not found in your organisation' }, { status: 404 });
    }
    const updated = await db.user.update({
      where: { id: target.id },
      data: { isActive: body.isActive },
      select: { id: true, email: true, role: true, isActive: true },
    });
    await db.auditEvent.create({
      data: {
        actor: auth.actor.email,
        action: body.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        scopeType: 'Security',
        scopeId: target.id,
        newValue: String(body.isActive),
      },
    });
    return NextResponse.json({ success: true, data: updated });
  }

  if (body.action === 'update_user_role') {
    const auth = await authorizeActiveRequest(req, 'manage_users');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!body.targetUserId || !isValidUserRole(body.role)) {
      return NextResponse.json({ success: false, error: 'targetUserId and valid role required' }, { status: 400 });
    }
    const target = await db.user.findFirst({
      where: { id: body.targetUserId, organisationId: auth.actor.organisationId },
    });
    if (!target) {
      return NextResponse.json({ success: false, error: 'User not found in your organisation' }, { status: 404 });
    }
    const updated = await db.user.update({
      where: { id: target.id },
      data: { role: body.role },
      select: { id: true, email: true, role: true, isActive: true },
    });
    await db.auditEvent.create({
      data: {
        organisationId: auth.actor.organisationId,
        actor: auth.actor.email,
        action: 'USER_ROLE_UPDATED',
        scopeType: 'Security',
        scopeId: target.id,
        previousValue: target.role,
        newValue: body.role,
      },
    });
    return NextResponse.json({ success: true, data: updated });
  }

  return NextResponse.json({ success: false, error: 'Unsupported auth action' }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Authentication request failed' },
      { status: 500 }
    );
  }
}
