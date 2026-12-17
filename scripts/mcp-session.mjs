import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";

const directory = join(homedir(), ".gengo");
const project = createHash("sha256").update(import.meta.url).digest("hex").slice(0, 20);
const file = join(directory, project + ".json");
const secret = () => randomBytes(32).toString("base64url");

export function gengoOrigin(value = "http://localhost:3000") {
  const base = new URL(value);
  if (base.username || base.password || base.search || base.hash || base.pathname !== "/" ||
      (base.protocol !== "https:" && !(base.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)))) {
    throw new Error("Use a origem HTTPS do Gengo ou um servidor local.");
  }
  return base.origin;
}

export async function credentials() {
  const env = process.env;
  const data = env.GENGO_MCP_TOKEN
    ? { origin: env.GENGO_MCP_URL, token: env.GENGO_MCP_TOKEN }
    : JSON.parse(await readFile(file, "utf8").catch(() => {
      throw new Error("Conecte o Gengo com npm run mcp:login neste projeto.");
    }));
  if (!data.origin || !/^gm_[A-Za-z0-9_-]{43}$/.test(data.token)) throw new Error("Credencial MCP inválida.");
  return { origin: gengoOrigin(data.origin), token: data.token };
}

export async function authRequest(origin, body, token) {
  const response = await fetch(gengoOrigin(origin) + "/api/mcp", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Origin: origin, "Content-Type": "application/json",
      ...(token && { Authorization: "Bearer " + token }) },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || "Falha na autorização.");
  return result;
}

function openBrowser(url) {
  const command = process.platform === "win32" ? ["rundll32.exe", "url.dll,FileProtocolHandler"] :
    process.platform === "darwin" ? ["open"] : ["xdg-open"];
  console.log("Abra no navegador deste computador se necessário:", url);
  if (process.argv.includes("--no-open")) return;
  const child = spawn(command[0], [...command.slice(1), url], { windowsHide: true, stdio: "ignore" });
  child.on("error", () => console.error("Abra o endereço acima manualmente."));
  child.unref();
}

export async function connect(origin, open = openBrowser, timeout = 180000) {
  origin = gengoOrigin(origin);
  const state = secret();
  const verifier = secret();
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const server = createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = "127.0.0.1:" + server.address().port;
  const redirect = "http://" + host + "/callback";
  const params = new URLSearchParams({ state, challenge, redirect });
  let timer;
  try {
    const code = await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Tempo de autorização esgotado.")), timeout);
      server.on("request", (req, res) => {
        res.setHeader("Connection", "close");
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        let url;
        try { url = new URL(req.url, redirect); } catch { /* invalid callback */ }
        if (req.method !== "GET" || req.headers.host !== host || url?.origin !== "http://" + host ||
            url.pathname !== "/callback" || url.searchParams.get("state") !== state) {
          res.writeHead(400).end("Retorno inválido.");
          return;
        }
        if (url.searchParams.get("error") === "access_denied") {
          res.end("Acesso recusado. Pode fechar esta aba.");
          reject(new Error("Acesso recusado."));
          return;
        }
        const code = url.searchParams.get("code");
        if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code)) {
          res.writeHead(400).end("Código inválido.");
          return;
        }
        res.end("Autorização recebida. Confira o resultado no terminal e feche esta aba.");
        resolve(code);
      });
      Promise.resolve(open(origin + "/conexoes?" + params)).catch(reject);
    });
    const { token, expires } = await authRequest(origin, { action: "exchange", code, verifier, redirect });
    if (!/^gm_[A-Za-z0-9_-]{43}$/.test(token)) throw new Error("Credencial MCP inválida.");
    return { origin, token, expires };
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

async function main() {
  if (process.argv[2] === "logout") {
    const { origin, token } = await credentials();
    await authRequest(origin, { action: "disconnect" }, token);
    if (!process.env.GENGO_MCP_TOKEN) await unlink(file);
    console.log("Conexão MCP revogada.");
    return;
  }
  if (process.env.GENGO_MCP_TOKEN) throw new Error("Remova GENGO_MCP_TOKEN do ambiente antes de usar o login local.");
  const origin = gengoOrigin(process.argv.slice(2).find((arg) => arg !== "--no-open"));
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const previous = await readFile(file, "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (previous !== undefined) throw new Error("Use npm run mcp:logout antes de conectar novamente.");
  const grant = await connect(origin, (url) => {
    console.log("Gengo", origin, "· Código de conexão", new URL(url).searchParams.get("state").slice(0, 8));
    openBrowser(url);
  });
  try {
    await writeFile(file, JSON.stringify(grant), { mode: 0o600, flag: "wx" });
  } catch (error) {
    await authRequest(origin, { action: "disconnect" }, grant.token);
    throw error;
  }
  console.log("Gengo conectado até", new Date(grant.expires).toLocaleString("pt-BR"));
}

if (import.meta.main) main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
