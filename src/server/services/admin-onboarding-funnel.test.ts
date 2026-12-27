import { beforeEach, describe, expect, it } from "vitest";
import { parseTrafficFilters } from "@/lib/traffic-filters";
import { collections } from "@/server/db";
import {
  getTrafficJourneys,
  pageGroup,
} from "@/server/services/admin-journeys";
import { getOnboardingFunnel } from "@/server/services/admin-onboarding-funnel";
import { getTrafficTotals } from "@/server/services/admin-site-analytics";

const DAY = 24 * 60 * 60 * 1000;
const filters = parseTrafficFilters({ range: "30d" });
const ago = (days: number) => new Date(Date.now() - days * DAY);
const loose = { bypassDocumentValidation: true };

// Only the fields the reports read.
// biome-ignore lint/suspicious/noExplicitAny: partial documents
const doc = (value: Record<string, unknown>) => value as any;

async function addListing(id: string, step: number, status: string, idle = 1) {
  await collections.photographer.insertOne(
    doc({
      _id: id,
      userId: `user-${id}`,
      name: id,
      onboardingStep: step,
      status,
      createdAt: ago(20),
      updatedAt: ago(idle),
    }),
    loose,
  );
}

async function addVisit(
  id: string,
  paths: string[],
  { engagedMs = 5000, device = "desktop", userId = null as string | null } = {},
) {
  await collections.siteSession.insertOne(
    doc({
      _id: `s-${id}`,
      visitorId: id,
      userId,
      isNewVisitor: true,
      startedAt: ago(2),
      lastSeenAt: ago(2),
      pageviews: paths.length,
      engagedMs,
      device: { type: device },
    }),
    loose,
  );
  await collections.sitePageview.insertMany(
    paths.map((path, index) =>
      doc({
        _id: `${id}-${index}`,
        anonymous: false,
        sessionId: `s-${id}`,
        visitorId: id,
        path,
        createdAt: new Date(ago(2).getTime() + index * 1000),
        engagedMs: 1000,
      }),
    ),
    loose,
  );
}

beforeEach(async () => {
  await Promise.all(
    [
      collections.photographer,
      collections.studio,
      collections.user,
      collections.siteSession,
      collections.sitePageview,
      collections.staffActivity,
    ].map((collection) => collection.deleteMany({})),
  );
});

describe("photographer onboarding funnel", () => {
  it("counts each stage and separates in progress from abandoned", async () => {
    await addListing("approved", 5, "approved");
    await addListing("waiting", 5, "submitted");
    await addListing("active", 1, "draft", 1);
    await addListing("gone", 3, "draft", 12);
    await collections.user.insertOne(
      doc({ _id: "new", role: "photographer", email: "new@example.com" }),
      loose,
    );
    await collections.studio.insertOne(
      doc({ _id: "st", ownerId: "new", name: "New", createdAt: ago(10) }),
      loose,
    );

    const data = await getOnboardingFunnel(filters);

    expect(data.steps.map((step) => step.value)).toEqual([5, 4, 3, 3, 2, 2, 1]);
    expect(data).toMatchObject({
      started: 5,
      submitted: 2,
      approved: 1,
      inProgress: 1,
      abandoned: 2,
    });
    expect(
      data.unfinished.find((person) => person.id === "gone")?.stoppedBefore,
    ).toBe("Uploaded sample photos");
  });

  it("leaves out imported and staff-created profiles", async () => {
    await addListing("imported", 1, "approved");
    await addListing("by-staff", 5, "approved");
    await collections.staffActivity.insertOne(
      doc({
        _id: "a",
        action: "photographer_created",
        photographerId: "by-staff",
        createdAt: ago(20),
      }),
      loose,
    );
    expect((await getOnboardingFunnel(filters)).started).toBe(0);
  });
});

describe("visits that count", () => {
  it("drops staff and automated browsers but keeps quick phone visits", async () => {
    await collections.user.insertOne(
      doc({ _id: "boss", role: "admin", email: "boss@example.com" }),
      loose,
    );
    await addVisit("customer", ["/", "/p/a"]);
    await addVisit("phone", ["/"], { engagedMs: 0, device: "mobile" });
    await addVisit("crawler", ["/"], { engagedMs: 0 });
    await addVisit("staff", ["/", "/p/a"], { userId: "boss" });
    expect((await getTrafficTotals(filters)).visitors).toBe(2);
  });

  it("reports where people go next and where they leave", async () => {
    await addVisit("one", ["/", "/p/a"]);
    await addVisit("two", ["/", "/p/b"]);
    await addVisit("three", ["/"]);
    const { pages, totalExits } = await getTrafficJourneys(filters);
    expect(totalExits).toBe(3);
    expect(pages.find((row) => row.page === "Home and search")).toMatchObject({
      views: 3,
      exits: 1,
      next: [{ page: "Photographer profile", views: 2 }],
    });
  });

  it("groups similar pages", () => {
    expect(pageGroup("/p/someone")).toBe("Photographer profile");
    expect(pageGroup("/privacy-policy")).toBe("/privacy-policy");
  });
});
