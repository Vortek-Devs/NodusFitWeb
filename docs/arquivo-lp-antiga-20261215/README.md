# Arquivo histórico — LP antiga (prévia Sulco FitApp, 2026-12-15)

Este diretório preserva **integralmente** a landing page que ocupava `/` antes da
implementação da prévia aprovada `NODUS-LP-20261215`. É **arquivo histórico para
extração futura** e **NÃO deve ser importado** pela nova LP (nem por qualquer rota
ativa). Nada aqui é bundleado, referenciado ou carregado em runtime.

## Conteúdo

| Arquivo | Origem exata | Finalidade |
|---|---|---|
| `page.tsx` | `src/app/page.tsx` no HEAD `162b28a5fdb35a71029ef0fcccbca405b9b06042` | LP antiga completa (Nodus Fit, `LandingV3Motion`, seções `home-v4`) |
| `landing-v3-motion.tsx` | `src/components/landing/landing-v3-motion.tsx` no mesmo HEAD | componente client de reveal/FAQ/counters da LP antiga |
| `landing-v3-bloco.css` | linhas 207–2877 e 4867–5645 de `src/app/globals.css` no mesmo HEAD | bloco `.landing-v3` / `.landing-v3.home-v4` extraído sem alteração |
| `globals-css-completo-original.css` | `src/app/globals.css` no mesmo HEAD | integridade total do CSS anterior, incluindo o bloco de autenticação |

`SHA256SUMS.txt` registra os hashes SHA-256 de todas as cópias. Os hashes das fontes
originais no momento do arquivamento também estão lá.

## Regras

- Não importar `page.tsx`, `landing-v3-motion.tsx` nem `landing-v3-bloco.css` em código ativo.
- Não apagar, mover ou reformatar estes arquivos; são snapshot para recuperação futura.
- A identidade aprovada (laranja/preto, `#000` / `#ff7416` / `#fff`, Anton + Manrope) é a
  fonte atual; este arquivo registra apenas o estado anterior.
- Sem segredos, credenciais ou dados sensíveis neste diretório.
