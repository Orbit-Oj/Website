# Member permissions (durable OAuth next release)

Feature is off by default. It requires the fresh D1 enrollment site and the
`read-only-v1` gateway, migration `0009_member_permissions.sql`, and an
explicit `ORBIT_MEMBER_PERMISSIONS=enabled`. No GitHub member, token,
organization, or repository rights are changed by an override.

- Approved ordinary members start with the configurable preferences on, revision 0,
  and no special administrator role. No administrator action is needed to
  set up any of those defaults. Runtime feature switches still apply.
- The canonical owner may edit enrolled ordinary accounts only. Existing
  canonical owners/administrators are protected. The owner route independently
  checks the OAuth session and both D1 and canonical ownership.
- Special administrators moderate OJ binding decisions and discussion locks
  as app-local administrators, but cannot enroll or manage other members.
  The underlying D1 member row remains `member`, and member revocation still
  works. A stale revision yields HTTP 409.
- Turning off basic access invalidates all existing sessions and prevents new
  sign-in until reenabled. Reenabling does not revive prior sessions.
- Question-bank access is not a configurable permission in this release.
  All existing public and authenticated catalog, problem detail, and archive
  rules are unchanged. The compatibility field `questionBank` is always
  `true`; an attempt to send `false` is rejected without changing membership
  or creating an audit entry.
- The mail toggle is an authorization gate, not a feature switch. Managed mail
  applies it to inbox/letter reads, recipient lookup, and the atomic send (both
  sender and every recipient, including replies to old threads). Existing
  messages are preserved. Legacy end-to-end encrypted Mail still requires
  `ORBIT_MAIL_PREVIEW=enabled` and its separate configured Mail allowlist;
  the new bit can restrict but never add that older access.
- Discussion permission applies to creating and replying to topics and
  moderation locks; users can still read group discussions.
- With the independently enabled work-ticket service, `postTickets` gates new
  tickets and ordinary member replies. Members may still read their own tickets;
  verified site administrators can process tickets separately. See WORK-TICKETS.md.
- Policy changes and before/after audit rows are atomic. The same transaction
  rotates private D1 heads so stale in-flight durable operations retry under
  current permissions. No existing content is migrated or removed.

Rollout checks:

1. Verify the canonical GitHub account is still an active owner in both D1 and
   the read-only Users directory. Apply 0009 before setting the flag: a missing
   table fails closed, including authenticated owner operations. Keep an
   independently authorized operator path to fix a bad D1 binding/configuration.
2. Stage with real Worker/D1 and one approved test member. Verify ordinary and
   special moderator permission separately; the special role remains app-local
   and is not an alias for the canonical dual-source admin role.
3. Keep the existing managed mail deployment key ring, permissions model,
   migration 0008 and configured legacy allowlist unchanged. No mailbox key or
   content rotation is needed for this release.
4. Rolling back UI code alone is safe if the policy backend still enforces the
   current rules. Disabling the backend flag or rolling back to a binary
   without it stops those checks. Set a separate membership revocation for any
   existing access block that must survive such a rollback; previously deleted
   sessions do not reappear, but an active user could log in again.

Test: `cd auth-v2 && npm ci && node --test tests/member-permissions-e2e.test.mjs`.
The fixture uses the real Worker and local D1; GitHub endpoints are in-process
substitutes. Applying the patch is not a deployment.
