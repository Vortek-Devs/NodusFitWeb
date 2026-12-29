# Proveniência dos assets de marca — kit Sulco (web/OG)

Fonte original: `D:/Projetos-Pessoais/Nodus/design-assets-sulco-20261218/kit-paralelo`
(parecer completo em `kit-paralelo/source/BRAND-STATUS.md`, levantado em 18/12/2026
sobre `origin/main` `4058e876`).

Regra original do parecer: nada foi redesenhado. O que não é recorte direto da arte
comprovada é DERIVADO e permanecia candidato pendente de aprovação humana.

**Atualização 21/12/2026:** o usuário humano autorizou o uso dos assets de favicon e
Open Graph de `kit-paralelo/web/` (localização indicada explicitamente pelo usuário).
Os quatro arquivos web abaixo foram conferidos byte a byte contra o kit e passam ao
status **APROVADO/AUTORIZADO** para uso no app. Os assets PWA/mobile e os itens extras
do kit (`favicon-16/48/96`, `og-image-1200x630.jpg`, `mstile-150x150.png`,
`browserconfig.xml`, `manifest.webmanifest`) não foram copiados/alterados.

| Arquivo neste repo | Origem no kit | Status | Dimensões/formato | SHA-256 |
|---|---|---|---|---|
| `public/brand/sulco-fitapp-logo.png` | `source/logo-sulco-laranja-com-texto-427x181.png` | **APROVADO** (recorte fiel, linhas 0–180 da folha; RGB, fundo preto) | PNG 427×181 RGB opaco | `9db2b8ad716260bf121f170ff1e218ee73eeb0f8388748bd0cfd7af29c379ff0` |
| `src/app/favicon.ico` | `web/favicon.ico` | **APROVADO/AUTORIZADO** (autorização humana 21/12/2026; cópia byte-idêntica do kit web) | ICO multi-tamanho 16×16, 32×32, 48×48 (BMP-DIB 32bpp) | `b9096c2665df494978f264b90d7193fc1a6d152955e9a9a80b60bcb9db88f981` |
| `src/app/icon.png` | `web/favicon-32x32.png` | **APROVADO/AUTORIZADO** (autorização humana 21/12/2026; cópia byte-idêntica do kit web) | PNG 32×32 RGB opaco | `14308e8bd64c671c0e2007730fc896b76fc6ebc89010671edaf5ff3bea38ba87` |
| `src/app/apple-icon.png` | `web/apple-touch-icon-180x180.png` | **APROVADO/AUTORIZADO** (autorização humana 21/12/2026; cópia byte-idêntica do kit web) | PNG 180×180 RGB opaco | `de41079971a42d68043de9fac1009dc921308e74391169f51e692e857dcd55ae` |
| `src/app/opengraph-image.png` | `web/og-image-1200x630.png` | **APROVADO/AUTORIZADO** (autorização humana 21/12/2026; cópia byte-idêntica do kit web) | PNG 1200×630 RGB opaco; alt em `src/app/opengraph-image.alt.txt` | `01e73bc7acc16f1ec01d5048c8c2e6e49a75ff7c1102a418b8cecb6d7875cbd8` |
| `public/brand/pwa-icon-192x192.png` | `web/pwa-icon-192x192.png` | **APROVADO** (autorização humana de 28/12/2026; mesmo símbolo do App; arquivo usado como está) | PNG 192×192 RGB opaco | `f0ab3cb81ed99c4c9f2595b1db4a5d017a04ab6845c748edc92dec94e69b7db7` |
| `public/brand/pwa-icon-512x512.png` | `web/pwa-icon-512x512.png` | **APROVADO** (autorização humana de 28/12/2026; mesmo símbolo do App; arquivo usado como está) | PNG 512×512 RGB opaco | `e76ae19fd656c64b7c2dcca7ab1def7d804f6333e1fe7c1b9e617afdec7d75ec` |
| `public/brand/pwa-maskable-192x192.png` | `web/pwa-maskable-192x192.png` | **APROVADO** (autorização humana de 28/12/2026; mesmo símbolo do App; arquivo usado como está) | PNG 192×192 RGB opaco | `eb1fc09afce7e15a70eb8773a31cd27da72d400de2f787fe0f4c7f04de56277c` |
| `public/brand/pwa-maskable-512x512.png` | `web/pwa-maskable-512x512.png` | **APROVADO** (autorização humana de 28/12/2026; mesmo símbolo do App; arquivo usado como está) | PNG 512×512 RGB opaco | `08de0773f716bb0a1d35b1882a95df9c6979c801192dc268992daf492b10fc26` |
| `public/brand/sulco-email-topo.png` | arte própria feita com a logo aprovada (`retomada-2026-12-22/emails-proposta/topo.png`) | **APROVADO** (aprovada em 29/12/2026) | PNG 1120×540 RGB opaco | `977bab248f9d88bbb08ab2a36d01db253aeeb119a5dd957142c4e7221cb67f30` |

Notas:
- O logo em tela (`sulco-fitapp-logo.png`) é a faixa **aprovada** laranja/preto.
  Na variante clara (painel do aluno) ele é exibido sobre um chip preto, porque a
  arte aprovada foi composta sobre fundo preto (wordmark claro).
- Os arquivos de metadata do Next (`favicon.ico`, `icon.png`, `apple-icon.png`,
  `opengraph-image.png`) são servidos pelas convenções de arquivo em `src/app` e
  referenciados por `src/lib/seo.ts`/`src/app/layout.tsx` em `/opengraph-image.png`.
- `public/brand/nodus-fit-logo.png` (marca legada NODUS FIT) NÃO é usado; segue
  no repo por ser referenciado por código pré-existente.
- Símbolo isolado (`source/simbolo-sulco-laranja-derivado.png`): não existe
  arte aprovada de símbolo sem texto; permanece fora de uso até aprovação
  humana explícita. Os ícones/favicons agora usam o kit web autorizado.
- **Atualização 28/12/2026:** o usuário humano aprovou os quatro ícones PWA de
  `public/brand/pwa-*` (192/512 `any` e `maskable`) como estão — mesmo símbolo do
  App — para uso no manifest/PWA. Os arquivos não foram alterados.
- O logo aprovado `sulco-fitapp-logo.png` é reutilizado, sem cópia nova, na abertura
  animada do PWA instalado (base `retomada-2026-12-22/b40-loading/etapa-3.html`,
  aprovada em 23/12/2026): o SHA-256 `9db2b8ad...` é idêntico ao data URI embutido
  no HTML aprovado e ao `assets/brand/logo-sulco-laranja-com-texto-aprovado.png`
  do App.
- Paletas vinho/roxo da folha original NÃO foram usadas.
