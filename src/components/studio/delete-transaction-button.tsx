"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { ConfirmAction } from "./confirm-action";

export function DeleteTransactionButton({ id }: { id: string }) {
  return (
    <ConfirmAction
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Delete transaction"
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 />
        </Button>
      }
      title="Delete this entry?"
      description="It's removed from your books and every total updates."
      success="Entry deleted"
      request={() => apiClient.studio.finance[":id"].$delete({ param: { id } })}
    />
  );
}
