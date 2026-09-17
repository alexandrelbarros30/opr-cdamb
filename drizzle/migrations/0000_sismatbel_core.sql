-- PROFILES
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome text NOT NULL DEFAULT '',
  posto text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "own profile write" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);
CREATE POLICY "own profile insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, nome, posto)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'nome',''), COALESCE(NEW.raw_user_meta_data->>'posto',''));
  RETURN NEW;
END; $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- POLICIAIS
CREATE TABLE public.policiais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rg text NOT NULL UNIQUE,
  nome text NOT NULL,
  gh text NOT NULL DEFAULT '',
  opm text NOT NULL DEFAULT '',
  comportamento text NOT NULL DEFAULT 'BOM',
  sit_sanitaria text NOT NULL DEFAULT '',
  condicao_avaliada boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.policiais TO authenticated;
GRANT ALL ON public.policiais TO service_role;
ALTER TABLE public.policiais ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read policiais" ON public.policiais FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth write policiais" ON public.policiais FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth update policiais" ON public.policiais FOR UPDATE TO authenticated USING (true);

-- ARMAS
CREATE TABLE public.armas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  tipo text NOT NULL,
  calibre text NOT NULL,
  situacao text NOT NULL DEFAULT 'DISPONIVEL',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.armas TO authenticated;
GRANT ALL ON public.armas TO service_role;
ALTER TABLE public.armas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read armas" ON public.armas FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth write armas" ON public.armas FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth update armas" ON public.armas FOR UPDATE TO authenticated USING (true);

-- COLETES
CREATE TABLE public.coletes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  situacao text NOT NULL DEFAULT 'DISPONIVEL',
  unidade text NOT NULL DEFAULT 'DCMUN',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.coletes TO authenticated;
GRANT ALL ON public.coletes TO service_role;
ALTER TABLE public.coletes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read coletes" ON public.coletes FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth write coletes" ON public.coletes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth update coletes" ON public.coletes FOR UPDATE TO authenticated USING (true);

-- LOTES DE MUNICAO
CREATE TABLE public.lotes_municao (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lote text NOT NULL UNIQUE,
  calibre text NOT NULL,
  unidade text NOT NULL DEFAULT 'DCMUN',
  quantidade_disponivel integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lotes_municao TO authenticated;
GRANT ALL ON public.lotes_municao TO service_role;
ALTER TABLE public.lotes_municao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read lotes" ON public.lotes_municao FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth write lotes" ON public.lotes_municao FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth update lotes" ON public.lotes_municao FOR UPDATE TO authenticated USING (true);

-- AUTORIZACOES (Oficio)
CREATE TABLE public.autorizacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  tipo text NOT NULL DEFAULT 'ARMA',
  policial_rg text NOT NULL,
  validade date NOT NULL,
  utilizada boolean NOT NULL DEFAULT false,
  observacoes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.autorizacoes TO authenticated;
GRANT ALL ON public.autorizacoes TO service_role;
ALTER TABLE public.autorizacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read autoriz" ON public.autorizacoes FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth write autoriz" ON public.autorizacoes FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth update autoriz" ON public.autorizacoes FOR UPDATE TO authenticated USING (true);

-- CAUTELAS
CREATE SEQUENCE public.cautela_seq START 2219;
CREATE TABLE public.cautelas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero text NOT NULL UNIQUE,
  policial_id uuid NOT NULL REFERENCES public.policiais(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  data_cautela date NOT NULL DEFAULT current_date,
  validade date NOT NULL,
  status text NOT NULL DEFAULT 'ATIVA',
  arma_id uuid REFERENCES public.armas(id),
  autorizacao_numero text,
  qnt_carregador integer,
  acessorios jsonb NOT NULL DEFAULT '[]'::jsonb,
  lote_id uuid REFERENCES public.lotes_municao(id),
  quantidade integer,
  colete_id uuid REFERENCES public.coletes(id),
  observacoes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cautelas TO authenticated;
GRANT ALL ON public.cautelas TO service_role;
ALTER TABLE public.cautelas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read cautelas" ON public.cautelas FOR SELECT TO authenticated USING (true);
CREATE POLICY "auth write cautelas" ON public.cautelas FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "auth update cautelas" ON public.cautelas FOR UPDATE TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.proximo_numero_cautela()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT nextval('public.cautela_seq')::text || '/' || to_char(current_date, 'YYYY');
$$;
GRANT EXECUTE ON FUNCTION public.proximo_numero_cautela() TO authenticated, service_role;

-- SEED
INSERT INTO public.policiais (rg, nome, gh, opm, comportamento, sit_sanitaria, condicao_avaliada) VALUES
('112038','WALLACE CARNEIRO DE ALMEIDA','SD PM','RECOM','BOM','APTO',true),
('112953','JONATHAN BATISTA DA SILVA','AL CFP','CFAP/31 Vol','OTIMO','APTO',true),
('098221','CARLOS HENRIQUE ELETHERIO','MAJ PM','DGAL','OTIMO','APTO',true),
('115700','MARIANA COSTA LIMA','CB PM','14 BPM','BOM','',false);

INSERT INTO public.armas (numero, tipo, calibre, situacao) VALUES
('AA073675B','PISTOLA','9mm','DISPONIVEL'),
('AA081220C','PISTOLA','.40','DISPONIVEL'),
('FZ004512','FUZIL','5.56','DISPONIVEL'),
('CB110987','CARABINA','.40','DISPONIVEL'),
('RV220114','REVOLVER','.38','DISPONIVEL');

INSERT INTO public.coletes (numero, situacao, unidade) VALUES
('OC00518570210','DISPONIVEL','DCMUN'),
('OC00518570311','DISPONIVEL','DCMUN'),
('OC00518570412','DISPONIVEL','DCMUN');

INSERT INTO public.lotes_municao (lote, calibre, unidade, quantidade_disponivel) VALUES
('ENI17','9mm','DCMUN',5000),
('CBC22','.40','DCMUN',3200),
('MAG31','.38','DCMUN',1800),
('FZ556','5.56','DCMUN',900);

INSERT INTO public.autorizacoes (numero, tipo, policial_rg, validade, utilizada) VALUES
('123514426','ARMA','112038', current_date + interval '2 years', false),
('141699991','COLETE','112953', current_date + interval '2 years', false),
('158220004','ARMA','112953', current_date + interval '2 years', false),
('177300512','ARMA','115700', current_date + interval '1 year', false);
