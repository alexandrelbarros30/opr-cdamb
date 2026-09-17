import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  admin,
  checarChave,
  erro,
  policialSchema,
  respostaJson,
  soDigitos,
} from "@/lib/api-sismatbel.server";

const loteSchema = z.object({ policiais: z.array(policialSchema).min(1).max(500) });

export const Route = createFileRoute("/api/public/v1/policiais")({
  server: {
    handlers: {
      // Consulta um policial pelo RG (?rg=112038) ou lista os cadastrados.
      GET: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        const db = await admin();
        const rg = new URL(request.url).searchParams.get("rg");

        if (rg) {
          const { data: policial } = await db
            .from("policiais")
            .select("*")
            .eq("rg", soDigitos(rg))
            .maybeSingle();
          if (!policial) return erro(`Policial não encontrado para o RG ${rg}.`, 404);
          const [{ data: cautelas }, { data: autorizacoes }] = await Promise.all([
            db
              .from("cautelas")
              .select("numero, tipo, data_cautela, validade, status")
              .eq("policial_id", policial.id)
              .eq("status", "ATIVA"),
            db
              .from("autorizacoes")
              .select("numero, tipo, validade")
              .eq("policial_rg", policial.rg)
              .eq("utilizada", false),
          ]);
          return respostaJson({
            ok: true,
            policial,
            cautelas_ativas: cautelas ?? [],
            autorizacoes_livres: autorizacoes ?? [],
          });
        }

        const { data } = await db.from("policiais").select("*").order("nome").limit(500);
        return respostaJson({ ok: true, total: data?.length ?? 0, policiais: data ?? [] });
      },

      // Cadastra ou atualiza policiais em lote.
      POST: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        try {
          const corpo = loteSchema.parse(await request.json());
          const db = await admin();
          const linhas = corpo.policiais.map((p) => ({ ...p, rg: soDigitos(p.rg) }));
          const { data, error } = await db
            .from("policiais")
            .upsert(linhas, { onConflict: "rg" })
            .select("rg, nome");
          if (error) return erro(error.message, 400);
          return respostaJson({ ok: true, gravados: data?.length ?? 0, policiais: data }, 201);
        } catch (e) {
          return erro(e instanceof Error ? e.message : "Dados inválidos.", 400);
        }
      },
    },
  },
});
