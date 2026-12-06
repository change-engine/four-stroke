import { createLocalJWKSet, createRemoteJWKSet, decodeJwt, jwtVerify } from "jose";

import type { JSONWebKeySet, JWTPayload } from "jose";

/**
 * Whether a token was signed by an issuer this worker trusts, for an audience it serves.
 *
 * The worker reads both from two settings, as two-stroke's `jwkVerifyMulti` does, so a token
 * means the same thing to a four-stroke app as to a two-stroke API. `TOKEN_ISSUER` is a JSON
 * map of issuer to its JWKS, or to `true` for an OIDC issuer whose keys are discovered, or a
 * bare issuer string meaning the latter. `TOKEN_AUDIENCE` is a JSON list or a single audience.
 *
 * Only an issuer named in the map is ever contacted, so a forged token cannot choose where
 * this worker fetches keys from.
 */
export interface TokenTrust {
  audiences: string[];
  issuers: Record<string, JSONWebKeySet | true>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isKeySet = (value: unknown): value is JSONWebKeySet =>
  isRecord(value) && Array.isArray(value.keys);

/** The two settings, read. Anything unreadable trusts nothing rather than throwing. */
export function tokenTrust(issuer: string | undefined, audience: string | undefined): TokenTrust {
  const issuers: Record<string, JSONWebKeySet | true> = {},
    audiences: string[] = [];

  try {
    const parsed: unknown = issuer?.startsWith("{") ? JSON.parse(issuer) : null;

    if (isRecord(parsed)) {
      for (const [name, keys] of Object.entries(parsed)) {
        if (keys === true || isKeySet(keys)) issuers[name] = keys;
      }
    } else if (issuer) {
      issuers[issuer] = true;
    }
  } catch {
    // Trusts no issuer.
  }

  try {
    const parsed: unknown = audience?.startsWith("[") ? JSON.parse(audience) : audience;

    for (const entry of Array.isArray(parsed) ? parsed : [parsed]) {
      if (typeof entry === "string" && entry !== "") audiences.push(entry);
    }
  } catch {
    // Serves no audience.
  }

  return { audiences, issuers };
}

/** An OIDC issuer's keys, found through its discovery document. */
async function discoveredKeys(issuer: string): Promise<ReturnType<typeof createRemoteJWKSet>> {
  const response = await fetch(
      `${issuer}${issuer.endsWith("/") ? "" : "/"}.well-known/openid-configuration`,
    ),
    { jwks_uri: jwksUri } = await response.json<{ jwks_uri: string }>();

  return createRemoteJWKSet(new URL(jwksUri));
}

/**
 * Why a token was refused, as a short code that names the check and carries nothing from
 * the token: `issuer` (no `iss`, or one not in `TOKEN_ISSUER`), `audience-unset` (no
 * `TOKEN_AUDIENCE`), `signature`, `expired`, `claim:<name>` (an `aud`, `iss`, `iat` or
 * `nbf` that does not match), or jose's error code for anything else, such as a value
 * that is not a token. An app can return it with its 401, so a refusal says which check
 * failed without anyone reading the worker's logs.
 */
export type TokenCheck = { claims: JWTPayload } | { refused: string };

const refusalOf = (error: unknown): string => {
  const { claim, code } = (typeof error === "object" && error !== null ? error : {}) as {
    claim?: unknown;
    code?: unknown;
  };

  if (code === "ERR_JWS_SIGNATURE_VERIFICATION_FAILED") return "signature";
  if (code === "ERR_JWT_EXPIRED") return "expired";
  if (code === "ERR_JWT_CLAIM_VALIDATION_FAILED" && typeof claim === "string")
    return `claim:${claim}`;

  return typeof code === "string" ? code : "unreadable";
};

/** The token's claims if its signature, issuer, audience and expiry all check out, else
 * which of them did not. */
export async function checkedToken(token: string, trust: TokenTrust): Promise<TokenCheck> {
  try {
    const { iss } = decodeJwt(token),
      keys = iss === undefined ? undefined : trust.issuers[iss];

    if (iss === undefined || keys === undefined) return { refused: "issuer" };
    if (trust.audiences.length === 0) return { refused: "audience-unset" };

    const { payload } = await jwtVerify(
      token,
      keys === true ? await discoveredKeys(iss) : createLocalJWKSet(keys),
      // RS256 for OIDC issuers such as Auth0. ES384 and ML-DSA-87 (FIPS 204) are CNSA's signatures:
      // ECDSA on P-384 from 1.0, and the quantum-resistant ML-DSA from 2.0.
      {
        algorithms: ["RS256", "ES384", "ML-DSA-87"],
        audience: trust.audiences,
        issuer: iss,
      },
    );

    return { claims: payload };
  } catch (error) {
    return { refused: refusalOf(error) };
  }
}

/**
 * The token's claims if its signature, issuer, audience and expiry all check out, else
 * null. A token that fails any of them is treated exactly like no token.
 */
export async function verifiedClaims(token: string, trust: TokenTrust): Promise<JWTPayload | null> {
  const check = await checkedToken(token, trust);

  return "claims" in check ? check.claims : null;
}
