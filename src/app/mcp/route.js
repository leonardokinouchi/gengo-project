import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { agentAccount, routeError } from "@/lib/accounts";
import { mcpOrigin } from "@/lib/mcp-origin";
import { createGengoServer, readApiResponse } from "@/lib/gengo-mcp.mjs";
import * as study from "@/app/api/study-data/route";
import * as texts from "@/app/api/texts/route";
import * as translations from "@/app/api/texts/translate/route";
import * as reviews from "@/app/api/reviews/route";
import * as phrases from "@/app/api/ai/generate-phrases/route";
import * as grammar from "@/app/api/ai/generate-grammar/route";
import * as japanese from "@/app/api/dictionary/japanese/search/route";
import * as mandarin from "@/app/api/dictionary/search/route";

export const runtime = "nodejs";

// Call the same protected handlers in memory. No self-fetch or user-controlled destination.
const handlers = new Map([
  ["study-data", study], ["texts", texts], ["texts/translate", translations], ["reviews", reviews],
  ["ai/generate-phrases", phrases], ["ai/generate-grammar", grammar],
  ["dictionary/japanese/search", japanese], ["dictionary/search", mandarin],
]);

function inProcessApi(authorization, origin) {
  return async (route, method = "GET", body) => {
    const handler = handlers.get(route.split("?")[0])?.[method];
    if (!handler) throw new Error("Operação indisponível.");
    const request = new Request(origin + "/api/" + route, {
      method, headers: { authorization, origin, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
    return readApiResponse(await handler(request));
  };
}

export async function POST(request) {
  try {
    const origin = mcpOrigin(request);
    if (!agentAccount(request)) {
      return Response.json({ message: "Credencial MCP ausente, expirada ou revogada." }, {
        status: 401, headers: {
          "WWW-Authenticate": `Bearer realm="Gengo", resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const server = createGengoServer(inProcessApi(request.headers.get("authorization"), origin));
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 1024 * 1024,
    });
    try {
      await server.connect(transport);
      const response = await transport.handleRequest(request);
      response.headers.set("Cache-Control", "no-store");
      return response;
    } finally {
      await server.close();
    }
  } catch (error) {
    return routeError(error);
  }
}

// Stateless JSON responses only. No server-initiated event stream.
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
