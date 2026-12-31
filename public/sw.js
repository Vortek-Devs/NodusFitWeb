const CACHE_VERSION = "nodusfit-treino-45e35c4fd74d";
// Prefixo dos caches desta tela (o cache muda de versão a cada build).
const CACHE_PREFIX = "nodusfit-treino-";
// Caches do experimento antigo (Spike VOR-45): apagados na ativação.
const LEGACY_CACHE_PREFIX = "nodusfit-offline-spike-";
const TRAINING_CACHE = `${CACHE_VERSION}-training`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const TRAINING_PATH = "/student/workout";
const TRAINING_DOCUMENT_KEY = "/student/workout";
// Cache fixo de identidade do documento offline (dono atual + dono do documento guardado).
const OWNER_CACHE = "nodusfit-treino-owner";
const OWNER_KEY = "/__nodusfit_workout_owner__";
const PAGE_OWNER_KEY = "/__nodusfit_workout_page_owner__";
// Só rotas públicas do shell offline: nunca incluir /api nem páginas de sessão/autenticação.
// A página /student/workout é personalizada (leva o aluno da sessão): só é guardada em
// documento de navegação, sem redirect e vinculada ao dono atual no cache de identidade;
// sem identidade igual ela não é servida offline.
const APP_SHELL_URLS = ["/manifest.webmanifest", "/favicon.ico"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(TRAINING_CACHE).then((cache) => cache.addAll(APP_SHELL_URLS)),
  );
  // Sem skipWaiting automático: no primeiro install o navegador ativa sem esperar
  // (não há worker antigo controlando páginas); numa atualização o worker novo fica
  // em waiting até a página enviar SKIP_WAITING depois do toque em "Atualizar".
});

// Enviado pela página só depois do consentimento do usuário no aviso de atualização.
// A página autenticada do treino informa o dono atual; o logout invalida os marcadores.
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
    event.waitUntil(setPageOwner(event.data.owner.trim()));
    return;
  }
  if (event.data && event.data.type === "WORKOUT_CACHE_LOGOUT") {
    event.waitUntil(clearOwnerMarkers());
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
      event.respondWith(trainingDocument(request));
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

// Documento personalizado com isolamento de identidade: guarda o HTML só em navegação
// sem redirect/Set-Cookie; offline só serve se o dono atual (marcador gravado pela
// página autenticada) for idêntico ao dono que confirmou o documento guardado.
async function trainingDocument(request) {
  const pageKey = `${self.location.origin}${TRAINING_DOCUMENT_KEY}`;
  try {
    const response = await fetch(request);
    if (isCacheableDocument(response)) {
      const cache = await caches.open(TRAINING_CACHE);
      await cache.put(pageKey, response.clone());
      // documento novo ainda não tem dono confirmado até a página montar
      await setPageOwner("");
    }
    return response;
  } catch {
    const cache = await caches.open(TRAINING_CACHE);
    const cached = await cache.match(pageKey);
    if (!cached) return new Response("", { status: 503 });
    const ownerCache = await caches.open(OWNER_CACHE);
    const current = await readText(ownerCache, OWNER_KEY);
    const pageOwner = await readText(ownerCache, PAGE_OWNER_KEY);
    if (!current || !pageOwner || current !== pageOwner) {
      return new Response("", { status: 503 });
    }
    return cached;
  }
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

async function setPageOwner(owner) {
  const cache = await caches.open(OWNER_CACHE);
  if (!owner) {
    await cache.delete(PAGE_OWNER_KEY);
    return;
  }
  await cache.put(PAGE_OWNER_KEY, new Response(owner));
}

async function clearOwnerMarkers() {
  const cache = await caches.open(OWNER_CACHE);
  try {
    await cache.delete(OWNER_KEY);
    await cache.delete(PAGE_OWNER_KEY);
  } catch {
    // grava marcador vazio para não casar com o dono do documento guardado
    await cache.put(OWNER_KEY, new Response(""));
    await cache.put(PAGE_OWNER_KEY, new Response(""));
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
