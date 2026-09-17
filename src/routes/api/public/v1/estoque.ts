import { createFileRoute } from "@tanstack/react-router";
import {
  admin,
  checarChave,
  erro,
  estoqueSchema,
  respostaJson,
  soDigitos,
} from "@/lib/api-sismatbel.server";

export const Route = createFileRoute("/api/public/v1/estoque")({
  server: {
    handlers: {
      // Situação atual do material bélico disponível.
      GET: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        const db = await admin();
        const [armas, lotes, coletes] = await Promise.all([
          db.from("armas").select("numero, tipo, calibre, situacao").order("numero"),
          db.from("lotes_municao").select("lote, calibre, quantidade_disponivel").order("lote"),
          db.from("coletes").select("numero, situacao, unidade").order("numero"),
        ]);
        const listaArmas = armas.data ?? [];
        const listaColetes = coletes.data ?? [];
        return respostaJson({
          ok: true,
          resumo: {
            armas_disponiveis: listaArmas.filter((a) => a.situacao === "DISPONIVEL").length,
            coletes_disponiveis: listaColetes.filter((c) => c.situacao === "DISPONIVEL").length,
            municao_disponivel: (lotes.data ?? []).reduce(
              (s, l) => s + l.quantidade_disponivel,
              0,
            ),
          },
          armas: listaArmas,
          lotes: lotes.data ?? [],
          coletes: listaColetes,
        });
      },

      // Importa armas, coletes, lotes de munição e autorizações em lote.
      POST: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        try {
          const corpo = estoqueSchema.parse(await request.json());
          const db = await admin();
          const resultado: Record<string, number> = {};

          if (corpo.armas.length) {
            const { error } = await db.from("armas").upsert(corpo.armas, { onConflict: "numero" });
            if (error) return erro(error.message, 400);
            resultado["armas"] = corpo.armas.length;
          }
          if (corpo.coletes.length) {
            const { error } = await db
              .from("coletes")
              .upsert(corpo.coletes, { onConflict: "numero" });
            if (error) return erro(error.message, 400);
            resultado["coletes"] = corpo.coletes.length;
          }
          if (corpo.lotes.length) {
            const { error } = await db
              .from("lotes_municao")
              .upsert(corpo.lotes, { onConflict: "lote" });
            if (error) return erro(error.message, 400);
            resultado["lotes"] = corpo.lotes.length;
          }
          if (corpo.autorizacoes.length) {
            const linhas = corpo.autorizacoes.map((a) => ({
              ...a,
              policial_rg: soDigitos(a.policial_rg),
            }));
            const { error } = await db
              .from("autorizacoes")
              .upsert(linhas, { onConflict: "numero" });
            if (error) return erro(error.message, 400);
            resultado["autorizacoes"] = linhas.length;
          }

          return respostaJson({ ok: true, gravados: resultado }, 201);
        } catch (e) {
          return erro(e instanceof Error ? e.message : "Dados inválidos.", 400);
        }
      },
    },
  },
});
