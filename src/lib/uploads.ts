import { AwsClient } from "aws4fetch";
import { env } from "./env";

/** The private bucket holding every photo and video shared from the device (ADR 0004). Any S3-compatible one. */
const s3 = new AwsClient({
  accessKeyId: env.s3AccessKeyId,
  secretAccessKey: env.s3SecretAccessKey,
  region: env.s3Region,
  service: "s3",
});

const SIGNED_URL_SECONDS = 60 * 60;

/** Where a file lives: the bucket as a subdomain (Railway), or as the first path segment (the local server). */
function objectUrl(path: string): URL {
  const url = new URL(env.s3Endpoint);
  if (env.s3PathStyle) url.pathname = `/${env.s3Bucket}/${path}`;
  else {
    url.hostname = `${env.s3Bucket}.${url.hostname}`;
    url.pathname = `/${path}`;
  }
  return url;
}

async function signedUrl(method: "GET" | "PUT", path: string): Promise<string> {
  const url = objectUrl(path);
  url.searchParams.set("X-Amz-Expires", String(SIGNED_URL_SECONDS));
  return (await s3.sign(url, { method, aws: { signQuery: true } })).url;
}

/** A one-hour URL to read one uploaded file: for the model, or for a preview in the Panel. */
export const signedUploadUrl = (path: string) => signedUrl("GET", path);

/** A one-hour URL the Shortcut PUTs one file to. */
export const signedPutUrl = (path: string) => signedUrl("PUT", path);

export type StoredFile = { size: number; contentType: string };

/** What the bucket holds under `path`, or null when nothing is there. */
export async function storedFile(path: string): Promise<StoredFile | null> {
  const res = await s3.fetch(objectUrl(path), { method: "HEAD" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Storage lookup failed with ${res.status}`);
  return { size: Number(res.headers.get("content-length") ?? 0), contentType: res.headers.get("content-type") ?? "" };
}

export async function downloadFile(path: string): Promise<Uint8Array> {
  const res = await s3.fetch(objectUrl(path));
  if (!res.ok) throw new Error(`Storage download failed with ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

export async function putFile(path: string, bytes: Uint8Array<ArrayBuffer>, contentType: string): Promise<void> {
  const res = await s3.fetch(objectUrl(path), { method: "PUT", headers: { "content-type": contentType }, body: bytes });
  if (!res.ok) throw new Error(`Storage upload failed with ${res.status}`);
}

/** Removes files; one that is already gone is fine. */
export async function deleteFiles(paths: string[]): Promise<void> {
  for (const path of paths) {
    const res = await s3.fetch(objectUrl(path), { method: "DELETE" });
    if (!res.ok && res.status !== 404) throw new Error(`Storage delete failed with ${res.status}`);
  }
}
