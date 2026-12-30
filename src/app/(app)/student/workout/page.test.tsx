// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StudentWorkoutPage from "./page";

const requireStudentAccess = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/student-access", () => ({ requireStudentAccess }));

const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));

beforeEach(() => {
  window.localStorage.clear();
  requireStudentAccess.mockResolvedValue({
    userId: "student-1",
    name: "Ana Costa",
    email: "ana@exemplo.test",
    studentProfileId: "sp-1",
  });
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps the header below the iOS status bar area", async () => {
  render(await StudentWorkoutPage());

  expect(screen.getByRole("main")).toHaveClass(
    "pb-6",
    "pt-[calc(1.5rem+env(safe-area-inset-top))]",
  );
  expect(await screen.findByText("TREINO EM ANDAMENTO")).toBeInTheDocument();
});
