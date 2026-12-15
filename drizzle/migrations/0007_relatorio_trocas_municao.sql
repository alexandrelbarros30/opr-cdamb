CREATE TABLE public.trocas_municao (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), criado_em timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
 chave text NOT NULL, nome text NOT NULL, posto text NOT NULL, rg text NOT NULL, lotacao text NOT NULL,
 lote_antigo text NOT NULL, quantidade_antiga integer NOT NULL CHECK (quantidade_antiga BETWEEN 1 AND 999),
 lote_novo text NOT NULL, quantidade_nova integer NOT NULL CHECK (quantidade_nova BETWEEN 1 AND 999),
 operador_nome text NOT NULL, operador_posto text NOT NULL, operador_rg text NOT NULL,
 UNIQUE(created_by,chave)
);
CREATE INDEX trocas_municao_data_idx ON public.trocas_municao(criado_em DESC,id);
CREATE INDEX trocas_municao_owner_idx ON public.trocas_municao(created_by);
CREATE INDEX trocas_municao_rg_idx ON public.trocas_municao(rg);
GRANT SELECT,INSERT ON public.trocas_municao TO authenticated;
GRANT ALL ON public.trocas_municao TO service_role;
ALTER TABLE public.trocas_municao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Dono ou admin consulta termos" ON public.trocas_municao FOR SELECT TO authenticated USING (created_by=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Operador registra seu termo" ON public.trocas_municao FOR INSERT TO authenticated WITH CHECK (created_by=auth.uid());
COMMENT ON TABLE public.trocas_municao IS 'Termos documentados: geração de documento não comprova impressão física ou entrega presencial.';
CREATE VIEW public.relatorio_municao WITH (security_invoker=true) AS
SELECT 'termo:'||t.id::text id,t.criado_em data,t.created_by operador_id,t.operador_nome operador,t.operador_rg,t.rg,t.nome,t.posto,t.lotacao,t.lote_antigo,t.quantidade_antiga,t.lote_novo,t.quantidade_nova,'termo'::text fonte,'Termo gerado'::text situacao,'Termo de Munição'::text automacao,'Documento gerado pelo operador; impressão física e entrega presencial não aferidas.'::text detalhe
FROM public.trocas_municao t
UNION ALL
SELECT 'historico:'||h.id::text||':'||d.n::text,h.criado_em,h.created_by,COALESCE(NULLIF(p.nome,''),h.usuario),COALESCE(p.rg,''),regexp_replace(COALESCE(d.item->>'rg',d.item->>'id',''),'\D','','g'),COALESCE(d.item->>'nome',''),COALESCE(d.item->>'posto',''),COALESCE(d.item->>'lotacao',''),NULL::text,NULL::integer,NULLIF(d.item->>'lote',''),CASE WHEN d.item->>'quantidade' ~ '^\d{1,3}$' THEN (d.item->>'quantidade')::integer ELSE NULL END,'historico',CASE WHEN h.automacao='Cadastro completo no SisMatBel' AND d.item->'passos'->>'municao'='concluido' THEN 'Cadastro de munição registrado' ELSE 'Evidência anterior' END,h.automacao,COALESCE(d.item->>'detalhe','')
FROM public.historico_automacoes h CROSS JOIN LATERAL jsonb_array_elements(h.detalhes) WITH ORDINALITY d(item,n) LEFT JOIN public.profiles p ON p.id=h.created_by
WHERE h.automacao IN ('Consulta de materiais por RG','Impressão de carteirinhas (2 vias)','Cadastro completo no SisMatBel')
UNION ALL
SELECT 'monitor:'||m.id||':'||d.n::text,m.atualizado_em,m.created_by,COALESCE(NULLIF(p.nome,''),m.usuario),COALESCE(p.rg,''),regexp_replace(COALESCE(d.item->>'RG',''),'\D','','g'),COALESCE(d.item->>'Nome',''),COALESCE(d.item->>'GH',''),''::text,NULL::text,NULL::integer,COALESCE(NULLIF(d.item->>'Munição',''),NULLIF(d.item->>'Lote','')),CASE WHEN d.item->>'Qtd' ~ '^\d{1,3}$' THEN (d.item->>'Qtd')::integer ELSE NULL END,'monitor','Evidência anterior',m.automacao,COALESCE(d.item->>'Detalhe','')
FROM public.monitor_sessoes m CROSS JOIN LATERAL jsonb_array_elements(m.linhas) WITH ORDINALITY d(item,n) LEFT JOIN public.profiles p ON p.id=m.created_by
WHERE m.automacao IN ('Consulta de materiais por RG','Impressão de carteirinhas (2 vias)','Cadastro completo no SisMatBel');
GRANT SELECT ON public.relatorio_municao TO authenticated,service_role;
CREATE FUNCTION public.resumo_relatorio_municao(p_de timestamptz DEFAULT NULL,p_ate timestamptz DEFAULT NULL,p_q text DEFAULT '',p_operador text DEFAULT '',p_fonte text DEFAULT '') RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
WITH filtrado AS (
 SELECT * FROM public.relatorio_municao r WHERE (p_de IS NULL OR r.data>=p_de) AND (p_ate IS NULL OR r.data<p_ate) AND (p_operador='' OR r.operador_id::text=p_operador) AND (p_fonte='' OR r.fonte=p_fonte) AND (p_q='' OR r.rg ILIKE '%'||p_q||'%' OR r.nome ILIKE '%'||p_q||'%')
), termos AS (SELECT * FROM filtrado WHERE fonte='termo'), meses AS (
 SELECT to_char(data AT TIME ZONE 'America/Sao_Paulo','YYYY-MM') mes,count(*) total FROM termos GROUP BY 1 ORDER BY 1
), ops AS (
 SELECT operador_id,operador,operador_rg,count(*) termos,count(DISTINCT rg) militares,sum(quantidade_nova) entregues,sum(quantidade_antiga) devolvidas FROM termos GROUP BY 1,2,3 ORDER BY count(*) DESC,operador
)
SELECT jsonb_build_object('total',(SELECT count(*) FROM filtrado),'termos',(SELECT count(*) FROM termos),'militares',(SELECT count(DISTINCT rg) FROM termos),'entregues',COALESCE((SELECT sum(quantidade_nova) FROM termos),0),'devolvidas',COALESCE((SELECT sum(quantidade_antiga) FROM termos),0),'evidencias',(SELECT count(*) FROM filtrado WHERE fonte<>'termo'),'primeiro',(SELECT min(data) FROM public.relatorio_municao),'ultimo',(SELECT max(data) FROM public.relatorio_municao),'meses',COALESCE((SELECT jsonb_agg(to_jsonb(meses)) FROM meses),'[]'::jsonb),'operadores',COALESCE((SELECT jsonb_agg(to_jsonb(ops)) FROM ops),'[]'::jsonb),'opcoes',COALESCE((SELECT jsonb_agg(x) FROM (SELECT DISTINCT operador_id,operador FROM public.relatorio_municao ORDER BY operador) x),'[]'::jsonb));
$$;
REVOKE ALL ON FUNCTION public.resumo_relatorio_municao(timestamptz,timestamptz,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resumo_relatorio_municao(timestamptz,timestamptz,text,text,text) TO authenticated,service_role;