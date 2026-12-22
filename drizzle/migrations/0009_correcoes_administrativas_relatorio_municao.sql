CREATE TABLE public.correcoes_relatorio_municao (
 registro_id text PRIMARY KEY,
 nome text NOT NULL DEFAULT '', posto text NOT NULL DEFAULT '', rg text NOT NULL DEFAULT '', lotacao text NOT NULL DEFAULT '',
 lote_antigo text, quantidade_antiga integer, lote_novo text, quantidade_nova integer,
 excluido boolean NOT NULL DEFAULT false,
 alterado_por uuid NOT NULL DEFAULT auth.uid(), atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.correcoes_relatorio_municao TO authenticated;
GRANT ALL ON public.correcoes_relatorio_municao TO service_role;
ALTER TABLE public.correcoes_relatorio_municao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin consulta correcoes" ON public.correcoes_relatorio_municao FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admin insere correcoes" ON public.correcoes_relatorio_municao FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND alterado_por = (select auth.uid()));
CREATE POLICY "Admin atualiza correcoes" ON public.correcoes_relatorio_municao FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND alterado_por = (select auth.uid()));
CREATE INDEX correcoes_relatorio_municao_alterado_por_idx ON public.correcoes_relatorio_municao (alterado_por);
CREATE OR REPLACE VIEW public.relatorio_municao WITH (security_invoker = true) AS
WITH originais AS (
 SELECT 'termo:'::text || t.id::text AS id, t.criado_em AS data, t.created_by AS operador_id, t.operador_nome AS operador, t.operador_rg, t.rg, t.nome, t.posto, t.lotacao, t.lote_antigo, t.quantidade_antiga, t.lote_novo, t.quantidade_nova, 'termo'::text AS fonte, 'Termo gerado'::text AS situacao, 'Termo de Munição'::text AS automacao, 'Documento gerado pelo operador; impressão física e entrega presencial não aferidas.'::text AS detalhe FROM public.trocas_municao t
 UNION ALL
 SELECT 'historico:' || h.id::text || ':' || d.n::text, h.criado_em, h.created_by, COALESCE(NULLIF(p.nome,''),h.usuario), COALESCE(p.rg,''), regexp_replace(COALESCE(d.item->>'rg',d.item->>'id',''),'\D','','g'), COALESCE(d.item->>'nome',''), COALESCE(d.item->>'posto',''), COALESCE(d.item->>'lotacao',''), NULL::text, NULL::integer, NULLIF(d.item->>'lote',''), CASE WHEN d.item->>'quantidade' ~ '^\d{1,3}$' THEN (d.item->>'quantidade')::integer ELSE NULL::integer END, 'historico', CASE WHEN h.automacao='Cadastro completo no SisMatBel' AND d.item->'passos'->>'municao'='concluido' THEN 'Cadastro de munição registrado' ELSE 'Evidência anterior' END, h.automacao, COALESCE(d.item->>'detalhe','') FROM public.historico_automacoes h CROSS JOIN LATERAL jsonb_array_elements(h.detalhes) WITH ORDINALITY d(item,n) LEFT JOIN public.profiles p ON p.id=h.created_by WHERE h.automacao=ANY(ARRAY['Consulta de materiais por RG','Impressão de carteirinhas (2 vias)','Cadastro completo no SisMatBel'])
 UNION ALL
 SELECT 'monitor:' || m.id || ':' || d.n::text, m.atualizado_em, m.created_by, COALESCE(NULLIF(p.nome,''),m.usuario), COALESCE(p.rg,''), regexp_replace(COALESCE(d.item->>'RG',''),'\D','','g'), COALESCE(d.item->>'Nome',''), COALESCE(d.item->>'GH',''), '', NULL::text, NULL::integer, COALESCE(NULLIF(d.item->>'Munição',''),NULLIF(d.item->>'Lote','')), CASE WHEN d.item->>'Qtd' ~ '^\d{1,3}$' THEN (d.item->>'Qtd')::integer ELSE NULL::integer END, 'monitor', 'Evidência anterior', m.automacao, COALESCE(d.item->>'Detalhe','') FROM public.monitor_sessoes m CROSS JOIN LATERAL jsonb_array_elements(m.linhas) WITH ORDINALITY d(item,n) LEFT JOIN public.profiles p ON p.id=m.created_by WHERE m.automacao=ANY(ARRAY['Consulta de materiais por RG','Impressão de carteirinhas (2 vias)','Cadastro completo no SisMatBel'])
 UNION ALL
 SELECT 'importacao:' || i.id::text, i.data::timestamp AT TIME ZONE 'America/Sao_Paulo', i.created_by, i.operador_nome, i.operador_rg, i.rg, i.nome, i.posto, i.lotacao, i.lote_antigo, i.quantidade_antiga, i.lote_novo, i.quantidade_nova, 'importacao', 'Troca informada na lista', 'Lista retroativa de munição', 'Lista fornecida pelo administrador; operador atribuído por ele. Horário e devolução não informados. Unidade: ' || i.unidade || '; calibre: ' || i.calibre || '; linha original: ' || i.linha::text FROM public.trocas_municao_importadas i
)
SELECT o.id, o.data, o.operador_id, o.operador, o.operador_rg,
 CASE WHEN c.registro_id IS NOT NULL THEN c.rg ELSE o.rg END AS rg,
 CASE WHEN c.registro_id IS NOT NULL THEN c.nome ELSE o.nome END AS nome,
 CASE WHEN c.registro_id IS NOT NULL THEN c.posto ELSE o.posto END AS posto,
 CASE WHEN c.registro_id IS NOT NULL THEN c.lotacao ELSE o.lotacao END AS lotacao,
 CASE WHEN c.registro_id IS NOT NULL THEN c.lote_antigo ELSE o.lote_antigo END AS lote_antigo,
 CASE WHEN c.registro_id IS NOT NULL THEN c.quantidade_antiga ELSE o.quantidade_antiga END AS quantidade_antiga,
 CASE WHEN c.registro_id IS NOT NULL THEN c.lote_novo ELSE o.lote_novo END AS lote_novo,
 CASE WHEN c.registro_id IS NOT NULL THEN c.quantidade_nova ELSE o.quantidade_nova END AS quantidade_nova,
 o.fonte, o.situacao, o.automacao,
 o.detalhe || CASE WHEN c.registro_id IS NOT NULL THEN ' Correção administrativa em ' || to_char(c.atualizado_em AT TIME ZONE 'America/Sao_Paulo','DD/MM/YYYY HH24:MI') || '; fonte original preservada.' ELSE '' END AS detalhe
FROM originais o LEFT JOIN public.correcoes_relatorio_municao c ON c.registro_id=o.id
WHERE NOT COALESCE(c.excluido,false);