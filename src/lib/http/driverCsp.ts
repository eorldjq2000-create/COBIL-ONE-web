export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

export function buildDriverCsp(nonce: string): string {
  return `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
}

export function classifyDriverPath(pathname: string): 'PAGE' | 'PASS' | null {
  if (pathname === '/driver' || pathname === '/driver/') {
    return 'PAGE';
  }
  if (pathname.startsWith('/driver/')) {
    return 'PASS';
  }
  return null;
}
