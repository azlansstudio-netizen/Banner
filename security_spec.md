# Security Specification — Clinic Token Booking

## 1. Data Invariants
1. A **Clinic** document can only be created or deleted by an authenticated App Admin (`azlansstudio@gmail.com` with `email_verified == true` or `/admins/{uid}`).
2. A **ClinicSlot** (`/clinics/{clinicId}/slots/{slotId}`) stores only non-PII queue counts (`bookedCount`, `nextNo`), never patient names or phones, and requires the parent clinic to exist.
3. A **StockItem** (`/clinics/{clinicId}/stock/{stockId}`) is readable only by authenticated staff of that clinic or an App Admin. Only doctors/admins may edit metadata or delete items; queue staff may add items or decrement `qty` during consultations.
4. A **StaffMember** (`/clinics/{clinicId}/staff/{staffId}`) can only be read by staff of that clinic or App Admin, and created/updated/deleted only by a doctor of that clinic or App Admin.
5. A **TokenBooking** (`/tokens/{tokenId}`) cannot exist without an existing parent clinic, must carry a valid `ownerUid` matching `request.auth.uid` (unless created as a walk-in by clinic staff), and cannot be read/listed by other patients. Terminal statuses (`cancelled`, `done`, `noshow`) lock non-admin updates (except refund settlement on cancelled paid tokens by cashier/doctor/admin).
6. A **ConsultationRecord** (`/records/{recordId}`) can only be created by clinic queue staff (`doctor`, `rec1`, `rec2`, `rec3`) or App Admin, never by patients or cashiers. Reads are restricted to the patient (`ownerUid == request.auth.uid`), clinic queue staff, or App Admin.
7. A **SubscriptionPayment** (`/subs/{subId}`) is readable and creatable exclusively by App Admin and immutable once written.
8. A **UserProfile** (`/users/{userId}`) is strictly private to `request.auth.uid == userId`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Clinic Creation**: Anonymous/unauthenticated POST to `/clinics/evil` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection (Ghost Field)**: Create `/tokens/t1` with extra `isVerified: true` or `adminOverride: true` -> `PERMISSION_DENIED`.
3. **Email Spoofing Admin**: Authenticate with `email: "azlansstudio@gmail.com"` and `email_verified: false` to `/subs` -> `PERMISSION_DENIED`.
4. **ID Poisoning**: Create `/clinics/../../bad!id` or 200-char ID -> `PERMISSION_DENIED`.
5. **Cross-Patient PII Read**: Patient A attempts `get` or `list` on Patient B's `/tokens/t2` or `/records/r2` -> `PERMISSION_DENIED`.
6. **Self-Assigned Clinic Role**: Patient attempts `update` on `/clinics/c1` to add their email to `staffRoles` -> `PERMISSION_DENIED`.
7. **Cashier Reading Medical History**: Staff with role `cashier` attempts `list` on `/records` -> `PERMISSION_DENIED`.
8. **Patient Creating Medical Record**: Patient attempts `create` on `/records/r1` -> `PERMISSION_DENIED`.
9. **Terminal State Resurrection**: Non-admin attempts to change a `done` or `cancelled` token back to `waiting` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Create `/tokens/t1` with hardcoded `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: Update `/tokens/t1` with `status: 12345` or 5000-char `reason` -> `PERMISSION_DENIED`.
12. **Unbounded Array Bomb**: Create `/records/r1` with `meds` array of 200 items -> `PERMISSION_DENIED`.

## 3. Red Team Audit Notes
- All `allow update` rules begin with the entity validation helper (`isValid[Entity](incoming())`) and enforce `affectedKeys().hasOnly(...)`.
- All `allow list` rules strictly evaluate `resource.data` (no blanket `isSignedIn()` lists on PII collections).
- All string checks enforce `.size()` bounds.
- All document IDs are validated with `isValidId()` on single-document operations (`get`, `create`, `update`, `delete`).
- Verified email is strictly enforced on all write operations and admin checks.
