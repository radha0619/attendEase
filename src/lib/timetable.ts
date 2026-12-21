export interface TimetableEntry {
  courseId: string;
  kind: 'lecture' | 'lab' | 'tutorial' | 'activity';
  batch: 'all' | 'A' | 'B';
}

export interface TimetableSlot {
  start: string;
  end: string;
  label: string;
  colSpan: number;
  entries: TimetableEntry[];
}

export const TIMETABLE_DAYS = [
  { dayIndex: 1, name: 'Monday' },
  { dayIndex: 2, name: 'Tuesday' },
  { dayIndex: 3, name: 'Wednesday' },
  { dayIndex: 4, name: 'Thursday' },
  { dayIndex: 5, name: 'Friday' },
  { dayIndex: 6, name: 'Saturday' },
] as const;

export const OFFICIAL_LEGEND = [
  { code: 'BS231 (BSC)', courseId: 'bs231', title: 'Mathematics III', lpt: '2 + 0 + 1', faculty: 'Basic Science' },
  { code: 'BS232 (HSM)', courseId: 'bs232', title: 'Human Values', lpt: '2 + 0 + 0', faculty: 'Basic Science (Dr. Palak Jain)' },
  { code: 'EE232 (ESC)', courseId: 'ee232', title: 'Electrical Measurement & Instruments', lpt: '2 + 1 + 0', faculty: 'EE Dept (Ms. Bhavini Sharma)' },
  { code: 'EC234 (ESC)', courseId: 'ec234', title: 'Analog Electronics', lpt: '2 + 1 + 0', faculty: 'ECE Dept (Dr. Suriti Gupta)' },
  { code: 'CS235 (PCC)', courseId: 'cs235', title: 'Object Oriented Programming', lpt: '3 + 2 + 0', faculty: 'Ms Ruchi Hirat' },
  { code: 'CS236 (PCC)', courseId: 'cs236', title: 'Digital Logic Design', lpt: '3 + 2 + 0', faculty: 'Dr. Swati Jain' },
] as const;

export const WEEKLY_TIMETABLE: Record<number, TimetableSlot[]> = {
  1: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ec234', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ee232_lab', kind: 'lab', batch: 'B' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'A' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
  2: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ec234', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ee232_lab', kind: 'lab', batch: 'A' }, { courseId: 'cs235_lab', kind: 'lab', batch: 'B' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'ee232', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
  3: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'bs232', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ec234_lab', kind: 'lab', batch: 'A' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'B' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'tutorial', batch: 'all' }] },
    { start: '15:00', end: '17:00', label: '3–5 PM', colSpan: 2, entries: [{ courseId: 'cs235_lab', kind: 'lab', batch: 'A' }] },
  ],
  4: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'bs232', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'ec234_lab', kind: 'lab', batch: 'B' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'A' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'bs231', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '17:00', label: '3–5 PM', colSpan: 2, entries: [{ courseId: 'cs235_lab', kind: 'lab', batch: 'B' }] },
  ],
  5: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [{ courseId: 'ee232', kind: 'lecture', batch: 'all' }] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [{ courseId: 'cs235', kind: 'lecture', batch: 'all' }] },
    { start: '11:00', end: '13:00', label: '11 AM–1 PM', colSpan: 2, entries: [{ courseId: 'cs235_lab', kind: 'lab', batch: 'A' }, { courseId: 'cs236_lab', kind: 'lab', batch: 'B' }] },
    { start: '14:00', end: '15:00', label: '2–3 PM', colSpan: 1, entries: [{ courseId: 'cs236', kind: 'lecture', batch: 'all' }] },
    { start: '15:00', end: '16:00', label: '3–4 PM', colSpan: 1, entries: [] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
  6: [
    { start: '09:00', end: '10:00', label: '9–10 AM', colSpan: 1, entries: [] },
    { start: '10:00', end: '11:00', label: '10–11 AM', colSpan: 1, entries: [] },
    { start: '11:00', end: '12:00', label: '11–12 PM', colSpan: 1, entries: [] },
    { start: '12:00', end: '13:00', label: '12–1 PM', colSpan: 1, entries: [] },
    { start: '14:00', end: '16:00', label: '2–4 PM', colSpan: 2, entries: [{ courseId: 'activity', kind: 'activity', batch: 'all' }] },
    { start: '16:00', end: '17:00', label: '4–5 PM', colSpan: 1, entries: [] },
  ],
};
