/**
 * Estado da tela do treino em andamento guardado no aparelho (B1.c): progresso,
 * séries registradas, descanso em curso (com horários absolutos) e o retrato da
 * prescrição para reabrir sem internet.
 *
 * Guardado em pedaços de 900 caracteres (o SecureStore do App limita o tamanho por
 * chave) com geração: os pedaços novos vão primeiro, depois a meta; só então os
 * pedaços da geração antiga são apagados. Mesmo arquivo na Web e no App.
 */

export type TextStore = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

export const SCREEN_CHUNK_SIZE = 900;

export function screenMetaKey(studentId: string, sessionId: string): string {
  return `nodusfit.treino.tela.v1.${studentId}.${sessionId}.meta`;
}

export function screenChunkKey(
  studentId: string,
  sessionId: string,
  generation: number,
  part: number,
): string {
  return `nodusfit.treino.tela.v1.${studentId}.${sessionId}.g${generation}.p${part}`;
}

export type ScreenTextRead =
  | { status: "empty" }
  | { status: "invalid" }
  | { status: "failed" }
  | { status: "ok"; text: string };

function readMeta(
  raw: string | null,
): { generation: number; parts: number } | "invalid" | "empty" {
  if (raw === null || raw.trim() === "") return "empty";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return "invalid";
    const { generation, parts } = parsed as Record<string, unknown>;
    if (
      typeof generation !== "number" ||
      typeof parts !== "number" ||
      !Number.isInteger(generation) ||
      !Number.isInteger(parts) ||
      generation < 1 ||
      parts < 1
    ) {
      return "invalid";
    }
    return { generation, parts };
  } catch {
    return "invalid";
  }
}

let screenWriteChain: Promise<unknown> = Promise.resolve();

/** Uma gravação por vez (geração e pedaços não se misturam entre chamadas simultâneas). */
export function writeScreenText(
  store: TextStore,
  studentId: string,
  sessionId: string,
  text: string,
): Promise<"saved" | "notSaved"> {
  const task = () => writeScreenTextNow(store, studentId, sessionId, text);
  const next = screenWriteChain.then(task, task);
  screenWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next.catch(() => "notSaved" as const);
}

async function writeScreenTextNow(
  store: TextStore,
  studentId: string,
  sessionId: string,
  text: string,
): Promise<"saved" | "notSaved"> {
  try {
    let previous: { generation: number; parts: number } | null = null;
    try {
      const meta = readMeta(await store.get(screenMetaKey(studentId, sessionId)));
      if (meta !== "empty" && meta !== "invalid") previous = meta;
    } catch {
      previous = null;
    }
    const generation = (previous?.generation ?? 0) + 1;
    const parts: string[] = [];
    for (let index = 0; index < text.length; index += SCREEN_CHUNK_SIZE) {
      parts.push(text.slice(index, index + SCREEN_CHUNK_SIZE));
    }
    if (parts.length === 0) parts.push("");
    for (let part = 0; part < parts.length; part += 1) {
      await store.set(
        screenChunkKey(studentId, sessionId, generation, part),
        parts[part],
      );
    }
    await store.set(
      screenMetaKey(studentId, sessionId),
      JSON.stringify({ generation, parts: parts.length }),
    );
    if (previous) {
      for (let part = 0; part < previous.parts; part += 1) {
        try {
          await store.remove(
            screenChunkKey(studentId, sessionId, previous.generation, part),
          );
        } catch {
          // sobra de geração antiga não atrapalha a leitura (a meta aponta para a nova)
        }
      }
    }
    return "saved";
  } catch {
    return "notSaved";
  }
}

export async function readScreenText(
  store: TextStore,
  studentId: string,
  sessionId: string,
): Promise<ScreenTextRead> {
  let rawMeta: string | null;
  try {
    rawMeta = await store.get(screenMetaKey(studentId, sessionId));
  } catch {
    return { status: "failed" };
  }
  const meta = readMeta(rawMeta);
  if (meta === "empty" || meta === "invalid") return { status: meta };
  let text = "";
  for (let part = 0; part < meta.parts; part += 1) {
    let chunk: string | null;
    try {
      chunk = await store.get(
        screenChunkKey(studentId, sessionId, meta.generation, part),
      );
    } catch {
      return { status: "failed" };
    }
    if (chunk === null) return { status: "invalid" };
    text += chunk;
  }
  return { status: "ok", text };
}

/**
 * Apaga o estado da tela: a meta primeiro, depois os pedaços da geração apontada.
 * Falha ao apagar → `notSaved` (quem chama não dá a limpeza por feita, 12.2.2).
 * Entra na mesma fila das gravações: uma gravação já enfileirada não ressuscita o texto.
 */
export function removeScreenText(
  store: TextStore,
  studentId: string,
  sessionId: string,
): Promise<"saved" | "notSaved"> {
  const task = () => removeScreenTextNow(store, studentId, sessionId);
  const next = screenWriteChain.then(task, task);
  screenWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next.catch(() => "notSaved" as const);
}

async function removeScreenTextNow(
  store: TextStore,
  studentId: string,
  sessionId: string,
): Promise<"saved" | "notSaved"> {
  try {
    const meta = readMeta(await store.get(screenMetaKey(studentId, sessionId)));
    await store.remove(screenMetaKey(studentId, sessionId));
    if (meta === "empty") return "saved";
    if (meta === "invalid") return "notSaved";
    for (let part = 0; part < meta.parts; part += 1) {
      await store.remove(screenChunkKey(studentId, sessionId, meta.generation, part));
    }
    return "saved";
  } catch {
    return "notSaved";
  }
}
