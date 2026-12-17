import { mcpOrigin } from "@/lib/mcp-origin";
import { beginOAuth, redeemOAuth, registerClient } from "@/lib/mcp-oauth";
import { RequestError } from "@/lib/accounts";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export async function GET(request, context) {
  try {
    if ((await context.params).action !== "authorize") return new Response(null, { status: 405 });
    const origin = mcpOrigin(request, { navigation: true });
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const id = beginOAuth(params, origin + "/mcp");
    return new Response(null, { status: 303, headers: { ...headers, Location: origin + "/conexoes?oauth=" + id } });
  } catch (error) {
    return new Response("Solicitação de autorização inválida.", { status: error instanceof RequestError ? error.status : 500, headers });
  }
}

export async function POST(request, context) {
  const { action } = await context.params;
  try {
    if (action !== "register" && action !== "token") return new Response(null, { status: 405 });
    const origin = mcpOrigin(request);
    const type = request.headers.get("content-type")?.split(";")[0];
    if (type !== (action === "register" ? "application/json" : "application/x-www-form-urlencoded")) {
      throw new RequestError(400, "Formato inválido.");
    }
    const raw = await request.text();
    if (raw.length > 8192) throw new RequestError(400, "Solicitação muito grande.");
    if (action === "register") return Response.json(registerClient(JSON.parse(raw)), { status: 201, headers });
    return Response.json(redeemOAuth(Object.fromEntries(new URLSearchParams(raw)), origin + "/mcp"), { headers });
  } catch (error) {
    const status = error instanceof RequestError ? error.status : error instanceof SyntaxError ? 400 : 500;
    return Response.json({ error: status === 500 ? "server_error" : action === "token" ? "invalid_grant" : "invalid_client_metadata" },
      { status, headers });
  }
}
