import { Database } from "lucide-react";
import { BrandMark } from "@/components/layout/brand";

/** Shown when the deployment has no Supabase URL/key configured. */
export function SetupRequired() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-6 rounded-2xl border border-border bg-card p-8">
        <div className="flex items-center gap-3">
          <BrandMark className="size-10" />
          <div>
            <h1 className="text-lg font-semibold">Connect Supabase to continue</h1>
            <p className="text-sm text-muted-foreground">Personal Life OS stores everything in your own Supabase project.</p>
          </div>
        </div>
        <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Create a Supabase project and run the SQL migrations in <code>supabase/migrations</code>.</li>
          <li>
            Copy <code>.env.example</code> to <code>.env.local</code> and set{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.
          </li>
          <li>Restart the dev server (or redeploy on Vercel with the same variables).</li>
        </ol>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Database className="size-4" aria-hidden /> See README.md → “Supabase setup” for the full checklist.
        </p>
      </div>
    </main>
  );
}
