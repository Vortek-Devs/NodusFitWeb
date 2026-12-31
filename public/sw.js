const CACHE_VERSION = "nodusfit-treino-eff20a5e6035";
// Prefixo dos caches desta tela (o cache muda de versão a cada build).
const CACHE_PREFIX = "nodusfit-treino-";
// Caches do experimento antigo (Spike VOR-45): apagados na ativação.
const LEGACY_CACHE_PREFIX = "nodusfit-offline-spike-";
const TRAINING_CACHE = `${CACHE_VERSION}-training`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const TRAINING_PATH = "/student/workout";
const TRAINING_DOCUMENT_KEY = "/student/workout";
// Cache fixo de identidade do documento offline: dono atual, barreira de logout e
// metadados do documento confirmado (docId + clientId da navegação + dono).
const OWNER_CACHE = "nodusfit-treino-owner";
const OWNER_KEY = "/__nodusfit_workout_owner__";
const PAGE_META_KEY = "/__nodusfit_workout_page_meta__";
const BARRIER_KEY = "/__nodusfit_workout_barrier__";
// Só rotas públicas do shell offline: nunca incluir /api nem páginas de sessão/autenticação.
// A página /student/workout é personalizada (leva o aluno da sessão): só é guardada em
// documento de navegação, sem redirect e vinculada ao dono atual no cache de identidade;
// sem identidade igual ela não é servida offline.
const APP_SHELL_URLS = ["/manifest.webmanifest", "/favicon.ico"];

// Barreira de logout em memória (domina mensagens antigas mesmo antes do cache persistir).
let memoryBarrier = null;
let docCounter = 0;
// Gravação coordenada dos documentos/meta (uma por vez; resposta de rede nunca vira erro).
let docWriteChain = Promise.resolve();

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(TRAINING_CACHE).then((cache) => cache.addAll(APP_SHELL_URLS)),
  );
  // Sem skipWaiting automático: no primeiro install o navegador ativa sem esperar
  // (não há worker antigo controlando páginas); numa atualização o worker novo fica
  // em waiting até a página enviar SKIP_WAITING depois do toque em "Atualizar".
});

// Enviado pela página só depois do consentimento do usuário no aviso de atualização.
// A página autenticada do treino informa o dono atual (com a barreira vigente e a
// origem = clientId da própria navegação); o logout incrementa a barreira e invalida tudo.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (
    event.data &&
    event.data.type === "WORKOUT_CACHE_OWNER" &&
    typeof event.data.owner === "string" &&
    event.data.owner.trim()
  ) {
    const sourceId =
      event.source && typeof event.source.id === "string" ? event.source.id : "";
    event.waitUntil(
      confirmPageOwner(event.data.owner.trim(), sourceId, event.data.barrier),
    );
    return;
  }
  if (event.data && event.data.type === "WORKOUT_CACHE_LOGOUT") {
    event.waitUntil(handleLogout(event.data.barrier));
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(CACHE_PREFIX) || key.startsWith(LEGACY_CACHE_PREFIX),
            )
            .filter((key) => !key.startsWith(CACHE_VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  // Credenciais e dados autenticados nunca passam pelo cache do service worker.
  if (!isCacheableRequest(request, url)) {
    return;
  }

  if (url.pathname === TRAINING_PATH) {
    // só documento de navegação de verdade (nunca RSC/prefetch); não intercepta o resto
    if (request.mode === "navigate" && !isRscRequest(request)) {
      const clientId =
        typeof event.resultingClientId === "string" ? event.resultingClientId : "";
      event.respondWith(trainingDocument(request, clientId));
    }
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
  }
});

function isRscRequest(request) {
  const headers = request.headers;
  if (!headers) return false;
  if (typeof headers.has === "function") {
    return headers.has("rsc") || headers.has("next-router-state-tree");
  }
  return Boolean(headers.rsc || headers["next-router-state-tree"]);
}

function documentKey(docId) {
  return `${self.location.origin}${TRAINING_DOCUMENT_KEY}/__doc__/${docId}`;
}

function enqueueDocWrite(task) {
  const next = docWriteChain.then(task, task);
  docWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function parseMeta(raw) {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (
      typeof value?.docId !== "string" ||
      typeof value?.clientId !== "string" ||
      typeof value?.owner !== "string"
    ) {
      return null;
    }
    return {
      docId: value.docId,
      clientId: value.clientId,
      owner: value.owner,
      barrier: typeof value.barrier === "string" ? value.barrier : "",
    };
  } catch {
    return null;
  }
}

// Documento personalizado com isolamento de identidade: cada resposta navegada ganha um
// docId próprio e meta { docId, clientId, owner, barrier }. A confirmação de dono só vale
// se vier do clientId daquela navegação e da barreira vigente; mensagem global/atrasada
// não confirma outro HTML. Falha de persistência não troca a resposta de rede por offline.
async function trainingDocument(request, clientId) {
  let response;
  try {
    response = await fetch(request);
  } catch {
    return serveOfflineDocument(clientId);
  }
  if (isCacheableDocument(response)) {
    const docId = `${Date.now().toString(36)}-${++docCounter}`;
    const clone = response.clone();
    try {
      await enqueueDocWrite(async () => {
        const ownerCache = await caches.open(OWNER_CACHE);
        const previous = parseMeta(await readText(ownerCache, PAGE_META_KEY));
        const docCache = await caches.open(TRAINING_CACHE);
        await docCache.put(documentKey(docId), clone);
        const meta = { docId, clientId, owner: "", barrier: "" };
        await ownerCache.put(PAGE_META_KEY, new Response(JSON.stringify(meta)));
        if (previous && previous.docId !== docId) {
          try {
            await docCache.delete(documentKey(previous.docId));
          } catch {
            // sobra inofensiva: sem meta ela não é servida
          }
        }
      });
    } catch {
      // persistência falhou: mantém a resposta de rede que já chegou
    }
  }
  return response;
}

async function effectiveBarrier(ownerCache) {
  if (memoryBarrier !== null) return memoryBarrier;
  return readText(ownerCache, BARRIER_KEY);
}

async function documentEligible(ownerCache, docId) {
  const meta = parseMeta(await readText(ownerCache, PAGE_META_KEY));
  if (!meta || meta.docId !== docId || !meta.owner || !meta.barrier) return false;
  const current = await readText(ownerCache, OWNER_KEY);
  if (!current || current !== meta.owner) return false;
  const barrier = await effectiveBarrier(ownerCache);
  return Boolean(barrier) && meta.barrier === barrier;
}

async function serveOfflineDocument(clientId) {
  const ownerCache = await caches.open(OWNER_CACHE);
  const initialMeta = parseMeta(await readText(ownerCache, PAGE_META_KEY));
  if (!initialMeta || !(await documentEligible(ownerCache, initialMeta.docId))) {
    return new Response("", { status: 503 });
  }
  const docCache = await caches.open(TRAINING_CACHE);
  const cached = await docCache.match(documentKey(initialMeta.docId));
  if (!cached) return new Response("", { status: 503 });
  if (clientId && initialMeta.clientId !== clientId) {
    try {
      await enqueueDocWrite(async () => {
        const latestCache = await caches.open(OWNER_CACHE);
        const latest = parseMeta(await readText(latestCache, PAGE_META_KEY));
        const barrier = await effectiveBarrier(latestCache);
        const current = await readText(latestCache, OWNER_KEY);
        if (
          !latest ||
          latest.docId !== initialMeta.docId ||
          !latest.owner ||
          !barrier ||
          latest.barrier !== barrier ||
          current !== latest.owner
        ) {
          return;
        }
        latest.clientId = clientId;
        await latestCache.put(PAGE_META_KEY, new Response(JSON.stringify(latest)));
      });
    } catch {
      return new Response("", { status: 503 });
    }
  }
  // revalida dono, barreira e docId depois de TODAS as esperas, antes de devolver
  const finalOwnerCache = await caches.open(OWNER_CACHE);
  if (!(await documentEligible(finalOwnerCache, initialMeta.docId))) {
    return new Response("", { status: 503 });
  }
  return cached;
}

async function barrierMatches(value) {
  const barrier = typeof value === "string" ? value.trim() : "";
  if (!barrier) return false;
  if (memoryBarrier !== null) return barrier === memoryBarrier;
  const ownerCache = await caches.open(OWNER_CACHE);
  return barrier === (await readText(ownerCache, BARRIER_KEY));
}

async function confirmPageOwner(owner, sourceId, barrierValue) {
  if (!sourceId) return;
  const ownerCache = await caches.open(OWNER_CACHE);
  const meta = parseMeta(await readText(ownerCache, PAGE_META_KEY));
  if (!meta || meta.clientId !== sourceId) return;
  let barrier = typeof barrierValue === "string" ? barrierValue.trim() : "";
  if (!barrier) {
    if (memoryBarrier !== null) return;
    const stored = await readText(ownerCache, BARRIER_KEY);
    if (stored) return;
    barrier = `${Date.now().toString(36)}-${++docCounter}-b`;
    try {
      await ownerCache.put(BARRIER_KEY, new Response(barrier));
    } catch {
      return;
    }
    memoryBarrier = barrier;
  } else if (!(await barrierMatches(barrier))) {
    return;
  }
  await ownerCache.put(
    PAGE_META_KEY,
    new Response(JSON.stringify({ ...meta, owner, barrier })),
  );
}

async function handleLogout(barrierValue) {
  const barrier =
    typeof barrierValue === "string" && barrierValue.trim()
      ? barrierValue.trim()
      : `${Date.now().toString(36)}-${++docCounter}`;
  memoryBarrier = barrier;
  return enqueueDocWrite(async () => {
    const ownerCache = await caches.open(OWNER_CACHE);
    let barrierPersisted = false;
    try {
      await ownerCache.put(BARRIER_KEY, new Response(barrier));
      barrierPersisted = true;
    } catch {
      // falha fechada: sem barreira persistida, invalida a barreira/cache antigos
      try {
        await ownerCache.delete(BARRIER_KEY);
      } catch {
        // sem operação possível na barreira
      }
      try {
        await caches.delete(OWNER_CACHE);
      } catch {
        // mantém a invalidação pelos marcadores vazios abaixo
      }
    }
    try {
      await ownerCache.delete(OWNER_KEY);
      await ownerCache.delete(PAGE_META_KEY);
    } catch {
      try {
        await ownerCache.put(OWNER_KEY, new Response(""));
        await ownerCache.put(PAGE_META_KEY, new Response(""));
      } catch {
        // sem cache gravável: a barreira persistida (ou removida) já falha fechado
      }
    }
    return barrierPersisted;
  });
}

function isCacheableDocument(response) {
  if (!response?.ok || response.redirected) return false;
  const headers = response.headers;
  if (!headers) return false;
  if (typeof headers.has === "function" && headers.has("set-cookie")) return false;
  const contentType =
    typeof headers.get === "function" ? headers.get("content-type") || "" : "";
  return contentType.toLowerCase().includes("text/html");
}

async function readText(cache, key) {
  const response = await cache.match(key);
  if (!response) return "";
  try {
    return (await response.text()).trim();
  } catch {
    return "";
  }
}

// Barra qualquer requisição que possa carregar sessão, token ou dado privado:
// outra origem, /api/* (Better Auth, BFF, convites), Authorization ou cache: no-store.
function isCacheableRequest(request, url) {
  if (request.method !== "GET") return false;
  if (request.cache === "no-store") return false;
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith("/api/")) return false;
  return !hasAuthorizationHeader(request);
}

function hasAuthorizationHeader(request) {
  const headers = request.headers;
  if (!headers) return false;
  if (typeof headers.has === "function") return headers.has("authorization");
  return Boolean(headers.authorization);
}

// Não guarda respostas privadas, sem cache ou que carreguem cookie de sessão (Set-Cookie não é
// exposto pelo fetch do navegador, mas a checagem protege qualquer ambiente que o exponha).
function isCacheableResponse(response) {
  if (!response?.ok || response.redirected) return false;
  const headers = response.headers;
  if (!headers) return false;
  if (typeof headers.has === "function" && headers.has("set-cookie")) return false;
  const cacheControl =
    typeof headers.get === "function"
      ? (headers.get("cache-control") || "").toLowerCase()
      : "";
  return !/\b(no-store|private|no-cache)\b/.test(cacheControl);
}

async function cacheFirst(request, cacheName) {
  const cachedResponse = await caches.match(request);

  if (cachedResponse) {
    return cachedResponse;
  }

  const response = await fetch(request);

  if (isCacheableResponse(response)) {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }

  return response;
}
