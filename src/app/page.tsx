import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  SulcoDemo,
  SulcoDemoDialog,
  SulcoInbox,
} from "@/components/landing/sulco-lp-interactive";
import { createPublicPageMetadata } from "@/lib/seo";

const personalAccessHref = "/acesso?perfil=personal";

export const metadata: Metadata = createPublicPageMetadata({
  title: "Nodus Fit | Do seu catálogo à semana do aluno",
  description:
    "Organize alunos, exercícios, modelos de treino e planos semanais em um só espaço para personal trainers.",
  path: "",
});

const steps = [
  {
    image: "/lp-sulco/passo-turma.jpg",
    number: "01",
    title: "Abra sua turma",
    body: "Crie seu perfil de personal. É dali que você convida cada aluno e acompanha a rotina da turma.",
  },
  {
    image: "/lp-sulco/passo-convite.jpg",
    number: "02",
    title: "Mande um link",
    body: "Envie o convite pelo WhatsApp. Assim que o aluno se cadastra, ele aparece no seu painel.",
  },
  {
    image: "/lp-sulco/passo-execucao.jpg",
    number: "03",
    title: "Acompanhe a execução",
    body: "Defina séries, cargas e descanso. O aluno recebe o treino no celular e registra o que fez.",
  },
];

const features = [
  {
    summary: "Reaproveite a ficha, ajuste a carga",
    body: "Parta de um modelo de treino A, B ou C e ajuste exercícios, séries e intervalos para cada aluno. A estrutura fica pronta para a próxima ficha.",
  },
  {
    summary: "Deixe a próxima série à vista",
    body: "Na academia, o aluno abre o treino do dia, marca a série concluída e acompanha o descanso. O histórico mostra a carga usada na última sessão.",
  },
  {
    summary: "Perceba quando o ritmo cair",
    body: "Compare a frequência da semana com a última atividade de cada aluno. Use essa informação para escolher quem chamar e entender o que mudou.",
  },
  {
    summary: "Confira os pagamentos em aberto",
    body: "Veja vencimentos e mensalidades pendentes no painel antes de mandar uma cobrança.",
  },
  {
    summary: "Mostre um treino antes do cadastro",
    body: "Envie o link público da ficha para quem quer conhecer seu trabalho. A pessoa consegue abrir o treino sem criar uma conta.",
  },
];

const faq = [
  {
    question: "O aluno precisa pagar para usar?",
    answer: "Não. O aluno usa de graça para sempre. Quem assina é o personal.",
  },
  {
    question: "Funciona no iPhone e Android?",
    answer:
      "Sim. O Sulco FitApp é um PWA. O aluno ou o personal abre o site, toca em “Adicionar à tela inicial” e pronto.",
  },
  {
    question: "E se meus alunos não quiserem usar um app novo?",
    answer: "O treino do dia já aparece na tela e eles acompanham o próprio progresso.",
  },
  {
    question: "Tenho alunos presenciais e online. Funciona para os dois?",
    answer:
      "Alunos presenciais podem usar durante a aula com timer e checklist. Alunos online ficam com o plano no app e você acompanha a aderência em tempo real.",
  },
  {
    question: "Posso cancelar quando quiser?",
    answer: "Sim, sem burocracia e sem multa. Cancele pelo painel quando quiser.",
  },
];

export default function Home() {
  return (
    <div className="sulco-lp" id="inicio">
      <a className="sulco-skip" href="#produto">
        Pular para a demonstração
      </a>
      <div aria-hidden="true" className="sulco-reading" />
      <header className="sulco-header">
        <Link className="sulco-brand" href="/" aria-label="Sulco FitApp — início">
          <span className="sulco-logo">
            <Image
              alt=""
              height={583}
              src="/lp-sulco/logo-sulco.png"
              unoptimized
              width={427}
            />
          </span>
          <span className="sulco-caption">Marca candidata · Beta aberto</span>
        </Link>
        <nav aria-label="Navegação principal">
          <a href="#produto">Demonstração</a>
          <a href="#como">Como funciona</a>
          <a href="#recursos">Funcionalidades</a>
          <a href="#duvidas">FAQ</a>
        </nav>
        <div className="sulco-tools">
          <Link className="sulco-top" href={personalAccessHref}>
            Começar grátis <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </header>

      <main>
        <div className="sulco-stage">
          <section aria-labelledby="sulco-title" className="sulco-intro">
            <span className="sulco-beta">Beta aberto · +200 personais</span>
            <h1 className="sulco-h1" id="sulco-title">
              <span>Você passou </span>
              <span>o treino. </span>
              <span>Quem fez?</span>
            </h1>
            <p className="sulco-p">
              Abra o Sulco FitApp e veja quem treinou e quem parou. Enquanto você decide
              quem chamar, seu aluno já tem a próxima série e a carga anterior na tela.
            </p>
            <div className="sulco-actions">
              <Link className="sulco-cta sulco-primary" href={personalAccessHref}>
                Começar grátis
                <svg
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path d="M3 12h17m-7-7 7 7-7 7" />
                </svg>
              </Link>
              <SulcoDemoDialog />
            </div>
            <ul className="sulco-trust">
              <li>Sem cartão de crédito</li>
              <li>Cancele quando quiser</li>
              <li>Aluno usa de graça para sempre</li>
            </ul>
          </section>
          <div aria-hidden="true" className="sulco-visual">
            <Image
              alt=""
              className="sulco-photo"
              fill
              preload={true}
              sizes="(max-width: 900px) 100vw, 64vw"
              src="/lp-sulco/hero-academia.jpg"
              unoptimized
            />
            <div className="sulco-slash" />
          </div>
          <div className="sulco-meter">
            <div className="sulco-clock">
              <svg aria-hidden="true" fill="none" strokeWidth="4" viewBox="0 0 72 72">
                <circle cx="36" cy="36" r="32" stroke="#444" />
                <circle
                  cx="36"
                  cy="36"
                  pathLength="100"
                  r="32"
                  stroke="currentColor"
                  strokeDasharray="87 100"
                  strokeLinecap="round"
                />
              </svg>
              87%
            </div>
            <div>
              <small>Painel · Exemplo</small>
              <strong>João P. · Treinou hoje</strong>
            </div>
          </div>
        </div>

        <SulcoDemo />
        <SulcoInbox />

        <section
          aria-labelledby="sulco-flow"
          className="sulco-chapter sulco-sequence"
          id="como"
        >
          <span className="sulco-eyebrow">Como funciona</span>
          <h2 id="sulco-flow">Do convite à última série.</h2>
          <ol className="sulco-steps">
            {steps.map((step) => (
              <li key={step.number}>
                <div className="sulco-frame">
                  <Image
                    alt=""
                    fill
                    sizes="(max-width: 800px) 100vw, 33vw"
                    src={step.image}
                    unoptimized
                  />
                  <b>{step.number}</b>
                </div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="sulco-features"
          className="sulco-chapter sulco-split"
          id="recursos"
        >
          <div>
            <span className="sulco-eyebrow">Funcionalidades</span>
            <h2 id="sulco-features">
              Menos tempo
              <br />
              na planilha.
              <br />
              <em>Mais atenção</em>
              <br />
              <em>ao aluno.</em>
            </h2>
          </div>
          <div className="sulco-folds">
            {features.map((feature, index) => (
              <details key={feature.summary} open={index === 0}>
                <summary>{feature.summary}</summary>
                <p>{feature.body}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="sulco-together" className="sulco-scene">
          <Image
            alt=""
            fill
            sizes="100vw"
            src="/lp-sulco/cena-academia.jpg"
            unoptimized
          />
          <h2 id="sulco-together">
            <span>O aluno lembra</span>
            <br />
            <span>do esforço.</span>
            <br />
            <em>O histórico guarda a carga.</em>
          </h2>
        </section>

        <section
          aria-labelledby="sulco-questions"
          className="sulco-chapter sulco-split"
          id="duvidas"
        >
          <div>
            <span className="sulco-eyebrow">FAQ</span>
            <h2 id="sulco-questions">
              Perguntas
              <br />
              frequentes
            </h2>
          </div>
          <div className="sulco-folds">
            {faq.map((item) => (
              <details key={item.question}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="sulco-start" className="sulco-chapter sulco-finish">
          <h2 id="sulco-start">
            Seu próximo treino
            <br />
            começa aqui.
          </h2>
          <div className="sulco-conversion">
            <Link className="sulco-cta" href={personalAccessHref}>
              Começar grátis <span aria-hidden="true">↗</span>
            </Link>
            <small>Sem cartão · Cancele quando quiser</small>
            <Link className="sulco-finish-link" href="/contato">
              Falar com a equipe
            </Link>
          </div>
        </section>
      </main>

      <footer className="sulco-footer">
        <strong>
          Sulco FitApp <small>· Marca candidata</small>
        </strong>
        <Link href="/contato">Contato</Link>
        <a href="#inicio">Voltar ao topo ↑</a>
      </footer>
    </div>
  );
}
