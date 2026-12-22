# Rotas por papel (personal/ e student/) — desenho aprovado

Data: 2026-12-22
Ordem: SULCO-WEB-ROUTES-20261222
Status: aprovado pelo usuário; implementação na branch `feat/role-routes-20261222`.

## Objetivo

Separar as rotas autenticadas por papel com pastas reais em inglês, mantendo as
URLs públicas e a API intactas. A mudança é estrutural: **sem mudança visual e
sem alteração de tema**.

## Estrutura-alvo

Pastas reais dentro do grupo de rotas autenticado `(app)`:

```text
src/app/(app)/
  personal/
    layout.tsx            # guarda requirePersonalAccess + PersonalAppShell + QueryProvider
    page.tsx              # Início (antigo /inicio)
    dashboard/page.tsx
    students/page.tsx
    students/[studentId]/page.tsx
    exercises/page.tsx
    exercises/new/page.tsx
    exercises/[exerciseId]/page.tsx
    workouts/page.tsx
    workouts/new/page.tsx
    workouts/[planId]/page.tsx
    profile/page.tsx
  student/
    page.tsx              # Aluno (antigo /aluno), guarda requireStudentAccess
    workout/
      page.tsx            # Treino offline (antigo /aluno/treino)
      workout-offline-spike.tsx
```

Somente o que existe hoje é movido. Telas novas (convites, histórico, progresso,
perfil do aluno) ficam fora deste PR.

### Mapeamento antigo → novo

| URL antiga | URL nova |
| --- | --- |
| `/inicio` | `/personal` |
| `/dashboard` | `/personal/dashboard` |
| `/alunos` | `/personal/students` |
| `/alunos/[studentId]` | `/personal/students/[studentId]` |
| `/exercicios` | `/personal/exercises` |
| `/exercicios/novo` | `/personal/exercises/new` |
| `/exercicios/[exerciseId]` | `/personal/exercises/[exerciseId]` |
| `/treinos` | `/personal/workouts` |
| `/treinos/novo` | `/personal/workouts/new` |
| `/treinos/[planId]` | `/personal/workouts/[planId]` |
| `/perfil` | `/personal/profile` |
| `/aluno` | `/student` |
| `/aluno/treino` | `/student/workout` |

## Redirects e compatibilidade

- `redirects()` em `next.config.ts` (mecanismo idiomático do Next, sem proxy
  adicional), usando rotas explícitas antes de curingas por prefixo.
- Todas as URLs antigas e subrotas redirecionam com HTTP 308 (`permanent: true`):
  - `/inicio`, `/dashboard`, `/perfil`;
  - `/alunos` e `/alunos/:path*`;
  - `/exercicios`, `/exercicios/novo`, `/exercicios/:path*`;
  - `/treinos`, `/treinos/novo`, `/treinos/:path*`;
  - `/aluno`, `/aluno/treino`, `/aluno/:path*`.
- Query strings e parâmetros dinâmicos são preservados pelo mecanismo de
  redirects do Next (deep links e refresh continuam funcionando).
- `/acesso`, `/cadastro`, `/onboarding`, demais rotas públicas e `/api/*` mantêm
  a URL exatamente como estão. O link de convite da API continua `/cadastro?token=`.
- Referências internas atualizadas: `PersonalAppShell`, páginas e componentes,
  destinos pós-login (`access-auth-client`, `access-actions`, `auth-result`),
  onboarding (`/onboarding` → `/personal/students`), `public/sw.js`
  (`TRAINING_PATH = "/student/workout"`, `CACHE_VERSION` incrementada para
  invalidar o cache antigo) e testes.

## Guardas por papel

- `src/app/(app)/personal/layout.tsx` mantém `requirePersonalAccess()` e o
  `PersonalAppShell` para todo o ramo `personal/`.
- `src/app/(app)/student/page.tsx` mantém `requireStudentAccess()`.
- A página de treino offline (`/student/workout`) preserva o comportamento atual
  (sem guarda de sessão, era pública no spike).
- `ALLOWED_POST_AUTH_DESTINATIONS` passa a aceitar `/personal`, `/onboarding` e
  `/student`; nenhum destino antigo é aceito.
- Nenhuma guarda é afrouxada e nenhum redirecionamento de papel é criado.

## Fora de escopo

- Mudanças visuais, tema, tokens ou redesign.
- Novas telas (convites, histórico, progresso, perfil do aluno).
- Alteração de rotas públicas ou de API.
- Alteração de autenticação, permissões ou backend.
- Merge (a integração é decidida pelo maestro; revisão independente após o push).
