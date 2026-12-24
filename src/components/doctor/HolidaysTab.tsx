import React, { useMemo, useState } from 'react';
import { CalendarOff, Plus, Trash2 } from 'lucide-react';
import { Clinic, ClinicHoliday } from '../../types';
import { fmtDate, formatHolidayRange, today, uid } from '../../lib/storage';

interface HolidaysTabProps {
  clinic: Clinic;
  onSaveHolidays: (holidays: ClinicHoliday[]) => Promise<void>;
  onToast: (msg: string) => void;
}

export const HolidaysTab: React.FC<HolidaysTabProps> = ({
  clinic,
  onSaveHolidays,
  onToast,
}) => {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const allHolidays = useMemo(
    () =>
      (clinic.holidays || [])
        .slice()
        .sort((a, b) => a.from.localeCompare(b.from)),
    [clinic.holidays]
  );

  const todayStr = today();
  const upcoming = allHolidays.filter((h) => h.to >= todayStr);
  const past = allHolidays.filter((h) => h.to < todayStr);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!from) return onToast('Select a start date');
    const endDate = to && to >= from ? to : from;
    if (allHolidays.length >= 30) {
      return onToast('Maximum 30 holiday entries allowed. Remove older entries first.');
    }

    const next: ClinicHoliday[] = [
      ...allHolidays,
      {
        id: 'h' + uid(),
        from,
        to: endDate,
        note: note.trim(),
      },
    ];

    setBusy(true);
    try {
      await onSaveHolidays(next);
      onToast(
        `Clinic holiday added (${from === endDate ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(endDate)}`}). Patients will be notified.`
      );
      setNote('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save holiday');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    const next = allHolidays.filter((h) => h.id !== id);
    setBusy(true);
    try {
      await onSaveHolidays(next);
      onToast('Holiday removed');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to remove holiday');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fef3e0] text-[#b7791f] dark:bg-[#2c2414] dark:text-[#e6b355]">
            <CalendarOff className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              Add clinic holiday / closed dates
            </h2>
            <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              Patients see these closed dates on the clinic directory, booking form, and receive an alert if they already hold a token on a closed date.
            </p>
          </div>
        </div>

        <form onSubmit={handleAdd} className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                From date *
              </label>
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  const val = e.target.value;
                  setFrom(val);
                  if (!to || to < val) setTo(val);
                }}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                To date (optional)
              </label>
              <input
                type="date"
                min={from || undefined}
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm tabular-nums text-[#12292b] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
                Reason / message (optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Festival holiday, Doctor away"
                className="w-full rounded-lg border border-[#d6e4e4] bg-[#f7fbfb] px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:border-[#294043] dark:bg-[#0e1718] dark:text-[#e6f1f1]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f7b7b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0a5c5c] disabled:opacity-60 dark:bg-[#2fa59f] dark:text-[#081213]"
          >
            <Plus className="h-4 w-4" />
            {busy ? 'Saving…' : 'Mark clinic closed'}
          </button>
        </form>
      </div>

      <div className="rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-6">
        <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
          Upcoming closed dates ({upcoming.length})
        </h2>

        {upcoming.length === 0 ? (
          <p className="mt-3 text-sm text-[#566d6f] dark:text-[#8ea8aa]">
            No upcoming clinic holidays scheduled. Bookings are open on all dates.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[#edf3f3] dark:divide-[#1e3133]">
            {upcoming.map((h) => {
              const activeNow = h.from <= todayStr && todayStr <= h.to;
              return (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#12292b] tabular-nums dark:text-[#e6f1f1]">
                        {formatHolidayRange(h)}
                      </span>
                      {activeNow && (
                        <span className="text-xs font-semibold text-[#c0392b] dark:text-[#ef7a6f]">
                          Closed today
                        </span>
                      )}
                    </div>
                    {h.note && (
                      <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {h.note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemove(h.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-[#c0392b]/60 px-2.5 py-1 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 disabled:opacity-60 dark:text-[#ef7a6f]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {past.length > 0 && (
          <div className="mt-6 border-t border-[#dbe6e6] pt-4 dark:border-[#24393b]">
            <h3 className="text-xs font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
              Past holidays ({past.length})
            </h3>
            <div className="mt-2 divide-y divide-[#edf3f3] dark:divide-[#1e3133]">
              {past.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-3 py-2 text-xs text-[#566d6f] dark:text-[#8ea8aa]"
                >
                  <span>
                    <span className="font-mono tabular-nums">{formatHolidayRange(h)}</span>
                    {h.note ? ` · ${h.note}` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemove(h.id)}
                    className="font-medium text-[#c0392b] hover:underline dark:text-[#ef7a6f]"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
