import React from 'react';
import { Building2, MessageSquare, Star, Stethoscope } from 'lucide-react';
import {
  CLINIC_RATING_CATEGORIES,
  ClinicDoctorRating,
  DOCTOR_RATING_CATEGORIES,
  RatingTickLevel,
} from '../../types';
import { CategoryBreakdown, summarizeRatings } from '../../lib/ratings';
import { fmtDate } from '../../lib/storage';

interface RatingsBreakdownProps {
  ratings: ClinicDoctorRating[];
  showDoctorColumn?: boolean;
  emptyMessage?: string;
}

const CategoryRow: React.FC<{ item: CategoryBreakdown }> = ({ item }) => {
  const goodPct = item.total > 0 ? Math.round((item.good / item.total) * 100) : 0;
  const okPct = item.total > 0 ? Math.round((item.ok / item.total) * 100) : 0;
  const poorPct = item.total > 0 ? Math.max(0, 100 - goodPct - okPct) : 0;

  return (
    <div className="space-y-1.5 rounded-xl border border-[#e3eeee] bg-[#f8fbfb] p-3 dark:border-[#213a3d] dark:bg-[#112325]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#12292b] dark:text-[#e6f1f1]">{item.label}</span>
        <span className="font-mono text-xs font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
          {item.total > 0 ? `${item.avg.toFixed(1)} / 5` : '—'}
        </span>
      </div>

      <div className="flex h-2 w-full overflow-hidden rounded-full bg-[#e3eded] dark:bg-[#1d3437]">
        {item.total > 0 && (
          <>
            {item.good > 0 && (
              <div
                className="h-full bg-[#1b8a4b] transition-all dark:bg-[#49c983]"
                style={{ width: `${goodPct}%` }}
              />
            )}
            {item.ok > 0 && (
              <div
                className="h-full bg-[#d48b1b] transition-all dark:bg-[#e8b051]"
                style={{ width: `${okPct}%` }}
              />
            )}
            {item.poor > 0 && (
              <div
                className="h-full bg-[#c0392b] transition-all dark:bg-[#e97367]"
                style={{ width: `${poorPct}%` }}
              />
            )}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium tabular-nums">
        <span className="text-[#16733f] dark:text-[#5fd694]">Good: {item.good}</span>
        <span className="text-[#9e650d] dark:text-[#f0c06c]">Average: {item.ok}</span>
        <span className="text-[#a83226] dark:text-[#f08b81]">Needs care: {item.poor}</span>
      </div>
    </div>
  );
};

function findTickLabel(
  kind: 'clinic' | 'doctor',
  key: string,
  level: RatingTickLevel
): string {
  const list = kind === 'clinic' ? CLINIC_RATING_CATEGORIES : DOCTOR_RATING_CATEGORIES;
  const cat = list.find((c) => c.key === key);
  const opt = cat?.options.find((o) => o.value === level);
  return opt ? opt.label : level;
}

function tickBadgeClass(level: RatingTickLevel): string {
  if (level === 'good') {
    return 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#153525] dark:text-[#5cd690]';
  }
  if (level === 'ok') {
    return 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]';
  }
  return 'bg-[#fdecea] text-[#a83226] dark:bg-[#3a1f1d] dark:text-[#f59a91]';
}

export const RatingsBreakdown: React.FC<RatingsBreakdownProps> = ({
  ratings,
  showDoctorColumn = true,
  emptyMessage = 'No patient ratings submitted yet. Ratings appear after completed visits.',
}) => {
  const summary = summarizeRatings(ratings);

  if (summary.count === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-[#c9dede] bg-[#f7fbfb] px-4 py-8 text-center text-sm text-[#566d6f] dark:border-[#254043] dark:bg-[#102022] dark:text-[#8ea8aa]">
        {emptyMessage}
      </div>
    );
  }

  const feedbackItems = ratings
    .filter((r) => Boolean(r.feedback && r.feedback.trim()))
    .sort((a, b) => b.created - a.created);

  return (
    <div className="space-y-5">
      {/* Summary Score Tiles */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-2xl border border-[#cde3e2] bg-gradient-to-br from-[#e7f7f6] to-[#f4fbfb] p-3 text-center dark:border-[#234547] dark:from-[#132f32] dark:to-[#102427]">
          <div className="inline-flex items-center gap-1 font-mono text-xl font-extrabold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6] sm:text-2xl">
            <Star className="h-4 w-4 fill-current sm:h-5 sm:w-5" />
            {summary.overallAvg.toFixed(1)}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-[#3f6265] dark:text-[#9cb9bc]">
            Overall ({summary.count})
          </div>
        </div>

        <div className="rounded-2xl border border-[#d6e5e5] bg-white p-3 text-center dark:border-[#213a3d] dark:bg-[#132527]">
          <div className="inline-flex items-center gap-1 font-mono text-xl font-extrabold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
            <Building2 className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
            {summary.clinicAvg.toFixed(1)}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
            Clinic score
          </div>
        </div>

        <div className="rounded-2xl border border-[#d6e5e5] bg-white p-3 text-center dark:border-[#213a3d] dark:bg-[#132527]">
          <div className="inline-flex items-center gap-1 font-mono text-xl font-extrabold text-[#12292b] tabular-nums dark:text-[#e6f1f1] sm:text-2xl">
            <Stethoscope className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
            {summary.doctorAvg.toFixed(1)}
          </div>
          <div className="mt-0.5 text-[11px] font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
            Doctor score
          </div>
        </div>
      </div>

      {/* Category Tick Breakdowns */}
      <div className={`grid gap-4 ${showDoctorColumn ? 'md:grid-cols-2' : ''}`}>
        <div className="space-y-2.5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
            <Building2 className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
            Clinic feedback ticks
          </h3>
          {summary.clinicBreakdown.map((item) => (
            <CategoryRow key={item.key} item={item} />
          ))}
        </div>

        {showDoctorColumn && (
          <div className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
              <Stethoscope className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
              Doctor feedback ticks
            </h3>
            {summary.doctorBreakdown.map((item) => (
              <CategoryRow key={item.key} item={item} />
            ))}
          </div>
        )}
      </div>

      {/* Recent Anonymous Written Feedback */}
      <div className="space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#12292b] dark:text-[#e6f1f1]">
          <MessageSquare className="h-4 w-4 text-[#0f7b7b] dark:text-[#5ccbc6]" />
          Patient feedback ({feedbackItems.length})
        </h3>
        {feedbackItems.length === 0 ? (
          <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
            No written comments yet — patients submitted tick ratings above.
          </p>
        ) : (
          <div className="space-y-2.5">
            {feedbackItems.slice(0, 20).map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[#dbe7e7] bg-white p-3.5 dark:border-[#213a3d] dark:bg-[#132527]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 font-semibold text-[#12292b] dark:text-[#e6f1f1]">
                    <span>Verified visit</span>
                    {item.doctorName && (
                      <span className="text-[#566d6f] dark:text-[#8ea8aa]">
                        · {item.doctorName}
                      </span>
                    )}
                    {item.visitDate && (
                      <span className="font-normal text-[#566d6f] tabular-nums dark:text-[#8ea8aa]">
                        · {fmtDate(item.visitDate)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px] font-bold tabular-nums">
                    <span className="text-[#0a5c5c] dark:text-[#5ccbc6]">
                      Clinic {item.clinicScore.toFixed(1)}
                    </span>
                    <span className="text-[#0a5c5c] dark:text-[#5ccbc6]">
                      Dr {item.doctorScore.toFixed(1)}
                    </span>
                  </div>
                </div>

                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#2d4a4d] dark:text-[#cce0e2]">
                  {item.feedback}
                </p>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {CLINIC_RATING_CATEGORIES.map((cat) => {
                    const lv = item.clinicTicks[cat.key];
                    if (!lv) return null;
                    return (
                      <span
                        key={`c-${cat.key}`}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${tickBadgeClass(lv)}`}
                      >
                        {cat.label.split(' ')[0]}: {findTickLabel('clinic', cat.key, lv)}
                      </span>
                    );
                  })}
                  {DOCTOR_RATING_CATEGORIES.map((cat) => {
                    const lv = item.doctorTicks[cat.key];
                    if (!lv) return null;
                    return (
                      <span
                        key={`d-${cat.key}`}
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${tickBadgeClass(lv)}`}
                      >
                        {cat.label.split(' ')[0]}: {findTickLabel('doctor', cat.key, lv)}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
