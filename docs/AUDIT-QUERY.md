# Loading permissions to audit

> **Trust:** `educational-reference`. Builders do not fetch by default; the optional live adapter in `examples/live/chain.ts` is host-only.

| Step | Tool |
| --- | --- |
| 1. Unsent POST | `buildGetAccountRequest({ origin, account })` → `/v1/chain/get_account` |
| 2. Trust check | `chainIdMustBeWax` on a prior `get_info` for that origin |
| 3. Map body | `mapChainPermissions` (live adapter) |
| 4. Structure rules | `auditAccountPermissions` (owner/active SPF, self@active, …) |
| 5. Links | `auditLinkedActions` on `linked_actions` when the node returns them |

Family is **chain** only — not Hyperion. Custom origins stay on the chain list in [wax-public-endpoint-failover](https://github.com/pixel-journey/wax-public-endpoint-failover).

## linked_actions findings

| Link | Severity in this lab |
| --- | --- |
| Session perm → `eosio::updateauth` (etc.) | **critical** |
| Session perm → `eosio.token::transfer` | **warn** |
| Routine game action | no finding |

Remediation sketches: [session keys](https://github.com/pixel-journey/wax-wharfkit-session-keys-and-linked-permissions) · [rotation](https://github.com/pixel-journey/wax-safe-key-rotation-assistant). This auditor still does **not** broadcast `updateauth` / `unlinkauth`.

## What this page will not claim

- That every node includes `linked_actions` on `get_account`.
- A live score for a named mainnet account from this CI.
- That risk scores are on-chain enforcement.
