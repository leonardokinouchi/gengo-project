import Link from "next/link";

const LANGUAGE_CARDS = [
  {
    href: "/mandarim",
    seal: "\u6c49",
    name: "Mandarim",
    status: "Disponível agora",
    description:
      "Construa vocabulário, salve frases e revise o que realmente faz parte da sua rotina.",
    highlights: ["CC-CEDICT", "Flashcards SRS", "Frases com IA"],
  },
  {
    href: "/japones",
    seal: "\u65e5",
    name: "Japonês",
    status: "Disponível agora",
    description:
      "Leia textos reais, encontre formas no JMdict e transforme kanji em contexto de estudo.",
    highlights: ["JMdict", "Kanji e leitura", "Textos reais"],
  },
];

const STUDY_STEPS = [
  {
    number: "01",
    title: "Escolha um idioma",
    text: "Cada idioma tem seu próprio espaço, dicionário e ritmo de estudo.",
  },
  {
    number: "02",
    title: "Colecione contexto",
    text: "Adicione palavras, frases, gramática ou um texto que você quer entender.",
  },
  {
    number: "03",
    title: "Volte no momento certo",
    text: "A revisão espaçada organiza a próxima sessão sem depender da memória do dia.",
  },
];

function LanguageCard({ card }) {
  return (
    <Link href={card.href} className="language-card">
      <div className="language-card-topline">
        <p className="eyebrow">{card.status}</p>
        <div className="language-card-seal" aria-hidden="true">{card.seal}</div>
      </div>
      <h2>{card.name}</h2>
      <p className="language-card-description">{card.description}</p>
      <div className="language-card-tags">
        {card.highlights.map((highlight) => (
          <span key={highlight}>{highlight}</span>
        ))}
      </div>
      <div className="language-card-footer">
        <span>Abrir espaço de estudo</span>
        <span className="language-card-arrow" aria-hidden="true">↗</span>
      </div>
    </Link>
  );
}

export default function HomePage() {
  return (
    <main className="ancient-page app-page home-page min-h-screen px-4 py-5 sm:px-8 sm:py-8">
      <div className="app-container mx-auto flex w-full max-w-6xl flex-col gap-6">
        <nav className="home-nav" aria-label="Navegação principal">
          <Link href="/" className="brand-lockup" aria-label="Gengo, início">
            <span className="brand-mark" aria-hidden="true">語</span>
            <span><strong>Gengo</strong><small>estúdio de idiomas</small></span>
          </Link>
          <div className="home-nav-links">
            <a href="#idiomas">Idiomas</a>
            <a href="#metodo">Método</a>
            <Link href="/mandarim" className="home-nav-cta">Começar agora <span aria-hidden="true">↗</span></Link>
          </div>
        </nav>
        <header className="hero-banner home-hero rounded-[2rem] p-7 sm:p-10">
          <div className="home-hero-topline">
            <p className="home-brand">Seu material, no centro do estudo</p>
            <span className="home-live-status"><i aria-hidden="true" /> 2 idiomas ativos</span>
          </div>
          <div className="seal-mark">{"\u8a9e"}</div>
          <div className="home-hero-copy">
            <p className="eyebrow">Estudo com intenção</p>
            <h1>Aprenda com o que você já quer entender.</h1>
            <p>
              Um lugar calmo para guardar palavras, encontrar contexto e voltar para a revisão
              no momento certo.
            </p>
          </div>
          <div className="home-hero-actions">
            <Link href="/mandarim" className="btn-primary">Começar pelo mandarim <span aria-hidden="true">↗</span></Link>
            <Link href="/japones" className="btn-ghost">Explorar japonês</Link>
          </div>
          <div className="home-hero-facts">
            <span>2 módulos ativos</span>
            <span>SQLite local</span>
            <span>Revisão espaçada</span>
          </div>
          <aside className="home-focus-card" aria-label="Resumo do método de estudo">
            <div className="home-focus-card-header">
              <span>Seu ciclo de estudo</span>
              <span>Hoje</span>
            </div>
            <div className="home-focus-ring"><strong>15</strong><span>minutos</span></div>
            <div className="home-focus-flow">
              <div><i>01</i><span><strong>Descubra</strong><small>em um texto real</small></span></div>
              <div><i>02</i><span><strong>Guarde</strong><small>com contexto</small></span></div>
              <div><i>03</i><span><strong>Revise</strong><small>no tempo certo</small></span></div>
            </div>
          </aside>
        </header>

        <section id="idiomas" className="home-language-layout" aria-labelledby="language-heading">
          <div className="home-section-heading">
            <div>
              <p className="eyebrow">Sua estante</p>
              <h2 id="language-heading">Escolha onde continuar</h2>
            </div>
            <p>O mesmo método, adaptado para cada idioma.</p>
          </div>
          <div className="home-language-grid">
            {LANGUAGE_CARDS.map((card) => (
              <LanguageCard key={card.name} card={card} />
            ))}
          </div>

          <aside className="home-info-card">
            <div>
              <p className="eyebrow">A ideia do Gengo</p>
              <h2>Menos painel. Mais prática.</h2>
              <p>
                A interface acompanha o seu material em vez de pedir que você se adapte a um
                sistema genérico de estudos.
              </p>
            </div>
            <div className="home-info-list">
              <div><span>01</span><strong>Contexto antes da coleção</strong></div>
              <div><span>02</span><strong>Revisão sem surpresa</strong></div>
              <div><span>03</span><strong>Um espaco por idioma</strong></div>
            </div>
          </aside>
        </section>

        <section id="metodo" className="home-method" aria-labelledby="method-heading">
          <div className="home-section-heading">
            <div>
              <p className="eyebrow">Como funciona</p>
              <h2 id="method-heading">Um fluxo simples para estudar melhor</h2>
            </div>
          </div>
          <div className="home-method-grid">
            {STUDY_STEPS.map((step) => (
              <article key={step.number} className="home-method-step">
                <span>{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>
        <footer className="home-footer">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">語</span>
            <span><strong>Gengo</strong><small>aprenda no seu ritmo</small></span>
          </div>
          <p>Feito para transformar curiosidade em prática contínua.</p>
        </footer>
      </div>
    </main>
  );
}
