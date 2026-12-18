import { mcpOrigin } from "@/lib/mcp-origin";
import { routeError } from "@/lib/accounts";

export function GET(request) {
  try {
    const origin = mcpOrigin(request);
    const path = new URL(request.url).pathname;
    if (["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"].includes(path)) {
      return Response.json({ resource: origin + "/mcp", authorization_servers: [origin],
        bearer_methods_supported: ["header"], scopes_supported: ["gengo:study"] });
    }
    if (path !== "/.well-known/oauth-authorization-server") return new Response(null, { status: 404 });
    return Response.json({
      issuer: origin, authorization_endpoint: origin + "/oauth/authorize",
      authorization_response_iss_parameter_supported: true,
      token_endpoint: origin + "/oauth/token", registration_endpoint: origin + "/oauth/register",
      response_types_supported: ["code"], grant_types_supported: ["authorization_code"],
      token_endpoint_auth_methods_supported: ["none"], code_challenge_methods_supported: ["S256"],
      scopes_supported: ["gengo:study"],
    });
  } catch (error) {
    return routeError(error);
  }
}
