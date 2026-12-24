/** Folder the app is served from, such as "/ai". Empty at the root of a domain. */
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/** Path of a file in public/. Links made with next/link add the folder themselves. */
export const asset = (path: string) => `${BASE}${path}`;
/** Full address of a page, for the browser's history and links sent by email. The static build's addresses end in a slash. */
export const pageUrl = (path: string) => {
  const [page, query] = path.split('?');
  return `${location.origin}${BASE}${page}${BASE ? '/' : ''}${query ? `?${query}` : ''}`;
};
