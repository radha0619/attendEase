import { NextResponse } from 'next/server';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, batch, target_percentage')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'Failed to load profile' }, { status: 500 });
  }

  return NextResponse.json({
    profile: data ?? { full_name: user.email?.split('@')[0] ?? 'Student', batch: 'A', target_percentage: 75 },
  });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const updates: { batch?: string; target_percentage?: number; updated_at: string } = {
    updated_at: new Date().toISOString(),
  };

  if (body.batch === 'A' || body.batch === 'B') {
    updates.batch = body.batch;
  }

  if (typeof body.target_percentage === 'number' && body.target_percentage >= 50 && body.target_percentage <= 100) {
    updates.target_percentage = Math.round(body.target_percentage);
  }

  const { error } = await supabase
    .from('profiles')
    .upsert({ user_id: user.id, ...updates }, { onConflict: 'user_id' });

  if (error) {
    return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await supabase.from('attendance_logs').delete().eq('user_id', user.id);
  await supabase.from('exams').delete().eq('user_id', user.id);
  await supabase.from('subjects').delete().eq('user_id', user.id);
  await supabase.from('profiles').delete().eq('user_id', user.id);

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (rawUrl && serviceRoleKey) {
    const url = rawUrl.replace(/\/rest\/v1\/?$/, '');
    const admin = createSupabaseAdmin(url, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await admin.auth.admin.deleteUser(user.id).catch(() => null);
  }

  await supabase.auth.signOut();

  return NextResponse.json({ ok: true });
}
