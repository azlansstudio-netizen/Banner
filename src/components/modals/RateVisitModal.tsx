import React, { useEffect, useState } from 'react';
import { Building2, Check, CheckCircle2, Star, Stethoscope } from 'lucide-react';
import {
  Clinic,
  CLINIC_RATING_CATEGORIES,
  ClinicDoctorRating,
  DOCTOR_RATING_CATEGORIES,
  RatingTickCategory,
  RatingTickLevel,
  TokenBooking,
} from '../../types';
import { computeScoreFromTicks } from '../../lib/ratings';
import { submitVisitRatingCloud } from '../../lib/firestoreApi';
import { fmtDate } from '../../lib/storage';
import { DoctorAvatar } from '../ui/DoctorAvatar';
import { Modal } from '../ui/Modal';

interface RateVisitModalProps {
  open: boolean;
  token: TokenBooking | null;
  clinic: Clinic | null;
  ownerUid: string;
  existingRating?: ClinicDoctorRating | null;
  onClose: () => void;
  onSubmitted: (rating: ClinicDoctorRating) => void;
  onToast: (msg: string) => void;
}

const OPTION_STYLES: Record<
  RatingTickLevel,
  { active: string; check: string }
> = {
  good: {
    active:
      'border-[#1b8a4b] bg-[#e3f6eb] text-[#115930] shadow-xs dark:border-[#49c983] dark:bg-[#143524] dark:text-[#74e0a3]',
    check: 'bg-[#1b8a4b] text-white dark:bg-[#49c983] dark:text-[#081f13]',
  },
  ok: {
    active:
      'border-[#c98416] bg-[#fef3e0] text-[#7a4b0b] shadow-xs dark:border-[#e8b051] dark:bg-[#322512] dark:text-[#f5cb7f]',
    check: 'bg-[#c98416] text-white dark:bg-[#e8b051] dark:text-[#201607]',
  },
  poor: {
    active:
      'border-[#c0392b] bg-[#fdecea] text-[#8f261b] shadow-xs dark:border-[#e97367] dark:bg-[#3a1d1b] dark:text-[#f7a59d]',
    check: 'bg-[#c0392b] text-white dark:bg-[#e97367] dark:text-[#280f0d]',
  },
};

const TickCategoryGroup: React.FC<{
  categories: RatingTickCategory[];
  ticks: Record<string, RatingTickLevel>;
  readOnly: boolean;
  onToggle: (key: string, level: RatingTickLevel) => void;
}> = ({ categories, ticks, readOnly, onToggle }) => (
  <div className="space-y-3">
    {categories.map((cat) => {
      const selected = ticks[cat.key];
      return (
        <div
          key={cat.key}
          className="rounded-xl border border-[#e1eded] bg-[#f8fbfb] p-3 dark:border-[#20393c] dark:bg-[#112224]"
        >
          <div className="mb-2 text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">
            {cat.label}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {cat.options.map((opt) => {
              const isSelected = selected === opt.value;
              const style = OPTION_STYLES[opt.value];
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={readOnly}
                  aria-pressed={isSelected}
                  onClick={() => onToggle(cat.key, opt.value)}
                  className={`flex min-h-[42px] items-center gap-1.5 rounded-xl border px-2 py-2 text-left text-[11px] font-semibold leading-tight transition-all sm:gap-2 sm:px-2.5 sm:text-xs ${
                    isSelected
                      ? style.active
                      : 'border-[#d3e2e2] bg-white text-[#3d5b5e] hover:border-[#0f7b7b]/60 dark:border-[#274144] dark:bg-[#16292c] dark:text-[#a6c1c4] dark:hover:border-[#3cb6b0]/60'
                  } ${readOnly && !isSelected ? 'opacity-50' : ''} disabled:cursor-default`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      isSelected
                        ? `border-transparent ${style.check}`
                        : 'border-[#b6cbcd] bg-white dark:border-[#38575a] dark:bg-[#0e1d1f]'
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <span className="min-w-0 break-words">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      );
    })}
  </div>
);

export const RateVisitModal: React.FC<RateVisitModalProps> = ({
  open,
  token,
  clinic,
  ownerUid,
  existingRating,
  onClose,
  onSubmitted,
  onToast,
}) => {
  const [clinicTicks, setClinicTicks] = useState<Record<string, RatingTickLevel>>({});
  const [doctorTicks, setDoctorTicks] = useState<Record<string, RatingTickLevel>>({});
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);

  const readOnly = Boolean(existingRating);

  useEffect(() => {
    if (!open) return;
    if (existingRating) {
      setClinicTicks({ ...existingRating.clinicTicks });
      setDoctorTicks({ ...existingRating.doctorTicks });
      setFeedback(existingRating.feedback || '');
    } else {
      setClinicTicks({});
      setDoctorTicks({});
      setFeedback('');
    }
  }, [open, existingRating, token?.id]);

  if (!token || !clinic) return null;

  const clinicDoctor = (clinic.doctors || []).find((d) => d.id === token.doctorId);
  const doctorName = token.doctorName || clinicDoctor?.name || clinic.doctor || 'Doctor';
  const doctorImage =
    clinicDoctor?.doctorImage ||
    (!token.doctorId || token.doctorId === 'primary' ? clinic.doctorImage : '');

  const clinicScore = computeScoreFromTicks(clinicTicks);
  const doctorScore = computeScoreFromTicks(doctorTicks);

  const toggleClinicTick = (key: string, level: RatingTickLevel) => {
    if (readOnly) return;
    setClinicTicks((prev) => {
      if (prev[key] === level) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: level };
    });
  };

  const toggleDoctorTick = (key: string, level: RatingTickLevel) => {
    if (readOnly) return;
    setDoctorTicks((prev) => {
      if (prev[key] === level) {
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: level };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) {
      onClose();
      return;
    }
    if (Object.keys(clinicTicks).length === 0) {
      onToast('Please tick at least one clinic rating option.');
      return;
    }
    if (Object.keys(doctorTicks).length === 0) {
      onToast('Please tick at least one doctor rating option.');
      return;
    }
    setBusy(true);
    try {
      const saved = await submitVisitRatingCloud({
        token,
        ownerUid,
        doctorName,
        clinicTicks,
        doctorTicks,
        feedback: feedback.trim(),
      });
      onSubmitted(saved);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save rating');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={readOnly ? 'Your submitted rating' : 'Rate your visit'}
      subtitle={`${clinic.name} · ${doctorName} · ${fmtDate(token.date)}`}
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {readOnly ? (
          <div className="flex items-center gap-2 rounded-xl border border-[#1b8a4b]/35 bg-[#e3f6eb] px-3.5 py-2.5 text-xs font-semibold text-[#156b3a] dark:border-[#49c983]/35 dark:bg-[#143524] dark:text-[#74e0a3]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Thank you! Your anonymous rating is already recorded for this visit.</span>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-[#4f6d70] dark:text-[#96b4b7]">
            Simply tick the options that match your experience. Your name and phone number are never shown publicly.
          </p>
        )}

        {/* Clinic Rating Section */}
        <section className="space-y-2.5 rounded-2xl border border-[#cfe3e2] bg-white p-3.5 dark:border-[#244144] dark:bg-[#132527] sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
              <Building2 className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              Clinic rating
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f4f3] px-2.5 py-0.5 font-mono text-xs font-bold text-[#0a5c5c] tabular-nums dark:bg-[#18383a] dark:text-[#5ccbc6]">
              <Star className="h-3.5 w-3.5 fill-current" />
              {clinicScore > 0 ? `${clinicScore.toFixed(1)} / 5` : 'Tick below'}
            </span>
          </div>
          <TickCategoryGroup
            categories={CLINIC_RATING_CATEGORIES}
            ticks={clinicTicks}
            readOnly={readOnly}
            onToggle={toggleClinicTick}
          />
        </section>

        {/* Doctor Rating Section */}
        <section className="space-y-2.5 rounded-2xl border border-[#cfe3e2] bg-white p-3.5 dark:border-[#244144] dark:bg-[#132527] sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <DoctorAvatar name={doctorName} image={doctorImage} sizeClass="h-9 w-9 shrink-0" />
              <div className="min-w-0">
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
                  <Stethoscope className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                  Doctor rating
                </h3>
                <p className="truncate text-xs text-[#566d6f] dark:text-[#8ea8aa]">{doctorName}</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f4f3] px-2.5 py-0.5 font-mono text-xs font-bold text-[#0a5c5c] tabular-nums dark:bg-[#18383a] dark:text-[#5ccbc6]">
              <Star className="h-3.5 w-3.5 fill-current" />
              {doctorScore > 0 ? `${doctorScore.toFixed(1)} / 5` : 'Tick below'}
            </span>
          </div>
          <TickCategoryGroup
            categories={DOCTOR_RATING_CATEGORIES}
            ticks={doctorTicks}
            readOnly={readOnly}
            onToggle={toggleDoctorTick}
          />
        </section>

        {/* Optional Written Feedback */}
        <div>
          <label
            htmlFor="visit-rating-feedback"
            className="mb-1.5 flex items-center justify-between text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]"
          >
            <span>Optional feedback</span>
            <span className="font-mono font-normal text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
              {feedback.length}/500
            </span>
          </label>
          <textarea
            id="visit-rating-feedback"
            rows={3}
            maxLength={500}
            readOnly={readOnly}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder={
              readOnly
                ? 'No written feedback left.'
                : 'Optional feedback about cleanliness, waiting time, treatment, etc.'
            }
            className="input-3d allow-select w-full resize-none rounded-xl px-3.5 py-2.5 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="btn-3d-surface rounded-xl px-4 py-2 text-sm font-medium text-[#395254] dark:text-[#b6cbcd]"
          >
            {readOnly ? 'Close' : 'Cancel'}
          </button>
          {!readOnly && (
            <button
              type="submit"
              disabled={busy}
              className="btn-3d-teal inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-sm font-bold disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              {busy ? 'Submitting…' : 'Submit rating'}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
};
