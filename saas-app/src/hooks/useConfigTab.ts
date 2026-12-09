import { useEffect, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import type { ConfigMasterSaas, PainelSnapshot, SessaoAtiva, StatusSync } from '../types/domain';
import {
  criarNovaUnidade, obterConfigEvolutionEmpresa, obterConfigMasterSaasPublica,
  obterUltimoChatTelegramEmpresa, salvarConfigEvolutionEmpresa,
  salvarConfiguracoesEmpresa, vincularChatIdDonoAutomatico
} from '../services/dataRepository';
import { detectarChatIdTelegram, obterInfoBotTelegram, testarTelegramEmpresa } from '../services/telegramService';
import {
  acordarEvolutionServer, criarOuConectarInstanciaEvolution,
  enviarTesteWhatsAppEvolution, obterEstadoConexaoEvolution,
  registrarWebhookTelegramBotPedidos, resetarInstanciaEvolution
} from '../services/whatsappEvolutionService';
import { conectarGoogleDriveOAuth, getGoogleClientId, saveGoogleClientId } from '../services/googleDriveMirrorService';
import {
  getAutoPrintDeliveryEmpresa, getLarguraTermicaEmpresa, type LarguraBobinaTermica
} from '../services/thermalPrintService';
import { getSupabaseConfig, saveSupabaseConfig, testarConexaoSupabaseReal } from '../services/supabaseClient';
import {
  DEFAULT_GAS_WEBAPP_URL,
  criarPlanilhaEmpresaViaBridge,
  dispararSyncPlanilhaImediata
} from '../services/sheetBridgeService';
import { normalizarPercentualDescontoInput, parsePercentualDesconto } from '../utils/descontoDinheiro';
import {
  detectarTipoChavePix,
  formatarChavePixPorTipo,
  normalizarChavePixBCB,
  type TipoChavePix
} from '../utils/pixPayload';
import schemaSqlRaw from '../../supabase/schema_saas_v2.sql?raw';

export interface ConfigTabProps {
  sessao: SessaoAtiva;
  snapshot: PainelSnapshot;
  statusSync: StatusSync;
  onNotify: (texto: string, tipo?: 'success' | 'error' | 'warning' | 'info') => void;
  onRefreshSyncStatus: () => Promise<void>;
  onUnidadesAtualizadas: (novas: SessaoAtiva['unidades']) => void;
  onAtualizarDados: () => Promise<void>;
}

export function useConfigTab({
  sessao, snapshot, statusSync: _statusSync, onNotify, onRefreshSyncStatus, onUnidadesAtualizadas, onAtualizarDados
}: ConfigTabProps) {
  const emp = snapshot.empresa;
  const extras = snapshot.configsExtras;
  const isAdmin = sessao.usuario.perfil === 'ADMIN';
  const isDonoOuAdmin = isAdmin || sessao.usuario.perfil === 'DONO';

  // Empresa
  const [nome, setNome] = useState(emp.nome || '');
  const [donoNome, setDonoNome] = useState(emp.dono_nome || '');
  const [cnpj, setCnpj] = useState(emp.cnpj || '');
  const [telefone, setTelefone] = useState(emp.telefone || '');
  const [endereco, setEndereco] = useState(
    () => emp.endereco || localStorage.getItem(`gn360_empresa_endereco_${emp.id}`) || ''
  );
  const [cidade, setCidade] = useState(emp.cidade || '');
  const [instagramEmp, setInstagramEmp] = useState(() => localStorage.getItem(`gn360_empresa_ig_${emp.id}`) || '');
  const [facebookEmp, setFacebookEmp] = useState(() => localStorage.getItem(`gn360_empresa_fb_${emp.id}`) || '');
  const [tipoChavePix, setTipoChavePix] = useState<TipoChavePix>(() => detectarTipoChavePix(emp.chave_pix || ''));
  const [chavePix, setChavePix] = useState(() =>
    formatarChavePixPorTipo(emp.chave_pix || '', detectarTipoChavePix(emp.chave_pix || ''))
  );
  const [telegramToken, setTelegramToken] = useState(emp.telegram_bot_token || '');
  const [telegramChatId, setTelegramChatId] = useState(emp.telegram_chat_id || '');
  const telegramDirtyRef = useRef(false);
  const empresaDirtyRef = useRef(false);
  const lastEmpIdRef = useRef(emp.id);

  // Parâmetros operacionais / legado (configsExtras)
  const [driveUrl, setDriveUrl] = useState(extras?.driveUrl || '');
  const [spreadsheetUrl, setSpreadsheetUrl] = useState(extras?.spreadsheetUrl || '');
  const [webappUrl, setWebappUrl] = useState(extras?.webappUrl || '');
  const [permitirEstoqueNegativo, setPermitirEstoqueNegativo] = useState(
    Boolean(extras?.permitirEstoqueNegativo)
  );
  const [autoRefresh, setAutoRefresh] = useState(Boolean(extras?.autoRefresh));
  const [intervaloRefreshMin, setIntervaloRefreshMin] = useState(
    String(extras?.intervaloRefreshMin || 5)
  );
  const [backupAuto, setBackupAuto] = useState(Boolean(extras?.backupAuto));
  const [taxaDeliveryPadrao, setTaxaDeliveryPadrao] = useState(
    Number(extras?.taxaDeliveryPadrao ?? 5).toFixed(2)
  );
  const [descontoMaximoDinheiroInput, setDescontoMaximoDinheiroInput] = useState(() =>
    extras?.descontoMaximoDinheiroPct ? `${extras.descontoMaximoDinheiroPct}%` : ''
  );
  const [logoUrl, setLogoUrl] = useState(extras?.logoUrl || '');

  useEffect(() => {
    const trocouUnidade = lastEmpIdRef.current !== emp.id;
    lastEmpIdRef.current = emp.id;
    if (trocouUnidade) {
      telegramDirtyRef.current = false;
      empresaDirtyRef.current = false;
    }
    if (trocouUnidade || !empresaDirtyRef.current) {
      setNome(emp.nome || '');
      setDonoNome(emp.dono_nome || '');
      setCnpj(emp.cnpj || '');
      setTelefone(emp.telefone || '');
      setEndereco(emp.endereco || localStorage.getItem(`gn360_empresa_endereco_${emp.id}`) || '');
      setCidade(emp.cidade || '');
      const tipoDetectado = detectarTipoChavePix(emp.chave_pix || '');
      setTipoChavePix(tipoDetectado);
      setChavePix(formatarChavePixPorTipo(emp.chave_pix || '', tipoDetectado));
      setDriveUrl(extras?.driveUrl || '');
      setSpreadsheetUrl(extras?.spreadsheetUrl || '');
      setWebappUrl(extras?.webappUrl || '');
      setPermitirEstoqueNegativo(Boolean(extras?.permitirEstoqueNegativo));
      setAutoRefresh(Boolean(extras?.autoRefresh));
      setIntervaloRefreshMin(String(extras?.intervaloRefreshMin || 5));
      setBackupAuto(Boolean(extras?.backupAuto));
      setTaxaDeliveryPadrao(Number(extras?.taxaDeliveryPadrao ?? 5).toFixed(2));
      setDescontoMaximoDinheiroInput(
        extras?.descontoMaximoDinheiroPct ? `${extras.descontoMaximoDinheiroPct}%` : ''
      );
      setLogoUrl(extras?.logoUrl || '');
    }
    if (trocouUnidade || !telegramDirtyRef.current) {
      setTelegramToken(emp.telegram_bot_token || '');
      setTelegramChatId(emp.telegram_chat_id || '');
    }
  }, [emp, extras]);

  // Supabase
  const supaCfg = getSupabaseConfig();
  const [supaUrl, setSupaUrl] = useState(supaCfg.url);
  const [supaKey, setSupaKey] = useState(supaCfg.anonKey);

  // Filial / Nova Empresa
  const [configMasterPublica, setConfigMasterPublica] = useState<ConfigMasterSaas | null>(null);
  const [qrTelegramDataUrl, setQrTelegramDataUrl] = useState('');
  const [linkBotTelegram, setLinkBotTelegram] = useState('');
  const [googleClientId, setGoogleClientId] = useState(() => getGoogleClientId());
  const [larguraTermica, setLarguraTermica] = useState<LarguraBobinaTermica>(() => getLarguraTermicaEmpresa(emp.id));
  const [autoPrintDelivery, setAutoPrintDelivery] = useState<boolean>(() => getAutoPrintDeliveryEmpresa(emp.id));
  const [evoUrl, setEvoUrl] = useState(() => localStorage.getItem(`gn360_evo_url_${emp.id}`) || '');
  const [evoInstance, setEvoInstance] = useState(() => localStorage.getItem(`gn360_evo_inst_${emp.id}`) || `mk-${emp.id.slice(-6).toLowerCase()}`);
  const [evoApiKey, setEvoApiKey] = useState(() => localStorage.getItem(`gn360_evo_key_${emp.id}`) || '');
  const [evoQrBase64, setEvoQrBase64] = useState('');
  const [evoConectado, setEvoConectado] = useState(false);
  const [evoStatusMsg, setEvoStatusMsg] = useState('');
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  useEffect(() => {
    let cancelado = false;
    const urlLocal = (localStorage.getItem(`gn360_evo_url_${emp.id}`) || '').trim();
    const instLocal = (localStorage.getItem(`gn360_evo_inst_${emp.id}`) || '').trim();
    const keyLocal = (localStorage.getItem(`gn360_evo_key_${emp.id}`) || '').trim();

    void Promise.all([
      obterConfigMasterSaasPublica(sessao),
      obterConfigEvolutionEmpresa(sessao)
    ]).then(([cfg, evoSalva]) => {
      if (cancelado) return;
      setConfigMasterPublica(cfg);
      const urlFinal = urlLocal || evoSalva?.url || (cfg.evolution_api_url || '').trim();
      const keyFinal = keyLocal || evoSalva?.apiKey || (cfg.evolution_api_key || '').trim();
      const instFinal =
        instLocal ||
        evoSalva?.instance ||
        (cfg.evolution_instancia_padrao || '').trim() ||
        `mk-${emp.id.slice(-6).toLowerCase()}`;

      setEvoUrl(urlFinal);
      setEvoApiKey(keyFinal);
      setEvoInstance(instFinal);

      try {
        if (!urlLocal && urlFinal) localStorage.setItem(`gn360_evo_url_${emp.id}`, urlFinal);
        if (!keyLocal && keyFinal) localStorage.setItem(`gn360_evo_key_${emp.id}`, keyFinal);
        if (!instLocal && instFinal) localStorage.setItem(`gn360_evo_inst_${emp.id}`, instFinal);
      } catch (err) {
        console.warn('[useConfigTab] Falha ao salvar credenciais Evolution no localStorage:', err);
      }

      if (urlFinal) {
        void acordarEvolutionServer(urlFinal, keyFinal).then((acordou) => {
          if (cancelado) return;
          if (acordou && keyFinal && instFinal) {
            void obterEstadoConexaoEvolution({
              url: urlFinal,
              instance: instFinal,
              apiKey: keyFinal
            }).then((st) => {
              if (cancelado) return;
              setEvoConectado(st === 'open');
              if (st === 'open') setEvoStatusMsg('WhatsApp conectado.');
            });
          }
        });
      }
    });
    return () => {
      cancelado = true;
    };
  }, [sessao, emp.id]);

  const evoQrAtivo = Boolean(evoQrBase64);

  useEffect(() => {
    if (!evoQrAtivo || !evoUrl.trim() || !evoInstance.trim() || !evoApiKey.trim()) return;
    let cancelado = false;
    let ticks = 0;
    let renovacoes = 0;
    let renovando = false;
    const timer = setInterval(() => {
      if (cancelado) return;
      ticks++;
      if (ticks > 60) {
        clearInterval(timer);
        setEvoStatusMsg('QR Code expirado. Clique em "Gerar QR Code WhatsApp" para gerar um novo.');
        return;
      }
      void obterEstadoConexaoEvolution({
        url: evoUrl,
        instance: evoInstance,
        apiKey: evoApiKey
      }).then((st) => {
        if (cancelado) return;
        if (st === 'open') {
          clearInterval(timer);
          setEvoConectado(true);
          setEvoQrBase64('');
          setEvoStatusMsg('WhatsApp conectado com sucesso!');
          onNotifyRef.current(`WhatsApp (${evoInstance.trim()}) conectado com sucesso!`, 'success');
          return;
        }
        // Renova automaticamente o QR Code a cada ~45s (15 ticks de 3s), até 3 renovações
        if (ticks % 15 === 0 && renovacoes < 3 && !renovando) {
          renovando = true;
          renovacoes++;
          setEvoStatusMsg(`Renovando QR Code automaticamente (${renovacoes}/3)...`);
          void criarOuConectarInstanciaEvolution(
            { url: evoUrl, instance: evoInstance, apiKey: evoApiKey },
            emp.id,
            (msg) => {
              if (!cancelado) setEvoStatusMsg(msg);
            }
          )
            .then((res) => {
              if (cancelado) return;
              if (res.conectado) {
                clearInterval(timer);
                setEvoConectado(true);
                setEvoQrBase64('');
                setEvoStatusMsg('WhatsApp conectado com sucesso!');
                onNotifyRef.current(`WhatsApp (${evoInstance.trim()}) conectado com sucesso!`, 'success');
              } else if (res.qrcodeBase64) {
                setEvoQrBase64(res.qrcodeBase64);
                setEvoStatusMsg('QR Code renovado automaticamente — leia no WhatsApp do celular.');
              }
            })
            .finally(() => {
              renovando = false;
            });
        }
      });
    }, 3000);
    return () => {
      cancelado = true;
      clearInterval(timer);
    };
  }, [evoQrAtivo, evoUrl, evoInstance, evoApiKey, emp.id]);

  async function handleConectarWhatsAppEvolution() {
    setBusy(true);
    setEvoStatusMsg('Salvando configuração e acordando servidor Evolution...');
    try {
      await salvarConfigEvolutionEmpresa(sessao, {
        url: evoUrl.trim(),
        instance: evoInstance.trim(),
        apiKey: evoApiKey.trim()
      });
      const res = await criarOuConectarInstanciaEvolution(
        { url: evoUrl, instance: evoInstance, apiKey: evoApiKey },
        emp.id,
        setEvoStatusMsg
      );
      setEvoConectado(Boolean(res.conectado));
      setEvoQrBase64(res.qrcodeBase64 || '');
      setEvoStatusMsg(
        res.conectado
          ? 'WhatsApp conectado e pronto para atender.'
          : res.qrcodeBase64
            ? 'QR Code ativo — leia no celular (renova automaticamente a cada 45s).'
            : res.msg
      );
      onNotify(res.msg, res.ok ? 'success' : 'warning');
    } finally {
      setBusy(false);
    }
  }

  async function handleResetarSessaoWhatsAppEvolution() {
    setBusy(true);
    setEvoConectado(false);
    setEvoQrBase64('');
    setEvoStatusMsg('Resetando sessão WhatsApp na Evolution API...');
    try {
      await salvarConfigEvolutionEmpresa(sessao, {
        url: evoUrl.trim(),
        instance: evoInstance.trim(),
        apiKey: evoApiKey.trim()
      });
      const res = await resetarInstanciaEvolution(
        { url: evoUrl, instance: evoInstance, apiKey: evoApiKey },
        emp.id,
        setEvoStatusMsg
      );
      setEvoConectado(Boolean(res.conectado));
      setEvoQrBase64(res.qrcodeBase64 || '');
      setEvoStatusMsg(
        res.conectado
          ? 'WhatsApp conectado e pronto para atender.'
          : res.qrcodeBase64
            ? 'Sessão resetada! Leia o novo QR Code no celular (renova a cada 45s).'
            : res.msg
      );
      onNotify(res.msg, res.ok ? 'success' : 'warning');
    } finally {
      setBusy(false);
    }
  }

  async function handleTestarWhatsAppEvolution() {
    if (!telefone.trim()) {
      onNotify('Preencha o Telefone / WhatsApp da empresa acima para receber a mensagem de teste.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await enviarTesteWhatsAppEvolution(
        { url: evoUrl, instance: evoInstance, apiKey: evoApiKey },
        telefone,
        emp.nome
      );
      onNotify(res.msg, res.ok ? 'success' : 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleAtivarBotPedidosTelegram() {
    setBusy(true);
    try {
      const res = await registrarWebhookTelegramBotPedidos(telegramToken, emp.id);
      onNotify(res.msg, res.ok ? 'success' : 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleGerarQrTelegram() {
    if (!telegramToken.trim()) {
      onNotify('Cole o Token do Bot Telegram primeiro (ou crie um no @BotFather).', 'warning');
      return;
    }
    setBusy(true);
    try {
      const info = await obterInfoBotTelegram(telegramToken);
      if (!info.ok || !info.username) {
        onNotify(info.msg || 'Token inválido.', 'error');
        return;
      }
      const url = `https://t.me/${info.username}?start=CONECTAR_${emp.id}`;
      const qr = await QRCode.toDataURL(url, { width: 180, margin: 1 });
      setLinkBotTelegram(url);
      setQrTelegramDataUrl(qr);
      onNotify(`QR Code gerado para @${info.username}! Leia no celular, aperte "Começar" e clique em Detectar ID.`, 'success');
    } finally {
      setBusy(false);
    }
  }

  async function handleDetectarChatId() {
    setBusy(true);
    try {
      const res = await detectarChatIdTelegram(telegramToken, () =>
        obterUltimoChatTelegramEmpresa(sessao)
      );
      if (res.ok && res.chatId) {
        setTelegramChatId(res.chatId);
        telegramDirtyRef.current = false;
        const vinc = await vincularChatIdDonoAutomatico(sessao, res.chatId, telegramToken);
        onNotify(vinc.ok ? `${res.msg} Vinculado ao Dono (Equipe).` : res.msg, 'success');
        await onAtualizarDados();
      } else {
        onNotify(res.msg, 'warning');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleConectarGoogleDriveDireto() {
    if (googleClientId.trim()) saveGoogleClientId(googleClientId.trim());
    setBusy(true);
    try {
      const res = await conectarGoogleDriveOAuth(emp.id, emp.nome);
      if (!res.ok || !res.meta) {
        onNotify(res.msg, 'warning');
        return;
      }
      setDriveUrl(res.meta.rootFolderUrl);
      setSpreadsheetUrl(res.meta.planilhaUrl);
      await salvarConfiguracoesEmpresa(
        sessao,
        {
          drive_folder_id: res.meta.rootFolderId,
          planilha_espelho_id: res.meta.planilhaId
        },
        {
          permitirEstoqueNegativo,
          autoRefresh,
          intervaloRefreshMin: Number(intervaloRefreshMin) || 5,
          driveUrl: res.meta.rootFolderUrl,
          spreadsheetUrl: res.meta.planilhaUrl,
          webappUrl
        }
      );
      await onRefreshSyncStatus();
      await onAtualizarDados();
      onNotify(res.msg, 'success');
      window.open(res.meta.rootFolderUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao conectar Google Drive.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleCriarPlanilhaEspelhoSemOAuth() {
    const urlBridge =
      webappUrl.trim() ||
      extras?.webappUrl ||
      DEFAULT_GAS_WEBAPP_URL;
    setBusy(true);
    try {
      const res = await criarPlanilhaEmpresaViaBridge(urlBridge, emp.id, emp.nome, sessao.token);
      if (!res.ok) {
        onNotify(res.msg || 'Não foi possível acionar o serviço Apps Script para criar a planilha.', 'error');
        return;
      }
      if (res.driveUrl) setDriveUrl(res.driveUrl);
      if (res.spreadsheetUrl) setSpreadsheetUrl(res.spreadsheetUrl);
      empresaDirtyRef.current = false;

      if (res.driveUrl || res.spreadsheetUrl) {
        setWebappUrl(DEFAULT_GAS_WEBAPP_URL);
        await salvarConfiguracoesEmpresa(
          sessao,
          {
            drive_folder_id: res.driveFolderId || emp.drive_folder_id,
            planilha_espelho_id: res.planilhaId || emp.planilha_espelho_id
          },
          {
            permitirEstoqueNegativo,
            autoRefresh,
            intervaloRefreshMin: Number(intervaloRefreshMin) || 5,
            driveUrl: res.driveUrl || driveUrl,
            spreadsheetUrl: res.spreadsheetUrl || spreadsheetUrl,
            webappUrl: DEFAULT_GAS_WEBAPP_URL
          }
        );
      }

      await onAtualizarDados();
      onNotify('Pasta (Backup, Notas_Fiscais, Relatorios) e Planilha Espelho criadas com sucesso!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar planilha espelho.', 'error');
    } finally {
      setBusy(false);
    }
  }
  const [tipoUnidade, setTipoUnidade] = useState<'FILIAL' | 'NOVA_EMPRESA'>('FILIAL');
  const [nomeNovaUnidade, setNomeNovaUnidade] = useState('');
  const [copiarProdutos, setCopiarProdutos] = useState(true);
  const [copiarClientes, setCopiarClientes] = useState(false);

  const [busy, setBusy] = useState(false);

  async function handleSalvarEmpresa(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      try {
        localStorage.setItem(`gn360_empresa_endereco_${emp.id}`, endereco.trim());
        localStorage.setItem(`gn360_empresa_ig_${emp.id}`, instagramEmp.trim());
        localStorage.setItem(`gn360_empresa_fb_${emp.id}`, facebookEmp.trim());
      } catch (err) {
        console.warn('[useConfigTab] Falha ao gravar dados locais da empresa:', err);
      }
      if (evoUrl.trim() || evoInstance.trim() || evoApiKey.trim()) {
        await salvarConfigEvolutionEmpresa(sessao, {
          url: evoUrl.trim(),
          instance: evoInstance.trim(),
          apiKey: evoApiKey.trim()
        });
      }
      const intervaloNum = Math.max(1, parseInt(intervaloRefreshMin, 10) || 5);
      const res = await salvarConfiguracoesEmpresa(
        sessao,
        {
          nome,
          dono_nome: donoNome,
          cnpj,
          telefone,
          cidade,
          chave_pix: normalizarChavePixBCB(chavePix, tipoChavePix),
          telegram_bot_token: telegramToken,
          telegram_chat_id: telegramChatId
        },
        {
          driveUrl: driveUrl.trim(),
          spreadsheetUrl: spreadsheetUrl.trim(),
          webappUrl: webappUrl.trim(),
          permitirEstoqueNegativo,
          autoRefresh,
          intervaloRefreshMin: intervaloNum,
          backupAuto,
          taxaDeliveryPadrao: Math.max(0, parseFloat(taxaDeliveryPadrao.replace(',', '.')) || 0),
          descontoMaximoDinheiroPct: parsePercentualDesconto(descontoMaximoDinheiroInput),
          logoUrl: logoUrl.trim()
        }
      );
      onNotify(res.msg, res.ok ? 'success' : 'error');
      if (res.ok) {
        telegramDirtyRef.current = false;
        empresaDirtyRef.current = false;
      }
      await onAtualizarDados();
    } finally {
      setBusy(false);
    }
  }

  async function handleSincronizarBridgeAgora() {
    const urlAlvo =
      webappUrl.trim() ||
      extras?.webappUrl ||
      (emp.id === 'EMP-MATRIZ-DEFAULT' || emp.tipo === 'MATRIZ' ? DEFAULT_GAS_WEBAPP_URL : '');
    if (!urlAlvo) {
      onNotify('Informe a URL do Bridge Apps Script / Telegram (WEBAPP_URL) primeiro.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const ok = await dispararSyncPlanilhaImediata(
        urlAlvo,
        emp.id,
        'SYNC_BIDIRECTIONAL',
        sessao.token,
        emp.planilha_espelho_id ? { planilha_id: emp.planilha_espelho_id } : undefined
      );
      if (ok) {
        await new Promise((r) => setTimeout(r, 1800));
        await onAtualizarDados();
        onNotify('Sincronização bidirecional Planilha ↔ Supabase concluída!', 'success');
      } else {
        onNotify('Não foi possível contatar o Bridge do Google Apps Script.', 'warning');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTestarTelegram() {
    setBusy(true);
    try {
      const res = await testarTelegramEmpresa({
        nome: nome || emp.nome,
        telegram_bot_token: telegramToken,
        telegram_chat_id: telegramChatId
      });
      onNotify(res.msg, res.ok ? 'success' : 'warning');
    } finally {
      setBusy(false);
    }
  }

  async function handleSalvarETestarSupabase() {
    setBusy(true);
    try {
      saveSupabaseConfig({ url: supaUrl, anonKey: supaKey });
      if (!supaUrl.trim() && !supaKey.trim()) {
        onNotify('Supabase desconectado. Operando em Modo Local-First.', 'info');
        await onRefreshSyncStatus();
        return;
      }
      const res = await testarConexaoSupabaseReal();
      onNotify(res.msg, res.ok ? 'success' : 'error');
      await onRefreshSyncStatus();
    } finally {
      setBusy(false);
    }
  }

  async function handleCopiarSchemaSql() {
    try {
      await navigator.clipboard.writeText(schemaSqlRaw);
      onNotify('Schema SQL Multi-tenant copiado! Cole no SQL Editor do Supabase.', 'success');
    } catch {
      onNotify('Não foi possível copiar automaticamente. Arquivo salvo em saas-app/supabase/schema_saas_v2.sql.', 'warning');
    }
  }

  async function handleCriarUnidade(e: FormEvent) {
    e.preventDefault();
    if (!nomeNovaUnidade.trim()) return;
    setBusy(true);
    try {
      const res = await criarNovaUnidade(sessao, {
        tipo: isAdmin ? tipoUnidade : 'FILIAL',
        nome: nomeNovaUnidade,
        copiarProdutos,
        copiarClientes
      });
      if (res.ok) {
        setNomeNovaUnidade('');
        if (res.unidadesAtualizadas) {
          onUnidadesAtualizadas(res.unidadesAtualizadas);
        }
        onNotify(res.msg, 'success');
      } else {
        onNotify(res.msg, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleSelecionarTipoChavePix(novoTipo: TipoChavePix) {
    empresaDirtyRef.current = true;
    setTipoChavePix(novoTipo);
    setChavePix((prev) => formatarChavePixPorTipo(prev, novoTipo));
  }

  return {
    sessao, snapshot, onNotify, onRefreshSyncStatus, onUnidadesAtualizadas, onAtualizarDados, emp, extras, isAdmin, isDonoOuAdmin, nome, setNome, donoNome, setDonoNome, cnpj, setCnpj, telefone, setTelefone, endereco, setEndereco, cidade, setCidade, instagramEmp, setInstagramEmp, facebookEmp, setFacebookEmp, chavePix, setChavePix, tipoChavePix, handleSelecionarTipoChavePix, telegramToken, setTelegramToken, telegramChatId, setTelegramChatId, telegramDirtyRef, empresaDirtyRef, driveUrl, setDriveUrl, spreadsheetUrl, setSpreadsheetUrl, webappUrl, setWebappUrl, permitirEstoqueNegativo, setPermitirEstoqueNegativo, autoRefresh, setAutoRefresh, intervaloRefreshMin, setIntervaloRefreshMin, backupAuto, setBackupAuto, taxaDeliveryPadrao, setTaxaDeliveryPadrao, descontoMaximoDinheiroInput, setDescontoMaximoDinheiroInput, normalizarPercentualDescontoInput, logoUrl, setLogoUrl, supaUrl, setSupaUrl, supaKey, setSupaKey, configMasterPublica, qrTelegramDataUrl, linkBotTelegram, googleClientId, setGoogleClientId, larguraTermica, setLarguraTermica, autoPrintDelivery, setAutoPrintDelivery, evoUrl, setEvoUrl, evoInstance, setEvoInstance, evoApiKey, setEvoApiKey, evoQrBase64, evoConectado, evoStatusMsg, tipoUnidade, setTipoUnidade, nomeNovaUnidade, setNomeNovaUnidade, copiarProdutos, setCopiarProdutos, copiarClientes, setCopiarClientes, busy, handleConectarWhatsAppEvolution, handleResetarSessaoWhatsAppEvolution, handleTestarWhatsAppEvolution, handleAtivarBotPedidosTelegram, handleGerarQrTelegram, handleDetectarChatId, handleConectarGoogleDriveDireto, handleCriarPlanilhaEspelhoSemOAuth, handleSalvarEmpresa, handleSincronizarBridgeAgora, handleTestarTelegram, handleSalvarETestarSupabase, handleCopiarSchemaSql, handleCriarUnidade
  };
}
export type ConfigTabState = ReturnType<typeof useConfigTab>;
