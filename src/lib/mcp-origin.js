import { RequestError } from "@/lib/accounts";

export function mcpOrigin(request, { navigation = false } = {}) {
  const host = request.headers.get("host");
  const configured = process.env.GENGO_ORIGIN;
  if (configured) {
    if (host !== new URL(configured).host) throw new RequestError(403, "Host inválido.");
  }
  if (!configured && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/.test(host)) {
    throw new RequestError(403, "Configure GENGO_ORIGIN para este host.");
  }
  const origin = configured || new URL(request.url).protocol + "//" + host;
  if ((request.headers.has("origin") && request.headers.get("origin") !== origin) ||
      (!navigation && request.headers.get("sec-fetch-site") === "cross-site")) {
    throw new RequestError(403, "Origem inválida.");
  }
  return origin;
}
