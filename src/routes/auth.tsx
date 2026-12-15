import { createFileRoute } from "@tanstack/react-router";
import { TelaLogin } from "@/components/TelaLogin";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Acesso — SiGA" },
      { name: "description", content: "Entrada no SiGA, Sistema de Gestão e Automação." },
      { property: "og:title", content: "Acesso — SiGA" },
      {
        property: "og:description",
        content: "Entrada no SiGA, Sistema de Gestão e Automação.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TelaLogin,
});
