# Módulo Palácio da Memória — Requisitos

## Visão Geral

O Palácio da Memória é uma técnica mnemônica onde o estudante associa palavras e frases a locais específicos dentro de um espaço mental familiar (um "palácio"). Este módulo permite criar, organizar e revisar palácios dentro do Gengo.

## Conceito

- **Palácio:** Um espaço mental definido pelo usuário (ex: "Minha Casa", "Escola", "Trabalho"). Cada palácio tem um nome, descrição e idioma associado.
- **Cômodo/Estação:** Um local dentro do palácio (ex: "Cozinha", "Sala", "Quarto"). Ordem importa para a navegação e revisão.
- **Item:** Uma palavra, frase ou regra de gramática vinculada a um cômodo específico. O item pode ter uma imagem/emoji associada para reforço visual.

## Funcionalidades

### 1. CRUD de Palácios

- Criar palácio com nome, descrição e idioma (zh/ja)
- Listar palácios do usuário
- Editar nome/descrição
- Excluir palácio (com confirmação)

### 2. CRUD de Cômodos

- Criar cômodo dentro de um palácio (nome, ordem, emoji/icon)
- Listar cômodos de um palácio (ordenados)
- Reordenar cômodos (drag & drop ou botões)
- Editar/excluir cômodo

### 3. Vinculação de Itens

- Vincular palavras existentes no Gengo a um cômodo
- Vincular frases existentes a um cômodo
- Vincular regras de gramática a um cômodo
- Criar novos itens diretamente no módulo (opcional)
- Cada item pode ter: nota mnemônica (texto livre), emoji/imagem associada, posição dentro do cômodo

### 4. Modo de Revisão (Flashcard Visual)

- Navegar pelos cômodos do palácio como uma "visita"
- Em cada cômodo, mostrar os itens vinculados
- Flashcard: mostrar local + dica → estudante tenta lembrar → revelar resposta
- Integrar com o SRS existente (fases, ease factor, intervalos)
- Revisão espacial: percorrer os cômodos em ordem para reforçar a associação espacial

### 5. Dashboard do Palácio

- Visão geral: quantos cômodos, quantos itens, quantos revisados
- Mapa visual simplificado do palácio (lista de cômodos com contagem de itens)
- Progresso de revisão espacial

## Modelo de Dados (SQLite)

### Tabela `palaces`

```sql
CREATE TABLE IF NOT EXISTS palaces (
  id TEXT PRIMARY KEY,
  language TEXT NOT NULL,           -- 'zh' ou 'ja'
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

### Tabela `rooms`

```sql
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  palace_id TEXT NOT NULL REFERENCES palaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🏠',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
```

### Tabela `palace_items`

```sql
CREATE TABLE IF NOT EXISTS palace_items (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,         -- 'word', 'phrase', 'grammar'
  item_id TEXT NOT NULL,           -- ID do item na tabela words/phrases/grammar
  mnemonic_note TEXT NOT NULL DEFAULT '',
  emoji TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(room_id, item_id)         -- um item só aparece uma vez por cômodo
);
```

### Tabela `palace_reviews` (SRS integrado)

```sql
CREATE TABLE IF NOT EXISTS palace_reviews (
  id TEXT PRIMARY KEY,
  palace_item_id TEXT NOT NULL REFERENCES palace_items(id) ON DELETE CASCADE,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  interval_days REAL NOT NULL DEFAULT 0,
  ease_factor REAL NOT NULL DEFAULT 2.5,
  due_date TEXT NOT NULL,
  last_reviewed_at TEXT,
  phase TEXT NOT NULL DEFAULT 'learning',
  lapses INTEGER NOT NULL DEFAULT 0,
  step_index INTEGER NOT NULL DEFAULT 0
);
```

## Estrutura de Arquivos

```
src/
├── app/
│   └── palacio/
│       ├── page.js                    # Lista de palácios
│       └── [palaceId]/
│           ├── page.js                # Dashboard do palácio
│           └── [roomId]/
│               └── page.js            # Visita ao cômodo (revisão)
├── features/
│   └── palace/
│       ├── PalaceListPage.js          # Componente da lista
│       ├── PalaceDashboard.js         # Dashboard do palácio
│       ├── PalaceRoomVisit.js         # Modo visita/revisão
│       └── hooks.js                   # usePalaceData, etc.
├── components/
│   └── palace/
│       ├── ui.js                      # Componentes UI compartilhados
│       ├── PalaceCard.js              # Card de palácio
│       ├── RoomCard.js                # Card de cômodo
│       └── PalaceFlashcard.js         # Flashcard da revisão
├── lib/
│   └── palace/
│       ├── db.js                      # Queries SQLite para palácios
│       └── schema.js                  # Normalização e migração
└── app/
    └── api/
        └── palace/
            ├── route.js               # CRUD de palácios
            ├── [palaceId]/
            │   ├── route.js           # Detalhes do palácio
            │   └── rooms/
            │       ├── route.js       # CRUD de cômodos
            │       └── [roomId]/
            │           ├── route.js   # Detalhes do cômodo
            │           └── items/
            │               └── route.js  # Vincular/remover itens
            └── review/
                └── route.js           # API de revisão SRS
```

## Fluxos Principais

### Criar Palácio
1. Usuário clica "Novo Palácio"
2. Preenche: nome, descrição, idioma
3. Palácio é criado, redireciona pro dashboard
4. Usuário adiciona cômodos

### Adicionar Cômodo
1. No dashboard, clica "Novo Cômodo"
2. Preenche nome e emoji
3. Cômodo é adicionado na lista (última posição)
4. Usuário pode reordenar

### Vincular Item
1. Abre um cômodo
2. Clica "Adicionar Item"
3. Busca palavra/frase/gramática existente OU cria nova
4. Adiciona nota mnemônica (opcional)
5. Item aparece no cômodo

### Revisão Espacial
1. Usuário clica "Visitar Palácio"
2. Navega pelos cômodos em ordem
3. Em cada cômodo, vê os itens como flashcards
4. Responde: "Lembrei" ou "Esqueci"
5. SRS atualiza o intervalo

## Decisões Técnicas

- **Reutilizar SRS existente:** Usar o mesmo algoritmo SM-2 com fases do `src/lib/srs.js`
- **SQLite com WAL:** Mesmo padrão do `db.js` existente
- **Componentes compartilhados:** Reutilizar `ui.js` existente (SectionCard, ItemCard, etc.)
- **Multi-idioma:** Campo `language` em palácios, herda do schema existente
- **IDs:** Usar `makeId()` existente de `study-schema.js`

## Prioridade

1. **MVP:** CRUD básico de palácios + cômodos + vinculação de itens
2. **Fase 2:** Modo de revisão com SRS
3. **Fase 3:** Dashboard visual com mapa do palácio
4. **Fase 4:** Revisão espacial avançada (navegação imersiva)
