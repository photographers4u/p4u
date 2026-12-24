import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { DeliveryEditor } from "@/components/deliveries/delivery-editor";
import { collections } from "@/server/db";
import { getStudioPageContext } from "@/server/services/studio";
import { getDelivery } from "@/server/services/studio-delivery";

export const metadata: Metadata = { title: "Edit deliverables page" };

export default async function StudioDeliveryEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { user, studio } = await getStudioPageContext(
    await headers(),
    "production.manage",
  );
  const { id } = await params;
  const delivery = await getDelivery(user.id, id).catch(() => null);

  if (!delivery) notFound();

  const project = await collections.studioProject.findOne(
    { _id: delivery.projectId, studioId: studio.id },
    { projection: { name: 1 } },
  );

  return (
    <DeliveryEditor
      delivery={{
        id: delivery.id,
        slug: delivery.slug,
        name: delivery.name,
        status: delivery.status,
        theme: delivery.theme,
        design: delivery.design,
        blocks: delivery.blocks,
        password: delivery.password,
      }}
      studioName={studio.name}
      project={project ? { id: project._id, name: project.name } : null}
    />
  );
}
