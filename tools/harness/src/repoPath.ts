// P76: the repo-relative path a GET /repo url names, decoded; null when it will not decode.
// The middleware still checks it against its allow-list.
export function repoPath(url: string | undefined): string | null {
  if (url === undefined) return null;
  try {
    return decodeURIComponent(url.split("?")[0]).replace(/^\/+/, "");
  } catch {
    return null;
  }
}
