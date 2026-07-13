import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

const encode = (value: Buffer) => value.toString("base64url");
const decode = (value: string) => Buffer.from(value, "base64url");

function encryptionKey() {
  const key = Buffer.from(env.encryptionKey, "base64");
  if (key.length !== 32) throw new Error("TOKEN_ENCRYPTION_KEY must be a 32-byte base64 value.");
  return key;
}

export function encrypt(plainText: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  return [encode(iv), encode(cipher.getAuthTag()), encode(ciphertext)].join(".");
}

export function decrypt(payload: string) {
  const [iv, tag, ciphertext] = payload.split(".");
  if (!iv || !tag || !ciphertext) throw new Error("Invalid encrypted value.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), decode(iv));
  decipher.setAuthTag(decode(tag));
  return Buffer.concat([decipher.update(decode(ciphertext)), decipher.final()]).toString("utf8");
}

export function sign(value: string) {
  const signature = createHmac("sha256", env.sessionSecret).update(value).digest("base64url");
  return value + "." + signature;
}

export function verifySignature(signedValue?: string) {
  if (!signedValue) return null;
  const separator = signedValue.lastIndexOf(".");
  if (separator < 1) return null;
  const value = signedValue.slice(0, separator);
  const signature = signedValue.slice(separator + 1);
  const expected = createHmac("sha256", env.sessionSecret).update(value).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return value;
}

export function secureRandom(size = 32) {
  return randomBytes(size).toString("base64url");
}
