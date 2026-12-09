import React, { useEffect, useState } from 'react';
import { Clock, Loader2 } from 'lucide-react';
import { fetchAvailability, type AvailabilityDay } from '../lib/api.ts';

interface SlotPickerProps {
  counsellorId: string;
  value: string | null; // ISO dateTime
  onChange: (dateTime: string, label: string) => void;
  ignoreAppointmentId?: string;
}

/** Lets the user pick a free weekday slot for a counsellor (times in South African time). */
export const SlotPicker: React.FC<SlotPickerProps> = ({ counsellorId, value, onChange, ignoreAppointmentId }) => {
  const [days, setDays] = useState<AvailabilityDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDays(null);
    setError(null);
    fetchAvailability(counsellorId, ignoreAppointmentId)
      .then((d) => {
        if (cancelled) return;
        setDays(d);
        const preset = value && d.find((day) => day.slots.some((s) => s.dateTime === value));
        setSelectedDate(preset ? preset.date : d[0]?.date || null);
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counsellorId, ignoreAppointmentId]);

  if (error) return <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-[#DC2626]">{error}</div>;
  if (!days)
    return (
      <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#64748B]">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading available times…
      </div>
    );
  if (!days.length) return <div className="text-sm text-[#64748B]">No free slots in the next two weeks. Please try another counsellor.</div>;

  const day = days.find((d) => d.date === selectedDate) || days[0];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-5 gap-2">
        {days.map((d) => {
          const isSel = d.date === day.date;
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={isSel}
              onClick={() => setSelectedDate(d.date)}
              title={d.label}
              className={`p-2 rounded-xl border text-center transition-all ${
                isSel ? 'border-[#2563EB] bg-blue-50 text-[#173B57] ring-1 ring-[#2563EB]' : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] text-[#64748B]">{d.weekday}</div>
              <div className="text-base font-bold font-heading">{d.day}</div>
            </button>
          );
        })}
      </div>
      <div>
        <div className="text-xs font-semibold text-[#173B57] mb-2">{day.label} · South African time</div>
        <div className="grid grid-cols-3 gap-2">
          {day.slots.map((s) => {
            const isSel = s.dateTime === value;
            return (
              <button
                key={s.dateTime}
                type="button"
                disabled={!s.available}
                aria-pressed={isSel}
                onClick={() => onChange(s.dateTime, `${day.label} at ${s.time}`)}
                className={`py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  isSel
                    ? 'border-[#2563EB] bg-blue-50 text-[#173B57] ring-1 ring-[#2563EB]'
                    : s.available
                    ? 'border-slate-200 bg-white text-[#172033] hover:bg-slate-50'
                    : 'border-slate-100 bg-slate-50 text-slate-300 line-through cursor-not-allowed'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {s.time}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
