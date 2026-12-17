import { checkOrigin, getAccount, RequestError, routeError } from "@/lib/accounts";
import { authorize, disconnect, exchange, revoke } from "@/lib/mcp-auth";
import { finishOAuth } from "@/lib/mcp-oauth";

async function handle(request) {
  checkOrigin(request);
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new RequestError(415, "Use JSON.");
  }
  const body = await request.json();
  if (body?.action === "exchange") return exchange(body);
  if (body?.action === "disconnect") return disconnect(request);

  // Only an interactive web session can approve access or manage other connections.
  if (!request.headers.get("origin") || request.headers.has("authorization")) {
    throw new RequestError(403, "Use o painel do Gengo.");
  }
  const account = await getAccount();
  if (!account) throw new RequestError(401, "Entre novamente no Gengo.");
  if (body?.action === "approve-oauth" || body?.action === "deny-oauth") return finishOAuth(account, body);
  if (body?.action === "authorize") return authorize(account, body);
  if (body?.action === "revoke") return revoke(account, body.id);
  throw new RequestError(400, "Operação inválida.");
}

export async function POST(request) {
  try {
    return Response.json(await handle(request), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return routeError(error);
  }
}
