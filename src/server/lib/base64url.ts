// Base64url codec for signed-state payloads (GSC OAuth state, WordPress
// one-click authorize state). Workers have btoa/atob but no Buffer, and the
// URL-safe alphabet has to be applied by hand.

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

// Returns Uint8Array<ArrayBuffer> (not the wider ArrayBufferLike) so the result
// is assignable to BufferSource for crypto.subtle calls.
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = `${value}${"=".repeat((4 - (value.length % 4)) % 4)}`;
  const binary = atob(padded.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
