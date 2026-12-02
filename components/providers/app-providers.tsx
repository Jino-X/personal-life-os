"use client";

import "@/lib/zod-config";
import { ThemeProvider } from "next-themes";
import { SWRConfig } from "swr";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceWorkerRegistrar } from "@/components/providers/service-worker-registrar";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <SWRConfig
        value={{
          revalidateOnFocus: true,
          dedupingInterval: 4000,
          errorRetryCount: 2,
          keepPreviousData: true,
        }}
      >
        <TooltipProvider delayDuration={300}>
          {children}
          <Toaster position="top-center" richColors closeButton />
          <ServiceWorkerRegistrar />
        </TooltipProvider>
      </SWRConfig>
    </ThemeProvider>
  );
}
