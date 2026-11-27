import Link from "next/link";
import { FREE_AI_DAILY, FREE_ITEMS, getAccount } from "@/lib/accounts";

export default async function HomePage() {
  const account = await getAccount();
  return (
    <main className="gengo-public">
      <header className="public-nav">
        <Link className="gengo-logo" href="/">Gengo 語</Link>
        <Link className="gengo-secondary" href={account ? "/japones" : "/entrar"}>{account ? "Área de estudo" : "Entrar"}</Link>
      </header>
      <section className="public-hero">
        <h1>Estude japonês e mandarim</h1>
        <p>Vocabulário, leitura e revisão espaçada.</p>
        <Link className="gengo-primary" href={account ? "/japones" : "/cadastro"}>{account ? "Continuar estudando" : "Criar conta"}</Link>
        <div className="public-sample">
          <strong lang="ja">日本語</strong><span lang="ja">にほんご</span><span>Japonês</span>
        </div>
      </section>
      <section className="public-plans" aria-label="Planos">
        <article><h2>Free</h2><p>Até {FREE_ITEMS} itens salvos e {FREE_AI_DAILY} solicitações de IA por dia.</p></article>
        <article><h2>Pro</h2><p>Sem limites do Gengo para itens salvos e solicitações de IA.</p></article>
      </section>
    </main>
  );
}
