import { createFileRoute } from "@tanstack/react-router";
import { TelaLogin } from "@/components/TelaLogin";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SiGA — Sistema de Gestão e Automação" },
      {
        name: "description",
        content:
          "Plataforma de automação assistida (RPA) e gestão integrada, com emissão de documentos, histórico e auditoria.",
      },
      { property: "og:title", content: "SiGA — Sistema de Gestão e Automação" },
      {
        property: "og:description",
        content:
          "Plataforma de automação assistida (RPA) e gestão integrada, com emissão de documentos, histórico e auditoria.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TelaLogin,
});
