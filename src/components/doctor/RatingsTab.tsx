import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { Clinic, ClinicDoctorRating } from '../../types';
import { fetchClinicRatingsCloud } from '../../lib/firestoreApi';
import { getClinicDoctors } from '../../lib/storage';
import { RatingsBreakdown } from '../ui/RatingsBreakdown';

interface RatingsTabProps {
  clinic: Clinic;
  onToast: (msg: string) => void;
}

export const RatingsTab: React.FC<RatingsTabProps> = ({ clinic, onToast }) => {
  const [ratings, setRatings] = useState<ClinicDoctorRating[]>([]);
  const [loading, setLoading] = useState(true);
  const [doctorFilter, setDoctorFilter] = useState('all');

  const loadRatings = useCallback(
    async (showNotice = false) => {
      setLoading(true);
      try {
        const list = await fetchClinicRatingsCloud(clinic.id, 150);
        setRatings(list);
        if (showNotice) onToast('Ratings refreshed');
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not load ratings');
      } finally {
        setLoading(false);
      }
    },
    [clinic.id, onToast]
  );

  useEffect(() => {
    setDoctorFilter('all');
    loadRatings(false);
  }, [loadRatings]);

  const doctors = useMemo(() => getClinicDoctors(clinic), [clinic]);

  const filteredRatings = useMemo(() => {
    if (doctorFilter === 'all') return ratings;
    return ratings.filter((r) => (r.doctorId || 'primary') === doctorFilter);
  }, [ratings, doctorFilter]);

  return (
    <section className="card-3d space-y-5 rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            <Star className="h-5 w-5 text-[#0f7b7b] dark:text-[#5ccbc6]" />
            Clinic &amp; Doctor Ratings
          </h2>
          <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            Anonymous tick ratings and feedback submitted by patients after completed visits.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {doctors.length > 1 && (
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              aria-label="Filter ratings by doctor"
              className="input-3d rounded-xl px-3 py-1.5 text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]"
            >
              <option value="all">All doctors ({ratings.length})</option>
              {doctors.map((d) => {
                const count = ratings.filter((r) => (r.doctorId || 'primary') === d.id).length;
                return (
                  <option key={d.id} value={d.id}>
                    {d.name} ({count})
                  </option>
                );
              })}
            </select>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => loadRatings(true)}
            className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#395254] disabled:opacity-60 dark:text-[#b6cbcd]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 py-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="h-20 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
            <div className="h-20 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
            <div className="h-20 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
          </div>
          <div className="h-36 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
        </div>
      ) : (
        <RatingsBreakdown
          ratings={filteredRatings}
          emptyMessage="No patient ratings yet for this clinic. Patients can rate cleanliness, waiting time, staff, and doctor treatment after their visit."
        />
      )}
    </section>
  );
};
