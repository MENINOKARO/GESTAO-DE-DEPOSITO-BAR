import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-session-token, x-empresa-id, x-internal-secret'
};

const MAX_PAYLOAD_BYTES = 64 * 1024;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResp(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

async function autorizarRequisicao(req: Request): Promise<boolean> {
  const internalExpected = (Deno.env.get('INTERNAL_EMAIL_SECRET') ?? '').trim();
  const internalProvided = (req.headers.get('x-internal-secret') ?? '').trim();
  if (internalExpected && internalProvided && timingSafeEqual(internalProvided, internalExpected)) {
    return true;
  }

  const sessionToken = (req.headers.get('x-session-token') ?? '').trim();
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (!sessionToken || !supabaseUrl || !serviceRoleKey) {
    return false;
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: sessao, error: errSess } = await admin
    .from('sessoes')
    .select('usuario_id, expires_at')
    .eq('token', sessionToken)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (errSess || !sessao?.usuario_id) {
    return false;
  }

  const { data: usr, error: errUsr } = await admin
    .from('usuarios')
    .select('ativo')
    .eq('id', sessao.usuario_id)
    .maybeSingle();

  return !errUsr && Boolean(usr?.ativo);
}

function escapeHtml(txt: string): string {
  return txt
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function prepararEmailRecuperacao(
  identificador: string,
  codigo: string
): Promise<{ ok: true; to: string; subject: string; html: string } | { ok: false; status: number; msg: string }> {
  const ident = identificador.trim().toLowerCase();
  const cod = codigo.trim();
  if (!ident || !/^\d{6}$/.test(cod)) {
    return { ok: false, status: 400, msg: 'Identificador ou código de recuperação inválido.' };
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return { ok: false, status: 500, msg: 'Configuração interna do Supabase ausente.' };
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: usuarios } = await admin
    .from('usuarios')
    .select('id, username, email, ativo')
    .or(`username.ilike.${ident},email.ilike.${ident}`)
    .limit(5);

  const usr = (usuarios || []).find(
    (u: { username?: string; email?: string; ativo?: boolean }) =>
      Boolean(u.ativo) &&
      (String(u.username || '').toLowerCase() === ident || String(u.email || '').toLowerCase() === ident)
  ) as { id: string; username: string; email?: string; ativo: boolean } | undefined;

  if (!usr || !usr.email || !EMAIL_REGEX.test(usr.email.trim())) {
    return { ok: false, status: 401, msg: 'Solicitação de recuperação inválida.' };
  }

  const { data: cfgRow } = await admin
    .from('config')
    .select('valor')
    .eq('chave', `PWD_RESET_${usr.id}`)
    .maybeSingle();

  if (!cfgRow?.valor) {
    return { ok: false, status: 401, msg: 'Código de recuperação não encontrado ou expirado.' };
  }

  let parsed: { codigo?: string; expiraEm?: number } = {};
  try {
    parsed = JSON.parse(String(cfgRow.valor)) as { codigo?: string; expiraEm?: number };
  } catch (err) {
    console.warn('[enviar-email] PWD_RESET JSON inválido:', err);
    return { ok: false, status: 401, msg: 'Código de recuperação inválido.' };
  }

  if (
    !parsed.codigo ||
    !timingSafeEqual(String(parsed.codigo), cod) ||
    Number(parsed.expiraEm || 0) <= Date.now()
  ) {
    return { ok: false, status: 401, msg: 'Código de recuperação inválido ou expirado.' };
  }

  const safeUser = escapeHtml(usr.username);
  return {
    ok: true,
    to: usr.email.trim(),
    subject: 'Código de Recuperação — MK Gestão de Negócios 360°',
    html: `<div style="font-family:Arial,sans-serif;padding:16px"><h2>MK Gestão de Negócios 360°</h2><p>Olá <strong>${safeUser}</strong>,</p><p>Seu código para redefinir a senha é:</p><p style="font-size:28px;font-weight:bold;letter-spacing:4px;color:#3b82f6">${cod}</p><p>Válido por 10 minutos.</p></div>`
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';
    const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') ?? 'MK Gestão 360° <onboarding@resend.dev>';
    if (!resendKey) {
      return jsonResp({ ok: false, msg: 'RESEND_API_KEY não configurada nos Secrets do Supabase.' }, 500);
    }

    const rawText = await req.text();
    if (new TextEncoder().encode(rawText).length > MAX_PAYLOAD_BYTES) {
      return jsonResp({ ok: false, msg: 'Payload excede o limite permitido (64 KB).' }, 413);
    }

    let body: {
      tipo?: string;
      identificador?: string;
      codigo?: string;
      to?: string;
      subject?: string;
      html?: string;
    } = {};
    try {
      body = rawText ? (JSON.parse(rawText) as typeof body) : {};
    } catch (parseErr) {
      console.warn('[enviar-email] JSON inválido:', parseErr);
      return jsonResp({ ok: false, msg: 'JSON inválido.' }, 400);
    }

    let to = '';
    let subject = '';
    let html = '';

    if (body.tipo === 'RECUPERACAO_SENHA') {
      const rec = await prepararEmailRecuperacao(
        String(body.identificador || ''),
        String(body.codigo || '')
      );
      if (!rec.ok) {
        return jsonResp({ ok: false, msg: rec.msg }, rec.status);
      }
      to = rec.to;
      subject = rec.subject;
      html = rec.html;
    } else {
      const autorizado = await autorizarRequisicao(req);
      if (!autorizado) {
        return jsonResp({ ok: false, msg: 'Não autorizado: sessão inválida ou credencial ausente.' }, 401);
      }

      to = String(body.to || '').trim();
      subject = String(body.subject || 'MK Gestão de Negócios 360°').trim().slice(0, 200);
      html = String(body.html || '').trim();

      if (!to || !EMAIL_REGEX.test(to) || !html) {
        return jsonResp({ ok: false, msg: 'Informe destinatário (e-mail válido) e conteúdo (html).' }, 400);
      }
    }

    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        subject,
        html
      })
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return jsonResp(
        { ok: false, msg: (data as { message?: string }).message || 'Erro ao enviar e-mail via Resend.' },
        resp.status
      );
    }

    return jsonResp({ ok: true, id: (data as { id?: string }).id }, 200);
  } catch (err) {
    console.error('[enviar-email] Erro interno:', err);
    return jsonResp({ ok: false, msg: 'Erro interno ao processar envio de e-mail.' }, 500);
  }
});
