// Cloudflare Pages Function for the home route "/". On the apex it answers
// 301 to www with the query kept, as Vercel does, so X's card crawler reads the
// home at the address its og:url names. Every other request is the static page.
const APEX = "littleorgans.com";
const HOME = "https://www.littleorgans.com/";

export function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (url.hostname !== APEX || url.pathname !== "/") {
    return next();
  }
  return Response.redirect(HOME + url.search, 301);
}
