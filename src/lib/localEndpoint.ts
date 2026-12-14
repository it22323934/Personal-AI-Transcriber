export function normalizeLocalEndpoint(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('Enter a valid local server URL, such as http://localhost:8000/v1.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTP(S) server URL without a username, password, query, or fragment.');
  }
  return url.toString().replace(/\/+$/, '');
}

export async function requestLocalEndpointPermission(endpoint: string): Promise<void> {
  await requestLocalEndpointPermissions([endpoint]);
}

export async function requestLocalEndpointPermissions(endpoints: string[]): Promise<void> {
  const urls = endpoints.map((endpoint) => new URL(normalizeLocalEndpoint(endpoint)));
  const origins = [...new Set(urls.map((url) => `${url.origin}/*`))];
  if (!origins.length || (await chrome.permissions.contains({ origins }))) return;
  if (!(await chrome.permissions.request({ origins }))) {
    throw new Error(`TORU needs permission to connect to ${urls.map((url) => url.origin).join(', ')} for local AI.`);
  }
}
