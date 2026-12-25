export function isSafeExternalUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;

  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}
