"use client";

import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconMinus,
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlus,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatKg } from "./workout-session-logic";
import type {
  ScreenRest,
  ScreenSetRow,
  WorkoutScreenModel,
  WorkoutScreenNotice,
} from "./workout-session-screen";

export type { WorkoutScreenNotice };

export type WorkoutScreenViewProps = {
  model: WorkoutScreenModel;
  notice?: WorkoutScreenNotice | null;
  onBack?: () => void;
  onCompleteSet?: () => void;
  onFinishWorkout?: () => void;
  onAdjustLoad?: (deltaSteps: number) => void;
  onAdjustReps?: (deltaSteps: number) => void;
  onRestMinus?: () => void;
  onRestPlus?: () => void;
  onToggleRestPause?: () => void;
  onSkipRest?: () => void;
  /** Desabilita o botão principal (ex.: toque já em andamento). */
  primaryDisabled?: boolean;
  /** Repetições em "–": pede para informar antes de concluir (Adendo 10). */
  repsWarning?: boolean;
  /** Ação dentro do aviso (ex.: "Tentar de novo"), no fluxo da tela (Adendo 11.2.1). */
  noticeAction?: { label: string; onClick: () => void } | null;
};

function SetRow({
  row,
  model,
  repsWarning,
  onAdjustLoad,
  onAdjustReps,
}: {
  row: ScreenSetRow;
  model: WorkoutScreenModel;
  repsWarning: boolean;
  onAdjustLoad?: (deltaSteps: number) => void;
  onAdjustReps?: (deltaSteps: number) => void;
}) {
  const active = row.state === "current" ? model.activeSet : null;
  const badStatus = row.status === "unsaved" || row.status === "rejected";
  return (
    <li className={`ws-set ws-set-${row.state}`}>
      <div className="ws-set-head">
        <span className="ws-set-number">{row.number}</span>
        <span className="ws-set-text">
          <span className="ws-set-name">Série {row.number}</span>
          {row.detail ? <span className="ws-set-detail">{row.detail}</span> : null}
        </span>
        {badStatus ? (
          <span className="ws-set-status">
            <span className="ws-set-feito ws-set-feito-bad">
              {row.status === "rejected" ? "Recusada" : "Não gravada"}
            </span>
            <span aria-hidden="true" className="ws-set-check ws-set-check-bad">
              <IconAlertTriangle aria-hidden="true" size={16} stroke={2.6} />
            </span>
          </span>
        ) : row.state === "done" ? (
          <span className="ws-set-status">
            <span className="ws-set-feito">Feito</span>
            <span aria-hidden="true" className="ws-set-check">
              <IconCheck aria-hidden="true" size={18} stroke={3} />
            </span>
          </span>
        ) : row.state === "current" ? (
          <span className="ws-set-status">
            <span className="ws-set-agora">Agora</span>
            <span aria-hidden="true" className="ws-set-ring" />
          </span>
        ) : (
          <span aria-hidden="true" className="ws-set-ring" />
        )}
      </div>
      {active ? (
        <div className="ws-set-inputs">
          <div className="ws-input-group">
            <span className="ws-input-label">Carga ({active.loadUnit})</span>
            <div className="ws-stepper">
              <button
                aria-label="Diminuir carga"
                className="ws-step"
                onClick={() => onAdjustLoad?.(-1)}
                type="button"
              >
                <IconMinus aria-hidden="true" size={18} stroke={2.6} />
              </button>
              <span className="ws-step-value ws-step-load">
                {active.loadKg === null ? "–" : formatKg(active.loadKg)}
              </span>
              <button
                aria-label="Aumentar carga"
                className="ws-step"
                onClick={() => onAdjustLoad?.(1)}
                type="button"
              >
                <IconPlus aria-hidden="true" size={18} stroke={2.6} />
              </button>
            </div>
          </div>
          <div className="ws-input-group">
            <span className="ws-input-label">Repetições</span>
            <div className="ws-stepper">
              <button
                aria-label="Diminuir repetições"
                className="ws-step"
                onClick={() => onAdjustReps?.(-1)}
                type="button"
              >
                <IconMinus aria-hidden="true" size={18} stroke={2.6} />
              </button>
              <span className="ws-step-value ws-step-reps">
                {active.reps === null ? "–" : active.reps}
              </span>
              <button
                aria-label="Aumentar repetições"
                className="ws-step"
                onClick={() => onAdjustReps?.(1)}
                type="button"
              >
                <IconPlus aria-hidden="true" size={18} stroke={2.6} />
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {active && repsWarning ? (
        <p className="ws-reps-warning" role="alert">
          Informe as repetições para concluir a série.
        </p>
      ) : null}
    </li>
  );
}

function RestBar({
  rest,
  onRestMinus,
  onRestPlus,
  onToggleRestPause,
  onSkipRest,
}: {
  rest: ScreenRest;
  onRestMinus?: () => void;
  onRestPlus?: () => void;
  onToggleRestPause?: () => void;
  onSkipRest?: () => void;
}) {
  return (
    <aside aria-label={rest.eyebrow} className="ws-rest">
      <div className="ws-rest-top">
        <div className="ws-rest-left">
          <p className="ws-rest-eyebrow">{rest.eyebrow}</p>
          <p className="ws-rest-time">{rest.timeText}</p>
        </div>
        <div className="ws-rest-right">
          <p className="ws-rest-next-label">{rest.nextLabel}</p>
          <p className="ws-rest-next-title">{rest.nextTitle}</p>
          <p className="ws-rest-next-detail">{rest.nextDetail}</p>
        </div>
      </div>
      <div
        className="ws-rest-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(rest.fraction * 100)}
      >
        <span
          className="ws-rest-bar-fill"
          style={{ width: `${Math.round(rest.fraction * 100)}%` }}
        />
      </div>
      <div className="ws-rest-actions">
        <button
          aria-label={`Diminuir descanso em ${rest.stepSeconds} segundos`}
          className="ws-rest-button"
          onClick={() => onRestMinus?.()}
          type="button"
        >
          -{rest.stepSeconds}s
        </button>
        <button
          aria-label={`Aumentar descanso em ${rest.stepSeconds} segundos`}
          className="ws-rest-button"
          onClick={() => onRestPlus?.()}
          type="button"
        >
          +{rest.stepSeconds}s
        </button>
        <button
          className="ws-rest-button ws-rest-button-primary"
          onClick={() => onToggleRestPause?.()}
          type="button"
        >
          {rest.paused ? (
            <IconPlayerPlayFilled aria-hidden="true" size={16} />
          ) : (
            <IconPlayerPauseFilled aria-hidden="true" size={16} />
          )}
          {rest.paused ? "Retomar" : "Pausar"}
        </button>
        <button className="ws-rest-button" onClick={() => onSkipRest?.()} type="button">
          Pular
        </button>
      </div>
    </aside>
  );
}

/**
 * Tela do treino em andamento (pranchas 01–07): só desenha o modelo; quem age
 * são os callbacks. O mesmo desenho existe no App (React Native).
 */
export function WorkoutScreenView({
  model,
  notice = null,
  onBack,
  onCompleteSet,
  onFinishWorkout,
  onAdjustLoad,
  onAdjustReps,
  onRestMinus,
  onRestPlus,
  onToggleRestPause,
  onSkipRest,
  primaryDisabled = false,
  repsWarning = false,
  noticeAction = null,
}: WorkoutScreenViewProps) {
  const resting = model.rest !== null;
  // Leitor de tela ouve só o começo e o fim do descanso (o relógio não é aria-live).
  const previousResting = useRef(resting);
  const [restAnnouncement, setRestAnnouncement] = useState("");
  useEffect(() => {
    if (resting && !previousResting.current) setRestAnnouncement("Descanso iniciado.");
    else if (!resting && previousResting.current)
      setRestAnnouncement("Descanso encerrado.");
    previousResting.current = resting;
  }, [resting]);
  return (
    <div className="student-theme ws-section" data-student-theme="light">
      <main
        className={`ws-screen pb-6 pt-[calc(1.5rem+env(safe-area-inset-top))]${
          resting ? " ws-screen-resting" : ""
        }`}
      >
        <p aria-live="polite" className="ws-sr-only">
          {restAnnouncement}
        </p>
        <header className="ws-head">
          <button
            aria-label="Voltar"
            className="ws-back"
            disabled={onBack === undefined}
            onClick={() => onBack?.()}
            type="button"
          >
            <IconChevronLeft aria-hidden="true" size={22} stroke={2.4} />
          </button>
          <div className="ws-head-main">
            <p className="student-eyebrow ws-eyebrow">TREINO EM ANDAMENTO</p>
            <h1 className="ws-title">{model.workoutName}</h1>
          </div>
          <span className="ws-role">ALUNO</span>
        </header>

        <div className="ws-top">
          <span className="ws-counter">{model.counter}</span>
          <span className="ws-time">{model.timeText}</span>
        </div>

        <div aria-hidden="true" className="ws-segments">
          {model.segments.map((segment) => {
            const fill =
              segment.state.kind === "done"
                ? 1
                : segment.state.kind === "current"
                  ? segment.state.fraction
                  : 0;
            return (
              <span
                className="ws-segment"
                key={segment.index}
                style={{
                  height: `${segment.height}px`,
                  left: `${segment.left}px`,
                  width: `${segment.width}px`,
                }}
              >
                <span
                  className="ws-segment-fill"
                  style={{ width: `${Math.round(fill * 1000) / 10}%` }}
                />
              </span>
            );
          })}
        </div>

        <section aria-label={model.exercise.name} className="ws-card">
          <div className="ws-ex">
            <h2 className="ws-ex-name">{model.exercise.name}</h2>
            <p className="ws-ex-prescription">{model.exercise.prescription}</p>
            {model.exercise.lastTime ? (
              <p className="ws-ex-last">{model.exercise.lastTime}</p>
            ) : null}
          </div>
          <ul className="ws-sets">
            {model.rows.map((row) => (
              <SetRow
                key={row.number}
                model={model}
                onAdjustLoad={onAdjustLoad}
                onAdjustReps={onAdjustReps}
                repsWarning={repsWarning}
                row={row}
              />
            ))}
          </ul>
        </section>

        {notice ? (
          <div
            className={`ws-notice ws-notice-${notice.tone}`}
            role={
              notice.tone === "danger" || notice.tone === "warning" ? "alert" : "status"
            }
          >
            <p className="ws-notice-title">{notice.title}</p>
            {notice.body ? <p className="ws-notice-body">{notice.body}</p> : null}
            {noticeAction ? (
              <Button
                className="ws-notice-action"
                onClick={noticeAction.onClick}
                variant="outline"
              >
                {noticeAction.label}
              </Button>
            ) : null}
          </div>
        ) : model.next ? (
          <div className="ws-next">
            <p className="ws-next-eyebrow">{model.next.title}</p>
            <p className="ws-next-text">{model.next.text}</p>
          </div>
        ) : null}

        {model.primary ? (
          <Button
            className="ws-primary"
            disabled={primaryDisabled}
            onClick={() => {
              if (model.primary?.kind === "finish-workout") onFinishWorkout?.();
              else onCompleteSet?.();
            }}
          >
            <IconCheck aria-hidden="true" size={18} stroke={2.8} />
            {model.primary.label}
          </Button>
        ) : null}
        {model.canEnd && !resting && model.primary?.kind !== "finish-workout" ? (
          <button className="ws-end" onClick={() => onFinishWorkout?.()} type="button">
            Encerrar treino
          </button>
        ) : null}

        {model.rest ? (
          <RestBar
            onRestMinus={onRestMinus}
            onRestPlus={onRestPlus}
            onSkipRest={onSkipRest}
            onToggleRestPause={onToggleRestPause}
            rest={model.rest}
          />
        ) : null}
      </main>
    </div>
  );
}
