import { Pool } from "pg";
import { env } from "@/lib/env";

const globalForDb = globalThis as unknown as { gmailSweepPool?: Pool };

export function db() {
  if (!globalForDb.gmailSweepPool) {
    globalForDb.gmailSweepPool = new Pool({
      connectionString: env.databaseUrl,
      ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined
    });
  }
  return globalForDb.gmailSweepPool;
}
