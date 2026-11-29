import Image from "next/image";
import Link from "next/link";
import { FREE_AI_DAILY, FREE_ITEMS, getAccount } from "@/lib/accounts";
import styles from "./home.module.css";

const repository = "https://github.com/leonardokinouchi/gengo-project";

const languages = [
  { name: "Japonês", script: "日本語", lang: "ja", href: "/japones" },
  { name: "Mandarim", script: "普通话", lang: "zh-Hans", href: "/mandarim" },
];

export default async function HomePage() {
  const account = await getAccount();
  return (
    <div className={`gengo-public ${styles.home}`}>
      <header className={styles.header}>
        <Link className={`gengo-logo ${styles.brand}`} href="/">
          <Image src="/icon-192.png" width={36} height={36} alt="" unoptimized />
          Gengo
        </Link>
        {!account && <Link className="gengo-secondary" href="/entrar">Entrar</Link>}
      </header>

      <main className={styles.content}>
        <section className={styles.hero} aria-labelledby="home-title">
          <h1 id="home-title">Um espaço para estudar idiomas.</h1>
          <p>Organize seu vocabulário, pratique a leitura e revise com flashcards. O Gengo foi pensado para qualquer idioma e hoje oferece suporte a japonês e mandarim.</p>
          <div className={styles.actions}>
            <Link className="gengo-primary" href={account ? "#idiomas" : "/cadastro"}>
              {account ? "Escolher idioma" : "Começar grátis"}
            </Link>
            <a className="gengo-secondary" href={repository}>Ver no GitHub <span aria-hidden="true">↗</span></a>
          </div>
        </section>

        <section id="idiomas" className={styles.languages} aria-labelledby="languages-title">
          <h2 id="languages-title">Idiomas disponíveis</h2>
          <ul className={styles.languageList}>
            {languages.map(({ name, script, lang, href }) => {
              const label = (
                <>
                  <span className={styles.script} lang={lang}>{script}</span>
                  <span>{name}</span>
                </>
              );

              return (
                <li key={href}>
                  {account ? (
                    <Link className={styles.language} href={href}>
                      {label}
                      <span className={styles.arrow} aria-hidden="true">→</span>
                    </Link>
                  ) : (
                    <div className={styles.language}>{label}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={styles.access} aria-label="Formas de usar o Gengo">
          <article>
            <h2>Estude gratuitamente</h2>
            <p>O plano Free inclui até {FREE_ITEMS} itens salvos e {FREE_AI_DAILY} solicitações de IA por dia. O plano Pro não tem essas cotas.</p>
          </article>
          <article>
            <h2>Rode no seu computador</h2>
            <p>O repositório é público. Consulte o código e siga as instruções para rodar o Gengo localmente sem pagar pelo aplicativo.</p>
          </article>
        </section>
      </main>
    </div>
  );
}
