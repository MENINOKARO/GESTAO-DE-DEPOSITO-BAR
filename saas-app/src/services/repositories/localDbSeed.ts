import type {
  Cliente,
  Comanda,
  Compra,
  ContaPagar,
  ContaReceber,
  DeliveryPedido,
  Empresa,
  LogAuditoria,
  MovimentoCaixa,
  Produto,
  Usuario,
  Venda
} from '../../types/domain';
import {
  gerarId
} from '../../utils/formatters';
import { registrarErroOperacional } from '../loggerService';

export const LOCAL_DB_KEY = 'gn360_local_db_v2';

export const HASH_ADMIN_DEFAULT =
  '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';


export interface LocalDatabase {
  empresas: Empresa[];
  usuarios: Usuario[];
  produtos: Produto[];
  vendas: Venda[];
  comandas: Comanda[];
  delivery: DeliveryPedido[];
  caixa: MovimentoCaixa[];
  contasPagar: ContaPagar[];
  contasReceber: ContaReceber[];
  clientes: Cliente[];
  logs: LogAuditoria[];
  compras?: Compra[];
}


export function seedLocalDatabase(): LocalDatabase {
  const empId = 'EMP-MATRIZ-DEFAULT';
  const grpId = 'GRP-DEFAULT';
  const agora = new Date().toISOString();
  const hojeYmd = agora.slice(0, 10);

  return {
    empresas: [
      {
        id: empId,
        grupo_id: grpId,
        tipo: 'MATRIZ',
        nome: 'Matriz Principal',
        dono_nome: 'Administrador',
        cnpj: '',
        telefone: '',
        cidade: 'São Paulo - SP',
        chave_pix: '',
        drive_folder_id: '',
        planilha_espelho_id: '',
        plano: 'PRO',
        status_assinatura: 'TRIAL',
        setup_concluido: true,
        created_at: agora
      }
    ],
    usuarios: [
      {
        id: 'U-ADMIN-01',
        empresa_id: empId,
        grupo_id: grpId,
        username: 'admin',
        nome: 'Administrador Técnico',
        email: 'admin@sistema.local',
        senha_hash: HASH_ADMIN_DEFAULT,
        perfil: 'ADMIN',
        ativo: true,
        ultimo_acesso: agora
      }
    ],
    produtos: [
      {
        id: 'PRD-0001',
        empresa_id: empId,
        nome: 'Cerveja Pilsen 350ml Lata',
        categoria: 'Bebidas',
        marca: 'Original',
        volume: '350ml',
        preco_venda: 5.5,
        estoque_minimo: 24,
        custo_medio: 3.4,
        margem_pct: 61.76,
        preco_sugerido: 5.5,
        estoque_atual: 120,
        ativo: true
      },
      {
        id: 'PRD-0002',
        empresa_id: empId,
        nome: 'Refrigerante Cola 2L Pet',
        categoria: 'Bebidas',
        marca: 'Classic',
        volume: '2L',
        preco_venda: 11.0,
        estoque_minimo: 12,
        custo_medio: 7.2,
        margem_pct: 52.78,
        preco_sugerido: 11.0,
        estoque_atual: 42,
        ativo: true
      },
      {
        id: 'PRD-0003',
        empresa_id: empId,
        nome: 'Água Mineral Sem Gás 500ml',
        categoria: 'Bebidas',
        marca: 'Fonte Pura',
        volume: '500ml',
        preco_venda: 3.0,
        estoque_minimo: 30,
        custo_medio: 1.1,
        margem_pct: 172.73,
        preco_sugerido: 3.0,
        estoque_atual: 18,
        ativo: true
      },
      {
        id: 'PRD-0004',
        empresa_id: empId,
        nome: 'Carvão Vegetal Saco 5kg',
        categoria: 'Churrasco',
        marca: 'Brasa Forte',
        volume: '5kg',
        preco_venda: 22.0,
        estoque_minimo: 10,
        custo_medio: 14.0,
        margem_pct: 57.14,
        preco_sugerido: 22.0,
        estoque_atual: 15,
        ativo: true
      },
      {
        id: 'PRD-0005',
        empresa_id: empId,
        nome: 'Gelo Filtrado Pacote 5kg',
        categoria: 'Churrasco',
        marca: 'Cristal',
        volume: '5kg',
        preco_venda: 14.0,
        estoque_minimo: 15,
        custo_medio: 6.5,
        margem_pct: 115.38,
        preco_sugerido: 14.0,
        estoque_atual: 28,
        ativo: true
      }
    ],
    vendas: [
      {
        id: 'VN-INIT-01',
        empresa_id: empId,
        data_hora: agora,
        produto_id: 'PRD-0001',
        produto_nome: 'Cerveja Pilsen 350ml Lata',
        quantidade: 12,
        valor_unitario: 5.5,
        valor_total: 66.0,
        forma_pagamento: 'PIX',
        origem: 'Balcão',
        pedido_id: 'VND-INICIAL-01',
        cliente_nome: 'Consumidor Balcão',
        vendedor: 'admin'
      }
    ],
    comandas: [],
    delivery: [],
    caixa: [
      {
        id: 'CX-INIT-01',
        empresa_id: empId,
        data_hora: agora,
        tipo: 'ENTRADA',
        valor: 66.0,
        forma_pagamento: 'PIX',
        descricao: 'Venda VND-INICIAL-01',
        operador: 'admin',
        origem: 'Balcão'
      }
    ],
    contasPagar: [
      {
        id: 'PAG-INIT-01',
        empresa_id: empId,
        descricao: 'Reposição Bebidas Distribuidora',
        categoria: 'Fornecedores',
        fornecedor: 'Distribuidora Central',
        valor: 480.0,
        vencimento: hojeYmd,
        status: 'PENDENTE'
      }
    ],
    contasReceber: [],
    clientes: [
      {
        id: 'CLI-INIT-01',
        empresa_id: empId,
        nome: 'Carlos Alberto',
        telefone: '(11) 99999-0000',
        endereco: 'Rua Principal, 100',
        limite_fiado: 500,
        saldo_devedor: 0,
        status: 'ATIVO'
      }
    ],
    logs: [
      {
        id: 'LOG-INIT-01',
        empresa_id: empId,
        data_hora: agora,
        usuario: 'admin',
        acao: 'SISTEMA_INICIALIZADO',
        detalhes: 'Ambiente SaaS multimodal inicializado em modo Local-First.',
        canal: 'WEB'
      }
    ]
  };
}


export function loadLocalDb(): LocalDatabase {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalDatabase;
    }
  } catch (err) {
    registrarErroOperacional('dataRepository.loadLocalDb', err, undefined, 'aviso');
    // ignore parse failure
  }
  const seeded = seedLocalDatabase();
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(seeded));
  return seeded;
}


export function saveLocalDb(db: LocalDatabase): void {
  localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
}


export function appendLocalLog(
  db: LocalDatabase,
  empresaId: string,
  usuario: string,
  acao: string,
  detalhes: string
): void {
  db.logs.unshift({
    id: gerarId('LOG'),
    empresa_id: empresaId,
    data_hora: new Date().toISOString(),
    usuario,
    acao,
    detalhes,
    canal: 'WEB'
  });
}

// ====================================================================
// 1. AUTENTICAÇÃO, SETUP BOAS-VINDAS E UNIDADES
// ====================================================================

