import { createFileRoute } from "@tanstack/react-router";
import { TelaLogin } from "@/components/TelaLogin";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "SisMatBel — Cadastro guiado de cautelas" },
      {
        name: "description",
        content:
          "Fluxo guiado para cautela de armas, munições e coletes com numeração e validações automáticas.",
      },
      { property: "og:title", content: "SisMatBel — Cadastro guiado de cautelas" },
      {
        property: "og:description",
        content:
          "Fluxo guiado para cautela de armas, munições e coletes com numeração e validações automáticas.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TelaLogin,
});
