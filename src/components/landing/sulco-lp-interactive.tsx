"use client";

import { useRef, useState } from "react";

type DemoView = "personal" | "aluno" | "evolucao";
type QuestionKey = "ordem" | "carga" | "pausa";

const viewOrder: DemoView[] = ["personal", "aluno", "evolucao"];

const viewLabels: Record<DemoView, string> = {
  personal: "Ver treino do aluno",
  aluno: "Ver evolução",
  evolucao: "Voltar ao painel",
};

const viewNames: Record<DemoView, string> = {
  personal: "Personal",
  aluno: "Aluno",
  evolucao: "Evolução",
};

const benefits: Record<DemoView, Array<{ title: string; body: string }>> = {
  personal: [
    {
      title: "Quem precisa de uma mensagem?",
      body: " Veja quem treinou hoje e há quantos dias cada aluno está parado.",
    },
    {
      title: "O que muda na próxima ficha?",
      body: " Consulte a evolução das cargas antes de ajustar o plano.",
    },
    {
      title: "Quem ainda precisa pagar?",
      body: " Confira as mensalidades pendentes no painel.",
    },
  ],
  aluno: [
    {
      title: "Depois do supino, o quê?",
      body: " Abra o treino de hoje e veja a sequência, as séries e as repetições.",
    },
    {
      title: "Já deu o descanso?",
      body: " O timer conta o intervalo entre as séries.",
    },
    {
      title: "Quanto eu levantei?",
      body: " Registre a carga de cada exercício para consultar na volta.",
    },
  ],
  evolucao: [
    {
      title: "A carga subiu?",
      body: " Compare o histórico do mesmo exercício e veja os recordes pessoais.",
    },
    {
      title: "O treino virou rotina?",
      body: " Confira a frequência junto com a evolução das cargas.",
    },
    {
      title: "O que ajustar?",
      body: " Leve o histórico para a próxima conversa com o personal.",
    },
  ],
};

const questions: Record<
  QuestionKey,
  { label: string; title: string; detail: string; body: string }
> = {
  ordem: {
    label: "O que vem depois do supino?",
    title: "Crucifixo inclinado",
    detail: "3 × 12 · 20 kg",
    body: "O aluno confere o exercício seguinte na ficha, junto com as séries e as repetições.",
  },
  carga: {
    label: "Qual foi minha última carga?",
    title: "Supino reto",
    detail: "4 × 10 · 80 kg",
    body: "O histórico do exercício mostra a carga registrada. O aluno pode comparar antes de começar a série.",
  },
  pausa: {
    label: "Já acabou o descanso?",
    title: "Tríceps corda",
    detail: "0:48 de descanso",
    body: "O timer mostra quanto falta para a próxima série. A ficha continua aberta no mesmo lugar.",
  },
};

const questionOrder: QuestionKey[] = ["ordem", "carga", "pausa"];

export function SulcoDemo() {
  const [view, setView] = useState<DemoView>("personal");

  function advance() {
    const index = viewOrder.indexOf(view);
    setView(viewOrder[(index + 1) % viewOrder.length]);
  }

  return (
    <section
      aria-labelledby="sulco-audience"
      className="sulco-chapter sulco-product"
      id="produto"
      tabIndex={-1}
    >
      <div>
        <span className="sulco-eyebrow">Explore o Sulco FitApp</span>
        <h2 id="sulco-audience">
          Da sua ficha
          <br />
          ao treino dele.
        </h2>
        <p className="sulco-guide">
          Escolha uma visão e acompanhe o que acontece dos dois lados do treino.
        </p>
        <fieldset className="sulco-switch">
          <legend className="sulco-sr-only">Escolher visão da demonstração</legend>
          {viewOrder.map((item) => (
            <button
              aria-controls={`sulco-benefit-${item} sulco-device-${item}`}
              aria-pressed={view === item}
              id={`sulco-tab-${item}`}
              key={item}
              onClick={() => setView(item)}
              type="button"
            >
              <span aria-hidden="true">{`0${viewOrder.indexOf(item) + 1} `}</span>
              {viewNames[item]}
            </button>
          ))}
        </fieldset>
        <div className="sulco-benefits">
          {viewOrder.map((item) => (
            <ul
              aria-labelledby={`sulco-tab-${item}`}
              data-side={item}
              hidden={view !== item}
              id={`sulco-benefit-${item}`}
              key={item}
            >
              {benefits[item].map((entry) => (
                <li key={entry.title}>
                  <strong>{entry.title}</strong>
                  {entry.body}
                </li>
              ))}
            </ul>
          ))}
        </div>
        <div className="sulco-demo-nav">
          <small className="sulco-sample">Dados de exemplo</small>
          <button className="sulco-advance" onClick={advance} type="button">
            {viewLabels[view]} <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
      <div className="sulco-studio">
        <div aria-atomic="true" aria-live="polite" className="sulco-device">
          <div className="sulco-device-brand">
            Sulco <i>FitApp</i>
          </div>
          <div
            data-side="evolucao"
            hidden={view !== "evolucao"}
            id="sulco-device-evolucao"
          >
            <small>Minha evolução</small>
            <h3>Supino reto</h3>
            <strong className="sulco-record">+12 kg</strong>
            <small>Recorde pessoal</small>
            <svg
              aria-label="Exemplo de evolução crescente da carga no supino"
              className="sulco-graph"
              role="img"
              viewBox="-4 0 165 50"
            >
              <path d="M0 5H155M0 23H155M0 41H155" stroke="#444" />
              <polyline
                fill="none"
                points="0,40 22,35 48,28 78,20 108,13 135,9 155,5"
                stroke="currentColor"
                strokeWidth="2"
              />
              <circle cx="155" cy="5" fill="currentColor" r="4" />
            </svg>
            <small>Evolução de carga</small>
            <ul className="sulco-roster">
              <li>64 treinos</li>
              <li>87% de aderência</li>
            </ul>
          </div>
          <div
            data-side="personal"
            hidden={view !== "personal"}
            id="sulco-device-personal"
          >
            <small>Painel do Personal</small>
            <h3>Seus alunos</h3>
            <ul className="sulco-roster">
              <li>
                <b>JP</b>
                <span>
                  João P.
                  <small>Treinou hoje · 87%</small>
                </span>
              </li>
              <li>
                <b>MC</b>
                <span>
                  Maria C.
                  <small>2 dias sem treinar</small>
                </span>
              </li>
              <li>
                <b>RF</b>
                <span>
                  Rafael F.
                  <small>Pagamento pendente</small>
                </span>
              </li>
              <li>
                <b>AK</b>
                <span>
                  Ana K.
                  <small>Treinou hoje · 91%</small>
                </span>
              </li>
            </ul>
          </div>
          <div data-side="aluno" hidden={view !== "aluno"} id="sulco-device-aluno">
            <small>Treino de hoje</small>
            <h3>Peito + Tríceps</h3>
            <small>Plano A · Semana 4</small>
            <progress aria-label="Exercícios" max={5} value={3} />3 de 5 exercícios
            <ul className="sulco-roster">
              <li>
                <span>
                  Supino reto
                  <small>4x10 · 80kg</small>
                </span>
              </li>
              <li>
                <span>
                  Crucifixo inclinado
                  <small>3x12 · 20kg</small>
                </span>
              </li>
              <li>
                <span>
                  Tríceps corda
                  <small>Série 2/4 · em andamento</small>
                </span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function SulcoInbox() {
  const [question, setQuestion] = useState<QuestionKey>("ordem");
  const answer = questions[question];

  return (
    <section aria-labelledby="sulco-intervalo" className="sulco-chapter sulco-inbox">
      <div className="sulco-context">
        <span className="sulco-eyebrow">Antes e depois</span>
        <h2 id="sulco-intervalo">
          No meio da série,
          <br />
          <em>quem responde?</em>
        </h2>
        <p className="sulco-p">
          Seu aluno está na academia. Você está dando aula. Veja o que ele pode consultar
          no próprio treino.
        </p>
        <fieldset className="sulco-questions">
          <legend className="sulco-sr-only">Perguntas de exemplo do aluno</legend>
          {questionOrder.map((item) => (
            <button
              aria-controls="sulco-answer"
              aria-pressed={question === item}
              key={item}
              onClick={() => setQuestion(item)}
              type="button"
            >
              {questions[item].label}
            </button>
          ))}
        </fieldset>
      </div>
      <div className="sulco-reply">
        <div className="sulco-notification">
          <small>Antes · Notificação de exemplo</small>
          <strong>{answer.label}</strong>
        </div>
        <svg aria-hidden="true" className="sulco-route" fill="none" viewBox="0 0 100 64">
          <path d="M10 0v14q0 16 16 16h44q16 0 16 16v14m-9-9 9 9 9-9" />
        </svg>
        <div
          aria-atomic="true"
          aria-live="polite"
          className="sulco-answer"
          id="sulco-answer"
        >
          <small>Com Sulco FitApp · Exemplo</small>
          {questionOrder.map((item) => (
            <div data-answer={item} hidden={question !== item} key={item}>
              <h3>{questions[item].title}</h3>
              <b>{questions[item].detail}</b>
              <p>{questions[item].body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SulcoDemoDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        aria-haspopup="dialog"
        className="sulco-cta"
        onClick={() => dialogRef.current?.showModal()}
        type="button"
      >
        <svg
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="m10 8 6 4-6 4z" fill="currentColor" />
        </svg>
        Ver demo
      </button>
      <dialog
        aria-labelledby="sulco-workout-title"
        className="sulco-dialog"
        ref={dialogRef}
      >
        <div className="sulco-demo-head">
          <span className="sulco-kicker">Treino de hoje</span>
          <button
            aria-label="Fechar demo"
            className="sulco-close"
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            ×
          </button>
        </div>
        <h2 id="sulco-workout-title">Peito + Tríceps</h2>
        <p>Plano A · Semana 4</p>
        <progress aria-label="Exercícios" max={5} value={3} />3 de 5 exercícios
        <ul>
          <li>
            Supino reto<small>4x10 · 80kg</small>
          </li>
          <li>
            Crucifixo inclinado<small>3x12 · 20kg</small>
          </li>
          <li>
            Tríceps corda<small>Série 2/4 · em andamento</small>
          </li>
          <li>
            Mergulho<small>3x falha</small>
          </li>
        </ul>
      </dialog>
    </>
  );
}
