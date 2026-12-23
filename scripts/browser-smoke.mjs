import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { connect } from "./mcp-session.mjs";
import assert from "node:assert/strict";

export async function testBrowser(origin) {
  const browser = await chromium.launch({ channel: process.env.GENGO_BROWSER || "chrome" });
  try {
    const page = await browser.newPage({ baseURL: origin });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => Object.defineProperty(crypto, "randomUUID", { value: undefined }));
    await page.route("**/api/dictionary/**", (route) => route.fulfill({ json: { ok: true, results: [] } }));
    const click = (name) => page.getByRole("button", { name, exact: typeof name === "string" }).click();
    await page.goto("/cadastro");
    await page.locator("[name=email]").fill("browser@example.test");
    const password = randomUUID();
    await page.locator("[name=password]").fill(password);
    await click("Criar conta");
    await page.waitForURL("**/japones");
    await click("Palavras");
    const inputs = page.locator(".study-form input");
    await inputs.nth(0).fill("猫");
    await inputs.nth(1).fill("ねこ");
    await inputs.nth(2).fill("gato");
    await click("Adicionar palavra");
    await expect(page.getByText("Alterações salvas.")).toBeVisible();
    await click("Revisão");
    await click("Virar cartão");
    await expect(page.getByText("gato")).toBeVisible();
    const attempts = [];
    let failReviews = true;
    await page.route("**/api/reviews", async (route) => {
      attempts.push(route.request().postDataJSON());
      if (failReviews) await route.abort();
      else await route.continue();
    });
    await click(/Rever agora/);
    await expect(page.getByText("Avaliações aguardando sincronização: 1.")).toBeVisible();
    await click("Virar cartão");
    await click(/^Bom/);
    await expect(page.getByText("Revisão concluída")).toBeVisible();
    await expect(page.getByText("Avaliações aguardando sincronização: 2.")).toBeVisible();
    await expect.poll(() => attempts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(attempts.map((attempt) => attempt.eventId)).size).toBe(1);
    const pending = await page.evaluate(() => Object.keys(localStorage)
      .filter((key) => key.startsWith("gengo-review-event:")));
    expect(pending).toHaveLength(2);
    failReviews = false;
    await page.reload();
    await expect.poll(async () => {
      const response = await page.request.get("/api/study-data?language=ja");
      const { data } = await response.json();
      return data.words.find((word) => word.hanzi === "猫")?.reviewRevision;
    }).toBe(2);
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage)
      .filter((key) => key.startsWith("gengo-review-event:")).length)).toBe(0);
    const sent = [...new Map(attempts.map((attempt) => [attempt.eventId, attempt])).values()];
    expect(sent.map((attempt) => attempt.reviewRevision)).toEqual([0, 1]);
    expect(sent.map((attempt) => attempt.difficulty)).toEqual(["again", "good"]);
    await click("Palavras");
    await inputs.nth(0).fill("犬");
    await inputs.nth(1).fill("いぬ");
    await inputs.nth(2).fill("cachorro");
    const saved = page.waitForResponse((response) => response.url().endsWith("/api/study-data") &&
      response.request().method() === "PUT");
    await click("Adicionar palavra");
    const dog = (await (await saved).json()).data.words.find((word) => word.hanzi === "犬");
    await expect(inputs.first()).toHaveValue("");
    await click("Revisão");
    await click("Virar cartão");
    const concurrent = await page.request.post("/api/reviews", {
      data: { id: dog.id, reviewRevision: 0, section: "words", language: "ja", difficulty: "easy", eventId: randomUUID() },
    });
    expect(concurrent.ok()).toBeTruthy();
    await click(/^Difícil/);
    await expect(page.getByText("Revisão concluída")).toBeVisible();
    await click("Atualizar cartões");
    await expect(page.getByText("Tudo em dia")).toBeVisible();
    await page.context().clearCookies();
    await assert.rejects(connect(origin, async (url) => {
      await page.goto(url);
      await page.locator("[name=email]").fill("browser@example.test");
      await page.locator("[name=password]").fill(password);
      await click("Entrar");
      await click("Recusar");
    }), /Acesso recusado/);
    await expect(page.getByText(/Acesso recusado/)).toBeVisible();
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await page.goto("/conexoes");
    await expect(page.getByLabel("Endereço do servidor MCP")).toHaveValue(origin + "/mcp");
    await click("Copiar endereço");
    await expect(page.getByText("Endereço copiado.")).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(origin + "/mcp");
    await page.getByText("Como conectar no Codex", { exact: true }).click();
    await expect(page.getByText("Streamable HTTP", { exact: true })).toBeVisible();
    await page.getByText("Como conectar no Claude Code", { exact: true }).click();
    await expect(page.getByText("claude mcp add --transport http gengo " + origin + "/mcp")).toBeVisible();
    await expect(page.getByText("Nenhuma conexão ativa.")).toBeVisible();
    const grant = await connect(origin, async (url) => {
      await page.goto(url);
      await expect(page.getByText("browser@example.test")).toBeVisible();
      await click("Autorizar agente");
    });
    const asAgent = () => fetch(origin + "/api/study-data", {
      headers: { Authorization: "Bearer " + grant.token },
    });
    await expect(page.getByText(/Autorização recebida/)).toBeVisible();
    expect((await asAgent()).status).toBe(200);
    await page.goto("/conexoes");
    await click("Revogar acesso");
    await expect(page.getByText("Nenhuma conexão ativa.")).toBeVisible();
    expect((await asAgent()).status).toBe(401);
    await page.goto("/japones");
    await click("Gramática");
    await expect(page.locator(".study-form textarea").first()).toBeVisible();
    await click("Frases");
    await expect(page.locator(".study-form").first()).toBeVisible();
    await click("Textos");
    await click("Novo conteúdo");
    await page.getByPlaceholder(/^Titulo do/).fill("Leitura");
    await page.locator(".song-lyrics-editor").fill("猫です。");
    await click("Salvar conteudo");
    await expect(page.locator(".songs-list")).toContainText("Leitura");
    await click("Configurações");
    await expect(page.locator("#review-sound-volume")).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/mandarim");
    await click(/Menu/);
    await click("Revisão");
    await expect(page.getByText("Tudo em dia")).toBeVisible();
    expect(errors).toEqual([]);
    console.log("Browser smoke passed");
  } finally {
    await browser.close();
  }
}
