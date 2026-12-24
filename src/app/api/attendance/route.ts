import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { formatSlotNote, parseSlotNote } from '@/lib/timetable';

const VALID_STATUSES = new Set(['present', 'absent', 'cancelled', 'holiday']);

function getEffectiveStatus(dbStatus: string, rawNote: string): 'present' | 'absent' | 'cancelled' | 'holiday' {
  const { note } = parseSlotNote(rawNote);
  if (dbStatus === 'cancelled' && note === 'Holiday') return 'holiday';
  if (dbStatus === 'present' || dbStatus === 'absent' || dbStatus === 'cancelled') return dbStatus;
  return 'cancelled';
}

function getContribution(status: 'present' | 'absent' | 'cancelled' | 'holiday') {
  return {
    attended: status === 'present' ? 1 : 0,
    total: status === 'present' || status === 'absent' ? 1 : 0,
  };
}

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
    .order('log_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    return NextResponse.json({ error: 'Failed to load attendance logs' }, { status: 500 });
  }

  const logs = (data ?? []).map((row) => {
    const sub = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
    const parsed = parseSlotNote(row.note);
    const status = getEffectiveStatus(row.status, row.note);
    return {
      id: row.id,
      subjectId: row.subject_id,
      code: sub?.code ?? 'SUB',
      name: sub?.name ?? 'Subject',
      kind: sub?.kind ?? 'lecture',
      date: row.log_date,
      time: new Date(row.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      status,
      slotKey: parsed.slotKey ?? undefined,
      note: parsed.note === 'Holiday' ? '' : parsed.note,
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

  const logDate =
    typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10);
  const slotKey = typeof body.slotKey === 'string' && body.slotKey.trim() ? body.slotKey.trim().slice(0, 80) : null;
  const nextStatus = body.status as 'present' | 'absent' | 'cancelled' | 'holiday';
  const toggleIfSame = Boolean(body.toggleIfSame);

  const { data: subject, error: fetchError } = await supabase
    .from('subjects')
    .select('id, code, name, kind, attended_classes, total_classes')
    .eq('id', body.subjectId)
    .eq('user_id', user.id)
    .single();

  if (fetchError || !subject) {
    return NextResponse.json({ error: 'Subject not found' }, { status: 404 });
  }

  // Check if this specific date + slot already has a log entry
  let existingRow: { id: string; status: string; note: string } | null = null;
  if (slotKey) {
    const { data: dayRows } = await supabase
      .from('attendance_logs')
      .select('id, status, note')
      .eq('user_id', user.id)
      .eq('log_date', logDate)
      .eq('subject_id', subject.id);

    existingRow = (dayRows ?? []).find((r) => parseSlotNote(r.note).slotKey === slotKey) ?? null;
  }

  const dbStatus = nextStatus === 'holiday' ? 'cancelled' : nextStatus;
  const userNote = nextStatus === 'holiday' ? 'Holiday' : String(body.note ?? '').trim();
  const dbNote = formatSlotNote(slotKey, userNote);

  let attendedDelta = 0;
  let totalDelta = 0;
  let action: 'created' | 'updated' | 'deleted' = 'created';
  let resultLogId: string | null = null;

  if (existingRow) {
    const prevEffective = getEffectiveStatus(existingRow.status, existingRow.note);
    const prevContrib = getContribution(prevEffective);

    if (toggleIfSame && prevEffective === nextStatus) {
      // Toggle off: remove the log and reverse its contribution
      const { error: delError } = await supabase
        .from('attendance_logs')
        .delete()
        .eq('id', existingRow.id)
        .eq('user_id', user.id);

      if (delError) {
        return NextResponse.json({ error: 'Failed to remove attendance log' }, { status: 500 });
      }
      attendedDelta = -prevContrib.attended;
      totalDelta = -prevContrib.total;
      action = 'deleted';
      resultLogId = existingRow.id;
    } else {
      // Update existing slot log in place
      const keepUserNote =
        body.note !== undefined
          ? userNote
          : nextStatus === 'holiday'
            ? 'Holiday'
            : parseSlotNote(existingRow.note).note === 'Holiday'
              ? ''
              : parseSlotNote(existingRow.note).note;

      const { error: updLogError } = await supabase
        .from('attendance_logs')
        .update({ status: dbStatus, note: formatSlotNote(slotKey, keepUserNote) })
        .eq('id', existingRow.id)
        .eq('user_id', user.id);

      if (updLogError) {
        return NextResponse.json({ error: 'Failed to update attendance log' }, { status: 500 });
      }
      const nextContrib = getContribution(nextStatus);
      attendedDelta = nextContrib.attended - prevContrib.attended;
      totalDelta = nextContrib.total - prevContrib.total;
      action = 'updated';
      resultLogId = existingRow.id;
    }
  } else {
    const { data: inserted, error: logError } = await supabase
      .from('attendance_logs')
      .insert({
        user_id: user.id,
        subject_id: subject.id,
        log_date: logDate,
        status: dbStatus,
        note: dbNote,
      })
      .select('id')
      .single();

    if (logError) {
      return NextResponse.json({ error: 'Failed to record attendance log' }, { status: 500 });
    }
    const nextContrib = getContribution(nextStatus);
    attendedDelta = nextContrib.attended;
    totalDelta = nextContrib.total;
    action = 'created';
    resultLogId = inserted?.id ?? null;
  }

  if (attendedDelta !== 0 || totalDelta !== 0) {
    const nextAttended = Math.max(0, subject.attended_classes + attendedDelta);
    const nextTotal = Math.max(nextAttended, subject.total_classes + totalDelta);

    const { error: updateError } = await supabase
      .from('subjects')
      .update({ attended_classes: nextAttended, total_classes: nextTotal })
      .eq('id', subject.id)
      .eq('user_id', user.id);

    if (updateError) {
      return NextResponse.json({ error: 'Failed to update subject totals' }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true, action, logId: resultLogId, attendedDelta, totalDelta });
}

export async function DELETE(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const idsParam = searchParams.get('ids');
  const singleId = searchParams.get('id');
  const targetIds = idsParam
    ? idsParam.split(',').map((s) => s.trim()).filter(Boolean)
    : singleId
      ? [singleId.trim()]
      : [];

  if (targetIds.length > 0) {
    const { data: targetRows, error: fetchIdsError } = await supabase
      .from('attendance_logs')
      .select('id, subject_id, status, note')
      .eq('user_id', user.id)
      .in('id', targetIds);

    if (fetchIdsError) {
      return NextResponse.json({ error: 'Failed to load logs to delete' }, { status: 500 });
    }

    if (!targetRows || targetRows.length === 0) {
      return NextResponse.json({ ok: true, cleared: 0 });
    }

    const deltas = new Map<string, { attended: number; total: number }>();
    for (const row of targetRows) {
      const eff = getEffectiveStatus(row.status, row.note);
      const contrib = getContribution(eff);
      const cur = deltas.get(row.subject_id) ?? { attended: 0, total: 0 };
      deltas.set(row.subject_id, {
        attended: cur.attended - contrib.attended,
        total: cur.total - contrib.total,
      });
    }

    const { error: delIdsError } = await supabase
      .from('attendance_logs')
      .delete()
      .eq('user_id', user.id)
      .in('id', targetRows.map((r) => r.id));

    if (delIdsError) {
      return NextResponse.json({ error: 'Failed to remove logs' }, { status: 500 });
    }

    if (searchParams.get('adjust') !== '0') {
      for (const [subjectId, delta] of deltas.entries()) {
        if (delta.attended === 0 && delta.total === 0) continue;
        const { data: sub } = await supabase
          .from('subjects')
          .select('attended_classes, total_classes')
          .eq('id', subjectId)
          .eq('user_id', user.id)
          .maybeSingle();
        if (!sub) continue;
        const nextAttended = Math.max(0, sub.attended_classes + delta.attended);
        const nextTotal = Math.max(nextAttended, sub.total_classes + delta.total);
        await supabase
          .from('subjects')
          .update({ attended_classes: nextAttended, total_classes: nextTotal })
          .eq('id', subjectId)
          .eq('user_id', user.id);
      }
    }

    return NextResponse.json({ ok: true, cleared: targetRows.length });
  }

  const afterDate = searchParams.get('afterDate');
  if (afterDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(afterDate)) {
      return NextResponse.json({ error: 'Valid afterDate (YYYY-MM-DD) required' }, { status: 400 });
    }
    const filterSubjectId = searchParams.get('subjectId');

    let query = supabase
      .from('attendance_logs')
      .select('id, subject_id, status, note, log_date')
      .eq('user_id', user.id)
      .gt('log_date', afterDate);

    if (filterSubjectId) {
      query = query.eq('subject_id', filterSubjectId);
    }

    const { data: afterRows, error: fetchAfterError } = await query;
    if (fetchAfterError) {
      return NextResponse.json({ error: 'Failed to load logs after date' }, { status: 500 });
    }

    if (!afterRows || afterRows.length === 0) {
      return NextResponse.json({ ok: true, cleared: 0 });
    }

    const deltas = new Map<string, { attended: number; total: number }>();
    for (const row of afterRows) {
      const eff = getEffectiveStatus(row.status, row.note);
      const contrib = getContribution(eff);
      const cur = deltas.get(row.subject_id) ?? { attended: 0, total: 0 };
      deltas.set(row.subject_id, {
        attended: cur.attended - contrib.attended,
        total: cur.total - contrib.total,
      });
    }

    let delQuery = supabase
      .from('attendance_logs')
      .delete()
      .eq('user_id', user.id)
      .gt('log_date', afterDate);
    if (filterSubjectId) {
      delQuery = delQuery.eq('subject_id', filterSubjectId);
    }
    const { error: delAfterError } = await delQuery;
    if (delAfterError) {
      return NextResponse.json({ error: 'Failed to delete logs after date' }, { status: 500 });
    }

    for (const [subjectId, delta] of deltas.entries()) {
      if (delta.attended === 0 && delta.total === 0) continue;
      const { data: sub } = await supabase
        .from('subjects')
        .select('attended_classes, total_classes')
        .eq('id', subjectId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (!sub) continue;
      const nextAttended = Math.max(0, sub.attended_classes + delta.attended);
      const nextTotal = Math.max(nextAttended, sub.total_classes + delta.total);
      await supabase
        .from('subjects')
        .update({ attended_classes: nextAttended, total_classes: nextTotal })
        .eq('id', subjectId)
        .eq('user_id', user.id);
    }

    return NextResponse.json({ ok: true, cleared: afterRows.length });
  }

  const logDate = searchParams.get('date');
  if (!logDate || !/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
    return NextResponse.json({ error: 'Valid date, afterDate, or id query parameter required' }, { status: 400 });
  }

  const { data: dayRows, error: fetchError } = await supabase
    .from('attendance_logs')
    .select('id, subject_id, status, note')
    .eq('user_id', user.id)
    .eq('log_date', logDate);

  if (fetchError) {
    return NextResponse.json({ error: 'Failed to load logs for date' }, { status: 500 });
  }

  if (!dayRows || dayRows.length === 0) {
    return NextResponse.json({ ok: true, cleared: 0 });
  }

  // Group deltas per subject so totals stay exact
  const deltas = new Map<string, { attended: number; total: number }>();
  for (const row of dayRows) {
    const eff = getEffectiveStatus(row.status, row.note);
    const contrib = getContribution(eff);
    const cur = deltas.get(row.subject_id) ?? { attended: 0, total: 0 };
    deltas.set(row.subject_id, {
      attended: cur.attended - contrib.attended,
      total: cur.total - contrib.total,
    });
  }

  const { error: delError } = await supabase
    .from('attendance_logs')
    .delete()
    .eq('user_id', user.id)
    .eq('log_date', logDate);

  if (delError) {
    return NextResponse.json({ error: 'Failed to clear day logs' }, { status: 500 });
  }

  for (const [subjectId, delta] of deltas.entries()) {
    if (delta.attended === 0 && delta.total === 0) continue;
    const { data: sub } = await supabase
      .from('subjects')
      .select('attended_classes, total_classes')
      .eq('id', subjectId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (!sub) continue;
    const nextAttended = Math.max(0, sub.attended_classes + delta.attended);
    const nextTotal = Math.max(nextAttended, sub.total_classes + delta.total);
    await supabase
      .from('subjects')
      .update({ attended_classes: nextAttended, total_classes: nextTotal })
      .eq('id', subjectId)
      .eq('user_id', user.id);
  }

  return NextResponse.json({ ok: true, cleared: dayRows.length });
}
