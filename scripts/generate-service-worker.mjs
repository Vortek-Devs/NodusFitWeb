// Gera public/sw.js com uma versão de cache nova a cada build (hash do conteúdo de
// src/ + public/ + package.json/next.config.ts + este template). Assim qualquer deploy
// que mude uma tela muda os bytes de /sw.js, o navegador percebe a atualização e o
// aviso "Nova versão disponível" aparece; sem isso o SW ficaria idêntico entre builds.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
export const SERVICE_WORKER_TEMPLATE_PATH = path.join(
  SCRIPT_DIR,
  "service-worker.template.js",
);
export const SERVICE_WORKER_PLACEHOLDER = "__PWA_CACHE_VERSION__";
export const SERVICE_WORKER_CACHE_PREFIX = "nodusfit-offline-spike-";

function collectFiles(rootDir, relativeDir, acc) {
  const absoluteDir = path.join(rootDir, relativeDir);
  if (!existsSync(absoluteDir)) return;
  const entries = readdirSync(absoluteDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const relativePath = path.join(relativeDir, entry.name).split(path.sep).join("/");
    if (entry.isDirectory()) {
      collectFiles(rootDir, relativePath, acc);
      continue;
    }
    if (!entry.isFile()) continue;
    // public/sw.js é a saída gerada; não entra no hash para não criar dependência circular.
    if (relativePath === "public/sw.js") continue;
    acc.push(relativePath);
  }
}

function hashFile(hash, rootDir, relativePath) {
  hash.update(relativePath);
  hash.update("\0");
  hash.update(readFileSync(path.join(rootDir, relativePath)));
  hash.update("\0");
}

/** Versão de cache derivada do conteúdo da árvore (muda quando uma tela muda). */
export function computePwaCacheVersion(
  rootDir = REPO_ROOT,
  templatePath = SERVICE_WORKER_TEMPLATE_PATH,
) {
  const hash = createHash("sha256");
  const files = [];
  collectFiles(rootDir, "src", files);
  collectFiles(rootDir, "public", files);
  // Arquivos versionados que também mudam o bundle/configuração do build. Variáveis
  // de ambiente (ex.: NEXT_PUBLIC_*) não são versionadas e por isso não entram no hash;
  // o navegador só é avisado quando o conteúdo publicado muda de fato.
  for (const candidate of [
    "package.json",
    "package-lock.json",
    "next.config.ts",
    "postcss.config.mjs",
    "tsconfig.json",
  ]) {
    const full = path.join(rootDir, candidate);
    if (existsSync(full) && statSync(full).isFile()) files.push(candidate);
  }
  for (const relativePath of files.sort()) hashFile(hash, rootDir, relativePath);
  hash.update("template:service-worker.template.js\0");
  hash.update(readFileSync(templatePath));
  return `${SERVICE_WORKER_CACHE_PREFIX}${hash.digest("hex").slice(0, 12)}`;
}

/** Preenche o template do SW com a versão (sem placeholder residual). */
export function renderServiceWorkerSource(
  version,
  templatePath = SERVICE_WORKER_TEMPLATE_PATH,
) {
  const template = readFileSync(templatePath, "utf8");
  if (!template.includes(SERVICE_WORKER_PLACEHOLDER)) {
    throw new Error("service-worker template sem placeholder de versão");
  }
  const source = template.split(SERVICE_WORKER_PLACEHOLDER).join(version);
  if (source.includes(SERVICE_WORKER_PLACEHOLDER)) {
    throw new Error("placeholder de versão residual no service worker");
  }
  return source;
}

/** Regenera <rootDir>/public/sw.js e devolve a versão gerada. */
export function writeServiceWorker({
  rootDir = REPO_ROOT,
  templatePath = SERVICE_WORKER_TEMPLATE_PATH,
} = {}) {
  const version = computePwaCacheVersion(rootDir, templatePath);
  const source = renderServiceWorkerSource(version, templatePath);
  const target = path.join(rootDir, "public", "sw.js");
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, source, "utf8");
  return { version, target, bytes: Buffer.byteLength(source, "utf8"), source };
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const result = writeServiceWorker();
  process.stdout.write(
    `[service-worker] ${result.version} -> ${result.target} (${result.bytes} bytes)\n`,
  );
}
