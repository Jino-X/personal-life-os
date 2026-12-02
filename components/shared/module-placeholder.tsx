import Link from "next/link";
import { Hammer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/states";

/** Temporary screen for modules delivered in a later implementation phase. */
export function ModulePlaceholder({ title, phase }: { title: string; phase: number }) {
  return (
    <div>
      <PageHeader title={title} />
      <EmptyState
        icon={Hammer}
        title={`${title} arrives in phase ${phase}`}
        description="The foundation, design system, authentication and PWA are ready. This module is built in a later phase."
        action={
          <Button asChild variant="outline" size="sm">
            <Link href="/overview">Back to overview</Link>
          </Button>
        }
      />
    </div>
  );
}
