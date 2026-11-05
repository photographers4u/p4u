"use client";

import type * as React from "react";
import { apiClient } from "@/lib/api-client";
import { ConfirmAction } from "./confirm-action";

export function DeleteMemberButton({
  id,
  name,
  trigger,
}: {
  id: string;
  name: string;
  trigger: React.ReactNode;
}) {
  return (
    <ConfirmAction
      trigger={trigger}
      title={`Remove ${name}?`}
      description="They'll be taken off every event crew and unassigned from enquiries. This can't be undone."
      confirmLabel="Remove"
      success={`${name} removed`}
      request={() => apiClient.studio.members[":id"].$delete({ param: { id } })}
    />
  );
}
