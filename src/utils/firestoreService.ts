import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { DPRD_JEMBRANA_MEMBERS } from '../data/dprdJembrana';
import type { AccessRole } from './authRules';
import { prepareAttachmentForFirestore } from './attachmentHelper';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebaseClient';
import {
  canTransitionStatus,
  generateRegistrationNumber,
  normalizePhone,
  type VisitDriveArchive,
  type VisitRecord,
  type VisitStatus,
  type VisitSubmissionInput,
} from './visitRules';

export interface EmailRoleGrantRecord {
  email: string;
  role: AccessRole;
  label: string;
  createdAtIso?: string;
}

export interface AccessPinConfigRecord {
  adminPinHash?: string;
  accessHolderPinHash?: string;
  pinLockEnabled: boolean;
  updatedAt?: unknown;
}

function clampText(value: string | undefined, maxLen: number): string {
  return (value || '').trim().slice(0, maxLen);
}

function docToVisitRecord(data: DocumentData): VisitRecord {
  const createdAtIso =
    typeof data.createdAtIso === 'string' && data.createdAtIso
      ? data.createdAtIso
      : new Date().toISOString();

  return {
    id: String(data.id || ''),
    registrationNumber: String(data.registrationNumber || ''),
    jenisKunjungan: data.jenisKunjungan,
    tanggalKunjungan: String(data.tanggalKunjungan || ''),
    jamKunjungan: String(data.jamKunjungan || ''),
    unitTujuan: String(data.unitTujuan || ''),
    anggotaDitujuId:
      typeof data.anggotaDitujuId === 'string' && data.anggotaDitujuId
        ? data.anggotaDitujuId
        : undefined,
    anggotaDitujuNama:
      typeof data.anggotaDitujuNama === 'string' && data.anggotaDitujuNama
        ? data.anggotaDitujuNama
        : undefined,
    instansi: String(data.instansi || ''),
    alamatInstansi: String(data.alamatInstansi || ''),
    penanggungJawab: String(data.penanggungJawab || ''),
    jabatanPenanggungJawab: String(data.jabatanPenanggungJawab || ''),
    noHp: String(data.noHp || ''),
    email: String(data.email || ''),
    jumlahPeserta: Number(data.jumlahPeserta || 1),
    daftarPeserta: String(data.daftarPeserta || ''),
    perihal: String(data.perihal || ''),
    lampiran: data.lampiran
      ? {
          fileName: String(data.lampiran.fileName || ''),
          fileSize: Number(data.lampiran.fileSize || 0),
          mimeType: String(data.lampiran.mimeType || 'application/octet-stream'),
          dataUrl:
            typeof data.lampiran.dataUrl === 'string' ? data.lampiran.dataUrl : undefined,
        }
      : undefined,
    driveArchive: data.driveArchive
      ? {
          folderId: String(data.driveArchive.folderId || ''),
          folderName: String(data.driveArchive.folderName || ''),
          folderPath: String(data.driveArchive.folderPath || ''),
          folderUrl: String(data.driveArchive.folderUrl || ''),
          summaryFileId: data.driveArchive.summaryFileId || undefined,
          summaryFileUrl: data.driveArchive.summaryFileUrl || undefined,
          attachmentFileId: data.driveArchive.attachmentFileId || undefined,
          attachmentFileName: data.driveArchive.attachmentFileName || undefined,
          attachmentFileUrl: data.driveArchive.attachmentFileUrl || undefined,
          archivedAt: String(data.driveArchive.archivedAt || ''),
          archivedByEmail: data.driveArchive.archivedByEmail || undefined,
        }
      : undefined,
    pendingDriveSync: Boolean(data.pendingDriveSync),
    status: data.status as VisitStatus,
    ruangan: typeof data.ruangan === 'string' && data.ruangan ? data.ruangan : undefined,
    catatanSekretariat:
      typeof data.catatanSekretariat === 'string' && data.catatanSekretariat
        ? data.catatanSekretariat
        : undefined,
    petugasVerifikasi:
      typeof data.petugasVerifikasi === 'string' && data.petugasVerifikasi
        ? data.petugasVerifikasi
        : undefined,
    createdAt: createdAtIso,
    verifiedAt:
      typeof data.verifiedAtIso === 'string' && data.verifiedAtIso
        ? data.verifiedAtIso
        : undefined,
    checkInAt:
      typeof data.checkInAtIso === 'string' && data.checkInAtIso
        ? data.checkInAtIso
        : undefined,
    checkOutAt:
      typeof data.checkOutAtIso === 'string' && data.checkOutAtIso
        ? data.checkOutAtIso
        : undefined,
  };
}

export async function resolveStaffAccess(user: User | null): Promise<AccessRole | null> {
  if (!user || !user.emailVerified || !user.email) {
    return null;
  }

  const emailLower = user.email.trim().toLowerCase();
  if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
    return 'admin';
  }

  try {
    const adminUidSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminUidSnap.exists()) {
      return 'admin';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins/${user.uid}`);
  }

  try {
    const adminEmailSnap = await getDoc(doc(db, 'admins_by_email', emailLower));
    if (adminEmailSnap.exists()) {
      return 'admin';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `admins_by_email/${emailLower}`);
  }

  try {
    const staffEmailSnap = await getDoc(doc(db, 'staff_by_email', emailLower));
    if (staffEmailSnap.exists()) {
      return 'pemegang_akses';
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `staff_by_email/${emailLower}`);
  }

  return null;
}

export async function createVisitInFirestore(
  input: VisitSubmissionInput,
  user: User
): Promise<VisitRecord> {
  if (!user.emailVerified || !user.email) {
    throw new Error('Akun Google harus terverifikasi sebelum mengirim permohonan.');
  }

  const now = new Date();
  const year = now.getFullYear();
  const counterId = `visits_${year}`;
  const visitId = `visit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const createdAtIso = now.toISOString();
  const safeLampiran = await prepareAttachmentForFirestore(input.lampiran);

  let resolvedMemberName = input.anggotaDitujuNama
    ? clampText(input.anggotaDitujuNama, 200)
    : undefined;
  if (input.anggotaDitujuId) {
    const matched = DPRD_JEMBRANA_MEMBERS.find((m) => m.id === input.anggotaDitujuId);
    if (matched) {
      resolvedMemberName = clampText(matched.nama, 200);
    }
  }

  const counterRef = doc(db, 'counters', counterId);
  const visitRef = doc(db, 'visits', visitId);

  try {
    const createdRecord = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextSequence = counterSnap.exists()
        ? Number(counterSnap.data()?.count || 0) + 1
        : 1;
      const registrationNumber = generateRegistrationNumber(nextSequence, now);

      const firestorePayload: Record<string, unknown> = {
        id: visitId,
        registrationNumber,
        authorUid: user.uid,
        authorEmail: clampText(user.email!.toLowerCase(), 160),
        jenisKunjungan: input.jenisKunjungan,
        tanggalKunjungan: clampText(input.tanggalKunjungan, 10),
        jamKunjungan: clampText(input.jamKunjungan, 5),
        unitTujuan: clampText(input.unitTujuan, 120),
        instansi: clampText(input.instansi, 200),
        alamatInstansi: clampText(input.alamatInstansi, 300),
        penanggungJawab: clampText(input.penanggungJawab, 150),
        jabatanPenanggungJawab: clampText(input.jabatanPenanggungJawab, 150),
        noHp: normalizePhone(input.noHp).slice(0, 20),
        email: clampText(input.email, 160),
        jumlahPeserta: Math.min(250, Math.max(1, Math.round(Number(input.jumlahPeserta)))),
        daftarPeserta: clampText(input.daftarPeserta, 1000),
        perihal: clampText(input.perihal, 2000),
        status: 'Menunggu Verifikasi' as VisitStatus,
        createdAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (input.anggotaDitujuId && input.anggotaDitujuId.trim()) {
        firestorePayload.anggotaDitujuId = clampText(input.anggotaDitujuId, 128);
      }
      if (resolvedMemberName) {
        firestorePayload.anggotaDitujuNama = resolvedMemberName;
      }
      if (safeLampiran) {
        const attPayload: Record<string, unknown> = {
          fileName: safeLampiran.fileName,
          fileSize: safeLampiran.fileSize,
          mimeType: safeLampiran.mimeType,
        };
        if (safeLampiran.dataUrl) {
          attPayload.dataUrl = safeLampiran.dataUrl;
        }
        if (safeLampiran.omittedReason) {
          attPayload.omittedReason = safeLampiran.omittedReason;
        }
        firestorePayload.lampiran = attPayload;
      }

      if (counterSnap.exists()) {
        tx.update(counterRef, {
          count: nextSequence,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(counterRef, {
          count: 1,
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(visitRef, firestorePayload);

      return docToVisitRecord({
        ...firestorePayload,
        createdAtIso,
      });
    });

    return createdRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `visits/${visitId}`);
  }
}

export function subscribeGuestVisits(
  uid: string,
  onData: (visits: VisitRecord[]) => void,
  onError?: (error: Error) => void
): () => void {
  const path = 'visits';
  const q = query(
    collection(db, path),
    where('authorUid', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => docToVisitRecord(d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped as Error);
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export function subscribeStaffVisits(
  onData: (visits: VisitRecord[]) => void,
  onError?: (error: Error) => void
): () => void {
  const path = 'visits';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => docToVisitRecord(d.data()));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped as Error);
        } else {
          throw wrapped;
        }
      }
    }
  );
}

export async function updateVisitStatusInFirestore(
  visit: VisitRecord,
  params: {
    status: VisitStatus;
    ruangan?: string;
    catatanSekretariat?: string;
    petugasVerifikasi?: string;
    isAdminOverride?: boolean;
  }
): Promise<VisitRecord> {
  if (!params.isAdminOverride) {
    const check = canTransitionStatus(visit.status, params.status);
    if (!check.allowed) {
      throw new Error(check.reason || 'Perubahan status tidak diizinkan.');
    }
  }

  const trimmedNotes = clampText(params.catatanSekretariat, 1000);
  if (params.status === 'Ditolak' && trimmedNotes.length < 5) {
    throw new Error('Alasan penolakan wajib diisi minimal 5 karakter.');
  }

  const nowIso = new Date().toISOString();
  const officer = clampText(
    params.petugasVerifikasi || visit.petugasVerifikasi || 'Sekretariat DPRD Kab. Jembrana',
    150
  );

  const updates: Record<string, unknown> = {
    status: params.status,
    petugasVerifikasi: officer,
    updatedAt: serverTimestamp(),
  };

  if (params.ruangan !== undefined) {
    updates.ruangan = clampText(params.ruangan, 120);
  }
  if (params.catatanSekretariat !== undefined) {
    updates.catatanSekretariat = trimmedNotes;
  }
  if (params.status === 'Disetujui' || params.status === 'Ditolak') {
    updates.verifiedAtIso = nowIso;
  }
  if (params.status === 'Sedang Berkunjung') {
    updates.checkInAtIso = nowIso;
  }
  if (params.status === 'Selesai') {
    updates.checkOutAtIso = nowIso;
  }
  if (params.status === 'Disetujui') {
    updates.pendingDriveSync = true;
  }

  const path = `visits/${visit.id}`;
  try {
    await updateDoc(doc(db, 'visits', visit.id), updates);
    return {
      ...visit,
      status: params.status,
      ruangan:
        params.ruangan !== undefined ? clampText(params.ruangan, 120) : visit.ruangan,
      catatanSekretariat:
        params.catatanSekretariat !== undefined ? trimmedNotes : visit.catatanSekretariat,
      petugasVerifikasi: officer,
      verifiedAt:
        params.status === 'Disetujui' || params.status === 'Ditolak'
          ? nowIso
          : visit.verifiedAt,
      checkInAt: params.status === 'Sedang Berkunjung' ? nowIso : visit.checkInAt,
      checkOutAt: params.status === 'Selesai' ? nowIso : visit.checkOutAt,
      pendingDriveSync: params.status === 'Disetujui' ? true : visit.pendingDriveSync,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveVisitDriveArchiveInFirestore(
  visit: VisitRecord,
  archive: VisitDriveArchive
): Promise<VisitRecord> {
  if (!archive.folderUrl.startsWith('https://drive.google.com/')) {
    throw new Error('Tautan folder Google Drive tidak valid.');
  }

  const cleanArchive: Record<string, unknown> = {
    folderId: clampText(archive.folderId, 200),
    folderName: clampText(archive.folderName, 255),
    folderPath: clampText(archive.folderPath, 500),
    folderUrl: clampText(archive.folderUrl, 500),
    archivedAt: clampText(archive.archivedAt || new Date().toISOString(), 40),
  };

  if (archive.summaryFileId) {
    cleanArchive.summaryFileId = clampText(archive.summaryFileId, 200);
  }
  if (archive.summaryFileUrl && archive.summaryFileUrl.startsWith('https://')) {
    cleanArchive.summaryFileUrl = clampText(archive.summaryFileUrl, 500);
  }
  if (archive.attachmentFileId) {
    cleanArchive.attachmentFileId = clampText(archive.attachmentFileId, 200);
  }
  if (archive.attachmentFileName) {
    cleanArchive.attachmentFileName = clampText(archive.attachmentFileName, 255);
  }
  if (archive.attachmentFileUrl && archive.attachmentFileUrl.startsWith('https://')) {
    cleanArchive.attachmentFileUrl = clampText(archive.attachmentFileUrl, 500);
  }
  if (archive.archivedByEmail) {
    cleanArchive.archivedByEmail = clampText(archive.archivedByEmail, 160);
  }

  const path = `visits/${visit.id}`;
  try {
    await updateDoc(doc(db, 'visits', visit.id), {
      driveArchive: cleanArchive,
      pendingDriveSync: false,
      updatedAt: serverTimestamp(),
    });
    return {
      ...visit,
      driveArchive: cleanArchive as unknown as VisitDriveArchive,
      pendingDriveSync: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getAccessPinConfig(): Promise<AccessPinConfigRecord | null> {
  const path = 'app_config/access_pins';
  try {
    const snap = await getDoc(doc(db, 'app_config', 'access_pins'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      adminPinHash:
        typeof data.adminPinHash === 'string' && data.adminPinHash
          ? data.adminPinHash
          : undefined,
      accessHolderPinHash:
        typeof data.accessHolderPinHash === 'string' && data.accessHolderPinHash
          ? data.accessHolderPinHash
          : undefined,
      pinLockEnabled: Boolean(data.pinLockEnabled),
      updatedAt: data.updatedAt,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAccessPinConfig(
  user: User,
  config: {
    adminPinHash?: string;
    accessHolderPinHash?: string;
    pinLockEnabled: boolean;
  }
): Promise<void> {
  const path = 'app_config/access_pins';
  const payload: Record<string, unknown> = {
    pinLockEnabled: Boolean(config.pinLockEnabled),
    updatedAt: serverTimestamp(),
    updatedBy: clampText(user.uid, 128),
  };
  if (config.adminPinHash) {
    payload.adminPinHash = clampText(config.adminPinHash, 200);
  }
  if (config.accessHolderPinHash) {
    payload.accessHolderPinHash = clampText(config.accessHolderPinHash, 200);
  }

  try {
    await setDoc(doc(db, 'app_config', 'access_pins'), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listEmailRoleGrants(): Promise<EmailRoleGrantRecord[]> {
  const results: EmailRoleGrantRecord[] = [];
  try {
    const adminsSnap = await getDocs(query(collection(db, 'admins_by_email'), limit(50)));
    for (const docSnap of adminsSnap.docs) {
      const data = docSnap.data();
      results.push({
        email: String(data.email || docSnap.id),
        role: 'admin',
        label: String(data.label || 'Admin'),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'admins_by_email');
  }

  try {
    const staffSnap = await getDocs(query(collection(db, 'staff_by_email'), limit(50)));
    for (const docSnap of staffSnap.docs) {
      const data = docSnap.data();
      results.push({
        email: String(data.email || docSnap.id),
        role: 'pemegang_akses',
        label: String(data.label || 'Pemegang Akses'),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staff_by_email');
  }

  return results.sort((a, b) => a.email.localeCompare(b.email));
}

export async function grantEmailRole(
  adminUser: User,
  emailInput: string,
  role: AccessRole,
  labelInput: string
): Promise<void> {
  const emailLower = clampText(emailInput.toLowerCase(), 160);
  const emailPattern = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
  if (!emailPattern.test(emailLower)) {
    throw new Error('Format alamat email Google tidak valid.');
  }
  if (emailLower === BOOTSTRAPPED_ADMIN_EMAIL) {
    throw new Error('Email Admin utama sudah terdaftar secara permanen di sistem.');
  }

  const targetCol = role === 'admin' ? 'admins_by_email' : 'staff_by_email';
  const otherCol = role === 'admin' ? 'staff_by_email' : 'admins_by_email';
  const label = clampText(labelInput || (role === 'admin' ? 'Admin Sekretariat' : 'Petugas Pos Jaga'), 150);

  try {
    await deleteDoc(doc(db, otherCol, emailLower));
    const targetRef = doc(db, targetCol, emailLower);
    const existingSnap = await getDoc(targetRef);
    if (existingSnap.exists()) {
      await updateDoc(targetRef, {
        label,
        updatedAt: serverTimestamp(),
        updatedBy: clampText(adminUser.uid, 128),
      });
    } else {
      await setDoc(targetRef, {
        email: emailLower,
        role,
        label,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: clampText(adminUser.uid, 128),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${targetCol}/${emailLower}`);
  }
}

export async function revokeEmailRole(emailInput: string, role: AccessRole): Promise<void> {
  const emailLower = clampText(emailInput.toLowerCase(), 160);
  const col = role === 'admin' ? 'admins_by_email' : 'staff_by_email';
  try {
    await deleteDoc(doc(db, col, emailLower));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${col}/${emailLower}`);
  }
}
