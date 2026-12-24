import React from 'react';
import { CheckCircle2, Clock, FlaskConical, Printer, Stethoscope } from 'lucide-react';
import { Clinic, LabReport } from '../../types';
import { fmtDate } from '../../lib/storage';
import { useLanguage } from '../../lib/i18n';
import { Modal } from '../ui/Modal';

interface LabReportModalProps {
  report: LabReport | null;
  clinics: Clinic[];
  onClose: () => void;
}

export const LabReportModal: React.FC<LabReportModalProps> = ({
  report,
  clinics,
  onClose,
}) => {
  const { t } = useLanguage();

  const linkedClinic = report?.clinicId
    ? clinics.find((c) => c.id === report.clinicId) || null
    : null;

  const isSafeImageUrl = (src: string) =>
    /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp);base64,/i.test(src);

  return (
    <Modal
      open={Boolean(report)}
      onClose={onClose}
      title={report?.testType || ''}
      subtitle={report ? `${report.labName} · ${fmtDate(report.reportDate)}` : ''}
      maxWidthClass="max-w-2xl"
    >
      {report && (
        <div className="space-y-4">
          <div className="ticket-3d rounded-2xl p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0f7b7b] text-white shadow-sm dark:bg-[#2fa59f] dark:text-[#081213]">
                  <FlaskConical className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
                    {report.labName}
                  </div>
                  <div className="text-xs font-medium text-[#395254] dark:text-[#b6cbcd]">
                    {report.category} · {fmtDate(report.reportDate)}
                  </div>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  report.status === 'ready'
                    ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
                    : 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                }`}
              >
                {report.status === 'ready' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <Clock className="h-3.5 w-3.5" />
                )}
                {report.status === 'ready' ? t('statusReady') : t('statusPending')}
              </span>
            </div>

            <div className="mt-4 grid gap-2 border-t border-[#0f7b7b]/15 pt-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-[#566d6f] dark:text-[#8ea8aa]">{t('colPatient')}: </span>
                <strong className="text-[#12292b] dark:text-[#e6f1f1]">{report.patientName}</strong>
              </div>
              <div className="tabular-nums">
                <span className="text-[#566d6f] dark:text-[#8ea8aa]">{t('mobileNumber')}: </span>
                <strong className="font-mono text-[#12292b] dark:text-[#e6f1f1]">
                  {report.patientPhone}
                </strong>
              </div>
              {linkedClinic && (
                <div className="flex items-center gap-1.5 sm:col-span-2">
                  <Stethoscope className="h-3.5 w-3.5 shrink-0 text-[#0f7b7b] dark:text-[#5ccbc6]" />
                  <span className="text-[#566d6f] dark:text-[#8ea8aa]">{t('referredBy')}: </span>
                  <strong className="text-[#12292b] dark:text-[#e6f1f1]">
                    {linkedClinic.name} ({linkedClinic.doctor})
                  </strong>
                </div>
              )}
              {report.updatedBy && (
                <div className="sm:col-span-2">
                  <span className="text-[#566d6f] dark:text-[#8ea8aa]">{t('updatedByLabel')}: </span>
                  <strong className="text-[#395254] dark:text-[#b6cbcd]">{report.updatedBy}</strong>
                </div>
              )}
            </div>
          </div>

          {report.summary && (
            <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3.5 dark:border-[#24393b] dark:bg-[#0e1718]">
              <div className="text-xs font-bold text-[#0a5c5c] dark:text-[#5ccbc6]">
                {t('summaryLabel')}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#12292b] dark:text-[#e6f1f1]">
                {report.summary}
              </p>
            </div>
          )}

          {report.values.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#dbe6e6] dark:border-[#24393b]">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="bg-[#eff6f6] text-xs font-semibold text-[#566d6f] dark:bg-[#162628] dark:text-[#8ea8aa]">
                  <tr>
                    <th className="px-3 py-2">{t('paramName')}</th>
                    <th className="px-3 py-2">{t('paramValue')}</th>
                    <th className="px-3 py-2">{t('paramUnit')}</th>
                    <th className="px-3 py-2">{t('paramRange')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.values.map((row, idx) => (
                    <tr
                      key={idx}
                      className="border-t border-[#e5efef] dark:border-[#1e3133]"
                    >
                      <td className="px-3 py-2 font-medium text-[#12292b] dark:text-[#e6f1f1]">
                        {row.name}
                      </td>
                      <td className="px-3 py-2 font-mono font-bold text-[#0a5c5c] tabular-nums dark:text-[#5ccbc6]">
                        {row.value}
                      </td>
                      <td className="px-3 py-2 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
                        {row.unit || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs tabular-nums text-[#566d6f] dark:text-[#8ea8aa]">
                        {row.range || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {report.remarks && (
            <div className="rounded-xl border border-[#dbe6e6] bg-[#f7fbfb] p-3.5 dark:border-[#24393b] dark:bg-[#0e1718]">
              <div className="text-xs font-bold text-[#395254] dark:text-[#b6cbcd]">
                {t('remarksLabel')}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
                {report.remarks}
              </p>
            </div>
          )}

          {report.attachmentData && isSafeImageUrl(report.attachmentData) && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#395254] dark:text-[#b6cbcd]">
                {report.attachmentName || 'Report scan'}
              </div>
              <div className="overflow-hidden rounded-xl border border-[#dbe6e6] bg-white p-2 dark:border-[#24393b] dark:bg-[#0e1718]">
                <img
                  src={report.attachmentData}
                  alt={report.attachmentName || report.testType}
                  className="mx-auto max-h-[420px] w-auto rounded-lg object-contain"
                />
              </div>
            </div>
          )}

          <div className="no-print flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="btn-3d-surface inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-[#395254] dark:text-[#b6cbcd]"
            >
              <Printer className="h-3.5 w-3.5" />
              {t('printReport')}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-3d-teal rounded-xl px-5 py-2 text-sm font-semibold"
            >
              {t('closeBtn')}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};
