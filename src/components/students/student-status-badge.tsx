import { Badge } from "@/components/ui/badge";
import type { StudentStatus } from "@/lib/contracts/students";

const APP_BADGE_CLASSES: Record<StudentStatus, string> = {
  ACTIVE:
    "shrink-0 px-2.5 py-1 text-[11px] font-extrabold tracking-[0.3px] lg:border-transparent lg:bg-success-bg lg:px-2 lg:py-0.5 lg:text-xs lg:font-semibold lg:tracking-normal lg:text-success-text",
  INACTIVE:
    "shrink-0 border-transparent bg-warning-bg px-2.5 py-1 text-[11px] font-extrabold tracking-[0.3px] text-warning-text lg:border lg:border-border lg:bg-surface lg:px-2 lg:py-0.5 lg:text-xs lg:font-semibold lg:tracking-normal lg:text-ink-primary",
};

export function StudentStatusBadge({
  status,
  appearance = "default",
}: {
  status: StudentStatus;
  appearance?: "default" | "app";
}) {
  return (
    <Badge
      className={appearance === "app" ? APP_BADGE_CLASSES[status] : undefined}
      variant={
        status === "ACTIVE" ? "success" : appearance === "app" ? "warning" : "outline"
      }
    >
      {status === "ACTIVE" ? "Ativo" : "Inativo"}
    </Badge>
  );
}
