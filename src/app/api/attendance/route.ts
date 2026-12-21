import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const VALID_STATUSES = new Set(['present', 'absent', 'cancelled', 'holiday']);

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('attendance_logs')
    .select('id, subject_id, log_date, status, note, created_at, subjects(code, name, kind)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    return NextResponse.json({ error: 'Failed to load attendance logs' }, { status: 500 });
  }

  const logs = (data ?? []).map((row) => {
    const sub = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
    const isHoliday = row.status === 'cancelled' && row.note === 'Holiday';
    return {
      id: row.id,
      subjectId: row.subject_id,
      code: sub?.code ?? 'SUB',
      name: sub?.name ?? 'Subject',
      kind: sub?.kind ?? 'lecture',
      date: row.log_date,
      time: new Date(row.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      status: isHoliday ? 'holiday' : row.status,
    };
  });

  return NextResponse.json({ logs });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.subjectId !== 'string' || !VALID_STATUSES.has(body.status)) {
    return NextResponse.json({ error: 'Invalid attendance payload' }, { status: 400 });
  }

  const { data: subject, error: fetchError } = await supabase
    .from('subjects')
    .select('id, attended_classes, total_classes')
    .eq('id', body.subjectId)
    .eq('user_id', user.id)
    .single();

  if (fetchError || !subject) {
    return NextResponse.json({ error: 'Subject not found' }, { status: 404 });
  }

  const dbStatus = body.status === 'holiday' ? 'cancelled' : body.status;
  const dbNote = body.status === 'holiday' ? 'Holiday' : String(body.note ?? '').trim().slice(0, 200);

  const { error: logError } = await supabase.from('attendance_logs').insert({
    user_id: user.id,
    subject_id: subject.id,
    log_date: typeof body.date === 'string' ? body.date : new Date().toISOString().slice(0, 10),
    status: dbStatus,
    note: dbNote,
  });

  if (logError) {
    return NextResponse.json({ error: 'Failed to record attendance log' }, { status: 500 });
  }

  if (body.status === 'present' || body.status === 'absent') {
    const nextAttended = subject.attended_classes + (body.status === 'present' ? 1 : 0);
    const nextTotal = subject.total_classes + 1;

    const { error: updateError } = await supabase
      .from('subjects')
      .update({ attended_classes: nextAttended, total_classes: nextTotal })
      .eq('id', subject.id)
      .eq('user_id', user.id);

    if (updateError) {
      return NextResponse.json({ error: 'Failed to update subject totals' }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true });
}
