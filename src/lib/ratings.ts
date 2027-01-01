import {
  CLINIC_RATING_CATEGORIES,
  ClinicDoctorRating,
  DOCTOR_RATING_CATEGORIES,
  RatingTickCategory,
  RatingTickLevel,
} from '../types';

export function tickLevelToScore(level: RatingTickLevel): number {
  if (level === 'good') return 5;
  if (level === 'ok') return 3;
  return 1;
}

export function computeScoreFromTicks(ticks: Record<string, RatingTickLevel>): number {
  const vals = Object.values(ticks);
  if (vals.length === 0) return 0;
  const total = vals.reduce((acc, v) => acc + tickLevelToScore(v), 0);
  return Math.round((total / vals.length) * 10) / 10;
}

export interface CategoryBreakdown {
  key: string;
  label: string;
  good: number;
  ok: number;
  poor: number;
  total: number;
  avg: number;
}

export interface RatingsSummary {
  count: number;
  clinicAvg: number;
  doctorAvg: number;
  overallAvg: number;
  clinicBreakdown: CategoryBreakdown[];
  doctorBreakdown: CategoryBreakdown[];
}

function buildBreakdown(
  ratings: ClinicDoctorRating[],
  categories: RatingTickCategory[],
  field: 'clinicTicks' | 'doctorTicks'
): CategoryBreakdown[] {
  return categories.map((cat) => {
    let good = 0;
    let ok = 0;
    let poor = 0;
    for (const r of ratings) {
      const val = r[field]?.[cat.key];
      if (val === 'good') good += 1;
      else if (val === 'ok') ok += 1;
      else if (val === 'poor') poor += 1;
    }
    const total = good + ok + poor;
    const avg = total > 0 ? Math.round(((good * 5 + ok * 3 + poor * 1) / total) * 10) / 10 : 0;
    return { key: cat.key, label: cat.label, good, ok, poor, total, avg };
  });
}

export function summarizeRatings(ratings: ClinicDoctorRating[]): RatingsSummary {
  const count = ratings.length;
  if (count === 0) {
    return {
      count: 0,
      clinicAvg: 0,
      doctorAvg: 0,
      overallAvg: 0,
      clinicBreakdown: buildBreakdown([], CLINIC_RATING_CATEGORIES, 'clinicTicks'),
      doctorBreakdown: buildBreakdown([], DOCTOR_RATING_CATEGORIES, 'doctorTicks'),
    };
  }
  const clinicSum = ratings.reduce((acc, r) => acc + r.clinicScore, 0);
  const doctorSum = ratings.reduce((acc, r) => acc + r.doctorScore, 0);
  const clinicAvg = Math.round((clinicSum / count) * 10) / 10;
  const doctorAvg = Math.round((doctorSum / count) * 10) / 10;
  const overallAvg = Math.round(((clinicAvg + doctorAvg) / 2) * 10) / 10;
  return {
    count,
    clinicAvg,
    doctorAvg,
    overallAvg,
    clinicBreakdown: buildBreakdown(ratings, CLINIC_RATING_CATEGORIES, 'clinicTicks'),
    doctorBreakdown: buildBreakdown(ratings, DOCTOR_RATING_CATEGORIES, 'doctorTicks'),
  };
}

export function groupRatingsByClinic(
  ratings: ClinicDoctorRating[]
): Record<string, { count: number; clinicAvg: number; doctorAvg: number; overallAvg: number }> {
  const buckets: Record<string, ClinicDoctorRating[]> = {};
  for (const r of ratings) {
    if (!r.clinicId) continue;
    (buckets[r.clinicId] ||= []).push(r);
  }
  const out: Record<
    string,
    { count: number; clinicAvg: number; doctorAvg: number; overallAvg: number }
  > = {};
  for (const [clinicId, list] of Object.entries(buckets)) {
    const s = summarizeRatings(list);
    out[clinicId] = {
      count: s.count,
      clinicAvg: s.clinicAvg,
      doctorAvg: s.doctorAvg,
      overallAvg: s.overallAvg,
    };
  }
  return out;
}

export function groupRatingsByDoctor(
  ratings: ClinicDoctorRating[],
  clinicId: string
): Record<string, { count: number; doctorAvg: number }> {
  const buckets: Record<string, ClinicDoctorRating[]> = {};
  for (const r of ratings) {
    if (r.clinicId !== clinicId) continue;
    const key = (r.doctorId || 'primary').trim() || 'primary';
    (buckets[key] ||= []).push(r);
  }
  const out: Record<string, { count: number; doctorAvg: number }> = {};
  for (const [docId, list] of Object.entries(buckets)) {
    const doctorAvg =
      Math.round((list.reduce((acc, r) => acc + r.doctorScore, 0) / list.length) * 10) / 10;
    out[docId] = { count: list.length, doctorAvg };
  }
  return out;
}
