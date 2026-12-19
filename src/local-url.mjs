const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function localUrl(raw, fallback = '') {
  const text = String(raw || fallback || '').trim();
  if (!text) throw new Error('Local endpoint is missing.');
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error('Local endpoint is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Local endpoint must use HTTP on this machine.');
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error('Local servers must stay on 127.0.0.1 or localhost.');
  }
  return url;
}

export function localOrigin(raw, fallback = '') {
  return localUrl(raw, fallback).origin;
}
