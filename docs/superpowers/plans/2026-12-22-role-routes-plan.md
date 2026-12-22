# Plano — rotas por papel (personal/ e student/)

Referência: `docs/superpowers/specs/2026-12-22-role-routes-design.md`.

## Passos

1. **Mover arquivos de rota** (preservando conteúdo):
   - `(app)/layout.tsx` → `(app)/personal/layout.tsx`.
   - `inicio`, `dashboard`, `alunos`, `exercicios`, `treinos`, `perfil` →
     `(app)/personal/{page,dashboard,students,exercises,workouts,profile}`.
   - `exercicios/novo` → `(app)/personal/exercises/new`;
     `treinos/novo` → `(app)/personal/workouts/new`.
   - `aluno` → `(app)/student/page.tsx`; `aluno/treino` →
     `(app)/student/workout`.
   - Testes de página acompanham os arquivos movidos.

2. **Redirects** em `next.config.ts` a partir de lista testável, cobrindo todas
   as URLs antigas e subrotas, preservando query/params.

3. **Atualizar referências internas**:
   - `personal-app-shell.tsx` (navegação, títulos, CTAs, menu da conta).
   - `access-actions.ts`, `auth-result.ts`, `access-auth-client.tsx`.
   - `onboarding/page.tsx` destino pós-salvamento.
   - Componentes de dashboard, exercícios, alunos e treinos.
   - `public/sw.js`: `TRAINING_PATH` e `CACHE_VERSION`.
   - Documentação vigente (`README.md`, `docs/auth-flow.md`, `docs/design.md`,
     `docs/spikes/vor-45-offline-pwa.md`) — arquivo histórico da LP não muda.

4. **Testes**:
   - Atualizar testes existentes de páginas, shell, onboarding, auth e links.
   - Adicionar teste dos redirects (incluindo subrotas e preservação de query).
   - Adicionar teste do service worker (caminho de treino e versão de cache).
   - Adicionar teste de estrutura/guardas: rotas novas presentes, antigas
     ausentes, layout `personal/` chama `requirePersonalAccess`, página
     `student/` chama `requireStudentAccess`.

5. **Validação** (foreground):
   - `npm run lint`, `npm run type-check`, `npm test`, `npm run build`.
   - Smoke dos redirects com servidor local (`next start`) via `curl` em URLs
     antigas com query string.
   - `git status` limpo do esperado (sem artefatos não ignorados).

6. **Entrega**:
   - Commit convencional sem coautoria/assinatura de IA.
   - Push normal (sem force) de `feat/role-routes-20261222`.
   - Abrir PR para `main` (não mergear) e reportar link/head/checks ao maestro
     (Kakashi), registrando limites e decisões.
