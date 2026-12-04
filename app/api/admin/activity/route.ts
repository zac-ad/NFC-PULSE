// app/api/admin/activity/route.ts
// Auth: requireAdmin() — GET skips Origin check (read-only)
import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabaseAdmin';
import { requireAdmin } from '@/lib/requireAdmin';

export async function GET(request: Request) {
  const check = await requireAdmin(request, { skipOriginCheck: true });
  if (!check.ok) return check.response;

  const [actionsRes, activationsRes] = await Promise.all([
    supabaseAdmin
      .from('admin_actions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    supabaseAdmin
      .from('activation_requests')
      .select('id, email, full_name, slug, profile_type, status, created_at, verified_at, completed_at, expires_at, hardware_cards(card_code)')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (actionsRes.error) {
    console.error('[admin/activity GET actions]', actionsRes.error.message);
    return NextResponse.json({ error: 'Could not load activity.' }, { status: 500 });
  }

  if (activationsRes.error) {
    console.error('[admin/activity GET activations]', activationsRes.error.message);
    return NextResponse.json({ error: 'Could not load activation audit.' }, { status: 500 });
  }

  return NextResponse.json({
    actions: actionsRes.data,
    activations: activationsRes.data || [],
  });
}
