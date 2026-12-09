# Artist Booking API — Bug Backlog

This backlog records the findings from the codebase audit, ordered by priority.

## Audit baseline

- Audited working tree: current repository state
- Test result at audit time: **8 suites passed, 24 tests passed**
- The passing tests cover authentication, reviews, booking transitions, idempotency, and concurrency, but do not cover every item below.
- Priority meanings:
  - **Critical**: address immediately; security or data exposure may be severe.
  - **High**: address before production release or before enabling the affected feature.
  - **Medium**: address in the next planned hardening cycle.
  - **Low**: address as maintenance, correctness, or operational improvements.

---

# Critical priority

## BUG-C01 — Vulnerable MongoDB dependency chain

**Type:** Security / dependency

**Evidence:** `package.json`, `package-lock.json`, `src/config/mongo.js`

`npm audit` reports critical vulnerabilities in the installed MongoDB dependency chain:

- `mongoose` 9.11.2
- `mongodb` 7.7.0

Reported issues include MongoDB SRV validation, timeout response exposure, Mongoose sanitization, and prototype-pollution-related vulnerabilities.

MongoDB is connected during application startup, so the dependency is actively loaded by the application.

**Impact:** Depending on deployment and connection configuration, an attacker may be able to redirect database traffic, expose responses, or exploit vulnerable Mongoose behavior.

**Recommended fix:** Upgrade Mongoose/MongoDB driver versions outside the vulnerable ranges. Regenerate and review the lockfile, then rerun the complete test suite and `npm audit`.

**Acceptance criteria:**

- `npm audit --omit=dev` reports no critical MongoDB/Mongoose vulnerability.
- Existing tests pass.
- MongoDB connection and seed scripts continue to work.

---

# High priority

## BUG-H01 — Vulnerable body-parser dependency

**Type:** Security / availability / dependency

**Evidence:** `package-lock.json`, `src/app.js:18-20`

`npm audit` reports a high-severity denial-of-service vulnerability in the installed `body-parser` version, involving specially formed compressed request bodies and trailing bytes.

**Impact:** A remote request may consume excessive resources or disrupt API availability.

**Recommended fix:** Upgrade Express/body-parser to patched versions. Configure an explicit request-body size limit.

Example:

```js
app.use(express.json({ limit: "100kb" }));
```

**Acceptance criteria:**

- The vulnerable body-parser version is no longer installed.
- Compressed and oversized request behavior is tested.
- `npm audit --omit=dev` reports no high body-parser vulnerability.

---

## BUG-H02 — Leaderboard endpoint returns incorrect results

**Type:** Functional correctness

**Evidence:** `src/services/review.service.js:72-87`

The current `/artists/getArtist` query does not implement the documented leaderboard behavior. It:

- Does not filter reviews to completed bookings.
- Does not require at least five reviews.
- Does not return artist name or category.
- Rounds the average to a whole number rather than two decimal places.
- Does not order by average score.
- Does not use completed booking count as a tiebreaker.
- May include rows associated with client users.
- Uses `LIMIT 10` without `ORDER BY`, so the result is not guaranteed to be the top ten artists.

A more complete query exists in `sql/task3_leaderboard.sql`, but it is not wired to a documented leaderboard route.

**Impact:** Consumers receive incorrect rankings and may see artists who should be excluded.

**Recommended fix:** Add an explicit `GET /artists/leaderboard` endpoint and use the tested query from `sql/task3_leaderboard.sql`. Remove or deprecate `/artists/getArtist` after migration.

**Acceptance criteria:**

- Only artists with at least five recent reviews on completed bookings appear.
- Average scores are rounded to two decimal places.
- Results are ordered deterministically by average score and completed bookings.
- Endpoint-level tests cover excluded clients, old reviews, insufficient reviews, and tie-breaking.

---

# Medium priority

## BUG-M01 — JWT authorization does not verify current user state

**Type:** Security / authorization

**Evidence:** `src/middleware/auth.middleware.js:25-39`

The middleware authorizes requests solely from the signed JWT payload. It does not verify that the user still exists, is active, or still has the role stored in the token.

**Impact:** A valid token remains usable until expiry after account deletion, deactivation, or role changes. An old artist token can retain artist privileges for up to one hour.

**Recommended fix:** Load the user from MySQL after JWT verification and use the current database role and account status. Alternatively add token revocation/versioning for account changes.

**Acceptance criteria:**

- Deleted or disabled users cannot use previously issued tokens.
- A role change invalidates or downgrades old authorization.
- Tests cover deleted users, disabled users, and changed roles.

---

## BUG-M02 — Database foreign keys do not enforce artist/client roles

**Type:** Data integrity

**Evidence:** `sql/schema.sql:39-43`

The booking foreign keys only verify that IDs exist in `users`. They do not ensure that:

- `artist_id` references an artist.
- `client_id` references a client.

Direct SQL or another future write path can therefore create invalid relationships.

**Impact:** Invalid bookings can corrupt authorization, reviews, reports, and leaderboard results.

**Recommended fix:** Enforce role-specific relationships through separate role tables, database triggers, or a shared service-layer validation for every booking write path.

**Acceptance criteria:**

- Invalid artist/client role combinations are rejected.
- Direct or alternate write paths cannot bypass the invariant.
- Tests cover both invalid relationship directions.

---

## BUG-M03 — No global JSON error handler

**Type:** Reliability / security / API consistency

**Evidence:** `src/app.js`, `src/controllers/auth.controller.js:33-35`, `src/controllers/booking.controller.js:3-13`

Controllers pass unexpected errors to `next(error)`, but the application does not register a final error-handling middleware.

**Impact:** Unexpected errors may produce Express default HTML responses or stack traces instead of the documented JSON envelope. Database and implementation details may be exposed in development-like environments.

**Recommended fix:** Add a final error middleware that logs server-side details and returns a safe, consistent JSON response.

**Acceptance criteria:**

- Unexpected errors return the standard `{ success, data, error }` structure.
- Production responses do not contain stack traces or SQL details.
- Error middleware handles `headersSent` correctly.

---

## BUG-M04 — Login timing can reveal whether an email exists

**Type:** Security / privacy

**Evidence:** `src/services/auth.service.js:8-15`

Unknown emails return before bcrypt comparison. Existing emails perform bcrypt comparison, which can create a measurable timing difference.

**Impact:** Attackers may enumerate registered email addresses even though both cases return the same error message.

**Recommended fix:** Compare the password against a fixed dummy bcrypt hash when the email is not found, then return the same generic failure response.

**Acceptance criteria:**

- Both unknown-email and wrong-password paths perform comparable password work.
- Login remains rate-limited.
- Tests verify identical external responses.

---

## BUG-M05 — Booking timestamps are not explicitly standardized to UTC

**Type:** Functional correctness / scheduling

**Evidence:** `src/services/booking.service.js:32-43`, `src/config/mysql.js:3-12`, `sql/schema.sql:23-24`

The API accepts JavaScript `Date` values and stores them in MySQL `DATETIME`, but the MySQL connection timezone is not explicitly configured. MySQL `NOW()` and JavaScript dates may therefore use different timezone assumptions.

**Impact:** Event times, overlap checks, and 90-day review windows can shift when Node.js, MySQL, or the deployment environment uses different timezones.

**Recommended fix:** Define one UTC policy, configure the MySQL driver/session explicitly, and use UTC consistently in storage, queries, tests, and API documentation.

**Acceptance criteria:**

- A submitted UTC timestamp round-trips unchanged.
- Overlap tests pass in non-UTC deployment timezone configurations.
- Review-window queries use the same time basis as API timestamps.

---

## BUG-M06 — Health endpoint reports healthy without checking databases

**Type:** Operations / monitoring

**Evidence:** `src/app.js:23-31`

`GET /health` always returns a healthy response and does not check MySQL or MongoDB availability.

**Impact:** A load balancer or orchestrator can route traffic to an instance whose required database is unavailable.

**Recommended fix:** Separate liveness and readiness checks. The readiness check should perform lightweight MySQL and MongoDB connectivity checks.

**Acceptance criteria:**

- Liveness only reports process status.
- Readiness fails when a required database is unavailable.
- Monitoring uses readiness for traffic routing.

---

## BUG-M07 — In-memory rate limiting is not suitable for multiple instances

**Type:** Security / availability / operations

**Evidence:** `src/app.js:10-20`

The rate limiter uses the default in-memory store and applies one shared limit to all endpoints within one process.

Problems include:

- Counters are not shared across instances.
- Counters reset on restart.
- Incorrect reverse-proxy configuration can make many users share one IP.
- Health checks consume the same quota as authentication and bookings.

**Recommended fix:** Configure trusted proxy behavior, use a shared Redis-backed store for multiple instances, and apply endpoint-specific limits. Consider a separate health-check policy.

**Acceptance criteria:**

- Limits work consistently across instances.
- Login has a stricter dedicated limit.
- Rate-limit responses use the standard API envelope.

---

## BUG-M08 — Booking state transitions are not enforced at database level

**Type:** Data integrity

**Evidence:** `src/services/booking.service.js:16-23`, `sql/schema.sql:29-35`

The service enforces the state machine, but the database only restricts status values to the enum. Direct SQL can still perform invalid transitions such as `completed → confirmed`.

**Impact:** Alternate write paths can bypass business rules and corrupt booking lifecycle data.

**Recommended fix:** Restrict database access to the service, or enforce transitions with stored procedures/triggers and an audit trail.

**Acceptance criteria:**

- Invalid transitions are rejected regardless of write path.
- Valid transitions remain atomic and auditable.

---

## BUG-M09 — Reviews can be stored for non-completed bookings

**Type:** Data integrity

**Evidence:** `sql/schema.sql:65-83`

The reviews table verifies only that `booking_id` exists. It does not require the booking to be completed.

The read path correctly excludes pending and cancelled bookings, but invalid review rows can still be inserted directly or by a future review endpoint.

**Recommended fix:** Review creation must lock and verify a completed booking, verify that the caller is the booking client, and enforce one review per booking.

**Acceptance criteria:**

- Pending, confirmed, and cancelled bookings cannot receive reviews.
- Only the booking client can create the review.
- Duplicate reviews remain impossible.

---

## BUG-M10 — Moderate `qs` dependency vulnerability

**Type:** Security / dependency

**Evidence:** `package-lock.json`

`npm audit` reports a moderate denial-of-service vulnerability in the installed `qs` version.

**Recommended fix:** Update the dependency tree to a patched version and rerun `npm audit` and the tests.

---

# Low priority

## BUG-L01 — Numeric input validation relies on JavaScript coercion

**Type:** Input validation

**Evidence:** `src/services/booking.service.js:108`, `src/services/booking.service.js:246`, `src/services/review.service.js:25-40`

Values are converted using `Number(...)`, which accepts unexpected values such as numeric strings, booleans, and some arrays.

**Impact:** The API accepts malformed input and may behave differently from its documented type contract.

**Recommended fix:** Validate the original type and format before conversion. Use strict positive-integer validators for IDs, page, and limit.

---

## BUG-L02 — Review pagination can calculate an unsafe offset

**Type:** Input validation / reliability

**Evidence:** `src/services/review.service.js:32-56`

`page` is checked as a safe integer, but `(page - 1) * limit` can exceed JavaScript's safe integer range.

**Impact:** Very large page values can cause invalid database parameters or a 500 response.

**Recommended fix:** Validate the computed offset and enforce a maximum page number.

---

## BUG-L03 — Rate-limit responses may violate the API response envelope

**Type:** API consistency

**Evidence:** `src/app.js:10-16`

The rate limiter is configured with a plain string message rather than the standard API error structure.

**Impact:** API clients must handle rate-limit errors differently from other errors.

**Recommended fix:** Add a custom rate-limit handler returning `{ success: false, data: null, error }`.

---

## BUG-L04 — Debug logging may expose user or booking data

**Type:** Privacy / observability

**Evidence:** `src/middleware/auth.middleware.js:27`, `src/services/booking.service.js:90`, `src/services/review.service.js:73`, SQL debug helpers

Unconditional logs print JWT payloads and user objects. `DEBUG_SQL=true` can print SQL containing user-provided booking notes.

**Impact:** Sensitive or personal data can enter application logs, and request volume can create excessive log noise.

**Recommended fix:** Remove ad-hoc logs, use structured logging, redact user data, and keep SQL debugging disabled in production.

---

## BUG-L05 — MongoDB is a startup dependency despite no active profile routes

**Type:** Availability / architecture

**Evidence:** `src/server.js:8-17`, `src/models/artist_profile.model.js`

The server cannot start unless MongoDB is available, although the current public endpoints primarily use MySQL and artist profile CRUD is not wired into routes.

**Impact:** A MongoDB outage prevents the booking API from starting.

**Recommended fix:** Either document MongoDB as a deliberate hard dependency or make profile functionality/readiness independent from the booking API.

---

## BUG-L06 — Seed script does not update existing booking rows

**Type:** Test/development data correctness

**Evidence:** `sql/seed.sql`

The seed documentation says reruns update existing seed rows, but existing bookings are only inserted when missing. Their relative timestamps, notes, statuses, and amounts are not refreshed.

**Impact:** Repeated seed runs can leave stale booking data while users and reviews are updated.

**Recommended fix:** Update the documentation or add deterministic updates for existing seed bookings.

---

## BUG-L07 — Fixed test state file prevents concurrent test runs

**Type:** Test infrastructure

**Evidence:** `tests/testDbState.js`

All test runs use the same state file in the system temporary directory.

**Impact:** Concurrent local or CI test runs interfere with one another and one run may refuse to start.

**Recommended fix:** Use a run-specific state-file path or CI job-specific temporary directory.

---

# Suggested implementation order

1. BUG-C01 — Upgrade MongoDB/Mongoose dependencies.
2. BUG-H01 — Upgrade body-parser/Express dependency chain.
3. BUG-H02 — Replace the incomplete leaderboard implementation.
4. BUG-M03 — Add global error handling.
5. BUG-M01 — Validate current user state for protected operations.
6. BUG-M02 and BUG-M08 — Strengthen booking data integrity.
7. BUG-M05 — Standardize UTC behavior.
8. BUG-M06 and BUG-M07 — Improve health checks and deployment-safe rate limiting.
9. BUG-M04 and BUG-M09 — Harden authentication and review creation.
10. Address low-priority validation, logging, seed, and test-infrastructure items.
