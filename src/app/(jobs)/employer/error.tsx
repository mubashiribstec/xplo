"use client";

import { SegmentError } from "@/components/ui/segment-states";

export default function Error({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return <SegmentError error={error} retry={unstable_retry} homeHref="/me/employer" homeLabel="Employer home" />;
}
