function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const env = {
  databaseUrl: required("DATABASE_URL"),
  s3Endpoint: required("S3_ENDPOINT"),
  s3Region: required("S3_REGION"),
  s3Bucket: required("S3_BUCKET"),
  s3AccessKeyId: required("S3_ACCESS_KEY_ID"),
  s3SecretAccessKey: required("S3_SECRET_ACCESS_KEY"),
  /** Only the local S3 server needs it; Railway's buckets are subdomains. */
  s3PathStyle: process.env.S3_PATH_STYLE === "true",
  ingestToken: required("INGEST_TOKEN"),
  openrouterApiKey: required("OPENROUTER_API_KEY"),
  openrouterModel: required("OPENROUTER_MODEL"),
  firecrawlApiKey: required("FIRECRAWL_API_KEY"),
  apifyToken: required("APIFY_TOKEN"),
  apifyActor: required("APIFY_ACTOR"),
  cronSecret: required("CRON_SECRET"),
  resendApiKey: required("RESEND_API_KEY"),
  digestFrom: required("DIGEST_FROM"),
  panelUrl: required("PANEL_URL"),
  ownerEmail: required("OWNER_EMAIL"),
  ownerPassword: required("OWNER_PASSWORD"),
  sessionSecret: required("SESSION_SECRET"),
};
