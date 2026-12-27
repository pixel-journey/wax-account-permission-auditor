/**
 * Unsent get_account request + linked_actions danger rules.
 * Does not fetch. Does not broadcast updateauth.
 */

export const WAX_MAINNET_CHAIN_ID =
  "1064487b3cd1a897ce03ae5b6a865651747e2e152090f99c1d19d44e01aea5a4";

const NAME = /^(?!.*\.\.)(?!\.)(?!.*\.$)[a-z1-5.]{1,12}$/;

export type UnsentPost = {
  method: "POST";
  url: string;
  body: { account_name: string };
  family: "chain";
  executed: false;
};

export type LinkedActionRow = {
  account: string;
  /** Permission that is linked (e.g. gameplay) */
  requirement: string;
  /** Contract code */
  code: string;
  /** Action type */
  type: string;
};

export type LinkFinding = {
  id: string;
  severity: "critical" | "warn" | "info";
  message: string;
  recommendation: string;
};

function fail(reason: string): { ok: false; reason: string } {
  return { ok: false, reason };
}

export function buildGetAccountRequest(input: {
  origin: string;
  account: string;
}): { ok: false; reason: string } | { ok: true; request: UnsentPost } {
  if (!NAME.test(input.account)) return fail("account must be an Antelope name");
  let base: URL;
  try {
    base = new URL(input.origin);
  } catch {
    return fail("origin must be an https URL");
  }
  if (base.protocol !== "https:" || base.pathname !== "/") {
    return fail("origin must be https with no path");
  }
  return {
    ok: true,
    request: {
      method: "POST",
      url: new URL("/v1/chain/get_account", base).toString(),
      body: { account_name: input.account },
      family: "chain",
      executed: false,
    },
  };
}

/** Host must verify get_info.chain_id before trusting the body. */
export function chainIdMustBeWax(chainId: string): boolean {
  return chainId === WAX_MAINNET_CHAIN_ID;
}

const DANGER_LINKS = new Set([
  "eosio::updateauth",
  "eosio::deleteauth",
  "eosio::linkauth",
  "eosio::unlinkauth",
  "eosio.token::transfer",
]);

/**
 * linked_actions from get_account (when present) — flag session permissions
 * that can still move tokens or change authority.
 */
export function auditLinkedActions(
  account: string,
  rows: LinkedActionRow[]
): LinkFinding[] {
  const findings: LinkFinding[] = [];
  for (const row of rows) {
    if (row.account !== account) continue;
    const key = `${row.code}::${row.type}`;
    if (row.requirement === "owner" || row.requirement === "active") {
      // linkauth on owner/active is unusual for disposable keys but may be stock
      if (DANGER_LINKS.has(key)) {
        findings.push({
          id: `link-danger-${row.requirement}-${key}`,
          severity: "critical",
          message: `${row.requirement} is linked to ${key}`,
          recommendation:
            "Authority-changing or unrestricted transfer links on root permissions are high impact.",
        });
      }
      continue;
    }
    // custom / session permission
    if (DANGER_LINKS.has(key)) {
      findings.push({
        id: `session-link-${row.requirement}-${key}`,
        severity: key.includes("updateauth") ? "critical" : "warn",
        message: `Permission ${row.requirement} is linked to ${key}`,
        recommendation:
          key === "eosio.token::transfer"
            ? "Disposable session keys should not receive unrestricted transfer; see session-keys lab."
            : "Do not link updateauth/deleteauth/linkauth to a dApp session permission.",
      });
    }
  }
  return findings;
}

export function auditDoesNotBroadcast(): true {
  return true;
}
