"use client";

import Link from "next/link";
import { useState } from "react";

export default function AccountForm({ register = false, owner = false, connecting = false }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const title = register ? "Criar conta" : "Entrar";
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, mode: register ? "register" : "login" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      if (connecting) window.location.reload();
      else window.location.assign("/japones");
    } catch (failure) {
      setError(failure.message || "Tente novamente.");
      setBusy(false);
    }
  }

  return (
    <main className="account-page">
      <form className="account-panel" onSubmit={submit}>
        <Link className="gengo-logo" href="/">Gengo 語</Link>
        <h1>{title}</h1>
        {connecting && <p>Entre para revisar as permissões do agente local. O acesso depende da sua aprovação.</p>}
        <label>E-mail<input name="email" type="email" maxLength={254} required autoComplete="email" /></label>
        <label>Senha
          <span className="password-input">
            <input name="password" type={visible ? "text" : "password"} required minLength={register ? 12 : undefined} maxLength={128}
              autoComplete={register ? "new-password" : "current-password"} aria-describedby={register ? "password-hint" : undefined} />
            <button type="button" onClick={() => setVisible(!visible)}>{visible ? "Ocultar" : "Mostrar"}</button>
          </span>
          {register && <small id="password-hint">Use pelo menos 12 caracteres.</small>}
        </label>
        {owner && <label>Código de ativação da VPS<input name="setupCode" maxLength={128} autoComplete="off" required /></label>}
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="gengo-primary" disabled={busy}>{busy ? "Aguarde…" : title}</button>
        {connecting ? <Link href="/cadastro" target="_blank">Criar conta em outra aba</Link> :
          <Link className="account-switch" href={register ? "/entrar" : "/cadastro"}>{register ? "Entrar" : "Criar conta"}</Link>}
      </form>
    </main>
  );
}
