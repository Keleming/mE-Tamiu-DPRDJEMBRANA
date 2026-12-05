import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  requiredRuleGate: RegExp;
  expectedResult: 'PERMISSION_DENIED';
}

const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Visit Create',
    operation: 'create',
    path: '/visits/visit-unauth',
    requiredRuleGate: /isVerifiedEmail\(\)/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Spoof as Bootstrapped Admin',
    operation: 'list',
    path: '/visits',
    requiredRuleGate: /request\.auth\.token\.email_verified\s*==\s*true/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-Owner authorUid Spoof on Visit Create',
    operation: 'create',
    path: '/visits/visit-spoof',
    requiredRuleGate: /incoming\(\)\.authorUid\s*==\s*request\.auth\.uid/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Self-Approval Status Bypass on Visit Create',
    operation: 'create',
    path: '/visits/visit-bypass',
    requiredRuleGate: /incoming\(\)\.status\s*==\s*'Menunggu Verifikasi'/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Ghost Field Injection',
    operation: 'create',
    path: '/visits/visit-ghost',
    requiredRuleGate: /data\.keys\(\)\.hasOnly\(/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-Guest PII Read/List Snooping',
    operation: 'list',
    path: '/visits',
    requiredRuleGate: /existing\(\)\.authorUid\s*==\s*request\.auth\.uid/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Self-Promotion to Admin or Staff',
    operation: 'create',
    path: '/admins/attacker-uid',
    requiredRuleGate: /match\s+\/admins\/\{uid\}[\s\S]*allow\s+create:\s*if\s+isAdmin\(\)/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Pemegang Akses Modifying PIN Config',
    operation: 'update',
    path: '/app_config/access_pins',
    requiredRuleGate: /match\s+\/app_config\/\{configId\}[\s\S]*allow\s+create:\s*if\s+isAdmin\(\)[\s\S]*allow\s+update:\s*if\s+isAdmin\(\)/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Pemegang Akses Overwriting driveArchive',
    operation: 'update',
    path: '/visits/visit-1',
    requiredRuleGate: /isStaff\(\)[\s\S]*affectedKeys\(\)\.hasOnly\(\[[\s\S]*'status'[\s\S]*\]\)/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Mutation from Selesai by Non-Admin',
    operation: 'update',
    path: '/visits/visit-1',
    requiredRuleGate: /existing\(\)\.status\s*!=\s*'Selesai'/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Path Variable & Attachment Size Poisoning',
    operation: 'create',
    path: '/visits/bad$id',
    requiredRuleGate: /dataUrl\.size\(\)\s*<=\s*500000[\s\S]*isValidId\(visitId\)/,
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Client-Forged Timestamp, Immutable Fields & Counter Decrement',
    operation: 'update',
    path: '/counters/visits_2026',
    requiredRuleGate: /incoming\(\)\.createdAt\s*==\s*request\.time[\s\S]*incoming\(\)\.count\s*==\s*existing\(\)\.count\s*\+\s*1/,
    expectedResult: 'PERMISSION_DENIED',
  },
];

test('firebase-blueprint.json covers every Firestore collection with valid schema', () => {
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf-8')) as {
    entities: Record<string, unknown>;
    firestore: Record<string, unknown>;
  };
  assert.ok(blueprint.entities.Visit);
  assert.ok(blueprint.entities.AdminUser);
  assert.ok(blueprint.entities.EmailRoleGrant);
  assert.ok(blueprint.entities.AccessPinConfig);
  assert.ok(blueprint.entities.VisitCounter);
  assert.ok(blueprint.firestore['/visits/{visitId}']);
  assert.ok(blueprint.firestore['/admins/{uid}']);
  assert.ok(blueprint.firestore['/admins_by_email/{emailId}']);
  assert.ok(blueprint.firestore['/staff_by_email/{emailId}']);
  assert.ok(blueprint.firestore['/app_config/{configId}']);
  assert.ok(blueprint.firestore['/counters/{counterId}']);
});

test('firestore.rules enforces default-deny catch-all and all 12 Dirty Dozen gates', () => {
  assert.ok(fs.existsSync(RULES_PATH), 'firestore.rules must exist');
  const rulesText = fs.readFileSync(RULES_PATH, 'utf-8');

  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;\s*\}/);

  for (const testCase of DIRTY_DOZEN_CASES) {
    assert.match(
      rulesText,
      testCase.requiredRuleGate,
      `Dirty Dozen #${testCase.id} (${testCase.name}) gate missing for ${testCase.operation} ${testCase.path}`
    );
  }
});
