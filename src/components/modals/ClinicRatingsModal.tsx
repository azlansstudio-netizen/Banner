import React, { useEffect, useMemo, useState } from 'react';
import { Clinic, ClinicDoctorRating } from '../../types';
import { fetchClinicRatingsCloud } from '../../lib/firestoreApi';
import { getClinicDoctors } from '../../lib/storage';
import { Modal } from '../ui/Modal';
import { RatingsBreakdown } from '../ui/RatingsBreakdown';

interface ClinicRatingsModalProps {
  open: boolean;
  clinic: Clinic | null;
  initialDoctorId?: string;
  onClose: () => void;
}

export const ClinicRatingsModal: React.FC<ClinicRatingsModalProps> = ({
  open,
  clinic,
  initialDoctorId = 'all',
  onClose,
}) => {
  const [ratings, setRatings] = useState<ClinicDoctorRating[]>([]);
  const [loading, setLoading] = useState(false);
  const [doctorFilter, setDoctorFilter] = useState<string>(initialDoctorId || 'all');

  useEffect(() => {
    setDoctorFilter(initialDoctorId || 'all');
  }, [initialDoctorId, clinic?.id, open]);

  useEffect(() => {
    if (!open || !clinic?.id) return;
    let active = true;
    setLoading(true);
    fetchClinicRatingsCloud(clinic.id, 100)
      .then((list) => {
        if (active) setRatings(list);
      })
      .catch(() => {
        if (active) setRatings([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, clinic?.id]);

  const doctors = useMemo(() => getClinicDoctors(clinic), [clinic]);

  const filteredRatings = useMemo(() => {
    if (doctorFilter === 'all') return ratings;
    return ratings.filter((r) => (r.doctorId || 'primary') === doctorFilter);
  }, [ratings, doctorFilter]);

  if (!clinic) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${clinic.name} ratings`}
      subtitle="Verified anonymous ratings from completed visits"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {doctors.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="clinic-ratings-doc-filter"
              className="text-xs font-semibold text-[#476669] dark:text-[#96b4b7]"
            >
              Filter by doctor
            </label>
            <select
              id="clinic-ratings-doc-filter"
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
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
          </div>
        )}

        {loading ? (
          <div className="space-y-3 py-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="h-16 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
              <div className="h-16 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
              <div className="h-16 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
            </div>
            <div className="h-28 animate-pulse rounded-2xl bg-[#edf4f4] dark:bg-[#192b2d]" />
          </div>
        ) : (
          <RatingsBreakdown ratings={filteredRatings} />
        )}
      </div>
    </Modal>
  );
};
