import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { COOKIE_NAME } from '@/lib/orgSession';

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const allowed = [
    process.env.NEXT_PUBLIC_SITE_URL,
    'https://nfc-pulse-wine.vercel.app',
  ].filter((value): value is string => Boolean(value));
  if (process.env.NODE_ENV !== 'production') {
    allowed.push('http://localhost:3000');
  }
  return allowed.some((allowedOrigin) => origin === allowedOrigin);
}

export async function POST() {
  const headerStore = await headers();
  if (!isAllowedOrigin(headerStore.get('origin'))) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(COOKIE_NAME, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
