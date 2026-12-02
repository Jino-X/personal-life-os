"use client";

import { usePathname } from "next/navigation";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AssistantPanel } from "@/features/assistant/components/assistant-panel";
import { useAssistantStore } from "@/stores/assistant-store";

/** Global assistant: available on every screen from the floating mic button. */
export function AssistantSheet() {
  const pathname = usePathname();
  const open = useAssistantStore((s) => s.open);
  const setOpen = useAssistantStore((s) => s.setOpen);
  if (pathname.startsWith("/assistant")) return null;
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-4 sm:max-w-md">
        <SheetHeader className="p-0 pb-3">
          <SheetTitle>AI Assistant</SheetTitle>
          <SheetDescription>Voice or text · private, on-device</SheetDescription>
        </SheetHeader>
        {open && <AssistantPanel variant="sheet" autoListen />}
      </SheetContent>
    </Sheet>
  );
}
