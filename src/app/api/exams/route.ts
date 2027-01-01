import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function parseExamNotes(notes: string | null, fallbackDate: string): { end: string; category: string } {
  if (!notes) return { end: fallbackDate, category: 'Mid-Sem' };
  try {
    const parsed = JSON.parse(notes);
    return {
      end: typeof parsed.end === 'string' ? parsed.end : fallbackDate,
      category: typeof parsed.category === 'string' ? parsed.category : 'Mid-Sem',
    };
  } catch {
    return { end: fallbackDate, category: 'Mid-Sem' };
  }
}

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('exams')
    .select('id, title, subject_code, exam_date, notes')
    .eq('user_id', user.id)
    .order('exam_date', { ascending: true });

  if (error) {
    return NextResponse.json({ error: 'Failed to load exams' }, { status: 500 });
  }

  const exams = (data ?? []).map((row) => {
    const meta = parseExamNotes(row.notes, row.exam_date);
    return {
      id: row.id,
      title: row.title,
      start: row.exam_date,
      end: meta.end,
      category: meta.category,
    };
  });

  return NextResponse.json({ exams });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body.title !== 'string' || typeof body.start !== 'string' || typeof body.end !== 'string') {
    return NextResponse.json({ error: 'Invalid exam payload' }, { status: 400 });
  }
  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!isoRe.test(body.start) || !isoRe.test(body.end)) {
    return NextResponse.json({ error: 'Dates must be in YYYY-MM-DD format' }, { status: 400 });
  }
  if (body.end < body.start) {
    return NextResponse.json({ error: 'End date cannot be earlier than start date' }, { status: 400 });
  }

  const category = String(body.category ?? 'Mid-Sem').trim().slice(0, 40);

  const { data, error } = await supabase
    .from('exams')
    .insert({
      user_id: user.id,
      title: body.title.trim().slice(0, 120),
      subject_code: '',
      exam_date: body.start,
      notes: JSON.stringify({ end: body.end, category }),
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: 'Failed to save exam week' }, { status: 500 });
  }

  return NextResponse.json(
    { exam: { id: data.id, title: data.title, start: data.exam_date, end: body.end, category } },
    { status: 201 }
  );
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
    return NextResponse.json({ error: 'Missing exam id' }, { status: 400 });
  }

  const { error } = await supabase
    .from('exams')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: 'Failed to delete exam' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
