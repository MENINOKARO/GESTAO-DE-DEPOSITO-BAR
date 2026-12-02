import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, apikey'
};

export interface CartItemBot {
  produto_id: string;
  produto_nome: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

export interface BotSessionState {
  etapa:
    | 'ITENS'
    | 'CONFIRMAR_QTD_ESTOQUE'
    | 'NOME'
    | 'CONFIRMAR_CADASTRO'
    | 'ENDERECO'
    | 'PAGAMENTO'
    | 'TROCO'
    | 'OBS'
    | 'CONFIRMAR'
    | 'COMPROVANTE_PIX';
  itens: CartItemBot[];
  ajusteEstoquePendente?: {
    produto_id: string;
    produto_nome: string;
    preco_unitario: number;
    quantidade_disponivel: number;
  };
  clienteId?: string;
  cliente?: string;
  telefone?: string;
  endereco?: string;
  localizacaoLink?: string;
  forma_pagamento?: string;
  observacoes?: string;
  atendimentoHumano?: boolean;
  aguardandoComprovanteDeliveryId?: string;
  aguardandoComprovantePedidoNum?: string;
  lastMsgId?: string;
  updatedAt: number;
}

export interface EntradaWebhook {
  chatId: string;
  telefone: string;
  nome: string;
  texto: string;
  msgId: string;
  localizacaoLink?: string;
  comprovante?: string;
  fromMe?: boolean;
  midiaAnexada?: boolean;
}

export interface CatalogoItem {
  id: string;
  nome: string;
  preco_venda: number;
  estoque_atual: number;
  data_validade: string;
}

export interface UsuarioSistema {
  id: string;
  username: string;
  nome: string;
  perfil: string;
  ativo: boolean;
  telegram_chat_id?: string | null;
}

export interface BotRuntimeContext {
  admin: SupabaseClient;
  empresaId: string;
  canal: string;
  entrada: EntradaWebhook;
  empresa: Record<string, unknown>;
  cfgMap: Map<string, string>;
  catalogo: CatalogoItem[];
  logoEmpresa: string;
  taxaDeliveryPadrao: number;
  stateKey: string;
  state: BotSessionState | null;
  responder: (mensagem: string) => Promise<void>;
  responderLogo: () => Promise<void>;
}
