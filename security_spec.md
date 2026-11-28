# FAST PURSE Security Specification (Phase 0)

## 1. Core Data Invariants
1. **Multi-Tenant Admin Registration & Workspace Isolation**: Any user with a verified Gmail account can register their own Admin workspace at `/admins/{uid}` with their own `loginId` and `passwordHash`, provided they are not already bound as an active Agent (`/agentSessions/{uid}`). Each Admin can ONLY read/write `employees`, `customers`, and `collections` belonging to their own `adminUid == request.auth.uid`.
2. **Agent Cannot Access Admin Workspace**: Agents only possess `/employees/{employeeId}` and `/agentSessions/{uid}` records and do NOT possess `/admins/{uid}`. Even if an Agent tries to query another Admin's `adminUid`, Firestore rules deny all cross-tenant reads and writes.
3. **Admin-Only Agent Management**: Only the owning Admin (`adminUid == request.auth.uid`) can invite, create, update, deactivate, or delete `/employees/{employeeId}` and set/change an agent's `loginId` and `passwordHash`. Agents cannot modify their own `loginId`, `passwordHash`, `invitedEmail`, or `isActive` status.
4. **Synchronous Revocation (Master Gate)**: An agent's access to `/customers` and `/collections` requires both a verified `/agentSessions/{uid}` link AND an active `/employees/{employeeId}` record matching `adminUid`, `isActive == true`, and `invitedEmail == userEmail()`.
5. **Customer Loan Integrity & Manual Removal**: `remainingBalance` starts at `loanAmount` and can only decrease during atomic EMI collection. Manual deletion of a customer is allowed only by the owning Admin (`adminUid == request.auth.uid`) or the assigned active Agent (`assignedEmployeeEmail == userEmail()`).
6. **1 EMI / Day & Atomic Balance Deduction**: `/collections/{collectionId}` uses deterministic ID `{customerId}_{collectionDate}` and is immutable after creation (`update: false`). Creating a collection requires an atomic transaction updating `customers/{customerId}.remainingBalance` and `lastCollectionDate` in the same batch.
7. **PII & Query Isolation**: `allow list` on `/admins` is completely disabled (`false`). `allow list` on `/employees`, `/customers`, and `/collections` restricts users strictly to documents where `resource.data.adminUid == request.auth.uid` or `resource.data` matches their verified Google `email`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read/write on `/admins`, `/employees`, `/customers`, `/collections`.
2. Any user attempting `list` on `/admins` or `get` on another user's `/admins/{otherUid}`.
3. Bound agent (`agentSessions/{uid}` exists) attempting `create` on `/admins/{uid}`.
4. Active agent attempting `update` on `/employees/{empId}` to change their own `loginId` or `passwordHash`.
5. Admin A attempting `read`, `create`, `update`, or `delete` on Admin B's `employees`, `customers`, or `collections` (`adminUid != request.auth.uid`).
6. Uninvited Gmail user attempting `create` on `/agentSessions/{uid}` pointing to an existing `employeeId`.
7. Deactivated agent (`isActive: false`) attempting `create` on `/collections/{colId}` or `delete` on `/customers/{custId}`.
8. Agent attempting `list` on `/customers` without `where('assignedEmployeeEmail', '==', agentEmail)`.
9. Unassigned agent attempting `delete` or `update` on a customer assigned to a different agent.
10. Agent attempting `update` on `/customers/{custId}` to increase `remainingBalance` or edit `loanAmount`.
11. Agent attempting `create` on `/collections/{colId}` with a forged `collectionId` not equal to `${customerId}_${collectionDate}` or a shadow ghost field (`isVerified: true`).
12. Any user spoofing `email_verified: false`.
