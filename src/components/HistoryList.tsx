import React from 'react';
import { ClinicDatabase, ConsultationRecord, ROLE_NAME } from '../types';
import { fmtDate, getClinic } from '../lib/storage';

interface HistoryItemProps {
  record: ConsultationRecord;
  db: ClinicDatabase;
  showClinic?: boolean;
}

export const HistoryRecordCard: React.FC<HistoryItemProps> = ({ record, db, showClinic = false }) => {
  const clinic = getClinic(db, record.clinic);
  return (
    <div className="border-b border-[#dbe6e6] py-4 last:border-b-0 dark:border-[#24393b]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-semibold text-[#12292b] dark:text-[#e6f1f1]">
          <span className="tabular-nums">{fmtDate(record.date)}</span>
          <span className="mx-2 text-[#566d6f] dark:text-[#8ea8aa]">—</span>
          <span>{record.diagnosis || 'Consultation'}</span>
        </div>
        {showClinic && (
          <span className="text-xs font-medium text-[#0f7b7b] dark:text-[#5ccbc6]">
            {clinic.name}
          </span>
        )}
      </div>

      {record.vitals && (
        <p className="mt-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">Vitals: {record.vitals}</p>
      )}

      {record.meds && record.meds.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#dbe6e6] text-xs font-medium text-[#566d6f] dark:border-[#24393b] dark:text-[#8ea8aa]">
                <th className="py-1.5 pr-3 font-medium">Medicine</th>
                <th className="py-1.5 pr-3 font-medium">Dose / frequency</th>
                <th className="py-1.5 font-medium tabular-nums">Days</th>
              </tr>
            </thead>
            <tbody>
              {record.meds.map((m, idx) => (
                <tr
                  key={`${record.id}-med-${idx}`}
                  className="border-b border-[#edf3f3] last:border-b-0 dark:border-[#1e3133]"
                >
                  <td className="py-1.5 pr-3 font-medium text-[#12292b] dark:text-[#e6f1f1]">
                    {m.n}
                  </td>
                  <td className="py-1.5 pr-3 text-[#395254] dark:text-[#b6cbcd]">{m.d || '—'}</td>
                  <td className="py-1.5 font-mono text-xs text-[#395254] tabular-nums dark:text-[#b6cbcd]">
                    {m.days || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {record.treatment && (
        <p className="mt-2.5 text-sm text-[#12292b] dark:text-[#e6f1f1]">
          <span className="font-semibold">Treatment:</span> {record.treatment}
        </p>
      )}

      {record.advice && (
        <p className="mt-1 text-sm text-[#12292b] dark:text-[#e6f1f1]">
          <span className="font-semibold">Advice:</span> {record.advice}
        </p>
      )}

      {(record.follow || record.by) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
          {record.follow && <span className="tabular-nums">Follow-up: {fmtDate(record.follow)}</span>}
          {record.follow && record.by && <span aria-hidden="true">·</span>}
          {record.by && (
            <span>
              {record.role === 'clinic_admin'
                ? 'Entered at clinic'
                : record.role && record.role !== 'doctor'
                  ? `Entered by ${record.by} (${ROLE_NAME[record.role] || record.role})`
                  : `Seen by ${record.by}`}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

interface HistoryListProps {
  records: ConsultationRecord[];
  db: ClinicDatabase;
  showClinic?: boolean;
  emptyText?: string;
}

export const HistoryList: React.FC<HistoryListProps> = ({
  records,
  db,
  showClinic = false,
  emptyText = 'No consultation records yet.',
}) => {
  if (!records.length) {
    return <p className="py-4 text-sm text-[#566d6f] dark:text-[#8ea8aa]">{emptyText}</p>;
  }
  return (
    <div>
      {records.map((r) => (
        <HistoryRecordCard key={r.id} record={r} db={db} showClinic={showClinic} />
      ))}
    </div>
  );
};
