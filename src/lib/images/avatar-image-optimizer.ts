export const ALLOWED_AVATAR_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const MAX_AVATAR_INPUT_BYTES = 25 * 1024 * 1024;
export const MAX_AVATAR_OUTPUT_BYTES = 2 * 1024 * 1024;
export const AVATAR_OUTPUT_SIZE = 512;
export const AVATAR_OUTPUT_QUALITY = 0.82;

export const INVALID_AVATAR_TYPE_MESSAGE =
  "Formato inválido. Envie uma imagem JPG, PNG ou WebP.";
export const AVATAR_INPUT_TOO_LARGE_MESSAGE =
  "A imagem é muito grande. Escolha um arquivo de até 25 MB.";
export const AVATAR_PROCESS_ERROR =
  "Não foi possível processar a imagem. Tente novamente.";
export const AVATAR_OUTPUT_TOO_LARGE_ERROR =
  "Não foi possível otimizar a imagem para até 2 MB. Tente outra foto.";

const OUTPUT_STEPS = [
  { size: AVATAR_OUTPUT_SIZE, quality: AVATAR_OUTPUT_QUALITY },
  { size: AVATAR_OUTPUT_SIZE, quality: 0.68 },
  { size: AVATAR_OUTPUT_SIZE, quality: 0.54 },
  { size: 384, quality: 0.65 },
  { size: 384, quality: 0.5 },
  { size: 256, quality: 0.6 },
] as const;

export function isAllowedAvatarMimeType(type: string): boolean {
  const normalized = type.trim().toLowerCase();
  return (ALLOWED_AVATAR_MIME_TYPES as readonly string[]).includes(normalized);
}

/**
 * Valida o arquivo escolhido antes de decodificar. Retorna mensagem pt-BR ou
 * null quando o tipo é JPG/PNG/WebP e o arquivo tem até 25 MB.
 */
export function validateAvatarImageInput(
  file: Pick<File, "type" | "size">,
): string | null {
  if (!isAllowedAvatarMimeType(file.type)) return INVALID_AVATAR_TYPE_MESSAGE;
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return "O arquivo está vazio. Escolha outra imagem.";
  }
  if (file.size > MAX_AVATAR_INPUT_BYTES) return AVATAR_INPUT_TOO_LARGE_MESSAGE;
  return null;
}

/**
 * Recorte central quadrado: usa o menor lado como lado do quadrado e
 * centraliza a janela de recorte na outra dimensão.
 */
export function computeSquareCrop(
  width: number,
  height: number,
): { sx: number; sy: number; side: number } {
  const side = Math.min(width, height);
  return {
    sx: (width - side) / 2,
    sy: (height - side) / 2,
    side,
  };
}

interface DecodedAvatarSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}

function decodeWithImageElement(file: File): Promise<DecodedAvatarSource> {
  return new Promise((resolve, reject) => {
    const canUseObjectUrl =
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function" &&
      typeof Image !== "undefined";
    if (!canUseObjectUrl) {
      reject(new Error(AVATAR_PROCESS_ERROR));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    let settled = false;
    const revoke = () => URL.revokeObjectURL(url);

    image.decoding = "async";
    image.onload = () => {
      if (settled) return;
      settled = true;
      const width = image.naturalWidth || image.width;
      const height = image.naturalHeight || image.height;
      if (width <= 0 || height <= 0) {
        revoke();
        reject(new Error(AVATAR_PROCESS_ERROR));
        return;
      }
      resolve({ source: image, width, height, dispose: revoke });
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      revoke();
      reject(new Error(AVATAR_PROCESS_ERROR));
    };
    image.src = url;
  });
}

async function decodeAvatarSource(file: File): Promise<DecodedAvatarSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          dispose: () => {
            if (typeof bitmap.close === "function") bitmap.close();
          },
        };
      }
      if (typeof bitmap.close === "function") bitmap.close();
    } catch {
      // Fallback para <img> quando createImageBitmap não está disponível/falha.
    }
  }
  return decodeWithImageElement(file);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== "function") {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

async function encodeCanvas(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await canvasToBlob(canvas, "image/webp", quality);
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await canvasToBlob(canvas, "image/jpeg", quality);
  if (jpeg && jpeg.type === "image/jpeg") return jpeg;
  throw new Error(AVATAR_PROCESS_ERROR);
}

export interface OptimizedAvatarImage {
  file: File;
  width: number;
  height: number;
  bytes: number;
  type: string;
  originalBytes: number;
}

/**
 * Decodifica (createImageBitmap com fallback <img>), recorta o centro em
 * quadrado e redimensiona para 512×512. Codifica em WebP q=0.82 com fallback
 * JPEG e reduz qualidade/tamanho até a saída caber em 2 MB.
 */
export async function optimizeAvatarImage(file: File): Promise<OptimizedAvatarImage> {
  const validationError = validateAvatarImageInput(file);
  if (validationError) throw new Error(validationError);

  const decoded = await decodeAvatarSource(file);
  try {
    if (typeof document === "undefined") throw new Error(AVATAR_PROCESS_ERROR);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error(AVATAR_PROCESS_ERROR);
    const crop = computeSquareCrop(decoded.width, decoded.height);
    if (crop.side <= 0) throw new Error(AVATAR_PROCESS_ERROR);

    let chosen: { blob: Blob; size: number } | null = null;
    for (const step of OUTPUT_STEPS) {
      canvas.width = step.size;
      canvas.height = step.size;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      // Fundo branco evita que PNG/WebP transparente vire preto no fallback JPEG.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, step.size, step.size);
      context.drawImage(
        decoded.source,
        crop.sx,
        crop.sy,
        crop.side,
        crop.side,
        0,
        0,
        step.size,
        step.size,
      );
      const blob = await encodeCanvas(canvas, step.quality);
      if (blob.size <= MAX_AVATAR_OUTPUT_BYTES) {
        chosen = { blob, size: step.size };
        break;
      }
    }
    if (!chosen) throw new Error(AVATAR_OUTPUT_TOO_LARGE_ERROR);

    const extension = chosen.blob.type === "image/webp" ? "webp" : "jpg";
    const optimizedFile = new File([chosen.blob], `avatar.${extension}`, {
      type: chosen.blob.type,
    });
    return {
      file: optimizedFile,
      width: chosen.size,
      height: chosen.size,
      bytes: chosen.blob.size,
      type: chosen.blob.type,
      originalBytes: file.size,
    };
  } finally {
    decoded.dispose();
  }
}
