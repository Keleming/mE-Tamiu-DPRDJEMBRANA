import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageDriveArchive,
  canManagePins,
  isValidAccessRole,
  validatePinFormat,
  validateSetupPins,
} from './authRules';

test('isValidAccessRole accepts only admin and pemegang_akses', () => {
  assert.equal(isValidAccessRole('admin'), true);
  assert.equal(isValidAccessRole('pemegang_akses'), true);
  assert.equal(isValidAccessRole('demo'), false);
  assert.equal(isValidAccessRole(''), false);
});

test('canManagePins allows only admin role', () => {
  assert.equal(canManagePins('admin'), true);
  assert.equal(canManagePins('pemegang_akses'), false);
});

test('canManageDriveArchive allows only admin role', () => {
  assert.equal(canManageDriveArchive('admin'), true);
  assert.equal(canManageDriveArchive('pemegang_akses'), false);
  assert.equal(canManageDriveArchive(null), false);
});

test('validatePinFormat enforces 4-32 chars and disallows spaces', () => {
  assert.equal(validatePinFormat('123').valid, false);
  assert.equal(validatePinFormat('12 34').valid, false);
  assert.equal(validatePinFormat('a'.repeat(33)).valid, false);
  assert.equal(validatePinFormat('4829').valid, true);
  assert.equal(validatePinFormat('Jembrana#24').valid, true);
});

test('validateSetupPins requires valid and distinct PINs for Admin and Pemegang Akses', () => {
  assert.equal(validateSetupPins('1234', '1234').valid, false);
  assert.equal(validateSetupPins('123', '5678').valid, false);
  assert.equal(validateSetupPins('1234', '567').valid, false);
  assert.equal(validateSetupPins('482910', '739104').valid, true);
});
