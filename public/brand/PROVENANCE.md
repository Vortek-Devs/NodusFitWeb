# Proveniência dos assets de marca — fix/sulco-google-cadastro-20261219

Fonte: `D:/Projetos-Pessoais/Nodus/design-assets-sulco-20261218/kit-paralelo`
(parecer completo em `kit-paralelo/source/BRAND-STATUS.md`, levantado em 18/12/2026
sobre `origin/main` `4058e876`).

Regra do parecer: nada foi redesenhado. O que não é recorte direto da arte
comprovada é DERIVADO e permanece candidato pendente de aprovação humana.

| Arquivo neste repo | Origem no kit | Status | SHA-256 (prefixo) |
|---|---|---|---|
| `public/brand/sulco-fitapp-logo.png` | `source/logo-sulco-laranja-com-texto-427x181.png` | **APROVADO** (recorte fiel, linhas 0–180 da folha; RGB, fundo preto) | `9db2b8ad716260bf` |
| `src/app/favicon.ico` | `web/favicon.ico` | CANDIDATO (base derivada do símbolo aprovado na faixa; arte pendente de aprovação humana) | `b9096c2665df4949` |
| `src/app/icon.png` | `web/favicon-32x32.png` | CANDIDATO (idem) | `14308e8bd64c671c` |
| `src/app/apple-icon.png` | `web/apple-touch-icon-180x180.png` | CANDIDATO (idem) | `de41079971a42d68` |
| `src/app/opengraph-image.png` | `web/og-image-1200x630.png` | CANDIDATO (usa a faixa APROVADA + texto) | `01e73bc7acc16f1e` |
| `public/brand/pwa-icon-192x192.png` | `web/pwa-icon-192x192.png` | CANDIDATO (herda o símbolo derivado) | `f0ab3cb81ed99c4c` |
| `public/brand/pwa-icon-512x512.png` | `web/pwa-icon-512x512.png` | CANDIDATO (idem) | `e76ae19fd656c64b` |
| `public/brand/pwa-maskable-192x192.png` | `web/pwa-maskable-192x192.png` | CANDIDATO (idem, safe zone) | `eb1fc09afce7e15a` |
| `public/brand/pwa-maskable-512x512.png` | `web/pwa-maskable-512x512.png` | CANDIDATO (idem) | `08de0773f716bb0a` |

Notas:
- O logo em tela (`sulco-fitapp-logo.png`) é a faixa **aprovada** laranja/preto.
  Na variante clara (painel do aluno) ele é exibido sobre um chip preto, porque a
  arte aprovada foi composta sobre fundo preto (wordmark claro).
- `public/brand/nodus-fit-logo.png` (marca legada NODUS FIT) NÃO é usado; segue
  no repo por ser referenciado por código pré-existente.
- Símbolo isolado (`source/simbolo-sulco-laranja-derivado.png`): não existe
  arte aprovada de símbolo sem texto; permanece fora de uso até aprovação
  humana explícita.
- Paletas vinho/roxo da folha original NÃO foram usadas.
