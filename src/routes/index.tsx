import { createFileRoute } from "@tanstack/react-router";
import { TelaLogin } from "@/components/TelaLogin";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SiGA — Sistema de Gestão e Automação" },
      {
        name: "description",
        content:
          "Sistema de Gestão e Automação: integra SisMatBel, Controle e SEI-RJ, com histórico e monitoramento.",
      },
      { property: "og:title", content: "SiGA — Sistema de Gestão e Automação" },
      {
        property: "og:description",
        content:
          "Sistema de Gestão e Automação: integra SisMatBel, Controle e SEI-RJ, com histórico e monitoramento.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TelaLogin,
});
