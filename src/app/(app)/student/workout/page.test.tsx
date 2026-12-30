// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import StudentWorkoutPage from "./page";

afterEach(cleanup);

it("keeps the header below the iOS status bar area", () => {
  render(<StudentWorkoutPage />);

  expect(screen.getByRole("main")).toHaveClass(
    "pb-6",
    "pt-[calc(1.5rem+env(safe-area-inset-top))]",
  );
  expect(screen.getByText("TREINO EM ANDAMENTO")).toBeInTheDocument();
});
