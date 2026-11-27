import { authenticate, checkOrigin, logout, RequestError, routeError } from "@/lib/accounts";

export async function POST(request) {
  try {
    checkOrigin(request);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new RequestError(415, "Formato inválido.");
    const body = await request.json();
    if (body?.mode === "logout") await logout();
    else if (body?.mode === "register" || body?.mode === "login") await authenticate(request, body);
    else throw new RequestError(400, "Operação inválida.");
    return Response.json({ ok: true });
  } catch (error) {
    return routeError(error);
  }
}
