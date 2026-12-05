import { WorkflowBuilderPage } from "@/components/workflow-builder/workflow-builder-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkflowBuilderPage workflowId={id} />;
}
