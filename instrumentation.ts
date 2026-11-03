import type { Instrumentation } from "next";

// Errors thrown while rendering pages, in server actions and in route handlers that don't catch their own: saved
// for the operators' dashboard, with a chat alert (see lib/monitoring).
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { describeError, recordError } = await import("@/lib/monitoring/errors");
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : null;
  await recordError({ source: "server", route: request.path, method: request.method, message: `${describeError(error)} [${context.routeType}]`, digest });
};
