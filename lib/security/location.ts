import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { GeoPoint } from "@/lib/domain/types";
import { serverEnv } from "@/lib/env";

function encryptionKey() {
  if (!serverEnv.LOCATION_ENCRYPTION_KEY) {
    throw new Error("LOCATION_ENCRYPTION_KEY must be configured before storing coordinates.");
  }
  return createHash("sha256").update(serverEnv.LOCATION_ENCRYPTION_KEY).digest();
}

export function encryptLocation(location: GeoPoint) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(location), "utf8"),
    cipher.final(),
  ]);
  return {
    algorithm: "AES-256-GCM" as const,
    keyVersion: 1,
    ciphertext: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptLocation(payload: { algorithm?: "AES-256-GCM"; keyVersion?: number; ciphertext: string; iv: string; tag: string }) {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(payload.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8")) as GeoPoint;
}

// Other small secrets kept at rest with the same key, such as a Bluetooth session's broadcast key.
export function encryptSecret(secret: string) {
  return encryptLocation(secret as unknown as GeoPoint);
}

export function decryptSecret(payload: Parameters<typeof decryptLocation>[0]) {
  return decryptLocation(payload) as unknown as string;
}
