import { createFileRoute } from "@tanstack/react-router";
import { TelaLogin } from "@/components/TelaLogin";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Acesso — SisMatBel" },
      { name: "description", content: "Entrada no Sistema de Material Bélico SisMatBel." },
      { property: "og:title", content: "Acesso — SisMatBel" },
      {
        property: "og:description",
        content: "Entrada no Sistema de Material Bélico SisMatBel.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TelaLogin,
});
