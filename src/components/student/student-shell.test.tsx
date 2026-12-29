// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentShell } from "./student-shell";

const css = readFileSync("src/app/globals.css", "utf8");
const layout = readFileSync("src/app/layout.tsx", "utf8");
const identity = { name: "Ana Costa", email: "ana@example.test" };

function cssRuleBlock(source: string, selector: string, fromIndex = 0): string {
  const start = source.indexOf(`${selector} {`, fromIndex);
  if (start < 0) throw new Error(`Bloco ${selector} não encontrado`);
  const end = source.indexOf("}", start);
  return source.slice(start, end + 1);
}

function installThemeStyles() {
  const rootBlock = cssRuleBlock(css, ":root");
  const darkBlock = cssRuleBlock(css, ".dark", css.indexOf(":root {"));
  const studentBlock = cssRuleBlock(css, ".student-theme", css.indexOf("Aluno (F4b)"));
  const style = document.createElement("style");
  style.dataset.testTheme = "true";
  style.textContent = `${rootBlock}\n${darkBlock}\n${studentBlock}`;
  document.head.appendChild(style);
}

afterEach(() => {
  cleanup();
  document.head.querySelectorAll("style[data-test-theme]").forEach((node) => {
    node.remove();
  });
  document.documentElement.className = "";
});

function RouteSwitch() {
  const [route, setRoute] = useState<"student" | "personal">("student");
  return (
    <>
      <button
        onClick={() =>
          setRoute((current) => (current === "student" ? "personal" : "student"))
        }
        type="button"
      >
        trocar rota
      </button>
      {route === "student" ? (
        <StudentShell active="hoje" identity={identity}>
          <p>Conteúdo do aluno</p>
        </StudentShell>
      ) : (
        <div className="dark bg-page" data-testid="personal-route">
          Conteúdo do personal
        </div>
      )}
    </>
  );
}

describe("StudentShell — abas e tema claro por escopo", () => {
  it("mostra Hoje/Histórico/Progresso com links e marca a aba atual", () => {
    render(
      <StudentShell active="historico" identity={identity} title="Histórico">
        <p>Painel indisponível</p>
      </StudentShell>,
    );

    const nav = screen.getByRole("navigation", { name: "Navegação do aluno" });
    const hoje = screen.getByRole("link", { name: "Hoje" });
    const historico = screen.getByRole("link", { name: "Histórico" });
    const progresso = screen.getByRole("link", { name: "Progresso" });
    expect(nav).toContainElement(hoje);
    expect(hoje).toHaveAttribute("href", "/student");
    expect(historico).toHaveAttribute("href", "/student/history");
    expect(historico).toHaveAttribute("aria-current", "page");
    expect(hoje).not.toHaveAttribute("aria-current");
    expect(progresso).toHaveAttribute("href", "/student/progress");
    expect(progresso).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("heading", { level: 1, name: "Histórico" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Abrir menu da conta de Ana Costa" }),
    ).toBeVisible();
    expect(screen.getByText("Painel indisponível")).toBeVisible();
  });

  it("não renderiza cabeçalho próprio quando title não é passado (Hoje tem o seu)", () => {
    render(
      <StudentShell active="hoje" identity={identity}>
        <h1>Meu treino</h1>
      </StudentShell>,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Hoje" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("mantém o layout raiz escuro e define o bloco claro isolado em .student-theme", () => {
    expect(layout).toContain("dark h-full antialiased");
    expect(layout).not.toContain("student-theme");
    expect(css).toContain("--color-bg-page: #000000;");
    const block = cssRuleBlock(css, ".student-theme", css.indexOf("Aluno (F4b)"));
    expect(block).toContain("color-scheme: light;");
    expect(block).toContain("--color-bg-page: #f6f4ed;");
    expect(block).toContain("--color-bg-surface: #ffffff;");
    expect(block).toContain("--color-text-primary: #111111;");
    expect(block).toContain("--color-text-brand: #a13c00;");
    expect(block).toContain("--color-text-on-brand: #120c09;");
    expect(block).toContain("--color-focus-ring: #c94e05;");
    // O tema claro é um bloco novo no fim do CSS, sem alterar as regras do tema escuro.
    expect(css.indexOf("Aluno (F4b)")).toBeGreaterThan(
      css.indexOf(".auth-install-sheet :where(button):focus-visible"),
    );
  });

  it("Aluno claro e Personal escuro ao trocar de rota (e de volta)", () => {
    installThemeStyles();
    document.documentElement.className = "dark";
    render(<RouteSwitch />);

    const studentRoot = document.querySelector<HTMLElement>(
      "[data-student-theme='light']",
    );
    expect(studentRoot).not.toBeNull();
    expect(studentRoot).toHaveClass("student-theme");
    if (studentRoot) {
      expect(
        getComputedStyle(studentRoot).getPropertyValue("--color-bg-page").trim(),
      ).toBe("#f6f4ed");
    }
    expect(screen.queryByTestId("personal-route")).toBeNull();
    expect(document.documentElement).toHaveClass("dark");

    // Troca para rota do Personal: o wrapper claro sai e o tema escuro do <html> vale.
    fireEvent.click(screen.getByRole("button", { name: "trocar rota" }));
    expect(document.querySelector(".student-theme")).toBeNull();
    const personal = screen.getByTestId("personal-route");
    expect(getComputedStyle(personal).getPropertyValue("--color-bg-page").trim()).toBe(
      "#000000",
    );

    // Volta para o Aluno: o tema claro é reaplicado só no escopo do Aluno.
    fireEvent.click(screen.getByRole("button", { name: "trocar rota" }));
    const studentAgain = document.querySelector<HTMLElement>(
      "[data-student-theme='light']",
    );
    expect(studentAgain).not.toBeNull();
    if (studentAgain) {
      expect(
        getComputedStyle(studentAgain).getPropertyValue("--color-bg-page").trim(),
      ).toBe("#f6f4ed");
    }
    expect(document.documentElement).toHaveClass("dark");
  });
});
