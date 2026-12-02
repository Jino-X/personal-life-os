/**
 * delete-account — permanently deletes the caller's account: files in every
 * private bucket, then the auth user (all tables cascade on user deletion).
 * Requires a valid session and an explicit confirmation phrase.
 */
import { adminClient, requireUser } from "../_shared/auth.ts";
import { handle, HttpError, json } from "../_shared/http.ts";

const BUCKETS = ["bills", "vault", "library"];
const CONFIRMATION = "DELETE MY ACCOUNT";

async function listAll(db: ReturnType<typeof adminClient>, bucket: string, prefix: string, depth = 0): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    for (const entry of data ?? []) {
      const path = `${prefix}/${entry.name}`;
      if (entry.id === null && depth < 4) paths.push(...(await listAll(db, bucket, path, depth + 1)));
      else if (entry.id !== null) paths.push(path);
    }
    if (!data || data.length < 1000) break;
  }
  return paths;
}

Deno.serve(
  handle(async (req) => {
    if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
    const user = await requireUser(req);
    const body = (await req.json().catch(() => ({}))) as { confirm?: string };
    if (body.confirm !== CONFIRMATION) throw new HttpError(400, `Type "${CONFIRMATION}" to confirm.`);

    const db = adminClient();
    let removed = 0;
    for (const bucket of BUCKETS) {
      const paths = await listAll(db, bucket, user.id);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await db.storage.from(bucket).remove(paths.slice(i, i + 100));
        if (error) throw error;
        removed += Math.min(100, paths.length - i);
      }
    }
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw error;
    return json({ ok: true, filesRemoved: removed });
  }),
);
