# Managed mailbox

Managed mail is a **new and separate** passwordless mailbox for Orbit OJ OAuth accounts, not a way to unlock an existing end-to-end encrypted mailbox. It starts empty. It does not read, migrate, modify, or fall back to any old message, key, read state, or thread. Its only storage is the `orbit_v2_managed_mail_*` tables from `0008_managed_mail.sql`.

The Worker can read managed message content after checking the requesting participant. This is server-side encryption at rest, **not end-to-end encryption**. Anyone who controls both the Worker keys and database can decrypt the messages. Group membership, sender and recipient IDs, timestamps, and message lengths are metadata and are not encrypted. Do not copy real data into the test environment.

## Prerequisites and rollout

- Verify on an isolated OAuth lab with independent D1 and separate keys first. Do not use any real conversations or production secrets in that lab.
- Existing runtime requirements: enabled OAuth enrollment and read gateway, preview assets, and durable D1. Every currently approved active OAuth member, plus active authorized staff, can use managed mail by default. Pending, rejected, revoked, or signed-out accounts cannot use it. There is no manual mail grant. The existing `ORBIT_PREVIEW_MAIL_IDS` still applies to the **old** mailbox only; do not broaden it or change GitHub repository permissions.
- Apply additive migration `0008_managed_mail.sql` to the intended deployment's existing OAuth D1 database before enabling. Verify the three new tables and append trigger exist, and keep the previous deployment version available for rollback. The migration does not touch any old mailbox tables.
- Configure `ORBIT_MANAGED_MAIL=enabled` and `ORBIT_MANAGED_MAIL_KEY_VERSION` as a positive decimal version. Set **only as a Worker secret** `ORBIT_MANAGED_MAIL_KEYS`, a JSON object mapping up to 16 different positive decimal version strings to distinct canonical standard-base64 values of independently generated 32-byte random AES keys. Never put these values in Git, D1, generated bundles, frontend, CI output, logs, or analytics.
- The API returns not-found and no capability is advertised while the flag is off, the current key is absent, configuration is malformed, or the feature is not configured for the durable OAuth deployment. Authorization reads fail closed if an upstream or DB is unavailable.

- Cutover order: apply migration, deploy the compiled bundle with the feature disabled, set the key secret and current version for that deployment, then enable managed mail globally. Do not use an example or reused key. Verify one signed-out request is rejected and an approved ordinary member without a legacy grant can use the new inbox while the old inbox remains restricted; use non-sensitive test data only.
- Rollback: disable `ORBIT_MANAGED_MAIL` and redeploy or restore the previous deployment if needed. Leave the additive schema and keys intact to avoid irrecoverable data loss. If testing authorized accounts cannot succeed, keep the feature disabled and report the blocker.

## Rotation, shutdown, and recovery

Set the secret to contain the existing versions **and** a freshly generated 32-byte version, then switch the current version. Retain every old version needed by stored messages and backups. Sending uses the current version; reads and idempotent retries use each row's version. Dropping an in-use key makes those messages unreadable; there is no fallback to another key and no plaintext recovery. Never reuse a version for a different key or reuse a key across versions. Keep an access-controlled recovery copy of required keys separate from database backups; rotate before retiring any compromised mode. These pilot tools do not re-encrypt old records or delete them.

Disable `ORBIT_MANAGED_MAIL` to remove access during incident response. Disabling does not erase the managed data or alter the old mailbox. Each send uses a fresh 96-bit random AES-GCM IV and a 128-bit tag. Additional authenticated data pins the purpose, origin, key version, thread and message IDs, author, timestamp and participant IDs. Do not move ciphertext between origins without separately designed, authorized re-encryption. Only ciphertext, IV, key version and metadata are persisted. POST bodies and decrypted responses must never be logged. Responses carry `Cache-Control: private, no-store`, with no CORS access.

## Same-origin API

- `GET /api/oj/managed-mail`: `{threads:[{id,participantIds,updatedAt}],recipients:[{id,login}]}`. Recent 200 threads for the current participant; recipient options exclude the caller and anyone who is not currently authorized and active.
- `GET /api/oj/managed-mail?thread=<uuid>`: `{thread:{id,participantIds,updatedAt},messages:[{id,by,at,text}],nextBefore}`. Returns up to 100 messages, oldest-to-newest within each page. If `nextBefore` is non-null, pass it as `&before=<decimal cursor>` to access older messages. Dates are ISO UTC and GitHub IDs are strings.
- `POST /api/oj/managed-mail`: JSON `{id,thread,text}` (existing thread) or `{id,recipients,text}` (new thread). `id` is a caller-generated UUID v4 retained for retries. Returns `{thread,id}`; a new thread ID equals its first message's UUID. `recipients` contains 1–7 distinct active OAuth member IDs, excluding the sender. Text contains 1–4,096 UTF-8 bytes and must not be blank. Rate limits are 8 new messages in a rolling minute and 100 in a rolling day per sender. The same accepted request can be retried without another write; the same ID with different data conflicts.
- Authorization applies equally to members, administrators, and owners. There is no administrative read bypass. An enrolled participant who loses access cannot read or send; an existing thread cannot send to a revoked participant. No public links or role-based participant bypass. Do not copy plaintext into browser durable storage.

Local verification: `node --test auth-v2/tests/managed-mail-e2e.test.mjs`.
