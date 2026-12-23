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
    .select('id, username, nome, email, empresa_id, ativo')
    .or(`username.ilike.${ident},email.ilike.${ident}`)
    .limit(5);

  const usr = (usuarios || []).find(
    (u: { username?: string; email?: string; ativo?: boolean }) =>
      Boolean(u.ativo) &&
      (String(u.username || '').toLowerCase() === ident || String(u.email || '').toLowerCase() === ident)
  ) as { id: string; username: string; nome?: string; email?: string; empresa_id?: string; ativo: boolean } | undefined;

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

  const [{ data: empRow }, { data: masterRow }] = await Promise.all([
    usr.empresa_id
      ? admin.from('empresas').select('nome').eq('id', usr.empresa_id).maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from('config').select('valor').eq('chave', 'SAAS_MASTER_CONFIG').maybeSingle()
  ]);

  let whatsappSup = '';
  let telegramSup = '';
  if (masterRow?.valor) {
    try {
      const mCfg = JSON.parse(String(masterRow.valor)) as { whatsapp_suporte?: string; telegram_master?: string };
      whatsappSup = String(mCfg.whatsapp_suporte || '').replace(/\D/g, '');
      telegramSup = String(mCfg.telegram_master || '').replace(/^@/, '').trim();
    } catch (err) {
      console.warn('[enviar-email] SAAS_MASTER_CONFIG inválido:', err);
    }
  }

  const safeNome = escapeHtml(String(usr.nome || usr.username).trim());
  const safeUser = escapeHtml(usr.username);
  const safeEmpresa = escapeHtml(String(empRow?.nome || 'MK Gestão de Negócios 360°'));
  const linkWhatsapp = whatsappSup
    ? `<a href="https://wa.me/${whatsappSup}" style="color:#34d399;text-decoration:none;font-weight:bold;">Suporte WhatsApp</a>`
    : '';
  const linkTelegram = telegramSup
    ? `<a href="https://t.me/${escapeHtml(telegramSup)}" style="color:#38bdf8;text-decoration:none;font-weight:bold;">Suporte Telegram</a>`
    : '';
  const linksSuporte = [linkWhatsapp, linkTelegram].filter(Boolean).join(' &nbsp;•&nbsp; ');

  const html = `
  <div style="margin:0;padding:24px;background-color:#0f172a;font-family:Arial,Helvetica,sans-serif;color:#e2e8f0;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background-color:#1e293b;border:1px solid #334155;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="padding:22px 24px;background:linear-gradient(135deg,#1e1b4b,#312e81);border-bottom:1px solid #334155;">
          <div style="font-size:18px;font-weight:bold;color:#ffffff;">MK Gestão de Negócios 360°</div>
          <div style="font-size:12px;color:#c7d2fe;margin-top:4px;">Recuperação de Acesso • Código de Verificação</div>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px 0;font-size:15px;color:#f8fafc;">Olá, <strong>${safeNome}</strong>!</p>
          <p style="margin:0 0 16px 0;font-size:13.5px;line-height:1.55;color:#cbd5e1;">
            Recebemos uma solicitação para redefinir a senha do usuário <strong>${safeUser}</strong> na empresa <strong>${safeEmpresa}</strong>.
          </p>
          <div style="margin:18px 0;padding:18px;border-radius:12px;background-color:#0f172a;border:1px dashed #38bdf8;text-align:center;">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#94a3b8;margin-bottom:6px;">Seu código de recuperação</div>
            <div style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#38bdf8;">${cod}</div>
            <div style="font-size:12px;color:#fbbf24;margin-top:8px;">⏱️ Válido por 10 minutos</div>
          </div>
          <div style="padding:12px 14px;border-radius:10px;background-color:rgba(15,23,42,0.55);border:1px solid #334155;font-size:12.5px;line-height:1.55;color:#cbd5e1;">
            <strong style="color:#f8fafc;">Como usar:</strong><br/>
            1. Volte à tela de login do sistema e clique em <strong>Esqueci minha senha</strong>.<br/>
            2. Informe o código de 6 dígitos acima.<br/>
            3. Crie sua nova senha e acesse normalmente.
          </div>
          <p style="margin:16px 0 0 0;font-size:12px;line-height:1.5;color:#94a3b8;">
            🔒 <strong>Aviso de segurança:</strong> se você não solicitou esta alteração, ignore este e-mail. Sua senha atual permanece protegida e inalterada.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;background-color:#0f172a;border-top:1px solid #334155;font-size:12px;color:#94a3b8;text-align:center;">
          <div>Acessar sistema: <a href="https://meninokaro.com.br/" style="color:#a78bfa;text-decoration:none;">meninokaro.com.br</a></div>
          ${linksSuporte ? `<div style="margin-top:6px;">${linksSuporte}</div>` : ''}
        </td>
      </tr>
    </table>
  </div>`;

  return {
    ok: true,
    to: usr.email.trim(),
    subject: 'Código de Recuperação de Senha — MK Gestão de Negócios 360°',
    html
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
