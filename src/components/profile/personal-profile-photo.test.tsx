// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PersonalProfilePhoto } from "./personal-profile-photo";

const { replace, optimizeAvatarImageMock } = vi.hoisted(() => ({
  replace: vi.fn(),
  optimizeAvatarImageMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/lib/images/avatar-image-optimizer", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/images/avatar-image-optimizer")>();
  return { ...actual, optimizeAvatarImage: optimizeAvatarImageMock };
});

const updatedAt = "2026-12-22T01:00:00Z";
const imageUrl = "https://cdn.example.test/avatar.webp";
const optimizedFile = new File([new Uint8Array(32)], "avatar.webp", {
  type: "image/webp",
});
const optimized = {
  file: optimizedFile,
  width: 512,
  height: 512,
  bytes: 100,
  type: "image/webp",
  originalBytes: 16,
};
const fetchMock = vi.fn<typeof fetch>();

type PhotoProps = Parameters<typeof PersonalProfilePhoto>[0];

function renderPhoto(overrides: Partial<PhotoProps> = {}) {
  const onImageChange = overrides.onImageChange ?? vi.fn();
  const props: PhotoProps = {
    image: null,
    avatarSource: "NONE",
    name: "Personal Nodus",
    ...overrides,
    onImageChange,
  };
  const view = render(<PersonalProfilePhoto {...props} />);
  return { ...view, onImageChange, props };
}

function validFile() {
  return new File([new Uint8Array(16)], "foto.png", { type: "image/png" });
}

function chooseFile(file: File) {
  fireEvent.change(screen.getByLabelText("Alterar foto"), {
    target: { files: [file] },
  });
}

function photoRegion() {
  return screen.getByRole("region", { name: "Foto de perfil" });
}

beforeEach(() => {
  fetchMock.mockReset();
  replace.mockReset();
  optimizeAvatarImageMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PersonalProfilePhoto", () => {
  it("renders initials fallback, accessible file input and hint when there is no photo", () => {
    const { onImageChange } = renderPhoto();

    const region = photoRegion();
    expect(region).toHaveAttribute("data-avatar-source", "NONE");
    expect(region).not.toHaveAttribute("aria-busy");
    expect(within(region).getByText("PN")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();

    const input = screen.getByLabelText("Alterar foto") as HTMLInputElement;
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "image/jpeg,image/png,image/webp");
    expect(input).toHaveAttribute("aria-describedby", "avatar-hint");
    expect(input).toBeEnabled();
    const hint = screen.getByText(
      "JPG, PNG ou WebP até 25 MB. A foto é otimizada automaticamente.",
    );
    expect(hint).toHaveAttribute("id", "avatar-hint");
    const label = input.closest("label");
    expect(label).not.toBeNull();
    expect(label).toHaveClass("min-h-11", "focus-within:outline-2");
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(onImageChange).not.toHaveBeenCalled();
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses NF when the account name is empty", () => {
    renderPhoto({ name: "   " });
    expect(screen.getByText("NF")).toBeInTheDocument();
  });

  it("renders the photo with no-referrer and falls back to initials when the image fails", () => {
    renderPhoto({
      image: "https://lh3.googleusercontent.com/a/avatar.jpg",
      avatarSource: "GOOGLE",
    });

    expect(photoRegion()).toHaveAttribute("data-avatar-source", "GOOGLE");
    const img = screen.getByRole("img", { name: "Foto de perfil de Personal Nodus" });
    expect(img).toHaveAttribute("src", "https://lh3.googleusercontent.com/a/avatar.jpg");
    expect(img).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(img).toHaveClass("size-full", "object-cover");
    expect(screen.queryByText("PN")).toBeNull();
    const remove = screen.getByRole("button", { name: "Remover foto" });
    expect(remove).toHaveClass("min-h-11", "focus-visible:outline-2");

    fireEvent.error(img);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("PN")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeEnabled();
  });

  it("prepares, uploads and announces success while disabling controls", async () => {
    let resolveOptimize: (value: typeof optimized) => void = () => {};
    let resolveUpload: (response: Response) => void = () => {};
    optimizeAvatarImageMock.mockReturnValue(
      new Promise<typeof optimized>((resolve) => {
        resolveOptimize = resolve;
      }),
    );
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveUpload = resolve;
        }),
    );
    const { onImageChange, rerender, props } = renderPhoto();
    const file = validFile();

    chooseFile(file);

    expect(optimizeAvatarImageMock).toHaveBeenCalledExactlyOnceWith(file);
    const preparing = screen.getByText("Preparando imagem…");
    expect(preparing).toHaveAttribute("role", "status");
    expect(photoRegion()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByLabelText("Alterar foto")).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => resolveOptimize(optimized));

    const uploading = await screen.findByText("Enviando foto…");
    expect(uploading).toHaveAttribute("role", "status");
    expect(screen.getByLabelText("Alterar foto")).toBeDisabled();
    expect(photoRegion()).toHaveAttribute("aria-busy", "true");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/backend/v1/me/avatar");
    expect(init?.method).toBe("PUT");
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get("file")).toBeInstanceOf(File);
    expect(JSON.stringify(init?.headers ?? {})).not.toMatch(/content-type/i);

    await act(async () => {
      resolveUpload(
        Response.json({ image: imageUrl, avatarSource: "CUSTOM", updatedAt }),
      );
    });

    const success = await screen.findByText("Foto de perfil atualizada.");
    expect(success).toHaveAttribute("role", "status");
    expect(screen.queryByText("Enviando foto…")).toBeNull();
    expect(screen.queryByText("Preparando imagem…")).toBeNull();
    expect(screen.getByLabelText("Alterar foto")).toBeEnabled();
    expect(photoRegion()).not.toHaveAttribute("aria-busy");
    expect(onImageChange).toHaveBeenCalledExactlyOnceWith({
      image: imageUrl,
      avatarSource: "CUSTOM",
    });

    rerender(
      <PersonalProfilePhoto
        {...props}
        avatarSource="CUSTOM"
        image={imageUrl}
        onImageChange={onImageChange}
      />,
    );
    expect(
      screen.getByRole("img", { name: "Foto de perfil de Personal Nodus" }),
    ).toHaveAttribute("src", imageUrl);
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeEnabled();
    expect(photoRegion()).toHaveAttribute("data-avatar-source", "CUSTOM");
  });

  it("removes the photo, disables controls while pending and announces success", async () => {
    let resolveDelete: (response: Response) => void = () => {};
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    const { onImageChange, rerender, props } = renderPhoto({
      avatarSource: "CUSTOM",
      image: imageUrl,
    });

    fireEvent.click(screen.getByRole("button", { name: "Remover foto" }));

    const removing = screen.getByText("Removendo…");
    expect(removing).toHaveAttribute("role", "status");
    expect(photoRegion()).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeDisabled();
    expect(screen.getByLabelText("Alterar foto")).toBeDisabled();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/backend/v1/me/avatar");
    expect(init?.method).toBe("DELETE");
    expect(init?.credentials).toBe("include");
    expect(init?.body).toBeUndefined();

    await act(async () => {
      resolveDelete(Response.json({ image: null, avatarSource: "NONE", updatedAt }));
    });

    const success = await screen.findByText("Foto de perfil removida.");
    expect(success).toHaveAttribute("role", "status");
    expect(screen.queryByText("Removendo…")).toBeNull();
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeEnabled();
    expect(screen.getByLabelText("Alterar foto")).toBeEnabled();
    expect(photoRegion()).not.toHaveAttribute("aria-busy");
    expect(onImageChange).toHaveBeenCalledExactlyOnceWith({
      image: null,
      avatarSource: "NONE",
    });

    rerender(
      <PersonalProfilePhoto
        {...props}
        avatarSource="NONE"
        image={null}
        onImageChange={onImageChange}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("PN")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(photoRegion()).toHaveAttribute("data-avatar-source", "NONE");
  });

  it("shows inline errors for invalid type and oversized input without calling the API", () => {
    const { onImageChange } = renderPhoto();

    chooseFile(new File(["x"], "foto.gif", { type: "image/gif" }));
    const typeAlert = screen.getByRole("alert");
    expect(typeAlert).toHaveTextContent(
      "Formato inválido. Envie uma imagem JPG, PNG ou WebP.",
    );
    expect(typeAlert).toHaveAttribute("id", "avatar-error");
    expect(screen.getByLabelText("Alterar foto")).toHaveAttribute(
      "aria-describedby",
      "avatar-hint avatar-error",
    );
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();

    const big = new File(["x"], "grande.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 25 * 1024 * 1024 + 1 });
    chooseFile(big);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "A imagem é muito grande. Escolha um arquivo de até 25 MB.",
    );
    expect(optimizeAvatarImageMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onImageChange).not.toHaveBeenCalled();
  });

  it("shows the optimizer error inline and re-enables controls", async () => {
    optimizeAvatarImageMock.mockRejectedValue(
      new Error("Não foi possível processar a imagem. Tente novamente."),
    );
    const { onImageChange } = renderPhoto();

    chooseFile(validFile());

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível processar a imagem. Tente novamente.",
    );
    expect(screen.getByLabelText("Alterar foto")).toBeEnabled();
    expect(photoRegion()).not.toHaveAttribute("aria-busy");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onImageChange).not.toHaveBeenCalled();
  });

  const errorCases: [string, () => Promise<Response>, string][] = [
    [
      "413",
      () => Promise.resolve(Response.json({ status: 413 }, { status: 413 })),
      "A imagem ultrapassa o limite de 2 MB. Escolha uma foto menor.",
    ],
    [
      "415",
      () => Promise.resolve(Response.json({ status: 415 }, { status: 415 })),
      "Formato de imagem não suportado. Envie um arquivo JPG, PNG ou WebP.",
    ],
    [
      "422",
      () => Promise.resolve(Response.json({ status: 422 }, { status: 422 })),
      "Não foi possível processar a imagem. Envie outra foto JPG, PNG ou WebP.",
    ],
    [
      "403",
      () => Promise.resolve(Response.json({ status: 403 }, { status: 403 })),
      "Você não tem permissão para alterar a foto deste perfil.",
    ],
    [
      "409",
      () =>
        Promise.resolve(
          Response.json(
            { status: 409, detail: "detalhe interno secreto" },
            { status: 409 },
          ),
        ),
      "Conclua seu perfil antes de alterar a foto.",
    ],
    [
      "500",
      () =>
        Promise.resolve(
          Response.json({ status: 500, detail: "stack trace secret" }, { status: 500 }),
        ),
      "Não foi possível atualizar a foto agora. Tente novamente em instantes.",
    ],
    [
      "rede",
      () => Promise.reject(new TypeError("offline")),
      "Não foi possível conectar ao serviço. Verifique sua conexão e tente novamente.",
    ],
  ];

  it.each(
    errorCases,
  )("shows an inline alert for %s errors without changing the photo", async (_label, response, message) => {
    optimizeAvatarImageMock.mockResolvedValue(optimized);
    fetchMock.mockImplementation(() => response());
    const { onImageChange } = renderPhoto({ image: imageUrl, avatarSource: "CUSTOM" });

    chooseFile(validFile());

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    expect(alert).not.toHaveTextContent("detalhe interno secreto");
    expect(alert).not.toHaveTextContent("stack trace secret");
    expect(onImageChange).not.toHaveBeenCalled();
    expect(screen.queryByText("Foto de perfil atualizada.")).toBeNull();
    expect(screen.getByLabelText("Alterar foto")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Remover foto" })).toBeEnabled();
    expect(photoRegion()).not.toHaveAttribute("aria-busy");
    expect(
      screen.getByRole("img", { name: "Foto de perfil de Personal Nodus" }),
    ).toHaveAttribute("src", imageUrl);
  });

  it("redirects once to the access page on 401 and hides the controls", async () => {
    optimizeAvatarImageMock.mockResolvedValue(optimized);
    fetchMock.mockImplementation(async () =>
      Response.json({ status: 401 }, { status: 401 }),
    );
    const onImageChange = vi.fn();
    const view = render(
      <PersonalProfilePhoto
        avatarSource="CUSTOM"
        image={imageUrl}
        name="Personal Nodus"
        onImageChange={onImageChange}
      />,
    );

    chooseFile(validFile());

    await waitFor(() =>
      expect(replace).toHaveBeenCalledExactlyOnceWith("/acesso?perfil=personal", {
        scroll: false,
      }),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Sessão encerrada. Voltando ao acesso.",
    );
    expect(screen.queryByLabelText("Alterar foto")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
    expect(onImageChange).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    view.rerender(
      <PersonalProfilePhoto
        avatarSource="CUSTOM"
        image={imageUrl}
        name="Personal Nodus"
        onImageChange={onImageChange}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("does not loop the 401 redirect under StrictMode", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ status: 401 }, { status: 401 }),
    );
    render(
      <StrictMode>
        <PersonalProfilePhoto
          avatarSource="CUSTOM"
          image={imageUrl}
          name="Personal Nodus"
          onImageChange={vi.fn()}
        />
      </StrictMode>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Remover foto" }));

    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith("/acesso?perfil=personal", {
      scroll: false,
    });
    expect(screen.queryByRole("button", { name: "Remover foto" })).toBeNull();
  });
});
