const CACHE_VERSION = "nodusfit-treino-21899036aa53";
// Prefixo dos caches desta tela (o cache muda de versão a cada build).
const CACHE_PREFIX = "nodusfit-treino-";
// Caches do experimento antigo (Spike VOR-45): apagados na ativação.
const LEGACY_CACHE_PREFIX = "nodusfit-offline-spike-";
const TRAINING_CACHE = `${CACHE_VERSION}-training`;
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const TRAINING_PATH = "/student/workout";
// Só rotas públicas do shell offline: nunca incluir /api nem páginas de sessão/autenticação.
// A página /student/workout é personalizada (leva o aluno da sessão): NÃO entra no precache
// do install. Ela é guardada pelo handler de fetch na visita online (networkFirst com
// allowPrivate) e o cache é apagado no logout (clearServiceWorkerCaches).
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
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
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
    // página personalizada: guarda mesmo com cache-control private/no-store (senão não
    // abriria sem internet); o cache é limpo no logout para não servir a outro aluno
    event.respondWith(networkFirst(request, TRAINING_CACHE, { allowPrivate: true }));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC_CACHE));
  }
});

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
function isCacheableResponse(response, allowPrivate = false) {
  if (!response?.ok) return false;
  const headers = response.headers;
  if (!headers) return false;
  if (typeof headers.has === "function" && headers.has("set-cookie")) return false;
  if (allowPrivate) return true;
  const cacheControl =
    typeof headers.get === "function"
      ? (headers.get("cache-control") || "").toLowerCase()
      : "";
  return !/\b(no-store|private|no-cache)\b/.test(cacheControl);
}

async function networkFirst(request, cacheName, options = {}) {
  const cache = await caches.open(cacheName);
  const allowPrivate = options.allowPrivate === true;

  try {
    const response = await fetch(request);

    if (isCacheableResponse(response, allowPrivate)) {
      await cache.put(request, response.clone());
    }

    return response;
  } catch {
    const cachedResponse = await cache.match(request);

    if (cachedResponse) {
      return cachedResponse;
    }

    return caches.match(TRAINING_PATH);
  }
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
