/**
 * Short, safe reason for a failed Gemini call, e.g. "403 PERMISSION_DENIED API_KEY_SERVICE_BLOCKED"
 * or "429 RESOURCE_EXHAUSTED". Only status codes and Google's error codes: never the key, and not
 * the free-text message (it can include the Google Cloud project number).
 */
export class GeminiError extends Error {}

export async function geminiFailure(res: Response): Promise<GeminiError> {
  const body = (await res.json().catch(() => null)) as {
    error?: { status?: string; details?: { reason?: string }[] };
  } | null;
  const reason = body?.error?.details?.find((d) => d.reason)?.reason;
  return new GeminiError([res.status, body?.error?.status, reason].filter(Boolean).join(" "));
}

export function describeGeminiError(err: unknown): string {
  if (err instanceof GeminiError) return err.message;
  if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) return "timed out";
  if (err instanceof SyntaxError) return "unreadable reply";
  return err instanceof Error ? err.message.slice(0, 60) : "unknown error";
}
