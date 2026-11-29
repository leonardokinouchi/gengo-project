# Roadmap — Gengo (言語)

> **Alpha funcional.** O Gengo foi pensado para o estudo de qualquer idioma. Japonês e mandarim estão disponíveis nesta versão.

---

## Fase 1 — Suporte multi-idioma ✅ CONCLUÍDO

- [x] Tornar o modelo de dados idiom-agnóstico (campo `language`)
- [x] Adaptar labels do frontend (Hanzi vs Kanji, Pinyin vs Leitura)
- [x] Filtro de idioma no dashboard e nas listas
- [x] Criar config por idioma (`src/lib/languages/`)

## Fase 2 — Banco de dados ✅ CONCLUÍDO

- [x] Migrar de JSON pra SQLite (better-sqlite3)
- [x] Criar tabelas: `words`, `phrases`, `grammar` com campo `language`
- [x] Scripts de migração dos dados existentes (`seedFromLegacyJsonIfNeeded`)
- [x] WAL mode e foreign keys

## Fase 3 — Dicionário japonês ✅ CONCLUÍDO

- [x] Integrar JMdict (dicionário público de japonês)
- [x] Busca por kanji, kana, romaji e tradução
- [x] Parser XML completo (518 linhas)
- [x] Cache em memória com TTL

## Fase 4 — IA e geração de conteúdo ✅ CONCLUÍDO

- [x] Integrar Codex CLI para frases e OpenCode Zen para gramática em `src/lib/ai-service.js`
- [x] Gerar frases de exemplo a partir de uma palavra
- [x] Gerar frases automaticamente (modo batch)
- [x] Gerar gramática com tópicos auto ou explícitos
- [x] Anti-repetição e retry automático

## Fase 5 — Flashcards e memorização ✅ CONCLUÍDO

- [x] SRS com fases: learning → review → relearning (Anki SM-2)
- [x] Learning steps: [1, 3] dias
- [x] Leech detection (5 lapses)
- [x] Ease factor com limites (1.3 a 3.0)

## Fase 6 — Dashboard e UX (PRÓXIMO)

- [x] Redesenhar a home para desktop e celular, com acesso aos idiomas disponíveis, cadastro gratuito e link para o repositório público
- [x] Atualizar o favicon e os ícones de instalação do aplicativo
- [ ] Refatorar `LanguageStudyPage.js` (954 linhas) em componentes menores
- [ ] Dashboard detalhado com gráficos de progresso
- [ ] Histórico de revisões
- [ ] Metas de estudo diárias/semanais
- [ ] Modo offline (service worker)

## Fase 7 — Melhorias de código (PRÓXIMO)

- [ ] `writeStudyData` com `BEGIN TRANSACTION` (atomicidade)
- [ ] Validação explícita de `difficulty` no SRS
- [ ] Fixar versão do Next.js (remover `^`)
- [ ] Componentes de review/flashcard extraídos do LanguageStudyPage
- [ ] Testes automatizados

## Fase 8 — Features avançadas (FUTURO)

- [ ] Comparar palavras similares (ex: 勉強 vs 学習)
- [ ] Sugerir próximas palavras baseado no vocabulário atual
- [ ] Flashcards com áudio (TTS pra pronúncia)
- [ ] Módulo de palácio da memória
- [ ] Modo de revisão rápido (só palavras novas vs. revisão espaçada)
- [ ] Filtros e views combinadas (ex: revisar JA + ZH juntos)

---

## Notas técnicas

- **Next.js version:** 16.2.10 (App Router)
- **React:** 19.2.4
- **Tailwind:** v4
- **SQLite:** better-sqlite3 com WAL mode
- **IA:** Codex CLI para frases e OpenCode Zen com DeepSeek V4 Flash Free para gramática
- **SRS:** SM-2 com fases (learning → review → relearning)
- **Dados atuais:** ~20 palavras ZH, ~10 frases, 1 regra de gramática
