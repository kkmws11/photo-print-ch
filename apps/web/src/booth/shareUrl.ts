/**
 * Build the link that gets encoded into the download QR code.
 *
 * The API builds its share URL from PUBLIC_BASE_URL, never from the Host header
 * it receives, so the path it returns is the only trustworthy part. The origin
 * is always taken from the address currently open in the browser: that keeps the
 * QR code working while an operator previews the booth on their laptop through
 * a different hostname than the one guests will use.
 */
export const buildShareUrl = (publicUrl: string | undefined, publicToken: string, origin: string): string => {
  if (publicUrl) {
    try {
      const parsedPublic = new URL(publicUrl);
      const isLocalOrigin = origin.includes('localhost') || origin.includes('127.0.0.1');
      const isPublicExternal = !parsedPublic.hostname.includes('localhost') && !parsedPublic.hostname.includes('127.0.0.1');
      if (isLocalOrigin && isPublicExternal) {
        return publicUrl;
      }
    } catch {
      // ignore
    }
  }
  const path = publicUrl
    ? new URL(publicUrl, origin).pathname
    : `/p/${encodeURIComponent(publicToken)}`;
  return `${origin}${path}`;
};