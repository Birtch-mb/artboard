'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

type ShootDay = {
  id: string;
  dayNumber: number;
  date: string | null;
  notes: string | null;
  scenes: { id: string }[];
};

type Props = {
  shootDays: ShootDay[];
  onSelectDay: (dayId: string) => void;
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function startOfMonth(year: number, month: number) {
  return new Date(year, month, 1);
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function isoDateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function CalendarView({ shootDays, onSelectDay }: Props) {
  const datedDays = useMemo(
    () => shootDays.filter((d): d is ShootDay & { date: string } => !!d.date),
    [shootDays],
  );

  const initial = datedDays.length > 0 ? new Date(datedDays[0].date) : new Date();
  const [cursor, setCursor] = useState(new Date(initial.getFullYear(), initial.getMonth(), 1));

  const daysByDate = useMemo(() => {
    const map = new Map<string, ShootDay[]>();
    for (const day of datedDays) {
      const key = isoDateKey(new Date(day.date));
      const existing = map.get(key) ?? [];
      existing.push(day);
      map.set(key, existing);
    }
    return map;
  }, [datedDays]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstWeekday = startOfMonth(year, month).getDay();
  const totalDays = daysInMonth(year, month);

  const today = new Date();
  const todayKey = isoDateKey(today);

  const cells: Array<{ date: Date | null }> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push({ date: null });
  for (let d = 1; d <= totalDays; d++) cells.push({ date: new Date(year, month, d) });
  while (cells.length % 7 !== 0) cells.push({ date: null });

  const goToPrevMonth = () => setCursor(new Date(year, month - 1, 1));
  const goToNextMonth = () => setCursor(new Date(year, month + 1, 1));
  const goToToday = () => setCursor(new Date(today.getFullYear(), today.getMonth(), 1));

  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div className="flex-1 overflow-y-auto p-6">
      {/* Month nav */}
      <div className="flex items-center justify-between mb-4 max-w-4xl mx-auto">
        <h2 className="text-lg font-semibold text-white">{monthLabel}</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={goToToday}
            className="text-xs text-neutral-400 hover:text-white border border-neutral-700 hover:border-neutral-500 rounded px-2.5 py-1 transition-colors"
          >
            Today
          </button>
          <button
            onClick={goToPrevMonth}
            className="text-neutral-400 hover:text-white border border-neutral-700 hover:border-neutral-500 rounded p-1 transition-colors"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={goToNextMonth}
            className="text-neutral-400 hover:text-white border border-neutral-700 hover:border-neutral-500 rounded p-1 transition-colors"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Grid */}
      <div className="max-w-4xl mx-auto border border-neutral-800 rounded-lg overflow-hidden">
        {/* Weekday header */}
        <div className="grid grid-cols-7 bg-neutral-900 border-b border-neutral-800">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="px-2 py-2 text-center text-xs font-semibold text-neutral-500 uppercase tracking-wide"
            >
              {wd}
            </div>
          ))}
        </div>

        {/* Day cells */}
        <div className="grid grid-cols-7">
          {cells.map((cell, idx) => {
            if (!cell.date) {
              return (
                <div
                  key={idx}
                  className="h-28 border-b border-r border-neutral-800/70 bg-neutral-950/40 last:border-r-0"
                />
              );
            }

            const key = isoDateKey(cell.date);
            const shootDaysForDate = daysByDate.get(key) ?? [];
            const isToday = key === todayKey;

            return (
              <div
                key={idx}
                className="h-28 border-b border-r border-neutral-800/70 last:border-r-0 p-1.5 flex flex-col gap-1 overflow-hidden"
              >
                <span
                  className={`text-xs font-medium ${isToday ? 'inline-flex items-center justify-center h-5 w-5 rounded-full bg-brand-primary text-white' : 'text-neutral-500'}`}
                >
                  {cell.date.getDate()}
                </span>
                <div className="flex flex-col gap-1 overflow-y-auto">
                  {shootDaysForDate.map((day) => (
                    <button
                      key={day.id}
                      onClick={() => onSelectDay(day.id)}
                      className="text-left text-xs bg-brand-primary/20 text-brand-primary hover:bg-brand-primary/30 border border-brand-primary/30 rounded px-1.5 py-1 transition-colors truncate"
                      title={`Day ${day.dayNumber} — ${day.scenes.length} scene${day.scenes.length !== 1 ? 's' : ''}`}
                    >
                      <span className="font-semibold">Day {day.dayNumber}</span>
                      <span className="text-neutral-400"> · {day.scenes.length} scn</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {datedDays.length === 0 && (
        <p className="text-center text-sm text-neutral-500 mt-8">
          No shoot days have a date set yet. Set a date on a shoot day to see it here.
        </p>
      )}
    </div>
  );
}
