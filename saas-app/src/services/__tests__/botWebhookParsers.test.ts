import { describe, expect, it, vi } from 'vitest';
import {
  extrairTextoEvolution,
  extrairTextoTelegram,
  lerEstadoSessao,
  moeda,
  telefonesBrEquivalentes
} from '../../../supabase/functions/bot-pedidos/webhookParsers';

describe('webhookParsers - moeda', () => {
  it('formata valores numéricos em BRL com vírgula', () => {
    expect(moeda(0)).toBe('R$ 0,00');
    expect(moeda(12.5)).toBe('R$ 12,50');
    expect(moeda(1234.567)).toBe('R$ 1234,57');
    expect(moeda(Number.NaN)).toBe('R$ 0,00');
  });
});

describe('webhookParsers - extrairTextoTelegram', () => {
  it('extrai mensagem de texto válida', () => {
    const res = extrairTextoTelegram({
      message: {
        message_id: 101,
        chat: { id: 998877, first_name: 'Maria' },
        from: { first_name: 'Maria Silva', username: 'mariasilva' },
        text: '  Quero 2x Água 20L  '
      }
    });

    expect(res).toEqual({
      msgId: 'TG_101',
      chatId: '998877',
      nome: 'Maria Silva',
      telefone: '',
      texto: 'Quero 2x Água 20L',
      localizacaoLink: undefined,
      comprovante: undefined
    });
  });

  it('extrai edited_message com fallback de nome para username e Cliente', () => {
    const comUsername = extrairTextoTelegram({
      edited_message: {
        message_id: 202,
        chat: { id: 123 },
        from: { username: 'joao_tg' },
        text: 'Editar pedido'
      }
    });
    expect(comUsername?.nome).toBe('joao_tg');
    expect(comUsername?.msgId).toBe('TG_202');

    const semNome = extrairTextoTelegram({
      message: {
        message_id: 203,
        chat: { id: 123 },
        text: 'Oi'
      }
    });
    expect(semNome?.nome).toBe('Cliente');
  });

  it('extrai foto e documento com e sem legenda', () => {
    const fotoSemLegenda = extrairTextoTelegram({
      message: {
        message_id: 301,
        chat: { id: 555, first_name: 'Ana' },
        photo: [{ file_id: 'small_1' }, { file_id: 'large_2' }]
      }
    });
    expect(fotoSemLegenda?.comprovante).toBe('tg_photo:large_2');
    expect(fotoSemLegenda?.texto).toBe('[COMPROVANTE_PIX]');

    const docComLegenda = extrairTextoTelegram({
      message: {
        message_id: 302,
        chat: { id: 555, first_name: 'Ana' },
        document: { file_id: 'doc_9', file_name: 'pix.pdf' },
        caption: 'Segue comprovante'
      }
    });
    expect(docComLegenda?.comprovante).toBe('tg_doc:doc_9 (pix.pdf)');
    expect(docComLegenda?.texto).toBe('Segue comprovante');
  });

  it('extrai localização do Telegram como link do Google Maps', () => {
    const res = extrairTextoTelegram({
      message: {
        message_id: 401,
        chat: { id: 777 },
        location: { latitude: -23.55052, longitude: -46.633308 }
      }
    });

    expect(res?.localizacaoLink).toBe('https://www.google.com/maps?q=-23.55052,-46.633308');
    expect(res?.texto).toBe('https://www.google.com/maps?q=-23.55052,-46.633308');
  });

  it('retorna null para payload inválido, sem chat.id ou áudio sem texto/comprovante', () => {
    expect(extrairTextoTelegram({})).toBeNull();
    expect(extrairTextoTelegram({ message: { message_id: 1, text: 'oi' } })).toBeNull();
    expect(
      extrairTextoTelegram({
        message: {
          message_id: 2,
          chat: { id: 10 },
          voice: { file_id: 'voice_1', duration: 5 }
        }
      })
    ).toBeNull();
  });
});

describe('webhookParsers - extrairTextoEvolution', () => {
  it('extrai texto conversation e extendedTextMessage de messages.upsert', () => {
    const conv = extrairTextoEvolution({
      event: 'MESSAGES.UPSERT',
      data: {
        key: { id: 'ABC1', remoteJid: '5511999998888@s.whatsapp.net', fromMe: false },
        pushName: 'Carlos',
        message: { conversation: 'Boa tarde' }
      }
    });
    expect(conv).toEqual({
      msgId: 'EVO_ABC1',
      chatId: '5511999998888@s.whatsapp.net',
      nome: 'Carlos',
      telefone: '5511999998888',
      texto: 'Boa tarde',
      localizacaoLink: undefined,
      comprovante: undefined,
      fromMe: false
    });

    const ext = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: { id: 'ABC2', remoteJid: '5511988887777@s.whatsapp.net' },
        message: { extendedTextMessage: { text: 'Quero 1 gás' } }
      }
    });
    expect(ext?.texto).toBe('Quero 1 gás');
    expect(ext?.nome).toBe('Cliente');
  });

  it('resolve JID @lid usando remoteJidAlt ou senderPn', () => {
    const res = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: {
          id: 'LID1',
          remoteJid: '123456789@lid',
          remoteJidAlt: '5511977776666@s.whatsapp.net',
          fromMe: false
        },
        message: { conversation: 'Oi' }
      }
    });
    expect(res?.chatId).toBe('5511977776666@s.whatsapp.net');
    expect(res?.telefone).toBe('5511977776666');
  });

  it('extrai imagem, documento e localização do WhatsApp', () => {
    const img = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: { id: 'IMG1', remoteJid: '5511999990000@s.whatsapp.net' },
        message: { imageMessage: { url: 'https://cdn.example/img.jpg' } }
      }
    });
    expect(img?.comprovante).toBe('WhatsApp Imagem: https://cdn.example/img.jpg');
    expect(img?.texto).toBe('[COMPROVANTE_PIX]');

    const doc = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: { id: 'DOC1', remoteJid: '5511999990000@s.whatsapp.net' },
        message: {
          documentMessage: {
            fileName: 'recibo.pdf',
            url: 'https://cdn.example/recibo.pdf',
            caption: 'Comprovante'
          }
        }
      }
    });
    expect(doc?.comprovante).toBe('WhatsApp Documento (recibo.pdf): https://cdn.example/recibo.pdf');
    expect(doc?.texto).toBe('Comprovante');

    const loc = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: { id: 'LOC1', remoteJid: '5511999990000@s.whatsapp.net' },
        message: { locationMessage: { degreesLatitude: -22.9, degreesLongitude: -43.2 } }
      }
    });
    expect(loc?.localizacaoLink).toBe('https://www.google.com/maps?q=-22.9,-43.2');
    expect(loc?.texto).toBe('https://www.google.com/maps?q=-22.9,-43.2');
  });

  it('ignora eventos diferentes, grupos (@g.us), status@broadcast, áudio vazio e payload inválido', () => {
    expect(
      extrairTextoEvolution({
        event: 'connection.update',
        data: { key: { remoteJid: '5511999998888@s.whatsapp.net' }, message: { conversation: 'oi' } }
      })
    ).toBeNull();

    expect(
      extrairTextoEvolution({
        event: 'messages.upsert',
        data: { key: { remoteJid: '120363000000@g.us' }, message: { conversation: 'oi grupo' } }
      })
    ).toBeNull();

    expect(
      extrairTextoEvolution({
        event: 'messages.upsert',
        data: { key: { remoteJid: 'status@broadcast' }, message: { conversation: 'status' } }
      })
    ).toBeNull();

    expect(
      extrairTextoEvolution({
        event: 'messages.upsert',
        data: {
          key: { remoteJid: '5511999998888@s.whatsapp.net' },
          message: { audioMessage: { seconds: 4 } }
        }
      })
    ).toBeNull();

    expect(extrairTextoEvolution({ event: 'messages.upsert', data: {} })).toBeNull();
  });

  it('ignora remetente próprio (fromMe), exceto comando finalizar contato', () => {
    const normalFromMe = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: { id: 'M1', remoteJid: '5511999998888@s.whatsapp.net', fromMe: true },
        message: { conversation: 'Olá cliente' }
      }
    });
    expect(normalFromMe).toBeNull();

    const finalizarFromMe = extrairTextoEvolution({
      event: 'messages.upsert',
      data: {
        key: { id: 'M2', remoteJid: '5511999998888@s.whatsapp.net', fromMe: true },
        message: { conversation: 'Finalizar Contato agora' }
      }
    });
    expect(finalizarFromMe?.fromMe).toBe(true);
    expect(finalizarFromMe?.texto).toBe('Finalizar Contato agora');
  });
});

describe('webhookParsers - telefonesBrEquivalentes e lerEstadoSessao', () => {
  it('compara telefones brasileiros com DDI, DDD e 9º dígito', () => {
    expect(telefonesBrEquivalentes('+55 (11) 99999-8888', '11999998888')).toBe(true);
    expect(telefonesBrEquivalentes('5511999998888', '1199998888')).toBe(true);
    expect(telefonesBrEquivalentes('11999998888', '21999998888')).toBe(false);
    expect(telefonesBrEquivalentes('12345', '12345')).toBe(false);
  });

  it('lê estado de sessão válido, expirado e JSON inválido', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const cfg = new Map<string, string>();

    expect(lerEstadoSessao(cfg, 'k1')).toEqual({ state: null });

    const ativo = { etapa: 'ITENS', itens: [], updatedAt: Date.now() - 5 * 60 * 1000 };
    cfg.set('k_ativo', JSON.stringify(ativo));
    expect(lerEstadoSessao(cfg, 'k_ativo').state?.etapa).toBe('ITENS');

    const expirado = { etapa: 'NOME', itens: [], updatedAt: Date.now() - 31 * 60 * 1000 };
    cfg.set('k_expirado', JSON.stringify(expirado));
    expect(lerEstadoSessao(cfg, 'k_expirado')).toEqual({ state: null });

    cfg.set('k_invalido', '{json_quebrado');
    expect(lerEstadoSessao(cfg, 'k_invalido')).toEqual({ state: null });
    expect(warnSpy).toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
