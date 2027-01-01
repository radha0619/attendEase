import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { parseSlotNote, TIMETABLE_CATALOG_COURSES } from '@/lib/timetable';
import { saveUserToMongoDB } from '../../../../MongoDB/mongodb';

const VALID_KINDS = new Set(['lecture', 'lab', 'tutorial']);

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Fetch subjects and excluded logs immediately in parallel (skip blocking profile lookup for returning users)
  let [{ data, error }, { data: excludedLogs }] = await Promise.all([
    supabase
      .from('subjects')
      .select('id, code, name, kind, faculty, attended_classes, total_classes, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('attendance_logs')
      .select('subject_id, note')
      .eq('user_id', user.id)
      .eq('status', 'cancelled'),
  ]);

  if (error) {
    return NextResponse.json({ error: 'Failed to load subjects' }, { status: 500 });
  }

  // Only bootstrap profile & default timetable courses once for brand-new users with no subjects
  if (!data || data.length === 0) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!profile) {
      const metaBatch = user.user_metadata?.batch === 'B' ? 'B' : 'A';
      await supabase.from('profiles').insert({
        user_id: user.id,
        full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Student',
        batch: metaBatch,
      });

      const { data: seeded } = await supabase
        .from('subjects')
        .insert(
          TIMETABLE_CATALOG_COURSES.map((c) => ({
            user_id: user.id,
            code: c.code,
            name: c.name,
            kind: c.kind,
            faculty: c.faculty,
            attended_classes: 0,
            total_classes: 0,
          }))
        )
        .select('id, code, name, kind, faculty, attended_classes, total_classes, created_at');

      if (seeded && seeded.length > 0) {
        data = seeded;
      }
    }
  }

  const cancelledMap = new Map<string, number>();
  const holidayMap = new Map<string, number>();
  for (const row of excludedLogs ?? []) {
    const { note } = parseSlotNote(row.note);
    if (note === 'Holiday') {
      holidayMap.set(row.subject_id, (holidayMap.get(row.subject_id) ?? 0) + 1);
    } else {
      cancelledMap.set(row.subject_id, (cancelledMap.get(row.subject_id) ?? 0) + 1);
    }
  }

  const subjects = (data ?? []).map((s) => ({
    ...s,
    cancelled_classes: cancelledMap.get(s.id) ?? 0,
    holiday_classes: holidayMap.get(s.id) ?? 0,
  }));

  return NextResponse.json({ subjects });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.code !== 'string' || typeof body.name !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const kind = VALID_KINDS.has(body.kind) ? body.kind : 'lecture';
  const attended = Math.max(0, Number(body.attended_classes ?? 0) | 0);
  const total = Math.max(attended, Number(body.total_classes ?? 0) | 0);

  const { data, error } = await supabase
    .from('subjects')
    .insert({
      user_id: user.id,
      code: body.code.trim().slice(0, 32),
      name: body.name.trim().slice(0, 120),
      kind,
      faculty: String(body.faculty ?? '').trim().slice(0, 120),
      attended_classes: attended,
      total_classes: total,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: 'Failed to create subject' }, { status: 500 });
  }

  return NextResponse.json({ subject: { ...data, cancelled_classes: 0, holiday_classes: 0 } }, { status: 201 });
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.id !== 'string') {
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const rawAttended = Number(body.attended_classes ?? 0);
  const rawTotal = Number(body.total_classes ?? 0);
  if (!Number.isFinite(rawAttended) || !Number.isFinite(rawTotal)) {
    return NextResponse.json({ error: 'Invalid class counts' }, { status: 400 });
  }
  const attended = Math.max(0, Math.floor(rawAttended));
  const total = Math.max(attended, Math.floor(rawTotal));

  const { data, error } = await supabase
    .from('subjects')
    .update({ attended_classes: attended, total_classes: total })
    .eq('id', body.id)
    .eq('user_id', user.id)
    .select('id, code, name, kind, faculty, attended_classes, total_classes, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'Failed to update subject counts' }, { status: 500 });
  }

  return NextResponse.json({ subject: data });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing subject id' }, { status: 400 });
  }

  const { error } = await supabase
    .from('subjects')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: 'Failed to delete subject' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
