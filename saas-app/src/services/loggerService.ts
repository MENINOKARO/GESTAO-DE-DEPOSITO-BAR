export type NivelLogOperacional = 'critico' | 'aviso';

export interface EventoLogOperacional {
  id: string;
  timestamp: string;
  nivel: NivelLogOperacional;
  contexto: string;
  empresaId: string;
  mensagem: string;
  stack?: string;
  metadata?: Record<string, unknown>;
}

const MAX_BUFFER_MEMORIA = 100;
const MAX_BUFFER_STORAGE = 40;
const STORAGE_KEY_CRITICOS = 'gn360_logs_criticos';
const SESSION_STORAGE_KEY = 'gn360_sessao_v2';

const bufferMemoria: EventoLogOperacional[] = [];

function obterEmpresaAtivaSegura(): string {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return 'N/A';
    }
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return 'SEM_SESSAO';
    const parsed = JSON.parse(raw) as { unidadeAtivaId?: string; empresa?: { id?: string } };
    return parsed.unidadeAtivaId || parsed.empresa?.id || 'SEM_EMPRESA';
  } catch (err) {
    console.warn('[Logger] Falha ao ler empresa ativa da sessão:', err);
    return 'DESCONHECIDA';
  }
}

function extrairErro(erro: unknown): { mensagem: string; stack?: string } {
  if (erro instanceof Error) {
    return {
      mensagem: erro.message || erro.name || 'Erro desconhecido',
      stack: erro.stack
    };
  }
  if (typeof erro === 'object' && erro !== null) {
    const obj = erro as Record<string, unknown>;
    const msg =
      typeof obj.message === 'string'
        ? obj.message
        : typeof obj.msg === 'string'
        ? obj.msg
        : typeof obj.erro === 'string'
        ? obj.erro
        : JSON.stringify(obj);
    return {
      mensagem: msg,
      stack: typeof obj.stack === 'string' ? obj.stack : undefined
    };
  }
  return { mensagem: String(erro ?? 'Erro desconhecido') };
}

function persistirErroCriticoLocal(evento: EventoLogOperacional): void {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(STORAGE_KEY_CRITICOS);
    const lista: EventoLogOperacional[] = raw ? JSON.parse(raw) : [];
    const atualizada = [evento, ...(Array.isArray(lista) ? lista : [])].slice(0, MAX_BUFFER_STORAGE);
    localStorage.setItem(STORAGE_KEY_CRITICOS, JSON.stringify(atualizada));
  } catch (storageErr) {
    console.warn('[Logger] Falha ao persistir erro crítico no localStorage:', storageErr);
  }
}

export function registrarErroOperacional(
  contexto: string,
  erro: unknown,
  metadata?: Record<string, unknown>,
  nivel: NivelLogOperacional = 'aviso'
): EventoLogOperacional {
  const { mensagem, stack } = extrairErro(erro);
  const empresaId =
    typeof metadata?.empresaId === 'string' && metadata.empresaId
      ? metadata.empresaId
      : obterEmpresaAtivaSegura();

  const evento: EventoLogOperacional = {
    id: `LOG_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    nivel,
    contexto,
    empresaId,
    mensagem,
    stack,
    metadata
  };

  bufferMemoria.unshift(evento);
  if (bufferMemoria.length > MAX_BUFFER_MEMORIA) {
    bufferMemoria.length = MAX_BUFFER_MEMORIA;
  }

  const prefixo = `[GN360][${nivel.toUpperCase()}][${evento.timestamp}][emp=${empresaId}][${contexto}]`;
  if (nivel === 'critico') {
    console.error(prefixo, mensagem, metadata || '', stack || '');
    persistirErroCriticoLocal(evento);
  } else {
    console.warn(prefixo, mensagem, metadata || '');
  }

  return evento;
}

export function obterLogsOperacionais(): EventoLogOperacional[] {
  if (bufferMemoria.length > 0) {
    return [...bufferMemoria];
  }
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_CRITICOS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch (err) {
    console.warn('[Logger] Falha ao ler logs críticos do localStorage:', err);
  }
  return [];
}

export function limparLogsOperacionais(): void {
  bufferMemoria.length = 0;
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.removeItem(STORAGE_KEY_CRITICOS);
    }
  } catch (err) {
    console.warn('[Logger] Falha ao limpar logs críticos do localStorage:', err);
  }
}

export async function executarComLog<T>(
  contexto: string,
  fn: () => Promise<T>,
  fallback: T,
  metadata?: Record<string, unknown>,
  nivel: NivelLogOperacional = 'aviso'
): Promise<T> {
  try {
    return await fn();
  } catch (erro) {
    registrarErroOperacional(contexto, erro, metadata, nivel);
    return fallback;
  }
}
