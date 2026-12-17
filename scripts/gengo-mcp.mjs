import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createGengoServer, readApiResponse } from "../src/lib/gengo-mcp.mjs";
import { credentials } from "./mcp-session.mjs";

async function request(route, method = "GET", body) {
  const { origin, token } = await credentials();
  const response = await fetch(origin + "/api/" + route, {
    method, redirect: "error", signal: AbortSignal.timeout(90000),
    headers: { Authorization: "Bearer " + token, Origin: origin, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401) throw new Error("Acesso expirado ou revogado. Execute npm run mcp:logout e npm run mcp:login.");
  return readApiResponse(response);
}

const server = createGengoServer(request);
await server.connect(new StdioServerTransport());
