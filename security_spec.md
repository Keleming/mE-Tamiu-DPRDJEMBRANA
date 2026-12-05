# Security Specification & Payload-First TDD (`mE-Tamiu ke DPRD Kabupaten Jembrana`)

## 1. Data Invariants
1. **Identity Integrity (`authorUid` / `authorEmail`)**: Every newly created `/visits/{visitId}` MUST be authenticated with a verified Google email (`request.auth.token.email_verified == true`), MUST set `authorUid == request.auth.uid`, and MUST start with `status == 'Menunggu Verifikasi'`.
2. **PII Isolation**: Guest records in `/visits/{visitId}` contain PII (`noHp`, `email`, `penanggungJawab`, `alamatInstansi`). Only the submitting guest (`existing().authorUid == request.auth.uid`) or authorized Secretariat staff (`isStaff()`) may `get` or `list` them. Non-staff queries MUST be constrained by `authorUid == request.auth.uid`.
3. **RBAC Anti-Escalation**:
   - Bootstrapped Admin email: `ajuliawan6@gmail.com` (verified email required).
   - No user may self-register into `/admins/{uid}`, `/admins_by_email/{emailId}`, or `/staff_by_email/{emailId}`. Only existing `isAdmin()` accounts may grant or revoke roles.
   - `pemegang_akses` (Staff) can update ONLY visit verification/check-in fields (`status`, `ruangan`, `catatanSekretariat`, `petugasVerifikasi`, `verifiedAtIso`, `checkInAtIso`, `checkOutAtIso`, `pendingDriveSync`, `updatedAt`) and CANNOT modify `driveArchive`, PIN hashes (`/app_config/{configId}`), or admin/staff role lists.
4. **Terminal State Locking**: Once a visit reaches `'Selesai'`, non-admin staff (`pemegang_akses`) CANNOT transition or mutate it further (`isAdmin()` override allowed for corrections).
5. **Drive Archive Restriction**: Only `isAdmin()` may modify `driveArchive` or clear `pendingDriveSync` during archival.
6. **Temporal Integrity & Immutability**: `createdAt` MUST equal `request.time` on create and remain immutable on update. `updatedAt` MUST equal `request.time` on every create and update. `id`, `registrationNumber`, `authorUid`, and `authorEmail` are immutable after creation.
7. **Strict Document Bounds (1 MB Firestore Limit)**: Every string field has strict `.size()` bounds; `lampiran.dataUrl` is capped at `500000` chars (~375 KB) so no document can approach Firestore's 1 MiB limit.
8. **Atomic Sequence Counter**: `/counters/{counterId}` only allows verified users to initialize `count == 1` or increment monotonically by `+1` (`incoming().count == existing().count + 1`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Unauthenticated Visit Create**: `auth: null` -> `create /visits/visit-unauth` -> DENIED.
2. **Unverified Email Spoof as Admin**: `auth: { uid: 'attacker', token: { email: 'ajuliawan6@gmail.com', email_verified: false } }` -> `list /visits` -> DENIED.
3. **Cross-Owner Author Spoof**: Authenticated guest A (`uid: 'guest-a'`) tries `create /visits/visit-spoof` with `authorUid: 'guest-b'` -> DENIED.
4. **Self-Approval Status Bypass on Create**: Authenticated guest creates `/visits/visit-bypass` with `status: 'Disetujui'` -> DENIED.
5. **Shadow / Ghost Field Injection**: Guest creates `/visits/visit-ghost` with extra field `isVerified: true` -> DENIED (`hasOnly` check fails).
6. **Cross-Guest PII Snooping (`get` & `list`)**: Authenticated guest B tries `get /visits/visit-of-a` or blanket `list /visits` without `authorUid == 'guest-b'` -> DENIED.
7. **Self-Promotion to Admin**: Guest tries `create /admins/guest-a` or `create /admins_by_email/guest@example.com` -> DENIED.
8. **Pemegang Akses Modifying PIN Config**: `pemegang_akses` tries `update /app_config/access_pins` to change `adminPinHash` -> DENIED.
9. **Pemegang Akses Overwriting `driveArchive`**: `pemegang_akses` tries `update /visits/visit-1` modifying `driveArchive` -> DENIED.
10. **Terminal State Mutation (`Selesai` -> `Disetujui`)**: `pemegang_akses` tries to revert a `'Selesai'` visit back to `'Disetujui'` -> DENIED.
11. **Path Variable / Resource Poisoning**: Guest tries `create /visits/bad$id..with!chars` or injects >500KB `lampiran.dataUrl` or >2000 char `perihal` -> DENIED.
12. **Client-Forged Timestamp / Immutable Field Mutation**: Guest or staff tries `create /visits/visit-time` with a backdated `createdAt`, or tries to mutate `registrationNumber` / `authorUid` on update, or tries to decrement `/counters/visits_2026` (`count: 0`) -> DENIED.
