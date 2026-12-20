# Orbit OJ Helper: Edge Add-ons

The dedicated Microsoft Edge Store distribution intentionally excludes the optional
ZIP variant's password vault, password UI, and `scripting` permission. The existing
ZIP remains a separate download for other supported desktop browsers, and is
the fallback for Edge before a public store listing exists. Do not upload the
ordinary ZIP to Partner Center.

## Build and review

From the Website repository root, with Node.js 22 or later:

```sh
node tools/edge-helper.mjs /tmp/Orbit-OJ-Helper-Edge.zip /tmp/Orbit-OJ-Helper-logo.png
node --test tests/edge-helper.test.mjs
```

Before submitting in Microsoft Partner Center, deploy and verify the extension
privacy policy: https://orbit-oj-auth-lab.pages.dev/helper-edge-privacy.html.
Upload the ZIP and the separate 300 × 300 listing logo (not inside the ZIP). It is a local
candidate, not a signed store package. Confirm Microsoft certification and load
the actual public product detail page before setting the optional build variable
`ORBIT_EDGE_HELPER_STORE_URL` to that exact page. Leave the variable empty
before approval. The desktop Edge configuration dialog prefers the verified
link when no up-to-date assistant is detected, and offers ZIP as a fallback.
Non-Edge browsers never get the store link. Chrome/Edge must still confirm
installation; the website cannot approve on a user's behalf.

Previously installed Edge ZIP users should disable the old unpacked copy before
enabling the store copy. Do not remove the old copy unless you want to delete
its local data; the store variant has no vault and no credential migration.
The Orbit UI blocks two simultaneously detected probe-compatible versions. The
store variant also uses its own message names, so older ZIP releases that cannot
answer the setup probe do not receive store commands. Do not try to run two
copies. Use `edge://extensions` to check; refresh Orbit after switching.

## Certification workflow

1. On desktop Edge install the store candidate and open the current OAuth
   workbench. Sign in using an approved Orbit account (provide reviewer access
   via a private test plan if Microsoft requests it).
2. Open Bind OJ and select Configure Orbit OJ Helper. Expect the installed
   version with no download and no request to an Original Judge from setup.
3. Confirm YBT result import acts only on the user's already-open status page,
   after they click to read the records; it reads at most 30
   visible records. It does not scrape in the background.
4. For a permitted original-site practice submission, the user must be signed in
   to their own original judge account and explicitly approve once on Orbit.
   CF/AtCoder integration verifies the original page and may submit once; YBT
   verifies/fills but the user clicks submit on YBT. An original-site challenge
   is handled on the original site by the user. The extension does not bypass
   it, obtain a password or read cookies. Review with practice problems only.
5. The permissions are `storage` for short-lived local tasks and state, and
   `tabs` for opening/navigating the original target, returning to it when the
   user chooses, and locating the specific visible YBT results tab. Content
   scripts are limited to Orbit OJ and the CF, AtCoder, and YBT judge domains.
   Luogu export remains exclusive to the ZIP variant.
