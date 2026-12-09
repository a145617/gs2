"use client";

import { useParams } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { EventView } from "@/components/event/event-view";

/** これまでのモザイクアート */
export function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <PageHeader title="モザイクアート" />
      <EventView eventId={id} showCamera={false} />
    </div>
  );
}
