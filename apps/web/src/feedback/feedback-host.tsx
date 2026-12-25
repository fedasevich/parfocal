import { useMatches } from "@tanstack/react-router";
import { Suspense } from "react";
import { lazyPart } from "../shell/lazy-part.ts";
import { closeFeedback, feedbackRoute, useFeedbackOpen } from "./feedback-state.ts";

const FeedbackFlow = lazyPart(() => import("./feedback-flow.tsx"));

export function FeedbackHost() {
  const route = useMatches({ select: feedbackRoute });
  return useFeedbackOpen() ? (
    <Suspense fallback={null}>
      <FeedbackFlow route={route} onClose={closeFeedback} />
    </Suspense>
  ) : null;
}
