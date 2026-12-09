# Post-Quantum Cryptography Readiness Assessment

**System assessed:** `artist-booking-api`  
**Assessment date:** 2026-12-09  
**Assessment method:** Static repository inspection, dependency inspection, configuration review, and application test review  
**Assessment scope:** Source code and repository artifacts available in this checkout

> **Important scope limitation:** This repository does not contain production infrastructure definitions, certificate stores, CA inventories, SSH/VPN configuration, CI/CD signing configuration, firmware, bootloader code, HSM configuration, cloud load-balancer configuration, or vendor contracts. Their absence from the repository is not evidence that the corresponding production systems do not exist or are PQC-ready. Those areas are recorded as **unverified** and require an infrastructure and vendor evidence-gathering exercise.

---

## 1. Executive summary

### Overall conclusion

The application code has **limited direct post-quantum exposure**, because no RSA, ECDSA, EdDSA, DH, ECDH, or other public-key implementation was found in the repository. The application currently uses:

- **JWT signing:** symmetric HMAC through `jsonwebtoken`, effectively/defaulting to HS256 when a string secret is supplied and no algorithm is specified.
- **Request canonicalization hash:** SHA-256 through Node's `crypto.createHash`.
- **Password hashing:** bcrypt.
- **Transport:** the application itself listens with plain `app.listen`; HTTPS termination is not implemented in this codebase.
- **Database connections:** MySQL has no explicit TLS configuration, and the documented MongoDB URI uses `mongodb://` without TLS enforcement.

Symmetric HMAC, SHA-256, and bcrypt are not immediate Shor-algorithm migration targets. They do require normal key-management, parameter, and crypto-agility improvements. The largest PQC uncertainty is outside the application: TLS certificates and key exchange, SSH, VPNs, code signing, firmware signing, hardware roots of trust, and vendor products are not represented in this repository.

### Priority conclusions

1. **High priority:** Build an organization-wide cryptographic asset inventory. The current evidence gap prevents a reliable statement about TLS, SSH, VPN, code-signing, firmware, and hardware exposure.
2. **High priority:** Enforce authenticated encrypted transport to MySQL and MongoDB. Current application configuration does not prove that either connection is protected with TLS or that server certificates are validated.
3. **High priority:** Discover and assess firmware and code-signing trust chains. Long-lived devices and immutable boot roots are the least agile assets and have the longest migration lead time.
4. **High priority:** Identify the TLS termination layer and certificate authorities. The API process does not implement HTTPS, so production TLS posture depends on infrastructure not present here.
5. **Medium priority:** Make JWT signing algorithm selection and key rotation explicit. This is primarily crypto hygiene and agility, not a direct PQC migration requirement.
6. **Immediate security hygiene:** Remediate the current dependency advisories. `npm audit` reports two critical MongoDB/Mongoose-chain findings, one high body-parser finding, and one moderate `qs` finding. These are not PQC findings, but they should not be deferred while planning PQC.

### PQC terminology used in this report

- **Quantum-vulnerable public-key cryptography:** RSA, finite-field DH, ECC, ECDH, ECDSA, and EdDSA are vulnerable to a sufficiently capable quantum computer through Shor's algorithm.
- **Symmetric cryptography:** AES, HMAC, and hash functions are not broken by Shor's algorithm. Grover-style attacks reduce the effective brute-force margin, so sufficiently large keys and digest sizes remain important.
- **PQC standards:** NIST standardized ML-KEM (FIPS 203) for key establishment, ML-DSA (FIPS 204) for digital signatures, and SLH-DSA (FIPS 205) for hash-based signatures. Use vendor/library implementations of approved standards; do not implement these algorithms in application code.
- **Hybrid migration:** A transition mode that combines a classical mechanism and a PQC mechanism, such as a vendor-supported X25519 plus ML-KEM group, so that a connection remains protected if one component is not yet trusted or interoperable.

---

## 2. Current-state assessment

### 2.1 Application cryptography inventory

| Asset / use | Evidence | Current algorithm or behavior | Quantum assessment | Current risk | PQC action |
|---|---|---|---|---|---|
| JWT authentication signatures | `src/services/auth.service.js:24-33` | `jsonwebtoken` signs with a shared `JWT_SECRET`; no algorithm is explicitly selected. With a string secret, the library default is effectively HS256. | Symmetric HMAC is not a Shor target. Grover reduces the theoretical margin, but a 256-bit HMAC key remains substantially stronger than a classical 128-bit target. | **Medium** for key lifecycle and algorithm pinning; **Low** for direct quantum exposure. | Keep symmetric signing for internal tokens if appropriate, but explicitly allowlist the algorithm, use a high-entropy secret, add key IDs/versioning, rotate keys, and define a migration interface. Do not replace HMAC with PQC merely because it is present in a JWT. |
| JWT verification | `src/middleware/auth.middleware.js:25-38` | `jwt.verify` does not specify an allowed algorithm list. | No direct PQC issue. | **Medium** because algorithm policy is implicit. | Set `algorithms: ["HS256"]` or the approved algorithm set; reject unexpected algorithms and validate issuer/audience where applicable. |
| Idempotency request hash | `src/services/booking.service.js:46-57` | SHA-256 over canonical booking fields. It is used to detect reuse of an idempotency key with a different request; it is not a digital signature. | SHA-256 is not a Shor target. Quantum collision attacks reduce the theoretical collision margin, but this is not currently a public-key migration blocker. | **Low** for PQC; **Medium** only if this hash is treated as an authentication boundary. | Keep SHA-256 for ordinary equality detection, or use a server-keyed HMAC if the value must provide tamper-resistant request binding. Do not describe this hash as a signature. |
| Password storage | `src/services/auth.service.js:14`, `sql/seed/mysql.seed.js:40` | bcrypt; seed cost is 10. | Password hashing is not a public-key PQC target. Security depends mainly on password entropy, bcrypt cost, rate limiting, and credential protection. | **Low** for PQC; **Medium** for general credential hardening. | No PQC replacement is required. Review bcrypt cost against current hardware and consider Argon2id as a separate password-hardening improvement. |
| Database passwords | `src/config/mysql.js`, `src/config/mongo.js`, `.env.example` | Passwords supplied through environment variables and database connection strings. | Quantum risk is secondary to exposure in transit and secret-management risk. | **High** if connections are not TLS-protected; **Medium** for secret lifecycle. | Use a secret manager/KMS, rotate credentials, enforce TLS and server certificate validation, and avoid embedding credentials in URI strings where operational tooling can expose them. |
| Application HTTP listener | `src/server.js:11`, `src/app.js` | `app.listen(PORT)`; no HTTPS server or certificate configuration in this repository. | TLS certificate and key exchange posture cannot be determined from this code. | **High / unverified** if the process is directly internet-facing; lower if a correctly configured TLS proxy terminates traffic. | Identify the actual ingress/load balancer. Require TLS 1.2/1.3 baseline, prefer TLS 1.3, assess hybrid PQC key exchange support, and inventory certificates and CA chains. |
| MySQL transport | `src/config/mysql.js:3-12` | No `ssl`, CA, certificate validation, or TLS mode is configured. | The connection may be classical-only or plaintext; the deployed server/network may add protection, but the repository does not prove it. | **High / unverified**. Harvest-now-decrypt risk applies to sensitive traffic if it is captured. | Configure MySQL TLS with server identity validation, CA pinning/managed trust as appropriate, and a documented minimum TLS policy. Assess the MySQL/server/OpenSSL versions for hybrid support at the transport boundary. |
| MongoDB transport | `src/config/mongo.js:12`, `.env.example:9` | Mongoose receives `MONGO_URI`; the documented example uses `mongodb://` and no explicit TLS options. | No PQC conclusion can be made without the actual URI and deployed MongoDB/network configuration. | **High / unverified**. | Use `mongodb+srv` or an explicitly TLS-enabled deployment only when its trust behavior is understood; require certificate validation and document the supported TLS/PQC path. Do not accept insecure fallback. |

### 2.2 Public-key algorithm search

The repository search found no application use of:

- RSA encryption or signatures.
- ECDSA or EdDSA signatures.
- ECC key agreement.
- DH or ECDH key agreement.
- Ed25519 or Ed448 keys.
- PEM, DER, P12, PFX, or certificate files.
- SSH key material.
- VPN configuration.
- Firmware or bootloader signing code.
- Code-signing pipeline configuration.
- HSM or secure-element integration.
- ML-KEM, ML-DSA, SLH-DSA, Kyber, Dilithium, Falcon, or SPHINCS+.

This is a **repository finding**, not an environment-wide finding.

### 2.3 Cryptographic dependencies

Direct cryptography-related dependencies include:

| Dependency | Version observed | Role | PQC status | Action |
|---|---:|---|---|---|
| `jsonwebtoken` | 9.0.3 | JWT HMAC signing and verification | No PQC JWT path is used. | Pin algorithm policy, add key rotation/versioning, and assess whether tokens ever cross organizational boundaries. |
| `bcrypt` | 6.0.0 | Password hashing | Not a public-key system; no PQC replacement required. | Review cost and consider Argon2id separately. |
| Node `crypto` | Node runtime API | SHA-256 request hash | Classical hash; not a Shor target. | Keep for non-signature hashing; use HMAC when authenticity is required. |
| `mongoose` | 9.11.2 | MongoDB ODM | PQC behavior depends on Node/OpenSSL/MongoDB TLS stack, not the schema model. | Upgrade due current audit findings and verify TLS capabilities of the deployed stack. |
| `mysql2` | 3.24.6 | MySQL client | TLS capability exists but is not configured here. | Enable and validate TLS; assess underlying OpenSSL/vendor support. |

`npm audit --omit=dev` currently reports:

- **Critical:** MongoDB/Mongoose dependency chain.
- **High:** body-parser.
- **Moderate:** `qs`.

These are general security vulnerabilities rather than proof of quantum vulnerability, but vulnerable cryptographic/transport dependencies should be remediated before migration pilots.

---

## 3. Risk matrix

Risk combines the potential business impact with the evidence available in this repository. “Unverified” means an infrastructure owner must provide evidence before the risk can be reduced.

| ID | Asset / dependency | Exposure | Risk | Why it matters | Evidence needed |
|---|---|---|---|---|---|
| R-01 | Public TLS endpoints, certificates, and CAs | Unknown; TLS is not implemented by the API process | **High** | RSA/ECDSA certificates and classical key exchange are quantum-vulnerable; long-lived captured traffic may be decrypted later. | DNS and ingress inventory, certificate scans, CA records, TLS policy, key algorithms and lifetimes. |
| R-02 | MySQL connections | TLS not configured in application | **High** | Credentials and booking data may be exposed in transit; PQC/hybrid posture cannot be evaluated. | Effective client/server TLS settings, packet-path architecture, CA trust configuration. |
| R-03 | MongoDB connections | Example URI is non-TLS; actual environment unknown | **High** | Credentials and profile data may be exposed; Mongoose driver/server TLS support is not enough unless enabled and validated. | Effective URI/options, MongoDB version, certificate chain, network path. |
| R-04 | Firmware signing and secure boot | No artifacts or process in repository | **High / unknown** | Immutable boot ROMs and deployed devices may be unable to accept new signature algorithms. Migration can require hardware or bootloader changes. | Device/SoC inventory, root algorithms, bootloader updateability, secure-element/HSM capabilities, field-update policy. |
| R-05 | Code-signing pipeline | No pipeline or signing artifacts in repository | **High / unknown** | Long-lived signatures and release trust chains may depend on RSA/ECDSA; changing signer formats can break clients and update tools. | CI/CD configuration, signing certificates, HSM/KMS records, verification clients, release process. |
| R-06 | VPN infrastructure | No configuration in repository | **High / unknown** | IKE, TLS VPN, or vendor certificates may use RSA/ECDSA/DH/ECDH and have long-lived trust anchors. | Vendor/product/version, tunnel configuration, certificate/key inventory, PQC roadmap. |
| R-07 | SSH infrastructure | No configuration or keys in repository | **Medium–High / unknown** | Host/user keys and key exchange may be classical; bastions and embedded SSH clients often have long upgrade cycles. | SSH server/client versions, enabled KEX/host/user algorithms, key inventory, external access paths. |
| R-08 | JWT HMAC secret | Environment variable; no rotation/KID shown | **Medium** | Compromise of one secret allows token forgery; algorithm policy and revocation are not explicit. | Secret manager records, rotation history, token consumers, incident response process. |
| R-09 | SHA-256 request hash | Used for idempotency equality | **Low** | Not a signature and not currently a practical PQC blocker. | Confirm that no authorization or non-repudiation relies on this field. |
| R-10 | bcrypt password hashes | Cost 10 in seed wrapper | **Low for PQC; Medium for credentials** | Quantum computing is not the primary concern; weak passwords and insufficient work factor are. | Production cost, password policy, breach monitoring, login rate limits. |
| R-11 | Hardware roots of trust and HSMs | No inventory | **High / unknown** | Hardware may have immutable classical roots or firmware that cannot be upgraded in the field. | HSM/TPM/secure-element model, firmware version, supported algorithms, vendor lifecycle. |
| R-12 | Third-party products | Vendor inventory absent | **High / unknown** | PQC readiness is often determined by vendor firmware, TLS libraries, CAs, and support timelines. | Product/version/contract owner matrix and vendor PQC statements. |
| R-13 | Crypto dependency vulnerabilities | Current audit findings | **High/Critical security hygiene** | Vulnerable dependencies can undermine migration work and transport security. | Patched lockfile, recurring dependency scan, SBOM, release policy. |

---

## 4. Vendor readiness review

The repository identifies technology vendors but does not identify production versions or support contracts. The matrix below is therefore a readiness triage, not a vendor certification.

| Product/vendor surface | Repository evidence | Readiness assessment | Upgrade path | Blockers / questions |
|---|---|---|---|---|
| Node.js runtime / bundled OpenSSL | README requires Node.js 18+; deployed Node version is unknown | **Unverified**. PQC TLS capabilities vary by Node/OpenSSL version and are not exposed by this repository. | Standardize on a supported Node LTS; test the exact runtime and TLS terminator with vendor-supported hybrid groups. | What Node/OpenSSL version is deployed? Does the ingress, not just Node, support hybrid TLS? |
| `jsonwebtoken` | Version 9.0.3 | **No direct PQC path**. JWT ecosystem support for ML-DSA is not assumed. | Continue HMAC for internal tokens; introduce explicit algorithm/key-version abstraction. For externally verifiable signatures, assess a standards-based gateway or a future PQC-capable token format. | Are tokens consumed by other organizations? Is public-key verification required? What token size/latency constraints exist? |
| MySQL server and `mysql2` | MySQL 8.0.16+ documented; `mysql2` 3.24.6 | **TLS-capable but unconfigured here**. PQC is likely determined by the TLS/library/server boundary. | Enable verified TLS now; test vendor-supported hybrid TLS at the managed database/proxy layer when available. | Exact server version, OpenSSL/library, managed service support, certificate authority, proxy topology. |
| MongoDB server, driver, and Mongoose | MongoDB 6+ documented; Mongoose 9.11.2 | **TLS-capable but unverified**. No PQC mode is configured in application code. | Patch current dependencies, enforce TLS, and consult MongoDB/vendor release notes for supported TLS/PQC integration. | Exact server and driver versions, deployment type, TLS termination, CA, SRV behavior. |
| Public CA / certificate provider | No CA names or certificate records found | **Unknown** | Request CA roadmap for ML-DSA/hybrid certificate issuance and validation. Use hybrid key exchange where certificate ecosystem support lags. | Browser/client compatibility, certificate profile, issuance timelines, key sizes, ACME support. |
| SSH vendor/product | No inventory | **Unknown / likely mixed** | Upgrade server/client packages and use vendor-supported hybrid KEX when available; do not enable experimental algorithms without policy approval. | Product/version, embedded clients, operational access dependencies. |
| VPN vendor/product | No inventory | **Unknown / potentially high risk** | Obtain vendor PQC/hybrid roadmap; upgrade gateways and clients together; test tunnel interoperability. | IKE/TLS mode, certificate algorithms, hardware gateway lifecycle, remote-client constraints. |
| HSM/KMS/secure element | No inventory | **Unknown / high blocker potential** | Confirm support for ML-DSA/ML-KEM or dual-signing workflows; plan firmware replacement where roots are immutable. | Key export policy, firmware update path, FIPS validation, vendor end-of-support date. |
| Firmware/secure-boot vendor | No product data | **Unknown / high blocker potential** | Require dual verification or PQC-capable bootloader/root in the next hardware lifecycle; preserve a controlled legacy transition. | Immutable ROM algorithm support, field update capability, rollback/recovery, manufacturing key process. |

### Vendor evidence request

For every vendor/product, request:

1. Supported PQC standards and exact version.
2. Hybrid TLS, SSH, VPN, or signing modes supported today.
3. Key and signature size limits.
4. Hardware acceleration and memory/latency impact.
5. Certificate issuance and validation compatibility.
6. Firmware upgrade requirements.
7. FIPS/Common Criteria or other assurance status where required.
8. End-of-support date for classical-only firmware.
9. Migration and rollback procedures.
10. Whether PQC support is production-supported or experimental.

---

## 5. Cryptographic agility assessment

### Current strengths

- The application does not implement RSA/ECC/DH directly.
- HMAC JWT signing is simpler to rotate than a distributed public-key trust hierarchy.
- Database connections are centralized in `src/config/mysql.js` and `src/config/mongo.js`, giving a clear place to add TLS policy.
- The application uses library APIs rather than custom implementations of cryptographic primitives.

### Agility gaps

| Gap | Location | Impact | Recommended change |
|---|---|---|---|
| JWT algorithm is implicit | `auth.service.js`, `auth.middleware.js` | Algorithm behavior depends on library defaults; changing algorithms requires code changes and coordinated deployment. | Define a token-signing provider interface, explicit algorithm allowlist, `kid`, key version, issuer, audience, and dual-key verification during rotation. |
| JWT secret is a single environment variable | `.env.example`, auth service | No visible rotation, escrow, revocation, or HSM/KMS integration. | Store keys in KMS/HSM/secret manager; issue short-lived tokens; retain old verification keys only for a controlled overlap period. |
| TLS is delegated but undocumented | `server.js`, `mysql.js`, `mongo.js` | The code cannot state which TLS versions, CAs, or key exchanges are actually used. | Define transport policy as deployment configuration and validate it in CI/readiness checks. |
| Database TLS is not configurable as policy | `mysql.js`, `mongo.js` | A plaintext or unauthenticated connection can be accidentally deployed. | Add explicit `tls`, `ssl`, CA, and certificate-validation configuration with fail-closed defaults for production. |
| No central crypto inventory | Repository and deployment artifacts | Future RSA/ECC use can be introduced without review. | Maintain a machine-readable crypto manifest and run code/dependency/config scans in CI. |
| No signature abstraction for releases or firmware | No signing code/pipeline found | Changing signature algorithms may require coordinated bootloader, updater, client, and manufacturing changes. | Design a versioned envelope supporting algorithm identifiers, multiple signatures, key IDs, validity, rollback protection, and recovery. |
| No crypto policy enforcement | No CI/security policy found | Classical-only algorithms can be introduced silently. | Add approved/disallowed algorithm rules, SBOM scanning, certificate expiry alerts, and review gates. |

### Agility design principles

1. Store an algorithm identifier, key ID, and signature version with every durable signed artifact.
2. Support verification of old and new signatures during migration, but issue only the new approved form after cutover.
3. Avoid putting raw cryptographic assumptions into business logic.
4. Keep certificate and key lifetimes short enough to fit the migration window.
5. Treat firmware roots and boot ROMs as separate architectural dependencies from application code.
6. Use standard, vendor-supported hybrid protocols instead of inventing a custom “PQC JWT” or custom hybrid handshake.
7. Keep a tested rollback path, but do not let rollback permanently re-enable an unapproved classical-only trust path.

---

## 6. Prioritized remediation backlog

Effort estimates are preliminary person-effort ranges and assume access to the relevant infrastructure owners. They are not schedule commitments.

| ID | Priority | Work item | Scope / deliverable | Estimated effort | Main blocker |
|---|---|---|---|---:|---|
| PQC-01 | P0 | Build enterprise cryptographic asset inventory | Inventory TLS endpoints/certs/CAs, SSH, VPN, code signing, firmware, HSM/KMS, TPM/secure elements, vendors, algorithms, key sizes, expiry, owners, data sensitivity, and replacement lead time. | 2–6 person-weeks | Production access and ownership data. |
| PQC-02 | P0 | Patch cryptographic/transport dependency vulnerabilities | Upgrade Mongoose/MongoDB chain, body-parser/Express chain, and `qs`; regenerate lockfile; rerun tests and audit. | 1–3 person-days plus validation | Compatibility and deployment approval. |
| PQC-03 | P0 | Enforce MySQL and MongoDB TLS | Add certificate validation, CA management, fail-closed production settings, monitoring, and integration tests. | 3–10 person-days | Database/server certificates and topology. |
| PQC-04 | P0 | Identify production TLS termination and CA posture | Scan authorized endpoints, map certificate/key algorithms and lifetimes, identify ingress/vendor support, and classify harvest-now-decrypt exposure. | 1–3 person-weeks | DNS/load-balancer/CA access. |
| PQC-05 | P0 | Firmware and secure-boot trust-chain assessment | Map device models, boot ROM algorithms, root keys, update signatures, rollback, recovery, secure elements, and field upgradeability. | 2–6 person-weeks for inventory | Hardware vendors and device access. |
| PQC-06 | P1 | Code-signing pipeline assessment | Inventory signing certs/keys, HSM/KMS, CI jobs, release clients, signature formats, and dual-signing feasibility. | 1–3 person-weeks | CI and release-owner access. |
| PQC-07 | P1 | SSH/VPN readiness assessment | Inventory products and versions, enabled algorithms, keys/certs, embedded clients, vendor PQC roadmaps, and upgrade blockers. | 2–5 person-weeks | Network and operations ownership. |
| PQC-08 | P1 | JWT key and algorithm lifecycle | Explicitly set allowed algorithm, introduce `kid`/key version, secret-manager integration, rotation, revocation strategy, and authorization refresh. | 1–2 person-weeks | Token consumers and rollout coordination. |
| PQC-09 | P1 | Create crypto policy and CI inventory controls | Add approved algorithm policy, dependency/SBOM scanning, certificate expiry checks, secret scanning, and crypto review checklist. | 1–3 person-weeks | CI platform and security policy owner. |
| PQC-10 | P1 | TLS hybrid pilot | In a non-production environment, test vendor-supported TLS 1.3 hybrid key exchange such as X25519 plus ML-KEM-768 where supported; measure compatibility, latency, packet sizes, and observability. | 2–6 person-weeks | Ingress, client, and CA vendor support. |
| PQC-11 | P2 | Design PQC-compatible release/firmware envelope | Define algorithm IDs, key IDs, versioning, dual signatures, rollback protection, recovery, and manufacturing/service procedures. | 3–8 person-weeks | Bootloader and hardware constraints. |
| PQC-12 | P2 | Migrate supported TLS/SSH/VPN paths to hybrid mode | Roll out by segment with telemetry, fallback controls, and client compatibility gates. | 1–4 months | Vendor and client fleet support. |
| PQC-13 | P2 | Pilot ML-DSA/SLH-DSA for software or firmware signing | Use vendor-supported libraries/HSMs, measure signature size and verification cost, and test update distribution. | 1–3 months | HSM, bootloader, and client support. |
| PQC-14 | P3 | Hardware/root-of-trust lifecycle migration | Replace or update immutable classical roots, secure elements, HSM firmware, or device generations where required. | 6–24+ months | Hardware lifecycle and manufacturing lead time. |
| PQC-15 | P3 | Decommission classical-only paths | Remove obsolete algorithms/certs/keys after compatibility evidence and approved rollback window. | 1–3 months per system group | Legacy customers and devices. |
| PQC-16 | P3 | Reassess password and non-PQC hashing hygiene | Review bcrypt cost, password policy, credential breach controls, and whether Argon2id is appropriate. | 2–5 person-days | Product compatibility and login migration design. |

---

## 7. Phased PQC migration roadmap

### Phase 1 — Immediate actions: 0–30 days

1. Assign an executive sponsor and technical owners for application, network, IAM, PKI, endpoint, firmware, and vendor workstreams.
2. Start PQC-01 and create a single inventory with asset owner, algorithm, key size, certificate expiry, data sensitivity, replacement lead time, and upgrade path.
3. Patch the current dependency audit findings.
4. Identify the production TLS termination point and run authorized TLS/certificate scans.
5. Confirm whether MySQL and MongoDB traffic is encrypted and certificate-validated; fail closed if production settings are missing.
6. Move `JWT_SECRET` to a managed secret store, generate at least 256 bits of entropy, explicitly pin the JWT algorithm, and document rotation.
7. Classify data subject to harvest-now-decrypt-later risk, especially long-lived sensitive records and device traffic.
8. Ask every network, cloud, HSM, device, and signing vendor for a written PQC roadmap.

### Phase 2 — Short-term remediation: 1–3 months

1. Complete TLS, CA, SSH, VPN, code-signing, firmware, and hardware-root inventories.
2. Introduce a crypto policy and CI checks for forbidden or unreviewed algorithms.
3. Add certificate/key expiry monitoring and ownership metadata.
4. Configure verified TLS for MySQL and MongoDB with managed CA material.
5. Implement JWT key versioning, `kid`, dual verification during rotation, short token lifetimes, and current-user authorization checks.
6. Select a staging ingress and client set for hybrid TLS testing.
7. Assess signing formats and firmware update envelopes for algorithm identifiers and multiple signatures.
8. Confirm whether HSM/KMS/secure elements can store or process future PQC keys and signatures.

### Phase 3 — Medium-term migration: 3–12 months

1. Pilot vendor-supported hybrid TLS 1.3 using approved interoperability profiles.
2. Upgrade SSH and VPN gateways/clients where hybrid key exchange is production-supported.
3. Pilot ML-DSA or SLH-DSA for software and firmware signing where verifiers, HSMs, and update clients support it.
4. Deploy dual-signature verification for firmware and release artifacts where legacy devices require classical signatures.
5. Replace or update classical-only certificates and trust stores according to CA and client compatibility.
6. Add PQC algorithm telemetry, negotiation reporting, and fallback alerts.
7. Establish recovery and rollback procedures that cannot silently restore an unapproved classical-only path.

### Phase 4 — Full PQC adoption: 12–24+ months

1. Make hybrid or PQC-approved key establishment the default for supported transport paths.
2. Make ML-DSA/SLH-DSA or approved hybrid signing the default for supported releases and firmware.
3. Replace classical-only hardware roots, bootloaders, secure elements, and HSM firmware during their planned lifecycle.
4. Retire classical-only certificates, keys, algorithms, and trust anchors after an approved compatibility window.
5. Keep a controlled exception register for legacy devices and vendors, with expiration dates and compensating controls.
6. Repeat the inventory at every major release and vendor change.

---

## 8. Technical implementation guidance

### 8.1 JWT

Do not treat JWT HMAC as an RSA/ECC PQC migration target. Instead:

- Explicitly sign with the approved algorithm.
- Explicitly allow only that algorithm during verification.
- Add `kid` and key-version claims or headers.
- Store secrets in a KMS/secret manager, not ordinary deployment text.
- Rotate keys with an overlap period for verification.
- Use short expiration and refresh/revocation controls.
- Validate issuer and audience when tokens cross service boundaries.
- If public verifiability is required in the future, evaluate a versioned token envelope and standards-supported PQC signature format rather than inventing one inside `jsonwebtoken`.

### 8.2 TLS and certificates

The application should normally remain behind a controlled TLS terminator rather than implementing certificate handling directly in business code. The platform team should:

- Require TLS 1.2/1.3 according to policy, preferably TLS 1.3 for new traffic.
- Disable obsolete protocol versions and weak cipher suites.
- Inventory certificate signature algorithm, public-key algorithm, key size, issuer, expiry, SANs, and relying clients.
- Test hybrid key exchange using the actual ingress and client versions.
- Distinguish certificate authentication signatures from ephemeral key exchange: ML-KEM is used for key establishment, while ML-DSA/SLH-DSA are signature algorithms.
- Avoid enabling experimental vendor algorithms in production without interoperability and assurance review.

### 8.3 MySQL and MongoDB

Add production configuration that fails closed when TLS is unavailable. At minimum, document:

- TLS enabled state.
- Minimum protocol version.
- CA source and rotation process.
- Server identity validation behavior.
- Client certificate requirements, if mutual TLS is used.
- Managed service or proxy termination point.
- Monitoring for downgrade or certificate failures.

The actual PQC capability may be in the database service, proxy, operating-system TLS library, or cloud provider rather than in `mysql2` or Mongoose.

### 8.4 Code and firmware signing

Use a versioned signed envelope containing:

```text
artifact digest
algorithm identifier
key identifier
signature(s)
signing timestamp / validity metadata
minimum verifier version
rollback counter or anti-rollback metadata
```

For migration, support a controlled dual-signature period:

```text
legacy signature + PQC signature
```

The verifier must enforce policy, not simply accept whichever signature is easiest. If an immutable boot ROM only accepts RSA/ECDSA, software changes alone cannot make the root PQC-safe; the device lifecycle, bootloader, or hardware root must be addressed.

### 8.5 SSH and VPN

For each product, record:

- Key exchange algorithms.
- Host and user signature algorithms.
- Certificate authorities and trust stores.
- Cryptographic library and firmware versions.
- Embedded or unmanaged clients.
- Vendor-supported hybrid/PQC mode.
- Fallback behavior and downgrade protection.

Use vendor-supported hybrid modes and test the complete client fleet before disabling classical-only algorithms.

---

## 9. Evidence required to close the assessment

The following information is required before the environment can be declared PQC-ready:

### Infrastructure and network

- Public and private DNS endpoint inventory.
- Load balancer, ingress, API gateway, service mesh, and reverse proxy products/versions.
- TLS scans and certificate inventory.
- CA ownership and certificate issuance process.
- TLS policy and supported protocol/cipher/group configuration.
- MySQL and MongoDB network paths and effective TLS settings.

### Identity and secrets

- JWT consumers and token lifetime requirements.
- Secret manager/KMS/HSM inventory.
- Key rotation and revocation records.
- SSH host/user key inventory and bastion configuration.
- VPN gateway/client/product inventory.

### Software supply chain

- CI/CD systems and signing jobs.
- Release signing certificates and private-key custody.
- SBOM and dependency scan output.
- Container/base-image and operating-system cryptographic libraries.

### Firmware and hardware

- Device/SoC/TPM/HSM/secure-element inventory.
- Secure-boot root algorithms and key provisioning process.
- Bootloader and field-update capabilities.
- Firmware signature formats and rollback protection.
- Vendor end-of-support dates and hardware refresh cycles.

### Vendor management

- PQC statements and roadmaps from cloud, CA, database, network, VPN, HSM, device, and firmware vendors.
- Production support status versus experimental status.
- Required firmware or hardware upgrades.
- Interoperability and compliance constraints.

---

## 10. Final assessment statement

Based on the repository alone:

- **No direct use of RSA, ECDSA, ECC, DH, ECDH, or other quantum-vulnerable public-key algorithms was found in application source.**
- **The JWT, SHA-256, and bcrypt uses are not immediate PQC migration blockers.**
- **Transport encryption, certificates, CA chains, SSH, VPN, code signing, firmware signing, HSMs, secure boot, and vendor readiness remain unverified.**
- **The lack of those inventories is itself the highest-priority readiness gap.**
- **The application should first establish secure, explicit, and observable cryptographic configuration, then pilot vendor-supported hybrid protocols before attempting broad PQC replacement.**

A “PQC-ready” declaration should not be made until the external evidence listed in Section 9 has been collected, owners have accepted the risk matrix, and the migration pilots have demonstrated interoperability and recovery behavior.
