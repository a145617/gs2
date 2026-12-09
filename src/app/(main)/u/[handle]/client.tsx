"use client";

import { useParams } from "next/navigation";
import { ProfileView } from "@/components/profile/profile-view";

export function UserPage() {
  const { handle } = useParams<{ handle: string }>();
  return <ProfileView handle={handle} />;
}
