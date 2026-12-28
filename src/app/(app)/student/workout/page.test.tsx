// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StudentWorkoutPage from "./page";

beforeEach(() => {
  // A fila local abre o IndexedDB no efeito de montagem; o pedido fica pendente no teste.
  vi.stubGlobal("indexedDB", {
    open: vi.fn(() => ({
      onerror: null,
      onsuccess: null,
      onupgradeneeded: null,
      error: null,
      result: undefined,
    })),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps the spike header below the iOS status bar area", () => {
  render(<StudentWorkoutPage />);

  expect(screen.getByRole("main")).toHaveClass(
    "pb-6",
    "pt-[calc(1.5rem+env(safe-area-inset-top))]",
  );
});
