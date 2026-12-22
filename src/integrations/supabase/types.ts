export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      armas: {
        Row: {
          calibre: string
          created_at: string
          id: string
          numero: string
          situacao: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          calibre: string
          created_at?: string
          id?: string
          numero: string
          situacao?: string
          tipo: string
        }
        Update: {
          calibre?: string
          created_at?: string
          id?: string
          numero?: string
          situacao?: string
          tipo?: string
        }
        Relationships: []
      }
      autorizacoes: {
        Row: {
          created_at: string
          id: string
          numero: string
          observacoes: string
          policial_rg: string
          tipo: string
          utilizada: boolean
          validade: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          numero: string
          observacoes?: string
          policial_rg: string
          tipo?: string
          utilizada?: boolean
          validade: string
        }
        Update: {
          created_at?: string
          id?: string
          numero?: string
          observacoes?: string
          policial_rg?: string
          tipo?: string
          utilizada?: boolean
          validade?: string
        }
        Relationships: []
      }
      cautelas: {
        Row: {
          acessorios: NonNullable<Json>
          arma_id: string | null
          autorizacao_numero: string | null
          colete_id: string | null
          created_at: string
          created_by: string | null
          data_cautela: string
          id: string
          lote_id: string | null
          numero: string
          observacoes: string
          policial_id: string
          qnt_carregador: number | null
          quantidade: number | null
          status: string
          tipo: string
          validade: string
        }
        ComputedFields: never
        Insert: {
          acessorios?: NonNullable<Json>
          arma_id?: string | null
          autorizacao_numero?: string | null
          colete_id?: string | null
          created_at?: string
          created_by?: string | null
          data_cautela?: string
          id?: string
          lote_id?: string | null
          numero: string
          observacoes?: string
          policial_id: string
          qnt_carregador?: number | null
          quantidade?: number | null
          status?: string
          tipo: string
          validade: string
        }
        Update: {
          acessorios?: NonNullable<Json>
          arma_id?: string | null
          autorizacao_numero?: string | null
          colete_id?: string | null
          created_at?: string
          created_by?: string | null
          data_cautela?: string
          id?: string
          lote_id?: string | null
          numero?: string
          observacoes?: string
          policial_id?: string
          qnt_carregador?: number | null
          quantidade?: number | null
          status?: string
          tipo?: string
          validade?: string
        }
        Relationships: [
          {
            foreignKeyName: "cautelas_arma_id_fkey"
            columns: ["arma_id"]
            isOneToOne: false
            referencedRelation: "armas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cautelas_colete_id_fkey"
            columns: ["colete_id"]
            isOneToOne: false
            referencedRelation: "coletes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cautelas_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes_municao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cautelas_policial_id_fkey"
            columns: ["policial_id"]
            isOneToOne: false
            referencedRelation: "policiais"
            referencedColumns: ["id"]
          },
        ]
      }
      coletes: {
        Row: {
          created_at: string
          id: string
          numero: string
          situacao: string
          unidade: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          numero: string
          situacao?: string
          unidade?: string
        }
        Update: {
          created_at?: string
          id?: string
          numero?: string
          situacao?: string
          unidade?: string
        }
        Relationships: []
      }
      correcoes_relatorio_municao: {
        Row: {
          alterado_por: string
          atualizado_em: string
          excluido: boolean
          lotacao: string
          lote_antigo: string | null
          lote_novo: string | null
          nome: string
          posto: string
          quantidade_antiga: number | null
          quantidade_nova: number | null
          registro_id: string
          rg: string
        }
        ComputedFields: never
        Insert: {
          alterado_por?: string
          atualizado_em?: string
          excluido?: boolean
          lotacao?: string
          lote_antigo?: string | null
          lote_novo?: string | null
          nome?: string
          posto?: string
          quantidade_antiga?: number | null
          quantidade_nova?: number | null
          registro_id: string
          rg?: string
        }
        Update: {
          alterado_por?: string
          atualizado_em?: string
          excluido?: boolean
          lotacao?: string
          lote_antigo?: string | null
          lote_novo?: string | null
          nome?: string
          posto?: string
          quantidade_antiga?: number | null
          quantidade_nova?: number | null
          registro_id?: string
          rg?: string
        }
        Relationships: []
      }
      historico_automacoes: {
        Row: {
          acertos: number
          automacao: string
          created_by: string | null
          criado_em: string
          detalhes: NonNullable<Json>
          erros: number
          id: string
          resumo: string
          tipo: string
          total: number
          usuario: string
        }
        ComputedFields: never
        Insert: {
          acertos?: number
          automacao: string
          created_by?: string | null
          criado_em?: string
          detalhes?: NonNullable<Json>
          erros?: number
          id?: string
          resumo?: string
          tipo: string
          total?: number
          usuario?: string
        }
        Update: {
          acertos?: number
          automacao?: string
          created_by?: string | null
          criado_em?: string
          detalhes?: NonNullable<Json>
          erros?: number
          id?: string
          resumo?: string
          tipo?: string
          total?: number
          usuario?: string
        }
        Relationships: []
      }
      lotes_municao: {
        Row: {
          calibre: string
          created_at: string
          id: string
          lote: string
          quantidade_disponivel: number
          unidade: string
        }
        ComputedFields: never
        Insert: {
          calibre: string
          created_at?: string
          id?: string
          lote: string
          quantidade_disponivel?: number
          unidade?: string
        }
        Update: {
          calibre?: string
          created_at?: string
          id?: string
          lote?: string
          quantidade_disponivel?: number
          unidade?: string
        }
        Relationships: []
      }
      monitor_sessoes: {
        Row: {
          ativa: boolean
          atualizado_em: string
          automacao: string
          created_by: string
          feitos: number
          id: string
          linhas: NonNullable<Json>
          maquina: string
          progresso: string
          total: number
          usuario: string
        }
        ComputedFields: never
        Insert: {
          ativa?: boolean
          atualizado_em?: string
          automacao?: string
          created_by?: string
          feitos?: number
          id: string
          linhas?: NonNullable<Json>
          maquina?: string
          progresso?: string
          total?: number
          usuario?: string
        }
        Update: {
          ativa?: boolean
          atualizado_em?: string
          automacao?: string
          created_by?: string
          feitos?: number
          id?: string
          linhas?: NonNullable<Json>
          maquina?: string
          progresso?: string
          total?: number
          usuario?: string
        }
        Relationships: []
      }
      policiais: {
        Row: {
          comportamento: string
          condicao_avaliada: boolean
          created_at: string
          gh: string
          id: string
          nome: string
          opm: string
          rg: string
          sit_sanitaria: string
        }
        ComputedFields: never
        Insert: {
          comportamento?: string
          condicao_avaliada?: boolean
          created_at?: string
          gh?: string
          id?: string
          nome: string
          opm?: string
          rg: string
          sit_sanitaria?: string
        }
        Update: {
          comportamento?: string
          condicao_avaliada?: boolean
          created_at?: string
          gh?: string
          id?: string
          nome?: string
          opm?: string
          rg?: string
          sit_sanitaria?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          funcao: string
          id: string
          id_funcional: string
          nome: string
          posto: string
          rg: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          funcao?: string
          id: string
          id_funcional?: string
          nome?: string
          posto?: string
          rg?: string
        }
        Update: {
          created_at?: string
          funcao?: string
          id?: string
          id_funcional?: string
          nome?: string
          posto?: string
          rg?: string
        }
        Relationships: []
      }
      trocas_municao: {
        Row: {
          chave: string
          created_by: string
          criado_em: string
          id: string
          lotacao: string
          lote_antigo: string
          lote_novo: string
          nome: string
          operador_nome: string
          operador_posto: string
          operador_rg: string
          posto: string
          quantidade_antiga: number
          quantidade_nova: number
          rg: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          created_by: string
          criado_em?: string
          id?: string
          lotacao: string
          lote_antigo: string
          lote_novo: string
          nome: string
          operador_nome: string
          operador_posto: string
          operador_rg: string
          posto: string
          quantidade_antiga: number
          quantidade_nova: number
          rg: string
        }
        Update: {
          chave?: string
          created_by?: string
          criado_em?: string
          id?: string
          lotacao?: string
          lote_antigo?: string
          lote_novo?: string
          nome?: string
          operador_nome?: string
          operador_posto?: string
          operador_rg?: string
          posto?: string
          quantidade_antiga?: number
          quantidade_nova?: number
          rg?: string
        }
        Relationships: []
      }
      trocas_municao_importadas: {
        Row: {
          calibre: string
          chave: string
          created_by: string
          data: string
          id: string
          linha: number
          lotacao: string
          lote_antigo: string | null
          lote_novo: string
          nome: string
          operador_nome: string
          operador_rg: string
          posto: string
          quantidade_antiga: number | null
          quantidade_nova: number
          rg: string
          unidade: string
        }
        ComputedFields: never
        Insert: {
          calibre: string
          chave: string
          created_by: string
          data: string
          id?: string
          linha: number
          lotacao: string
          lote_antigo?: string | null
          lote_novo: string
          nome: string
          operador_nome: string
          operador_rg: string
          posto: string
          quantidade_antiga?: number | null
          quantidade_nova: number
          rg: string
          unidade: string
        }
        Update: {
          calibre?: string
          chave?: string
          created_by?: string
          data?: string
          id?: string
          linha?: number
          lotacao?: string
          lote_antigo?: string | null
          lote_novo?: string
          nome?: string
          operador_nome?: string
          operador_rg?: string
          posto?: string
          quantidade_antiga?: number | null
          quantidade_nova?: number
          rg?: string
          unidade?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      relatorio_municao: {
        Row: {
          automacao: string | null
          data: string | null
          detalhe: string | null
          fonte: string | null
          id: string | null
          lotacao: string | null
          lote_antigo: string | null
          lote_novo: string | null
          nome: string | null
          operador: string | null
          operador_id: string | null
          operador_rg: string | null
          posto: string | null
          quantidade_antiga: number | null
          quantidade_nova: number | null
          rg: string | null
          situacao: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      proximo_numero_cautela: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      resumo_relatorio_municao: {
        Args: {
          p_ate?: string
          p_de?: string
          p_fonte?: string
          p_operador?: string
          p_q?: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
