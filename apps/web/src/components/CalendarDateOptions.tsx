import {
  TRIMESTER_PRESETS,
  findHolidayClasses,
  findTrimesterPreset,
  toWeekMonday,
  type GroupedTimetable,
} from '@clashfree/core';
import { usePlannerStore } from '../store/usePlannerStore';

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-MY', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Week 1 date and public-holiday choice, shared by the .ics and QR exports. */
export function CalendarDateOptions({ timetable }: { timetable: GroupedTimetable }) {
  const semesterStartDate = usePlannerStore((s) => s.semesterStartDate);
  const setSemesterStartDate = usePlannerStore((s) => s.setSemesterStartDate);
  const skipHolidays = usePlannerStore((s) => s.skipHolidays);
  const setSkipHolidays = usePlannerStore((s) => s.setSkipHolidays);

  const monday = toWeekMonday(semesterStartDate);
  const preset = findTrimesterPreset(semesterStartDate);
  const affected = preset ? findHolidayClasses(timetable, semesterStartDate, preset.holidays) : [];
  const classCount = affected.reduce((sum, h) => sum + h.classCount, 0);

  return (
    <div className="p-3.5 rounded-2xl space-y-3" style={{ background: 'var(--pill-bg)' }}>
      <div className="space-y-1.5">
        <label htmlFor="input-semester-start" className="font-bold block">
          First day of Week 1
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="input-semester-start"
            type="date"
            value={semesterStartDate}
            onChange={(e) => setSemesterStartDate(e.target.value)}
            className="glass-input w-full sm:w-52 px-3 py-2 rounded-xl"
          />
          {TRIMESTER_PRESETS.map((p) => (
            <button
              key={p.id}
              id={`preset-trimester-${p.id}`}
              type="button"
              aria-pressed={preset?.id === p.id}
              onClick={() => setSemesterStartDate(p.week1Monday)}
              className="px-3 py-1.5 rounded-full font-semibold cursor-pointer"
              style={
                preset?.id === p.id
                  ? { background: 'var(--accent-fill)', color: 'var(--accent-fg)' }
                  : { background: 'var(--glass-bg)', color: 'var(--text-secondary)' }
              }
            >
              {p.label}
            </button>
          ))}
        </div>
        {!monday ? (
          <p role="alert" className="font-semibold" style={{ color: 'var(--danger)' }}>
            Pick a date so your classes land on the right days.
          </p>
        ) : monday !== semesterStartDate ? (
          <p style={{ color: 'var(--warning)' }}>
            Weeks start on Monday, so Week 1 will begin {formatDate(monday)}.
          </p>
        ) : (
          <p style={{ color: 'var(--text-muted)' }}>
            Week 1 begins {formatDate(monday)}.
            {preset && ` Teaching ends ${formatDate(preset.teachingEnd)}, exams start ${formatDate(preset.examStart)}.`}
          </p>
        )}
      </div>

      {preset && (
        <div className="space-y-1.5 border-t pt-3" style={{ borderColor: 'var(--glass-hairline)' }}>
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              id="input-skip-holidays"
              type="checkbox"
              checked={skipHolidays}
              onChange={(e) => setSkipHolidays(e.target.checked)}
              className="mt-0.5 accent-[var(--accent)]"
            />
            <span>
              <span className="font-bold block">Skip public holidays</span>
              <span style={{ color: 'var(--text-secondary)' }}>
                {classCount === 0
                  ? 'None of your classes fall on a public holiday.'
                  : `${classCount} ${classCount === 1 ? 'class falls' : 'classes fall'} on a public holiday. ${
                      skipHolidays ? 'They will be left out.' : 'They stay in unless you tick this.'
                    }`}
              </span>
            </span>
          </label>
          {affected.length > 0 && (
            <ul className="pl-6 space-y-0.5" style={{ color: 'var(--text-muted)' }}>
              {affected.map(({ holiday, classCount: n }) => (
                <li key={holiday.date}>
                  {formatDate(holiday.date)} · {holiday.name}
                  {holiday.tentative && ' (may move by a day)'} · {n} {n === 1 ? 'class' : 'classes'}
                </li>
              ))}
            </ul>
          )}
          <p className="pl-6" style={{ color: 'var(--text-muted)' }}>
            Replacement classes are set by your lecturers, so check for those separately.
          </p>
        </div>
      )}
    </div>
  );
}
