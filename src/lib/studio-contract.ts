/**
 * The standard contract every project gets. Photographers add their own
 * terms below it from the Contract tab. Plain-language and deliberately
 * general: photographers should review it against their own practice.
 */

export type ContractSection = { title: string; body: string };

export function standardContractSections({
  studioName,
  clientName,
}: {
  studioName: string;
  clientName: string;
}): ContractSection[] {
  return [
    {
      title: "Agreement",
      body: `This agreement is between ${studioName} (“the studio”) and ${clientName} (“the client”) for the photography and videography services described in this project: the events in the schedule, the deliverables listed, and the fees in the payment plan.`,
    },
    {
      title: "Booking and payments",
      body: "The dates are reserved once the advance is received. Remaining payments are due as per the payment plan. Final deliverables are released once the full amount has been paid.",
    },
    {
      title: "Coverage",
      body: "The studio will cover the events listed in the schedule with the agreed crew. Changes to dates, timings or venues should be shared as early as possible; extra hours or events may be charged separately.",
    },
    {
      title: "Deliverables",
      body: "The studio will deliver the items listed in the deliverables section within a reasonable time after the last event. Editing style and photo selection are at the studio's creative discretion.",
    },
    {
      title: "Usage rights",
      body: "The client may use the delivered photos and videos for personal purposes. The studio keeps copyright and may use selected work for its portfolio and promotion unless the client asks otherwise in writing.",
    },
    {
      title: "Cancellation and rescheduling",
      body: "If the client cancels, the advance is non-refundable. Rescheduling is subject to the studio's availability. If the studio cannot cover an event due to circumstances beyond its control, it will arrange a replacement or refund the amount paid for that event.",
    },
    {
      title: "Client responsibilities",
      body: "The client will share accurate event details, arrange venue permissions where needed, and make sure the crew has reasonable access, meals and breaks on long event days.",
    },
  ];
}

/** Placeholders a studio can use in its own contract template. */
export const CONTRACT_PLACEHOLDERS = {
  studio: "{studio}",
  client: "{client}",
} as const;

/** The standard contract with placeholders, as the starting template. */
export function defaultContractTemplate(): ContractSection[] {
  return standardContractSections({
    studioName: CONTRACT_PLACEHOLDERS.studio,
    clientName: CONTRACT_PLACEHOLDERS.client,
  });
}

/**
 * The contract clauses for a project: the studio's own template when it has
 * one (Settings -> Contract), otherwise the standard contract.
 */
export function contractSectionsFor({
  studioName,
  clientName,
  template,
}: {
  studioName: string;
  clientName: string;
  template?: ContractSection[] | null;
}): ContractSection[] {
  if (!template?.length) {
    return standardContractSections({ studioName, clientName });
  }
  const fill = (text: string) =>
    text
      .replaceAll(CONTRACT_PLACEHOLDERS.studio, studioName)
      .replaceAll(CONTRACT_PLACEHOLDERS.client, clientName);
  return template.map((section) => ({
    title: fill(section.title),
    body: fill(section.body),
  }));
}
