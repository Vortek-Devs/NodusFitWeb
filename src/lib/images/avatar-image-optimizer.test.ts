// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AVATAR_INPUT_TOO_LARGE_MESSAGE,
  AVATAR_OUTPUT_QUALITY,
  AVATAR_OUTPUT_SIZE,
  AVATAR_OUTPUT_TOO_LARGE_ERROR,
  AVATAR_PROCESS_ERROR,
  computeSquareCrop,
  INVALID_AVATAR_TYPE_MESSAGE,
  isAllowedAvatarMimeType,
  MAX_AVATAR_INPUT_BYTES,
  MAX_AVATAR_OUTPUT_BYTES,
  optimizeAvatarImage,
  validateAvatarImageInput,
} from "./avatar-image-optimizer";

const BaseURL = URL;
const createObjectURL = vi.fn(() => "blob:avatar");
const revokeObjectURL = vi.fn();
let imageFail = false;
let imageNaturalWidth = 600;
let imageNaturalHeight = 400;
let lastImage: FakeImage | null = null;

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  decoding = "";
  naturalWidth = imageNaturalWidth;
  naturalHeight = imageNaturalHeight;
  width = 0;
  height = 0;
  private _src = "";
  set src(value: string) {
    this._src = value;
    lastImage = this;
    queueMicrotask(() => {
      if (imageFail) this.onerror?.();
      else this.onload?.();
    });
  }
  get src() {
    return this._src;
  }
}

class MockURL extends BaseURL {
  static createObjectURL = createObjectURL;
  static revokeObjectURL = revokeObjectURL;
}

function sizedFile(type = "image/png", size = 1024): Pick<File, "type" | "size"> {
  return { type, size };
}

function realAvatarFile(type = "image/png", bytes = 64): File {
  return new File([new Uint8Array(bytes)], "foto.png", { type });
}

const oversizedBlobs = new Map<string, Blob>();
function oversizedBlob(type: string): Blob {
  let blob = oversizedBlobs.get(type);
  if (!blob) {
    blob = new Blob([new Uint8Array(MAX_AVATAR_OUTPUT_BYTES + 1)], { type });
    oversizedBlobs.set(type, blob);
  }
  return blob;
}

function smallBlob(type: string, bytes = 2048): Blob {
  return new Blob([new Uint8Array(bytes)], { type });
}

interface CanvasRecord {
  context: {
    drawImage: ReturnType<typeof vi.fn>;
    fillRect: ReturnType<typeof vi.fn>;
    fillStyle: string;
    imageSmoothingEnabled: boolean;
    imageSmoothingQuality: string;
  };
  sizes: string[];
  toBlob: ReturnType<typeof vi.spyOn>;
}

function mockCanvas(
  handler: (
    canvas: HTMLCanvasElement,
    type: string | undefined,
    quality: number | undefined,
  ) => Blob | null,
): CanvasRecord {
  const context = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: "",
    imageSmoothingEnabled: false,
    imageSmoothingQuality: "low",
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  const sizes: string[] = [];
  const toBlob = vi
    .spyOn(HTMLCanvasElement.prototype, "toBlob")
    .mockImplementation(function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
      type?: string,
      quality?: number,
    ) {
      sizes.push(`${this.width}x${this.height}`);
      callback(handler(this, type, quality));
    });
  return { context, sizes, toBlob };
}

function stubBitmap(width = 1000, height = 800) {
  const close = vi.fn();
  const bitmap = { width, height, close };
  const createImageBitmapMock = vi.fn(async () => bitmap);
  vi.stubGlobal("createImageBitmap", createImageBitmapMock);
  return { bitmap, close, createImageBitmapMock };
}

beforeEach(() => {
  imageFail = false;
  imageNaturalWidth = 600;
  imageNaturalHeight = 400;
  lastImage = null;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  vi.stubGlobal("URL", MockURL);
  vi.stubGlobal("Image", FakeImage);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("avatar-image-optimizer — validação e helpers", () => {
  it("accepts jpeg, png and webp and rejects other types", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "IMAGE/PNG"]) {
      expect(validateAvatarImageInput(sizedFile(type))).toBeNull();
    }
    for (const type of ["image/gif", "image/svg+xml", "text/plain", ""]) {
      expect(isAllowedAvatarMimeType(type)).toBe(false);
      expect(validateAvatarImageInput(sizedFile(type))).toBe(INVALID_AVATAR_TYPE_MESSAGE);
    }
    expect(INVALID_AVATAR_TYPE_MESSAGE).toBe(
      "Formato inválido. Envie uma imagem JPG, PNG ou WebP.",
    );
  });

  it("rejects empty images and inputs over 25 MB", () => {
    expect(validateAvatarImageInput(sizedFile("image/png", 0))).toBe(
      "O arquivo está vazio. Escolha outra imagem.",
    );
    expect(
      validateAvatarImageInput(sizedFile("image/png", MAX_AVATAR_INPUT_BYTES)),
    ).toBeNull();
    expect(
      validateAvatarImageInput(sizedFile("image/png", MAX_AVATAR_INPUT_BYTES + 1)),
    ).toBe(AVATAR_INPUT_TOO_LARGE_MESSAGE);
    expect(AVATAR_INPUT_TOO_LARGE_MESSAGE).toBe(
      "A imagem é muito grande. Escolha um arquivo de até 25 MB.",
    );
  });

  it("computes a centered square crop for landscape, portrait and square images", () => {
    expect(computeSquareCrop(1000, 800)).toEqual({ sx: 100, sy: 0, side: 800 });
    expect(computeSquareCrop(600, 1000)).toEqual({ sx: 0, sy: 200, side: 600 });
    expect(computeSquareCrop(500, 500)).toEqual({ sx: 0, sy: 0, side: 500 });
  });
});

describe("optimizeAvatarImage", () => {
  it("crops the center to 512×512 and encodes WebP at quality 0.82", async () => {
    const { bitmap, close, createImageBitmapMock } = stubBitmap(1000, 800);
    const { context, sizes, toBlob } = mockCanvas((_canvas, type = "image/webp") =>
      smallBlob(type, 1500),
    );
    const file = realAvatarFile("image/png", 128);

    const result = await optimizeAvatarImage(file);

    expect(createImageBitmapMock).toHaveBeenCalledExactlyOnceWith(file, {
      imageOrientation: "from-image",
    });
    expect(context.fillStyle).toBe("#ffffff");
    expect(context.fillRect).toHaveBeenCalledExactlyOnceWith(0, 0, 512, 512);
    expect(context.fillRect.mock.invocationCallOrder[0]).toBeLessThan(
      context.drawImage.mock.invocationCallOrder[0],
    );
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(
      bitmap,
      100,
      0,
      800,
      800,
      0,
      0,
      AVATAR_OUTPUT_SIZE,
      AVATAR_OUTPUT_SIZE,
    );
    expect(context.imageSmoothingEnabled).toBe(true);
    expect(context.imageSmoothingQuality).toBe("high");
    expect(sizes).toEqual(["512x512"]);
    expect(toBlob.mock.calls[0][1]).toBe("image/webp");
    expect(toBlob.mock.calls[0][2]).toBe(AVATAR_OUTPUT_QUALITY);
    expect(result).toMatchObject({
      width: 512,
      height: 512,
      bytes: 1500,
      type: "image/webp",
      originalBytes: 128,
    });
    expect(result.file.name).toBe("avatar.webp");
    expect(result.file.type).toBe("image/webp");
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("falls back to a JPEG when the browser cannot encode WebP", async () => {
    stubBitmap(640, 480);
    const { toBlob } = mockCanvas((_canvas, type) => {
      if (type === "image/webp") return smallBlob("image/png", 128);
      return smallBlob("image/jpeg", 900);
    });

    const result = await optimizeAvatarImage(realAvatarFile("image/png"));

    expect(result.type).toBe("image/jpeg");
    expect(result.file.name).toBe("avatar.jpg");
    expect(result.file.type).toBe("image/jpeg");
    expect(result.bytes).toBe(900);
    expect(toBlob.mock.calls.map((call: unknown[]) => [call[1], call[2]])).toEqual([
      ["image/webp", AVATAR_OUTPUT_QUALITY],
      ["image/jpeg", AVATAR_OUTPUT_QUALITY],
    ]);
  });

  it("reduces quality while the encoded output exceeds 2 MB", async () => {
    stubBitmap(900, 900);
    let calls = 0;
    const { sizes, toBlob } = mockCanvas((_canvas, type = "image/webp") => {
      calls += 1;
      if (calls === 1) return oversizedBlob(type);
      return smallBlob(type, 1024);
    });

    const result = await optimizeAvatarImage(realAvatarFile("image/jpeg"));

    expect(result.bytes).toBeLessThanOrEqual(MAX_AVATAR_OUTPUT_BYTES);
    expect(result.width).toBe(512);
    expect(result.height).toBe(512);
    expect(sizes).toEqual(["512x512", "512x512"]);
    expect(toBlob.mock.calls.map((call: unknown[]) => call[2])).toEqual([
      AVATAR_OUTPUT_QUALITY,
      0.68,
    ]);
  });

  it("reduces dimensions when quality alone is not enough for the 2 MB limit", async () => {
    stubBitmap(900, 900);
    let calls = 0;
    const { sizes } = mockCanvas((_canvas, type = "image/webp") => {
      calls += 1;
      if (calls <= 3) return oversizedBlob(type);
      return smallBlob(type, 2048);
    });

    const result = await optimizeAvatarImage(realAvatarFile("image/png"));

    expect(result.width).toBe(384);
    expect(result.height).toBe(384);
    expect(result.bytes).toBeLessThanOrEqual(MAX_AVATAR_OUTPUT_BYTES);
    expect(sizes).toEqual(["512x512", "512x512", "512x512", "384x384"]);
  });

  it("fails clearly if no reduced output fits within 2 MB", async () => {
    stubBitmap(900, 900);
    mockCanvas((_canvas, type = "image/webp") => oversizedBlob(type));

    await expect(optimizeAvatarImage(realAvatarFile("image/png"))).rejects.toThrow(
      AVATAR_OUTPUT_TOO_LARGE_ERROR,
    );
    expect(AVATAR_OUTPUT_TOO_LARGE_ERROR).toBe(
      "Não foi possível otimizar a imagem para até 2 MB. Tente outra foto.",
    );
  });

  it("falls back to <img> + object URL when createImageBitmap fails", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new Error("sem createImageBitmap");
      }),
    );
    const { context } = mockCanvas((_canvas, type = "image/webp") => smallBlob(type));
    const file = realAvatarFile("image/png");

    const result = await optimizeAvatarImage(file);

    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(file);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:avatar");
    expect(lastImage?.src).toBe("blob:avatar");
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(
      lastImage,
      100,
      0,
      400,
      400,
      0,
      0,
      512,
      512,
    );
    expect(result.width).toBe(512);
    expect(result.height).toBe(512);
  });

  it("rejects with a clear message when the <img> fallback cannot decode the file", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    mockCanvas((_canvas, type = "image/webp") => smallBlob(type));
    imageFail = true;

    await expect(optimizeAvatarImage(realAvatarFile("image/png"))).rejects.toThrow(
      AVATAR_PROCESS_ERROR,
    );
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:avatar");
  });

  it("does not attempt to decode files rejected by validation", async () => {
    const createImageBitmapMock = vi.fn();
    vi.stubGlobal("createImageBitmap", createImageBitmapMock);

    await expect(optimizeAvatarImage(realAvatarFile("image/gif"))).rejects.toThrow(
      INVALID_AVATAR_TYPE_MESSAGE,
    );
    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });
});
