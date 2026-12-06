import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { checkedToken, tokenTrust, verifiedClaims } from "../src/util/token";

import type { CryptoKey, JWK } from "jose";

const ISSUER = "https://issuer.example",
  AUDIENCE = "https://app.example",
  CLAIM = "https://example.com/claim";

interface Signer {
  jwk: JWK;
  privateKey: CryptoKey;
}

async function signer(): Promise<Signer> {
  const { privateKey, publicKey } = await generateKeyPair("ES384");

  return { jwk: await exportJWK(publicKey), privateKey };
}

/** A token as a trusted issuer mints one: ES384, with its iss and aud. */
const mint = (
  key: CryptoKey,
  { aud = AUDIENCE, exp = "1h", iss = ISSUER }: { aud?: string; exp?: string; iss?: string } = {},
): Promise<string> =>
  new SignJWT({ [CLAIM]: "value" })
    .setProtectedHeader({ alg: "ES384" })
    .setIssuer(iss)
    .setAudience(aud)
    .setSubject("person-1")
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(key);

const trusting = (jwk: JWK) =>
  tokenTrust(
    JSON.stringify({ [ISSUER]: { keys: [jwk] } }),
    JSON.stringify(["https://second.example", AUDIENCE]),
  );

describe("verifiedClaims()", () => {
  it("returns the claims of a token signed by a trusted issuer for a served audience", async () => {
    const { jwk, privateKey } = await signer(),
      claims = await verifiedClaims(await mint(privateKey), trusting(jwk));

    expect(claims?.sub).toBe("person-1");
    expect(claims?.[CLAIM]).toBe("value");
  });

  it("accepts an ML-DSA-87 token from a trusted key", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ML-DSA-87"),
      kid = "0d8838df-c825-4067-91df-3ff7fdb4d493",
      token = await new SignJWT({ [CLAIM]: "value" })
        .setProtectedHeader({ alg: "ML-DSA-87", kid, typ: "JWT" })
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setSubject("person-1")
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(privateKey);

    await expect(
      verifiedClaims(token, trusting({ ...(await exportJWK(publicKey)), kid, alg: "ML-DSA-87" })),
    ).resolves.toMatchObject({ sub: "person-1" });
  });

  it.each(["ES256", "EdDSA"])("refuses a %s token, even from a trusted key", async (alg) => {
    const { privateKey, publicKey } = await generateKeyPair(alg),
      token = await new SignJWT({})
        .setProtectedHeader({ alg })
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setSubject("person-1")
        .setIssuedAt()
        .setExpirationTime("1h")
        .sign(privateKey),
      trust = trusting(await exportJWK(publicKey));

    await expect(verifiedClaims(token, trust)).resolves.toBeNull();
    await expect(checkedToken(token, trust)).resolves.toStrictEqual({
      refused: "ERR_JOSE_ALG_NOT_ALLOWED",
    });
  });

  it("refuses a token signed by any other key, even naming a trusted issuer", async () => {
    const trusted = await signer(),
      forger = await signer();

    await expect(
      verifiedClaims(await mint(forger.privateKey), trusting(trusted.jwk)),
    ).resolves.toBeNull();
  });

  it("refuses an unknown issuer, another audience, or an expired token", async () => {
    const { jwk, privateKey } = await signer(),
      trust = trusting(jwk);

    await expect(
      verifiedClaims(await mint(privateKey, { iss: "https://evil.example" }), trust),
    ).resolves.toBeNull();
    await expect(
      verifiedClaims(await mint(privateKey, { aud: "https://other.example" }), trust),
    ).resolves.toBeNull();
    await expect(verifiedClaims(await mint(privateKey, { exp: "-1m" }), trust)).resolves.toBeNull();
  });

  it("refuses an unsigned token and anything that is not a token", async () => {
    const { jwk } = await signer(),
      trust = trusting(jwk),
      body = btoa(JSON.stringify({ aud: AUDIENCE, iss: ISSUER, sub: "person-1" }))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");

    await expect(verifiedClaims(`${btoa('{"alg":"none"}')}.${body}.`, trust)).resolves.toBeNull();
    await expect(verifiedClaims("not-a-token", trust)).resolves.toBeNull();
    await expect(verifiedClaims("", trust)).resolves.toBeNull();
  });

  it("trusts nothing when the settings are missing or unreadable", async () => {
    const { jwk, privateKey } = await signer(),
      token = await mint(privateKey);

    await expect(verifiedClaims(token, tokenTrust(undefined, undefined))).resolves.toBeNull();
    await expect(verifiedClaims(token, tokenTrust("{not json", AUDIENCE))).resolves.toBeNull();
    await expect(
      verifiedClaims(token, tokenTrust(JSON.stringify({ [ISSUER]: { keys: [jwk] } }), "")),
    ).resolves.toBeNull();
  });
});

describe("tokenTrust()", () => {
  it("reads a map of issuers, a bare issuer, and an audience list or string", () => {
    expect(
      tokenTrust(
        '{"https://a.example/":true,"https://b.example":{"keys":[]},"https://c.example":3}',
        '["https://x.example","",4]',
      ),
    ).toEqual({
      audiences: ["https://x.example"],
      issuers: { "https://a.example/": true, "https://b.example": { keys: [] } },
    });
    expect(tokenTrust("https://auth.example.com/", "https://app.example.com")).toEqual({
      audiences: ["https://app.example.com"],
      issuers: { "https://auth.example.com/": true },
    });
  });
});

describe("checkedToken()", () => {
  it("names the check a refused token failed, and returns the claims of one that passed", async () => {
    const trusted = await signer(),
      forger = await signer(),
      trust = trusting(trusted.jwk),
      reason = async (token: string, given = trust) => {
        const check = await checkedToken(token, given);

        return "refused" in check ? check.refused : "ok";
      };

    await expect(reason(await mint(trusted.privateKey))).resolves.toBe("ok");
    await expect(reason(await mint(forger.privateKey))).resolves.toBe("signature");
    await expect(reason(await mint(trusted.privateKey, { exp: "-1m" }))).resolves.toBe("expired");
    await expect(
      reason(await mint(trusted.privateKey, { aud: "https://other.example" })),
    ).resolves.toBe("claim:aud");
    await expect(
      reason(await mint(trusted.privateKey, { iss: "https://evil.example" })),
    ).resolves.toBe("issuer");
    await expect(
      reason(
        await mint(trusted.privateKey),
        tokenTrust(JSON.stringify({ [ISSUER]: { keys: [trusted.jwk] } }), ""),
      ),
    ).resolves.toBe("audience-unset");
    await expect(reason("not-a-token")).resolves.toBe("ERR_JWT_INVALID");
  });
});
