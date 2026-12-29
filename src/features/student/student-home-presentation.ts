import type { StudentHomeResponse } from "@/lib/contracts/student-home";
import type { AssignmentPrescriptionSnapshot } from "@/lib/contracts/training";

const WEEKDAYS = [
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
  "Domingo",
] as const;

export function weekdayName(weekday: number): string {
  return WEEKDAYS[weekday - 1] ?? "Dia inválido";
}

function parseCalendarDate(value: string): { year: number; month: number; day: number } {
  const [year, month, day] = value.split("-").map((part) => Number.parseInt(part, 10));
  return { year, month, day };
}

/** dd/mm/aaaa a partir de uma data civil YYYY-MM-DD (sem passar por UTC). */
export function formatStudentDate(value: string): string {
  const { year, month, day } = parseCalendarDate(value);
  if (!year || !month || !day) return value;
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

/** ISO weekday (1 = segunda … 7 = domingo) de uma data civil YYYY-MM-DD. */
export function isoWeekdayFromCalendarDate(value: string): number {
  const { year, month, day } = parseCalendarDate(value);
  if (!year || !month || !day) return 1;
  const weekday = new Date(year, month - 1, day).getDay();
  return weekday === 0 ? 7 : weekday;
}

/** Cabeçalho do cartão, ex.: "Quarta, 23/12". */
export function formatTodayLabel(referenceDate: string, weekday?: number): string {
  const { month, day } = parseCalendarDate(referenceDate);
  const isoWeekday = weekday ?? isoWeekdayFromCalendarDate(referenceDate);
  if (!month || !day) return weekdayName(isoWeekday);
  return `${weekdayName(isoWeekday)}, ${String(day).padStart(2, "0")}/${String(
    month,
  ).padStart(2, "0")}`;
}

export interface StudentPlanPresentation {
  readonly tone: "current" | "upcoming";
  readonly statusLabel: "Ativo" | "Agendado";
  readonly dateText: string;
  readonly startsOn: string;
  readonly endsOn: string | null;
}

/**
 * Etiqueta do plano decidida pelo estado da API (não recalcula vigência no cliente).
 * Dentro da vigência (WORKOUT_AVAILABLE/REST_DAY) é sempre "Ativo"/"Desde <data>",
 * mesmo que o status persistido na API seja SCHEDULED. "Agendado"/"Começa em <data>"
 * só vale para plano que ainda não começou (UPCOMING_ASSIGNMENT).
 */
export function getStudentPlanPresentation(
  home: StudentHomeResponse,
): StudentPlanPresentation | null {
  if (home.state === "NO_ASSIGNMENT") return null;
  if (home.state === "UPCOMING_ASSIGNMENT") {
    const upcoming = home.nextAssignment;
    if (!upcoming) return null;
    return {
      tone: "upcoming",
      statusLabel: "Agendado",
      dateText: `Começa em ${formatStudentDate(upcoming.startsOn)}`,
      startsOn: upcoming.startsOn,
      endsOn: upcoming.endsOn,
    };
  }
  const current = home.activeAssignment;
  if (!current) return null;
  return {
    tone: "current",
    statusLabel: "Ativo",
    dateText: `Desde ${formatStudentDate(current.startsOn)}`,
    startsOn: current.startsOn,
    endsOn: current.endsOn,
  };
}

export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function exercisesLabel(count: number): string {
  return countLabel(count, "exercício", "exercícios");
}

export function blocksLabel(count: number): string {
  return countLabel(count, "bloco", "blocos");
}

/** "4 séries · 10 reps · 80 kg · 60s descanso" (mesmo formato do App). */
export function formatPrescription(prescription: AssignmentPrescriptionSnapshot): string {
  const reps =
    prescription.repsMin === prescription.repsMax
      ? `${prescription.repsMin} reps`
      : `${prescription.repsMin}–${prescription.repsMax} reps`;
  const load =
    prescription.suggestedLoadKg === null
      ? "carga livre"
      : `${prescription.suggestedLoadKg} kg`;
  return `${prescription.sets} séries · ${reps} · ${load} · ${prescription.restSeconds}s descanso`;
}
