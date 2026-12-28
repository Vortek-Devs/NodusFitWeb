import { describe, expect, it, vi } from "vitest";
import { createPwaOpeningGate } from "./opening-gate";

describe("createPwaOpeningGate", () => {
  it("navigates immediately when no opening is active", () => {
    const gate = createPwaOpeningGate();
    const navigate = vi.fn();

    gate.navigateWhenDone("/personal", navigate);

    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/personal");
  });

  it("holds the navigation while the opening plays and releases it once", () => {
    const gate = createPwaOpeningGate();
    const release = gate.hold();
    const navigate = vi.fn();

    expect(gate.isHeld()).toBe(true);
    gate.navigateWhenDone("/personal", navigate);
    expect(navigate).not.toHaveBeenCalled();

    release();
    release();

    expect(gate.isHeld()).toBe(false);
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/personal");
  });

  it("keeps only the latest destination and skips navigation when nothing is pending", () => {
    const gate = createPwaOpeningGate();
    const release = gate.hold();
    const first = vi.fn();
    const second = vi.fn();

    gate.navigateWhenDone("/onboarding", first);
    gate.navigateWhenDone("/student", second);
    release();
    release();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledWith("/student");

    // Depois de liberado, volta a navegar na hora.
    const later = vi.fn();
    gate.navigateWhenDone("/personal", later);
    expect(later).toHaveBeenCalledOnce();
  });
});
