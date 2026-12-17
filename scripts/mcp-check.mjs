import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { credentials } from "./mcp-session.mjs";

const client = new Client({ name: "gengo-check", version: "1" });
try {
  const { origin, token } = await credentials();
  const endpoint = new URL("/mcp", origin);
  await client.connect(new StreamableHTTPClientTransport(endpoint, {
    requestInit: { redirect: "error", headers: { Authorization: "Bearer " + token } },
  }));
  const { tools } = await client.listTools();
  const result = await client.callTool({ name: "overview", arguments: { language: "ja", limit: 1 } });
  if (result.isError || !JSON.parse(result.content[0].text).counts) throw new Error("Falha na consulta.");
  console.log(endpoint.href, "·", tools.length, "ferramentas · overview OK");
} catch {
  console.error("Não foi possível consultar /mcp. Verifique o servidor e a autorização de npm run mcp:login.");
  process.exitCode = 1;
} finally {
  await client.close();
}
