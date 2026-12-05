export type AccessRole = 'admin' | 'pemegang_akses';

export const ACCESS_ROLE_LABELS: Record<AccessRole, string> = {
  admin: 'Admin',
  pemegang_akses: 'Pemegang Akses',
};

export function isValidAccessRole(role: unknown): role is AccessRole {
  return role === 'admin' || role === 'pemegang_akses';
}

export function canManagePins(role: AccessRole): boolean {
  return role === 'admin';
}

export function canManageDriveArchive(role: AccessRole | null): boolean {
  return role === 'admin';
}

export function validatePinFormat(
  pin: string,
  fieldLabel = 'PIN'
): { valid: boolean; error?: string } {
  const trimmed = (pin || '').trim();
  if (trimmed.length < 4) {
    return {
      valid: false,
      error: `${fieldLabel} minimal 4 karakter.`,
    };
  }
  if (trimmed.length > 32) {
    return {
      valid: false,
      error: `${fieldLabel} maksimal 32 karakter.`,
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      error: `${fieldLabel} tidak boleh mengandung spasi.`,
    };
  }
  return { valid: true };
}

export function validateSetupPins(
  adminPin: string,
  accessHolderPin: string
): { valid: boolean; error?: string } {
  const adminCheck = validatePinFormat(adminPin, 'PIN Admin');
  if (!adminCheck.valid) return adminCheck;

  const holderCheck = validatePinFormat(accessHolderPin, 'PIN Pemegang Akses');
  if (!holderCheck.valid) return holderCheck;

  if (adminPin.trim() === accessHolderPin.trim()) {
    return {
      valid: false,
      error: 'PIN Admin dan PIN Pemegang Akses harus berbeda agar hak akses terpisah.',
    };
  }

  return { valid: true };
}
