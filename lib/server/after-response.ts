import "server-only";
import { after } from "next/server";

// Runs a task after the response is sent; outside a request (scripts, tests) it simply runs now. Failures are logged,
// never surfaced: the work the person asked for is already done.
export function afterResponse(task: () => Promise<unknown>, label: string) {
  const run = () => task().then(() => undefined, (error) => console.error(label, error));
  try {
    after(run);
  } catch {
    void run();
  }
}
