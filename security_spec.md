# Firestore Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants

1. **Identity Integrity**: A `UserProfile` at `/users/{userId}` MUST have `uid == userId` and (for self-registration) `uid == request.auth.uid`, with `request.auth.token.email_verified == true`.
2. **Zero Self-Escalation**: Non-admin users MUST NOT be able to create `/users/{uid}` with `category == 'Admin'`, update their own `category` to `'Admin'`, or write to `/admins/{uid}`. Only the bootstrapped admin (`asifalamipe@gmail.com` with `email_verified == true`) or an existing Admin listed in `/admins/{uid}` may grant or revoke Admin status.
3. **PII Isolation**: `/users/{userId}` and `/loginSessions/{sessionId}` contain email PII. `get` access is strictly limited to the document owner or an Admin. `list` queries on `/loginSessions` without Admin privileges MUST only match `resource.data.userId == request.auth.uid`.
4. **Temporal & Immutability Integrity**: `createdAt`, `loginAt`, `uid`, `email`, and `userId` are immutable after creation; `createdAt`, `updatedAt`, `loginAt`, and `logoutAt` MUST equal `request.time`.
5. **Terminal State Locking**: Once a `LoginSession` transitions from `status: 'online'` to `status: 'logged_out'`, a regular user cannot re-open or mutate it.
6. **Path & Size Hardening**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string field enforces explicit `.size()` boundaries.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Self-Admin Escalation on Create**: Management user creates `/users/uid_mgmt` with `{ category: "Admin" }` -> `PERMISSION_DENIED`.
2. **Self-Admin Escalation on Update**: Management user updates `/users/uid_mgmt` with `{ category: "Admin" }` -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on User Create**: User creates `/users/uid_mgmt` with extra field `isSuperAdmin: true` -> `PERMISSION_DENIED`.
4. **Direct Admin Registry Spoofing**: Management user writes `/admins/uid_mgmt` -> `PERMISSION_DENIED`.
5. **Email Spoofing Without Verification**: Unverified token (`email_verified: false`) with `email: "asifalamipe@gmail.com"` attempts to read `/users/other` or write `/admins/spoof` -> `PERMISSION_DENIED`.
6. **Cross-User PII Read**: Management user `uid_a` calls `get(/users/uid_b)` -> `PERMISSION_DENIED`.
7. **Unrestricted List Scraping**: Management user calls `list(/users)` -> `PERMISSION_DENIED`.
8. **Session Identity Spoofing**: User `uid_a` creates `/loginSessions/sess_1` with `userId: "uid_b"` -> `PERMISSION_DENIED`.
9. **Session Category Spoofing**: Management user creates `/loginSessions/sess_1` with `category: "Admin"` -> `PERMISSION_DENIED`.
10. **Terminal Session Re-Opening**: User updates a `logged_out` session back to `status: "online"` -> `PERMISSION_DENIED`.
11. **Backdated Timestamp Forgery**: User creates `/loginSessions/sess_1` with client-supplied `loginAt` != `request.time` -> `PERMISSION_DENIED`.
12. **Resource Poisoning (Oversized ID & String)**: User writes `/loginSessions/<200-char-invalid-id>` or `displayName` > 120 chars -> `PERMISSION_DENIED`.
