# PQC Remediation Backlog

This is the actionable backlog extracted from `docs/PQC_READINESS_ASSESSMENT.md`.
Effort estimates are preliminary person-effort ranges and must be refined after infrastructure discovery.

| ID | Priority | Work item | Effort | Dependency / blocker | Definition of done |
|---|---|---|---:|---|---|
| PQC-01 | P0 | Build enterprise cryptographic asset inventory | 2–6 person-weeks | Production access and asset owners | TLS/certs/CAs, SSH, VPN, code signing, firmware, HSM/KMS, hardware roots, vendors, algorithms, key sizes, expiry, owners, and lead times are recorded. |
| PQC-02 | P0 | Patch current dependency vulnerabilities | 1–3 person-days + validation | Compatibility testing | MongoDB/Mongoose, body-parser/Express, and `qs` advisories are remediated; tests and `npm audit` pass. |
| PQC-03 | P0 | Enforce MySQL and MongoDB TLS | 3–10 person-days | Database certificates and topology | Production connections require TLS, validate the server identity, fail closed, and have automated integration coverage. |
| PQC-04 | P0 | Identify TLS termination and CA posture | 1–3 person-weeks | DNS/load-balancer/CA access | Every endpoint has TLS version, certificate key/signature algorithm, CA, expiry, owner, and PQC/hybrid support recorded. |
| PQC-05 | P0 | Assess firmware and secure-boot trust chains | 2–6 person-weeks for inventory | Device vendors and hardware access | Boot roots, signature algorithms, update path, rollback, recovery, secure elements, and hardware migration blockers are documented. |
| PQC-06 | P1 | Assess code-signing pipeline | 1–3 person-weeks | CI and release-owner access | Signing keys/certs, HSM/KMS custody, formats, verifiers, dual-signing capability, and rotation plan are documented. |
| PQC-07 | P1 | Assess SSH and VPN readiness | 2–5 person-weeks | Network/operations access | Products, versions, algorithms, keys/certs, clients, vendor roadmaps, and upgrade blockers are documented. |
| PQC-08 | P1 | Implement JWT key and algorithm lifecycle | 1–2 person-weeks | Token-consumer coordination | Algorithm is explicit and allowlisted; `kid`/versioning, managed secrets, rotation, revocation/current-user checks, and tests exist. |
| PQC-09 | P1 | Add crypto policy and CI controls | 1–3 person-weeks | CI/security policy owner | SBOM/dependency scans, certificate expiry alerts, secret scanning, and approved/disallowed algorithm checks run in CI. |
| PQC-10 | P1 | Pilot hybrid TLS | 2–6 person-weeks | Ingress/client/CA support | A staging path demonstrates vendor-supported TLS 1.3 hybrid key exchange, compatibility, performance, telemetry, and rollback. |
| PQC-11 | P2 | Design PQC-compatible release/firmware envelope | 3–8 person-weeks | Bootloader/hardware constraints | Versioned artifact envelope supports algorithm IDs, key IDs, dual signatures, rollback protection, recovery, and policy enforcement. |
| PQC-12 | P2 | Migrate supported TLS/SSH/VPN paths | 1–4 months | Vendor and fleet support | Approved hybrid/PQC modes are deployed by segment with compatibility and downgrade monitoring. |
| PQC-13 | P2 | Pilot ML-DSA/SLH-DSA signing | 1–3 months | HSM, bootloader, and client support | Software/firmware signature pilot works with approved libraries and verifiers, with size/performance measurements. |
| PQC-14 | P3 | Migrate hardware roots and immutable trust | 6–24+ months | Hardware/manufacturing lifecycle | Classical-only roots are upgraded, replaced, or placed under an approved time-limited exception plan. |
| PQC-15 | P3 | Decommission classical-only paths | 1–3 months per system group | Legacy clients/devices | Old keys, certificates, algorithms, and trust anchors are removed after approved compatibility evidence. |
| PQC-16 | P3 | Review password hashing hygiene | 2–5 person-days | Product compatibility | bcrypt cost and password controls are reviewed; Argon2id decision is documented separately from PQC migration. |

## Immediate next actions

- [ ] Assign owners for application, PKI, network, IAM, firmware, hardware, CI/CD, and vendor workstreams.
- [ ] Start PQC-01 with a shared inventory template.
- [ ] Run and remediate `npm audit --omit=dev` findings under PQC-02.
- [ ] Obtain effective MySQL/MongoDB TLS configuration under PQC-03.
- [ ] Identify the production TLS terminator and certificate authority under PQC-04.
- [ ] Request PQC roadmaps from all network, cloud, CA, HSM, database, VPN, and device vendors.
- [ ] Do not declare the environment PQC-ready until the external evidence gaps are closed.
