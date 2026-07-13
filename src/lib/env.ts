const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error("Missing required environment variable: " + name);
  return value;
};

export const env = {
  appOrigin: process.env.APP_ORIGIN ?? "http://localhost:3000",
  get gmailClientId() {
    return required("GMAIL_CLIENT_ID");
  },
  get gmailClientSecret() {
    return required("GMAIL_CLIENT_SECRET");
  },
  get databaseUrl() {
    return required("DATABASE_URL");
  },
  get encryptionKey() {
    return required("TOKEN_ENCRYPTION_KEY");
  },
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  get cronSecret() {
    return required("CRON_SECRET");
  }
};

export const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.appOrigin.startsWith("https://"),
  path: "/"
};
