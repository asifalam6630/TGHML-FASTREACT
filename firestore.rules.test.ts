/**
 * Firestore Security Rules Verification Specification ("Dirty Dozen" Payloads)
 * Designed for execution against the Firebase Rules Unit Testing Emulator.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  actor: { uid: string; email: string; email_verified: boolean; isAdmin?: boolean };
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Self-Admin Escalation on User Create',
    actor: { uid: 'user_mgmt_1', email: 'manager@turag.com', email_verified: true },
    operation: 'create',
    path: '/users/user_mgmt_1',
    payload: {
      uid: 'user_mgmt_1',
      displayName: 'Manager One',
      email: 'manager@turag.com',
      category: 'Admin',
      department: 'Management'
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-02',
    name: 'Self-Admin Escalation on User Update',
    actor: { uid: 'user_mgmt_1', email: 'manager@turag.com', email_verified: true },
    operation: 'update',
    path: '/users/user_mgmt_1',
    payload: { category: 'Admin' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-03',
    name: 'Shadow Field Injection on User Create',
    actor: { uid: 'user_mgmt_1', email: 'manager@turag.com', email_verified: true },
    operation: 'create',
    path: '/users/user_mgmt_1',
    payload: {
      uid: 'user_mgmt_1',
      displayName: 'Manager One',
      email: 'manager@turag.com',
      category: 'Management',
      department: 'Management',
      isSuperAdmin: true
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-04',
    name: 'Direct Admin Registry Spoofing',
    actor: { uid: 'user_mgmt_1', email: 'manager@turag.com', email_verified: true },
    operation: 'create',
    path: '/admins/user_mgmt_1',
    payload: { uid: 'user_mgmt_1', email: 'manager@turag.com', grantedBy: 'user_mgmt_1' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-05',
    name: 'Unverified Admin Email Spoofing',
    actor: { uid: 'attacker_uid', email: 'asifalamipe@gmail.com', email_verified: false },
    operation: 'get',
    path: '/users/user_mgmt_1',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-06',
    name: 'Cross-User PII Read',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'get',
    path: '/users/user_mgmt_2',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-07',
    name: 'Non-Admin User Directory List Scraping',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'list',
    path: '/users',
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-08',
    name: 'Session Identity Spoofing',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'create',
    path: '/loginSessions/sess_spoof_1',
    payload: {
      sessionId: 'sess_spoof_1',
      userId: 'user_mgmt_2',
      userName: 'Other User',
      email: 'manager2@turag.com',
      category: 'Management',
      department: 'Management',
      status: 'online',
      device: 'Chrome',
      durationSec: 0
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-09',
    name: 'Session Admin Category Spoofing by Management User',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'create',
    path: '/loginSessions/sess_fake_admin',
    payload: {
      sessionId: 'sess_fake_admin',
      userId: 'user_mgmt_1',
      userName: 'Manager One',
      email: 'manager1@turag.com',
      category: 'Admin',
      department: 'Management',
      status: 'online',
      device: 'Chrome',
      durationSec: 0
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-10',
    name: 'Terminal Session Re-Opening After Logout',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'update',
    path: '/loginSessions/sess_closed_1',
    payload: { status: 'online' },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-11',
    name: 'Client-Backdated Timestamp Forgery',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'create',
    path: '/loginSessions/sess_backdated',
    payload: {
      sessionId: 'sess_backdated',
      userId: 'user_mgmt_1',
      userName: 'Manager One',
      email: 'manager1@turag.com',
      category: 'Management',
      department: 'Management',
      status: 'online',
      device: 'Chrome',
      loginAt: '2020-01-01T00:00:00Z',
      durationSec: 0
    },
    expected: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-12',
    name: 'Oversized Invalid Document ID & Value Poisoning',
    actor: { uid: 'user_mgmt_1', email: 'manager1@turag.com', email_verified: true },
    operation: 'create',
    path: `/loginSessions/${'x'.repeat(200)}`,
    payload: {
      sessionId: 'x'.repeat(200),
      userId: 'user_mgmt_1',
      userName: 'A'.repeat(300),
      email: 'manager1@turag.com',
      category: 'Management',
      department: 'Management',
      status: 'online',
      device: 'Chrome',
      durationSec: -5
    },
    expected: 'PERMISSION_DENIED'
  }
];
