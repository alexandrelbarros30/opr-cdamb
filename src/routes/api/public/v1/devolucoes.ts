import { createFileRoute } from "@tanstack/react-router";
import {
  admin,
  checarChave,
  devolucaoSchema,
  devolverApi,
  erro,
  respostaJson,
} from "@/lib/api-sismatbel.server";

export const Route = createFileRoute("/api/public/v1/devolucoes")({
  server: {
    handlers: {
      // Devolve armas, munições e coletes encerrando as cautelas informadas.
      POST: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        try {
          const corpo = devolucaoSchema.parse(await request.json());
          const db = await admin();
          const resultado = await devolverApi(db, corpo.cautelas);
          return respostaJson({ ok: true, ...resultado });
        } catch (e) {
          return erro(e instanceof Error ? e.message : "Dados inválidos.", 400);
        }
      },
    },
  },
});
