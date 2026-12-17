"use client";

import Link from "next/link";
import { useState } from "react";

export default function Connections({ account, items, pending }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(items);
  function finish(result) {
    const params = new URLSearchParams({ state: pending.state, ...result });
    window.location.replace(pending.redirect + "?" + params);
  }

  async function submit(id, denied = false) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/mcp", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pending ? {
          action: pending.oauth ? (denied ? "deny-oauth" : "approve-oauth") : "authorize",
          ...pending, accountId: account.id,
        } : { action: "revoke", id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (pending?.oauth) return window.location.replace(result.callback);
      if (pending) return finish({ code: result.code });
      setActive((list) => list.filter((item) => item.id !== id));
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  }

  return (
    <main className="account-page">
      <section className="account-panel">
        <Link href="/" className="gengo-logo">Gengo 語</Link>
        <h1>{pending ? "Conectar agente local?" : "Conexões MCP"}</h1>
        <strong style={{ overflowWrap: "anywhere" }}>{account.email}</strong>
        {pending ? <>
          <p>Por 30 dias o agente poderá ler, adicionar, editar e excluir conteúdos nos dois idiomas, registrar avaliações e usar sua cota de IA.</p>
          <p>Autorize apenas se você iniciou a conexão neste computador.</p>
          {!pending.oauth && <strong>Código de conexão · {pending.state.slice(0, 8)}</strong>}
          <small>Você pode revogar o acesso em Configurações → Gerenciar conexões MCP.</small>
          <button className="gengo-primary" disabled={busy} onClick={() => submit()}>Autorizar agente</button>
          <button className="gengo-secondary" disabled={busy} onClick={() => {
            if (pending.oauth) void submit(null, true);
            else finish({ error: "access_denied" });
          }}>Recusar</button>
        </> : <>
          <p role="status">{active.length ? "Agentes com acesso ao seu acervo e à cota de IA" : "Nenhuma conexão ativa."}</p>
          {active.map(({ id, created, expires }) => (
            <div key={id}>
              <strong>Gengo local · {id.slice(0, 8)}</strong>
              <small>Conectado em {new Date(created).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} (Brasília)</small>
              <small>Expira em {new Date(expires).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</small>
              <button className="gengo-secondary" disabled={busy} onClick={() => submit(id)}>Revogar acesso</button>
            </div>
          ))}
          <Link href="/japones">Voltar ao estudo</Link>
        </>}
        {error && <p className="account-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
