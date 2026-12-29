"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatNodusDate } from "@/features/students/format-student-date";
import { studentQueryKeys } from "@/features/students/student-query-keys";
import { getStudent } from "@/features/students/students-api";
import { cn } from "@/lib/utils";
import { StudentLoading, StudentQueryError } from "./student-query-state";
import { StudentStatusBadge } from "./student-status-badge";

export function StudentDetailClient({ studentId }: { studentId: string }) {
  const query = useQuery({
    queryKey: studentQueryKeys.detail(studentId),
    queryFn: ({ signal }) => getStudent(studentId, signal),
  });
  const student = query.data;
  return (
    <div className="space-y-4 lg:space-y-5">
      <Button
        asChild
        className="min-h-11 w-fit rounded-[12px] lg:rounded-lg"
        variant="outline"
      >
        <Link href="/personal/students">Voltar para alunos</Link>
      </Button>
      {query.isPending ? (
        <StudentLoading detail />
      ) : query.isError ? (
        <StudentQueryError
          detail
          error={query.error}
          retry={() => {
            void query.refetch();
          }}
        />
      ) : (
        student && (
          <article className="rounded-xl border border-border bg-surface p-4 sm:p-5 lg:p-6">
            <p className="hidden text-sm font-semibold text-ink-brand lg:block">
              Aluno vinculado
            </p>
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="grid size-12 shrink-0 place-items-center rounded-full border border-border bg-elevated text-sm font-extrabold text-ink-brand"
              >
                {getInitials(student.name)}
              </span>
              <div className="min-w-0">
                <h1 className="break-words text-[22px] font-extrabold leading-7 tracking-normal text-ink-primary lg:mt-1 lg:font-display lg:text-2xl lg:font-normal">
                  {student.name}
                </h1>
                <div className="mt-1">
                  <StudentStatusBadge appearance="app" status={student.status} />
                </div>
              </div>
            </div>
            <Button
              asChild
              className="mt-4 min-h-[52px] w-full rounded-[14px] text-[15px] font-extrabold lg:min-h-11 lg:w-auto lg:rounded-lg lg:text-sm lg:font-semibold"
            >
              <Link
                href={`/personal/workouts/new?tipo=plano&studentId=${encodeURIComponent(student.id)}`}
              >
                Criar plano de treino
              </Link>
            </Button>
            <dl className="mt-5 grid gap-4 lg:mt-6 lg:grid-cols-2 lg:gap-5">
              <Detail label="E-mail" value={student.email} />
              <Detail
                className="hidden lg:block"
                label="Status"
                value={student.status === "ACTIVE" ? "Ativo" : "Inativo"}
              />
              <Detail label="Vínculo" value={formatNodusDate(student.linkedAt)} />
              <Detail label="Telefone" value={student.telefone ?? "Não informado"} />
              <Detail
                label="Nascimento"
                value={
                  student.birthDate ? formatNodusDate(student.birthDate) : "Não informado"
                }
              />
            </dl>
          </article>
        )
      )}
    </div>
  );
}

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toLocaleUpperCase("pt-BR") || "SF"
  );
}

function Detail({
  className,
  label,
  value,
}: {
  className?: string;
  label: string;
  value: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs font-extrabold text-ink-tertiary lg:font-semibold lg:uppercase lg:tracking-wide">
        {label}
      </dt>
      <dd className="mt-1 break-words text-[15px] text-ink-primary lg:text-sm">
        {value}
      </dd>
    </div>
  );
}
