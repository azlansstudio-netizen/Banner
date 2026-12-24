import React from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

interface PrivacyPolicyViewProps {
  onBack: () => void;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({ onBack }) => {
  return (
    <article className="mx-auto max-w-3xl rounded-xl border border-[#dbe6e6] bg-white p-5 dark:border-[#24393b] dark:bg-[#142224] sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-[#dbe6e6] pb-5 dark:border-[#24393b]">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e6f4f3] text-[#0f7b7b] dark:bg-[#173638] dark:text-[#5ccbc6]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#12292b] dark:text-[#e6f1f1]">
              Privacy Policy
            </h1>
            <p className="mt-0.5 text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              DVG Doctors Appointment · Effective December 23, 2026
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6e4e4] px-3.5 py-2 text-xs font-semibold text-[#395254] transition-colors hover:bg-[#eef5f5] dark:border-[#294043] dark:text-[#b6cbcd] dark:hover:bg-[#1c2e30]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to booking
        </button>
      </div>

      <div className="space-y-6 text-sm leading-relaxed text-[#395254] dark:text-[#b6cbcd]">
        <p>
          This Privacy Policy explains how <strong>DVG Doctors Appointment</strong> collects, uses,
          stores, and protects your information when you browse clinics or diagnostic labs, book
          OPD queue tokens, view live consultation updates, access reports, or renew partner
          subscriptions through our web app or installed app.
        </p>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            1. Information We Collect
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Account details:</strong> When you sign in with Google or mobile number, we
              receive your name, email address or registered mobile identifier, and unique account
              ID used to authenticate you securely and link your bookings.
            </li>
            <li>
              <strong>Patient, appointment &amp; lab details:</strong> Name, 10-digit mobile
              number, age, gender, visit reason, visit type (new or repeat/follow-up), previous
              visit date (if provided), chosen clinic or diagnostic lab, date, session, and queue
              token or test order details.
            </li>
            <li>
              <strong>Consultation &amp; diagnostic records:</strong> Vitals, diagnosis, prescribed
              medicines, treatment notes, lab test reports, advice, and follow-up dates recorded by
              authorized clinic or lab staff during your visit.
            </li>
            <li>
              <strong>Clinic, lab &amp; partner billing contact details:</strong> Clinic or lab
              name, phone number, partner email, doctor photos, and promotional banner images
              uploaded solely by the partner clinic/lab or app administrator, plus subscription plan
              renewal metadata.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            2. How We Use Your Information
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Assign numbered OPD queue tokens and display real-time turn alerts in My tokens.</li>
            <li>Show clinic and lab schedules, holiday closure notices, and repeat-token eligibility.</li>
            <li>Allow authorized clinic doctors, labs, and staff to manage daily queues, prescriptions, and reports.</li>
            <li>Process and verify clinic or diagnostic lab subscription renewals and maintain billing records.</li>
            <li>Keep your past bookings, treatment history, and lab reports accessible across your devices when signed in.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            3. Payments &amp; Direct UPI ID Payment Gateway
          </h2>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Patients (Direct Doctor UPI or Clinic Counter):</strong> When a doctor has
              configured a clinic UPI ID, patients may optionally pay consultation token fees
              directly to that doctor&apos;s UPI ID via QR code or{' '}
              <code className="font-mono text-xs">upi://pay</code> link, or choose to pay directly
              at the clinic or lab counter. If a paid patient cancels or does not consult the
              doctor, the clinic cashier verifies non-consultation and refunds the fee via the
              patient&apos;s optional Refund UPI ID or cash at the counter.
            </li>
            <li>
              <strong>Clinic &amp; Lab Subscriptions (Direct UPI ID Gateway):</strong>{' '}
              Subscription renewals for partner clinics and diagnostic labs use our integrated{' '}
              <strong>Direct UPI ID Payment Gateway</strong>. The app generates a standard NPCI UPI
              QR code and <code className="font-mono text-xs">upi://pay</code> payment link
              addressed directly to the App Administrator&apos;s configured UPI ID, prefilled with
              the selected subscription plan amount and transaction reference.
            </li>
            <li>
              <strong>No UPI PIN or Bank Credential Storage:</strong> You authorize payments
              exclusively inside your own UPI app (such as Google Pay, PhonePe, Paytm, or BHIM).
              DVG Doctors Appointment <strong>never</strong> requests, views, or stores UPI PINs,
              bank passwords, OTPs, or debit/credit card details. We store only the submitted UPI
              UTR / transaction reference ID, optional patient Refund UPI ID (for non-consultation
              refunds), target clinic or lab, plan dates, and INR amount for booking verification,
              refund audit, and billing records.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            4. Data Sharing &amp; Access Control
          </h2>
          <p>
            We do not sell, rent, or trade your personal or medical information. Subscription UPI
            QR and deep-link payments are processed directly between your chosen UPI app and the App
            Administrator&apos;s UPI handle without sharing clinical records with external payment
            aggregators. All other access is strictly restricted through Firebase Security Rules:
          </p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Only you can view your own token bookings, consultation records, and lab reports in My tokens / My reports.</li>
            <li>
              Only the authorized doctor, assigned clinic staff, or tied diagnostic lab can access
              your appointment, prescription, or test order details to provide care.
            </li>
            <li>
              Public clinic and lab directory information (clinic/lab name, doctor name, timings,
              fees, holiday dates, and non-personal slot counts) is visible so patients can book
              tokens.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            5. Storage, Security &amp; Local Data
          </h2>
          <p>
            Application data is stored and transmitted securely over HTTPS using{' '}
            <strong>Google Firebase Authentication</strong> and <strong>Cloud Firestore</strong>,
            and partner UPI subscription renewals activate immediately upon submitting a valid
            single-use UTR transaction reference while recording the UTR for billing audit. The app
            also uses browser local storage and service worker caching only for interface
            preferences (such as light/dark theme), dismissed turn alerts, and faster app loading.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            6. Your Choices &amp; Data Deletion
          </h2>
          <p>
            You may cancel any upcoming waiting token directly from <strong>My tokens</strong> and
            sign out at any time. To request correction or permanent deletion of your personal
            account data, bookings, or consultation records, please contact the clinic you visited
            or email the app administrator at{' '}
            <a
              href="mailto:azlansstudio@gmail.com"
              className="font-semibold text-[#0f7b7b] underline underline-offset-2 hover:text-[#0a5c5c] dark:text-[#5ccbc6]"
            >
              azlansstudio@gmail.com
            </a>
            .
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
            7. Children&apos;s Privacy &amp; Policy Updates
          </h2>
          <p>
            Appointments for minors should be booked and managed by a parent or legal guardian. We
            may update this Privacy Policy as features evolve; any changes will be posted on this
            page with an updated effective date.
          </p>
        </section>
      </div>
    </article>
  );
};
