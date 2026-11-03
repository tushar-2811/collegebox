// Sends a short message to the operators' chat (Slack, Discord or Google Chat incoming webhook, set as
// ALERT_WEBHOOK_URL). Does nothing when no webhook is set. Never throws: alerting must not break the request it is
// reporting on.
export function alertsConfigured() {
  return isWebhook(process.env.ALERT_WEBHOOK_URL);
}

function isWebhook(value: string | undefined): value is string {
  try { return new URL(value ?? "").protocol === "https:"; } catch { return false; }
}

export async function sendAlert(text: string) {
  const url = process.env.ALERT_WEBHOOK_URL;
  if (!isWebhook(url)) return false;
  const environment = process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "unknown";
  const message = `CollegeBox (${environment}): ${text}`.slice(0, 1800);
  try {
    // Slack and Google Chat read `text`, Discord reads `content`.
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: message, content: message }), signal: AbortSignal.timeout(5000) });
    return response.ok;
  } catch {
    return false;
  }
}
