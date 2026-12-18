# DESIGN.md — Identidade visual aprovada (Sulco FitApp, opção laranja/preto)

Fonte canônica de design do web app (`nodusfit`) e da landing page. Derivado da **prévia V5**
aprovada pelo usuário humano (opção visual laranja/preto): `preview/index.html`,
SHA256 `F831CF201EB8D4FCAA954AAE9F5C7E87896DEE25170AE83A0573A8CA3185AB2E`, 2.122.298 bytes.

Escopo da aprovação e deste documento:

- A aprovação é **da opção visual laranja/preto da prévia V5** e vale para **todo o app web e a
  landing page** (esclarecimento humano de 2026-12-15).
- **Não** implica: renomear o produto global para "Sulco FitApp" (nome candidato da prévia), trocar
  textos/marca fora da tarefa, aprovar as paletas alternativas da prévia (vinho `#560017/#ff6482`,
  roxo `#2d0172/#03f1a7`), deploy, publicação, commit ou push.
- Tokens reais extraídos da prévia: `--base:#000`, `--accent:#ff7416`, texto branco `#fff`.
  `#F46902` era amostra aproximada do briefing inicial e **não** é usado como token.
- `docs/design-system.md` descreve a base anterior (verde mint) e fica preservado como histórico;
  este `DESIGN.md` prevalece.

## Cores

### Tokens canônicos (prévia V5)

| Token | Valor | Uso na prévia |
|---|---|---|
| base | `#000000` | fundo principal escuro |
| accent | `#ff7416` | CTA primário, linha do H1, faixa final, destaque |
| accent-ink | `#120c09` | texto sobre botão/CTA accent |
| accent-ink-2 | `#101010` | texto da faixa final accent (prévia V5; `#111` equivalente) |
| texto | `#ffffff` | títulos e texto principal no escuro |
| texto 2 | `#e4e3e6` / `#ddd` | parágrafos e listas |
| superfície 1 | `#08080a` | faixas "scene"/profundas |
| superfície 2 | `#101013` | mockups/cards |
| superfície 3 | `#131314` / `#151517` | seções e diálogo |
| papel | `#f6f4ed` | seção clara (produto) |
| tinta | `#111111` | texto sobre papel |
| tinta 2 | `#575757` | texto secundário sobre papel |
| borda escura | `#ffffff40` / `#ffffff38` | bordas de 1px |
| foco (escuro) | `#ffffff` | `:focus-visible` 3px, offset 5px |
| foco (papel/accent) | `#111111` | `:focus-visible` em seções claras e faixa accent |

Contraste verificado na prévia: accent `#ff7416` sobre `#000` = 7.76:1; texto `#111`/`#120c09`
sobre accent = ~7:1; `#f6f4ed` com `#111`/`#575757` = 16:1 / 6.5:1.

### Mapeamento no app (CSS variables em `src/app/globals.css`)

| Papel | Tema escuro (`.dark`, padrão) | Tema claro (`:root`) |
|---|---|---|
| `--color-bg-page` | `#000000` | `#f6f4ed` |
| `--color-bg-surface` | `#101013` | `#ffffff` |
| `--color-bg-elevated` | `#151517` | `#ffffff` |
| `--color-bg-hover` | `#1d1d21` | `#efece2` |
| `--color-border` | `#2f2f33` | `#d9d4c5` |
| `--color-border-muted` | `#1f1f22` | `#e7e2d6` |
| `--color-text-primary` | `#ffffff` | `#111111` |
| `--color-text-secondary` | `#d6d4d6` | `#3f3f3f` |
| `--color-text-tertiary` | `#a1a1a6` | `#5c5c5c` |
| `--color-text-brand` | `#ff7416` | `#a13c00` |
| `--color-text-on-brand` | `#120c09` | `#120c09` |
| `--color-focus-ring` | `#ff7416` | `#c94e05` |

- `--brand-400` = `#ff7416` (accent aprovado); escala `--brand-50..900` em torno do laranja.
- Estados semânticos (`success`, `warning`, `danger`, `info`) permanecem funcionais e distintos.
- Superfícies `bg-surface`, `bg-elevated`, `border-border`, `text-ink-*` continuam sendo a via
  preferida; **não** usar hex solto em componentes.
- Foco do app: utilitário `outline-focus-ring` (ou `outline-color: var(--color-focus-ring)`).
  Em superfícies escuras de landing, foco branco 3px; em papel/accent, `#111`.
- `themeColor`/manifest: `#000000`.

## Tipografia

| Papel | Fonte | Regras |
|---|---|---|
| Display | **Anton** (`--font-anton`, `font-display`; fallback Impact, sans-serif; self-hosted via `next/font/local` em `src/app/fonts/anton-400.ttf`, extraído da prévia V5 aprovada — OFL) | títulos grandes em CAIXA ALTA, peso 400, `letter-spacing:-0.018em`, entrelinha 1.06–1.15; trechos de destaque em itálico sintético (marca em mockups, números de etapa) e última linha do H1 em accent com `skewX(-7deg)` |
| Corpo/UI | **Manrope** (`--font-manrope`, `font-sans`) | textos, botões, navegação, formulários; pesos 400–800 |
| Dados/rótulos | **Geist Mono** (`--font-geist-mono`, `font-mono`) | números de métricas, timestamps, rótulos técnicos |

- Escala display na landing: hero `clamp(42px, 7.4vw, 150px)`; títulos de seção
  `clamp(34px, 4.2vw, 86px)`; CTA final `clamp(38px, 5.6vw, 110px)`; números grandes em Anton.
- Rótulos/eyebrow: 11–12px, `font-weight:750–800`, `letter-spacing:.12em–.16em`, maiúsculas.
- Corpo: 16–21px, entrelinha 1.5–1.6, `max-width` ~46–55ch.

## Layout, espaçamento e forma

- Base escura preta com blocos alternados: preto `#000`, superfície `#08080a`/`#101013`,
  seção clara papel `#f6f4ed`, e faixa final accent `#ff7416` com tinta escura.
- Gutter fluido (equivalente a `6vw`; no app `--px` responsivo 48/24/18px), largura máxima 1120px.
- Espaçamento na escala existente (`--s-1..9`) — sem valores avulsos quando houver token.
- Raios: CTAs/botões `8px`; inputs/cards pequenos `8–12px`; cards médios `16–24px`;
  pílulas/badges `999px`; mockups de dispositivo até `30–38px`.
- Bordas: 1px `rgba(255,255,255,.16–.4)` no escuro; `1px solid #d9d4c5` no papel.
- Profundidade: sombra só no que flutua (mockups, diálogo, card de destaque). Sem glow decorativo
  excessivo; realces de accent discretos.

## Efeitos e movimento (reais da V5)

- **Slash de accent**: barra inclinada `skew(-28deg)` em `#ff7416` com `mix-blend-mode: screen`
  (hero) e listras `#0002` inclinadas na faixa/studio accent.
- **Linha do H1**: última linha do título em accent, bloco, `skewX(-7deg)` com origem à esquerda.
- **Fotos**: `grayscale(1)` + contraste, com gradientes para o fundo; sem fotos novas inventadas.
- **Entrada**: `enter` (opacity 0 + translateY 22px → 0, `cubic-bezier(.2,.7,.2,1)`, .25–.68s,
  delays escalonados), `approach` para imagem (scale 1.105→1), `mark` para o slash (translateY 115%→0),
  `trace` para traço SVG (stroke-dashoffset).
- **Scroll** (somente quando suportado): dentro de
  `@media (prefers-reduced-motion: no-preference)` e
  `@supports (animation-timeline: view()) and (animation-range: entry 0% entry 60%) and (overflow: clip)`:
  `cut` (clip-path + scale em painéis/imagens), `track` (títulos entram de -12%), `slide` (mockups),
  `line` (traços SVG), `grow` (barra de leitura fixa de 4px em accent com `animation-timeline: scroll(root)`).
- **Hover**: CTA `translateY(-3px)`; links/FAQ para accent; sem hover obrigatório para função.
- **`prefers-reduced-motion: reduce`**: `animation: none; transition: none` para o escopo e estados
  de revelação visíveis (`opacity:1; transform:none`). Sem scroll suave.
- Nada de loop infinito, pulso falso, marquee ou parallax com listener contínuo.

## Componentes e estados

- **Botão primário**: fundo `#ff7416`, texto `#120c09`, raio 8px, altura mínima 48–56px,
  `font-weight:750–800`; hover `translateY(-3px)`; foco 3px; `disabled` opacidade 50%.
- **Botão secundário**: fundo `#08080a9c`, borda 1px `rgba(255,255,255,.4)`, texto branco, raio 8px.
- **Botão fantasma/outline (app)**: tokens `border-border bg-surface text-ink-primary hover:bg-hover`.
- **Pílula/eyebrow**: borda 1px `rgba(255,255,255,.25)`, fundo `#0003`, ponto accent 7px, texto
  11px maiúsculo `letter-spacing:.12em`. No papel: borda `#d9d4c5`, fundo `#f6f4ed`, texto accent
  escuro `#a13c00`.
- **Cards**: superfície `#101013` (escuro) ou branco/papel (claro), borda 1px, raio 16–24px,
  padding 16–32px; hover só onde há ação.
- **Inputs**: `bg-surface`, borda `border-border`, texto `text-ink-primary`, placeholder
  `text-ink-tertiary`, `min-height:44px`, foco `outline-focus-ring`; inválido `aria-invalid` usa
  `danger`.
- **Badges/status**: `Badge` com variantes semânticas; `student-status-badge` mantém cores de
  estado (success/warning/danger) sobre os tokens.
- **Navegação**: header público escuro translúcido (`bg-background/90`, `backdrop-blur`, borda
  inferior `border-border`); marca com símbolo quadrado accent + wordmark (nome atual preservado);
  links hover accent; CTA primário.
- **Landing**: hero preto com título display e linha accent inclinada; seções alternam preto,
  superfície e papel `#f6f4ed`; FAQ estilo acordeão com ícone `+` em accent; planos com card
  destacado em accent; CTA final em faixa accent com botão escuro `#111` e texto branco.
- **Tabelas/listas**: tokens de superfície/borda; cabeçalho `text-ink-secondary`; linha hover
  `bg-hover`.
- **Estados**: loading (skeleton), vazio, erro e sucesso preservam semântica, `aria-*` e textos
  existentes. Nenhum estado depende só de cor.

## Acessibilidade

- `:focus-visible` sempre visível: 3px, offset 4–5px; branco em fundo escuro, `#111` em papel/accent;
  no app `outline-focus-ring` (accent `#ff7416` no escuro, `#c94e05` no claro).
- Alvos de toque ≥ 44px; botões só-ícone com `aria-label`.
- Contraste mínimo 4.5:1 texto normal / 3:1 texto grande e elementos de UI.
- `prefers-reduced-motion: reduce` desliga animações/transições; nada pisca ou se move
  automaticamente em loop.
- Hierarquia de headings, landmarks (`nav`, `main` e `footer` na landing; conteúdo principal
  dentro de `main`), `alt` e rótulos preservados.

## Tokens de contrato para edição paralela

- **Dono dos tokens compartilhados**: `src/app/globals.css` (bloco `:root`/`.dark`/`@theme`,
  base, utilitários) e `src/app/layout.tsx` (fontes `--font-anton`, `themeColor`).
- Utilitários Tailwind disponíveis: `bg-page`, `bg-surface`, `bg-elevated`, `bg-hover`,
  `border-border`, `border-border-muted`, `text-ink-primary`, `text-ink-secondary`,
  `text-ink-tertiary`, `text-ink-brand`, `text-on-brand`, `outline-focus-ring`,
  `font-display`, `bg-brand-*`, `text-brand-*`, `shadow-brand*`.
- **Landing**: dono edita `src/app/page.tsx`, `src/components/landing/landing-v3-motion.tsx` e o
  bloco `.landing-v3` de `src/app/globals.css` (após a linha de contrato), preservando copy,
  âncoras, FAQ acessível, contadores e reduced motion.
- **App web**: donos editam apenas os componentes/páginas atribuídos; preferir tokens/utilitários
  acima a hex solto. Hex permitidos: metadados de imagem (`opengraph-image.tsx`), `manifest.ts`,
  SVG inline de dados da prévia (se necessário) e constantes de marca.
- Não renomear produto, rotas, contratos, textos ou funcionalidades por inferência desta identidade.
- Sem commit/push/deploy nesta tarefa.

## Escopo na branch principal (`main`)

- A identidade é aplicada sobre a `main` (worktree limpo a partir de `origin/main`): tokens
  `:root/.dark/@theme`, landing `landing-v3`/`home-v4` (`src/app/page.tsx` + bloco CSS),
  autenticação `auth-vor70` (variáveis `--auth-*` remapeadas para a paleta aprovada, com estados
  escuro/claro e foco acessível), shell do app, componentes, páginas públicas, dados e metadados.
- **E-mails transacionais** (`src/lib/auth/verification-email.ts` e teste) foram alinhados à
  identidade aprovada (fundo preto, superfície `#101013`, texto branco, botão accent `#ff7416`
  com texto `#120c09`), preservando o HTML inline e o escape seguro de URL.
- `docs/design-system.md` permanece como referência histórica da base anterior.
- Sem commit/push/deploy por parte de quem apenas consome este documento.

## Telas de acesso (`auth-vor70`) — tokens e rolagem

- Variáveis legadas `--auth-mint*` foram renomeadas para `--auth-accent*` (`--auth-accent`, `-soft`, `-border`, `-strong`, `-ink`), todas apontando para o laranja aprovado `#ff7416` / `#a13c00` / `#120c09`; resíduos esverdeados de cenas, placeholders e ilustrações foram trocados por neutros escuros e accent.
- O layout dividido usa grade em fluxo normal no desktop e empilhamento no mobile; a página rola verticalmente de forma natural (sem rolagens aninhadas nem `overflow-y` interno nos painéis). `overflow: clip` fica restrito ao contorno horizontal/decorativo.
- Estados de erro usam `role="alert"`, foco visível `3px` (`outline-focus-ring`/accent), alvos de toque ≥ 44px (incluindo o botão de mostrar/ocultar senha), contraste preservado em superfícies escuras e claras, e `prefers-reduced-motion` desliga animações/transições.
- Textos de falha de acesso são genéricos e não revelam existência de conta; o caminho "Criar conta" preserva apenas o e-mail digitado, nunca a senha.
