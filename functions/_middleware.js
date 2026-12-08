// Cloudflare Pages middleware: the apex answers 301 to www for every page path, with the path and
// query kept, so there is one copy of the site and X's card crawler reads it where og:url says.
// www, the pages.dev alias and the agent paths pass through untouched. The agent paths are served
// by a separate Worker routed on both hosts; this list keeps them unredirected even where a
// request reaches Pages (/mcp does today), as the hosting runbook's host policy requires.
// _routes.json keeps static files out of Functions (they stay free and unlimited), so an apex
// asset path is served as it is; no page links to one.
const APEX = "littleorgans.com";
const WWW = "https://www.littleorgans.com";
const AGENT_PATHS = ["/connect", "/connect.txt", "/mcp", "/a2a", "/a2a/", "/_status"];

export function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (url.hostname !== APEX || AGENT_PATHS.includes(url.pathname) || url.pathname.startsWith("/.well-known/")) {
    return next();
  }
  return Response.redirect(WWW + url.pathname + url.search, 301);
}
