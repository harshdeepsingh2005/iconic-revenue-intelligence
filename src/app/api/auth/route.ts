import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  authorizeRequest,
  checkRateLimit,
  ensureDefaultOrgAndUsers,
  hashPassword,
  resolveRequestActor,
  signSessionToken,
  UserRole,
  verifyPassword,
} from '@/lib/auth/session';

export async function GET(req: NextRequest) {
  await ensureDefaultOrgAndUsers();
  const actor = resolveRequestActor(req);
  const users = await db.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      lastActiveAt: true,
    },
    orderBy: { role: 'asc' },
  });
  return NextResponse.json({
    success: true,
    data: { actor, users, enforceAuth: process.env.ENFORCE_AUTH === 'true' },
  });
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') || 'local';
  if (!checkRateLimit(`auth:${ip}`, 30, 60000)) {
    return NextResponse.json({ success: false, error: 'Too many authentication requests' }, { status: 429 });
  }

  await ensureDefaultOrgAndUsers();
  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    email?: string;
    password?: string;
    name?: string;
    role?: UserRole;
  };

  if (body.action === 'logout') {
    const res = NextResponse.json({ success: true });
    res.cookies.delete('iconic_session');
    return res;
  }

  if (body.action === 'login') {
    if (!body.email || !body.password) {
      return NextResponse.json({ success: false, error: 'Email and password required' }, { status: 400 });
    }
    const user = await db.user.findUnique({ where: { email: body.email.toLowerCase().trim() } });
    if (!user || !user.isActive || !verifyPassword(body.password, user.passwordHash)) {
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }
    await db.user.update({ where: { id: user.id }, data: { lastActiveAt: new Date() } });
    const token = signSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      organisationId: user.organisationId,
    });
    const res = NextResponse.json({
      success: true,
      data: { userId: user.id, email: user.email, name: user.name, role: user.role },
    });
    res.cookies.set('iconic_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 86400,
    });
    return res;
  }

  // Local non-production quick role switcher for testing/operating RBAC workflows cleanly
  if (body.action === 'switch_role' && process.env.ENFORCE_AUTH !== 'true') {
    const targetRole = body.role || 'Operator';
    const user = await db.user.findFirst({ where: { role: targetRole, isActive: true } });
    if (!user) {
      return NextResponse.json({ success: false, error: `No user found for role ${targetRole}` }, { status: 404 });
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
      data: { userId: user.id, email: user.email, name: user.name, role: user.role },
    });
    res.cookies.set('iconic_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 86400,
    });
    return res;
  }

  if (body.action === 'create_user') {
    const auth = authorizeRequest(req, 'manage_users');
    if (!auth.ok) {
      return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
    }
    if (!body.email || !body.name || !body.password) {
      return NextResponse.json({ success: false, error: 'email, name, and password required' }, { status: 400 });
    }
    const created = await db.user.create({
      data: {
        organisationId: auth.actor.organisationId,
        email: body.email.toLowerCase().trim(),
        name: body.name.trim(),
        role: body.role || 'Viewer',
        passwordHash: hashPassword(body.password),
      },
      select: { id: true, email: true, name: true, role: true },
    });
    return NextResponse.json({ success: true, data: created });
  }

  return NextResponse.json({ success: false, error: 'Unsupported auth action' }, { status: 400 });
}

