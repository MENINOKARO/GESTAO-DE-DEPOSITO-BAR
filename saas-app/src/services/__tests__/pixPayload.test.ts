import { describe, expect, it } from 'vitest';
import {
  detectarTipoChavePix,
  formatarChavePixPorTipo,
  normalizarChavePixBCB
} from '../../utils/pixPayload';

describe('pixPayload - tipos, máscaras e normalização BCB', () => {
  it('formata e normaliza CPF sem confundir com telefone mesmo se 3º dígito for 9', () => {
    const formatado = formatarChavePixPorTipo('12945678901', 'CPF');
    expect(formatado).toBe('129.456.789-01');
    expect(normalizarChavePixBCB(formatado, 'CPF')).toBe('12945678901');
    expect(detectarTipoChavePix(formatado)).toBe('CPF');
  });

  it('formata e normaliza CNPJ corretamente', () => {
    const formatado = formatarChavePixPorTipo('12345678000199', 'CNPJ');
    expect(formatado).toBe('12.345.678/0001-99');
    expect(normalizarChavePixBCB(formatado, 'CNPJ')).toBe('12345678000199');
    expect(detectarTipoChavePix(formatado)).toBe('CNPJ');
  });

  it('formata e normaliza Telefone com +55 sem duplicar DDI', () => {
    const formatado = formatarChavePixPorTipo('71992889344', 'TELEFONE');
    expect(formatado).toBe('(71) 99288-9344');
    expect(normalizarChavePixBCB(formatado, 'TELEFONE')).toBe('+5571992889344');
    expect(formatarChavePixPorTipo('+5571992889344', 'TELEFONE')).toBe('(71) 99288-9344');
    expect(detectarTipoChavePix('+5571992889344')).toBe('TELEFONE');
  });

  it('normaliza E-mail e Chave Aleatória (UUID)', () => {
    expect(formatarChavePixPorTipo(' Contato@Loja.COM ', 'EMAIL')).toBe('contato@loja.com');
    expect(normalizarChavePixBCB(' Contato@Loja.COM ', 'EMAIL')).toBe('contato@loja.com');
    expect(detectarTipoChavePix('contato@loja.com')).toBe('EMAIL');

    const uuid = '123E4567-E89B-12D3-A456-426614174000';
    expect(formatarChavePixPorTipo(uuid, 'ALEATORIA')).toBe(uuid.toLowerCase());
    expect(normalizarChavePixBCB(uuid, 'ALEATORIA')).toBe(uuid.toLowerCase());
    expect(detectarTipoChavePix(uuid)).toBe('ALEATORIA');
  });
});
