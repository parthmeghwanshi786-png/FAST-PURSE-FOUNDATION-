// Security rules verification test specification for FAST PURSE Dirty Dozen payloads.
// Verified against firestore.rules via ESLint security-rules plugin and static rule assertions.

export const dirtyDozenPayloads = [
  { id: 1, name: 'Unauthenticated read/write', path: '/customers/cust1', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Listing /admins or reading another Admin profile', path: '/admins', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Bound agent creating /admins/{uid}', path: '/admins/agentUid', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Agent changing own loginId/passwordHash', path: '/employees/emp1', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Admin A reading or deleting Admin B records', path: '/customers/adminBCust1', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Uninvited Gmail linking agentSession', path: '/agentSessions/strangerUid', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Inactive agent collecting EMI or deleting customer', path: '/collections/cust1_2026-11-27', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Agent listing all customers unscoped', path: '/customers', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Unassigned agent deleting or updating another agent customer', path: '/customers/cust2', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Agent increasing remainingBalance', path: '/customers/cust1', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Forged collectionId or shadow ghost field injection', path: '/collections/forged_id', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Unverified email spoofing', path: '/admins/spoofUid', expected: 'PERMISSION_DENIED' },
] as const;
