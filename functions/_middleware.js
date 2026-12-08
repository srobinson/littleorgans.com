// Cloudflare Pages middleware: the apex answers 301 to www for every page path, with the path and
// query kept, so there is one copy of the site and X's card crawler reads it where og:url says.
// www and the pages.dev alias pass through untouched, and so do the agent paths. Those are served
// by a separate Worker whose routes are prefixes (/connect*, /.well-known/agent-card.json*, /a2a*,
// /_status*) on both hosts; /mcp is not routed and reaches Pages, which answers 404. Every path
// under these prefixes is left alone here too, compared without case and with repeated slashes
// folded, so /mcp/, /MCP and //mcp keep the answer they had, as the hosting runbook's host policy
// requires. _routes.json keeps static files out of Functions (they stay free and unlimited), so an
// apex asset path is served as it is; no page links to one.
const APEX = "littleorgans.com";
const WWW = "https://www.littleorgans.com";
const AGENT_PREFIXES = ["/connect", "/.well-known/", "/mcp", "/a2a", "/_status"];

function agentPath(pathname) {
  const path = pathname.toLowerCase().replace(/\/{2,}/g, "/");
  return AGENT_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (url.hostname !== APEX || agentPath(url.pathname)) {
    return next();
  }
  return Response.redirect(WWW + url.pathname + url.search, 301);
}
