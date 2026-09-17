import { createFileRoute } from "@tanstack/react-router";
import {
  admin,
  cautelaApiSchema,
  checarChave,
  criarCautelaApi,
  erro,
  respostaJson,
  soDigitos,
} from "@/lib/api-sismatbel.server";

export const Route = createFileRoute("/api/public/v1/cautelas")({
  server: {
    handlers: {
      // Lista cautelas; filtros opcionais ?rg= e ?status=
      GET: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        const db = await admin();
        const url = new URL(request.url);
        const rg = url.searchParams.get("rg");
        const status = url.searchParams.get("status");

        let consulta = db
          .from("cautelas")
          .select(
            "numero, tipo, data_cautela, validade, status, quantidade, autorizacao_numero, policiais(rg, nome, opm), armas(numero, tipo), coletes(numero), lotes_municao(lote, calibre)",
          )
          .order("created_at", { ascending: false })
          .limit(200);
        if (status) consulta = consulta.eq("status", status.toUpperCase());
        if (rg) {
          const { data: policial } = await db
            .from("policiais")
            .select("id")
            .eq("rg", soDigitos(rg))
            .maybeSingle();
          if (!policial) return erro(`Policial não encontrado para o RG ${rg}.`, 404);
          consulta = consulta.eq("policial_id", policial.id);
        }

        const { data, error } = await consulta;
        if (error) return erro(error.message, 400);
        return respostaJson({ ok: true, total: data?.length ?? 0, cautelas: data ?? [] });
      },

      // Cria a cautela com numeração, validade e validações automáticas.
      POST: async ({ request }) => {
        const negado = checarChave(request);
        if (negado) return negado;
        try {
          const entrada = cautelaApiSchema.parse(await request.json());
          const db = await admin();
          const resultado = await criarCautelaApi(db, entrada);
          return respostaJson({ ok: true, ...resultado }, 201);
        } catch (e) {
          return erro(e instanceof Error ? e.message : "Não foi possível criar a cautela.", 400);
        }
      },
    },
  },
});
