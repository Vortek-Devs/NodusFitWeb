// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PersonalInvitesPage, { metadata } from "./page";

vi.mock("@/components/students/personal-invites-client", () => ({
  PersonalInvitesClient: () => <p>Painel de convites do personal</p>,
}));

describe("PersonalInvitesPage", () => {
  it("renders the dedicated Convites client with private metadata", () => {
    render(<PersonalInvitesPage />);

    expect(screen.getByText("Painel de convites do personal")).toBeInTheDocument();
    expect(metadata.title).toBe("Convites | Nodus Fit");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });
});
