ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS rg text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS id_funcional text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS funcao text NOT NULL DEFAULT 'Operador do CDAMB';

DROP POLICY IF EXISTS "own profile read" ON public.profiles;
DROP POLICY IF EXISTS "own profile write" ON public.profiles;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = id OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "own profile write" ON public.profiles FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id OR (select public.has_role((select auth.uid()), 'admin')))
  WITH CHECK ((select auth.uid()) = id OR (select public.has_role((select auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, nome, posto, rg, id_funcional)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'nome',''), COALESCE(NEW.raw_user_meta_data->>'posto',''),
          COALESCE(NEW.raw_user_meta_data->>'rg',''), COALESCE(NEW.raw_user_meta_data->>'id_funcional',''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $function$;

INSERT INTO public.profiles (id, nome, posto, rg, id_funcional)
SELECT u.id, 'Alexandre Lourenço Barros', '2º Sgt PM', '88.876', '43805671'
FROM auth.users u WHERE u.email = 'admin@sismatbel.com.br'
ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, posto = EXCLUDED.posto, rg = EXCLUDED.rg, id_funcional = EXCLUDED.id_funcional;