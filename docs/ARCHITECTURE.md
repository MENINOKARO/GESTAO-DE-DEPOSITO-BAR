# Arquitetura Oficial — MK Gestão de Negócios 360°

> Documentação técnica oficial de arquitetura, fluxo de dados, isolamento multi-tenant, mapa de módulos e roadmap evolutivo do ecossistema **MK Gestão de Negócios 360°**.

---

## 1. Visão Geral e Stack Multi-Plataforma

O **MK Gestão de Negócios 360°** é um sistema SaaS multi-empresa (Matriz e Filiais) voltado à gestão operacional, financeira, de estoque, PDV, comandas e delivery, com atendimento automatizado via WhatsApp e Telegram.

### Stack Tecnológica
- **Web SPA (`saas-app/`):** React `^18.3.1`, TypeScript `^5.7.3`, Vite `^6.1.0` (`vite-plugin-singlefile`), `lucide-react`, `jspdf` + `jspdf-autotable` e `qrcode`.
- **Desktop Windows:** Electron `^45.4.1` + `electron-builder` `^26.18.0` (empacotamento NSIS em `saas-app/electron/`).
- **Mobile Android & iOS:** Capacitor `^8.6.2` (`@capacitor/android` `^8.6.2`, `@capacitor/ios` `^8.6.3`, `appId: br.com.gestaonegocios360.app` em `saas-app/capacitor.config.ts`) e pipeline Xcode/IPA em `.github/workflows/build-ios-ipa.yml`.
- **Backend & Banco de Dados:** Supabase PostgreSQL multi-tenant (`saas-app/supabase/`) + Supabase Edge Functions em Deno (`bot-pedidos`, `sync-planilha`, `enviar-email`).
- **Integrações Externas:** Evolution API (WhatsApp), Telegram Bot API e Google Drive / Google Sheets via Google Apps Script (`supabase_client.gs` e `planilha-conector/`).

### Papel dos Diretórios Principais
- `saas-app/`: Aplicação principal (frontend React, Electron, Capacitor Android/iOS, serviços de dados, testes Vitest e Edge Functions/migrations Supabase).
- `saas-app/scripts/`: Scripts de governança, segurança, ícones e release unificado (`check-constitution.mjs`, `check-sql-contract.mjs`, `check-security.mjs`, `release-all.mjs`, `generate-icons.mjs`).
- `planilha-conector/`: Conector leve (`conector_planilha_cliente.gs`) para sincronização espelho na planilha do cliente via Edge Function `sync-planilha`.
- `.github/workflows/`: Workflows de CI/CD — verificação contínua (`ci.yml` em push/PR para `main`) e build iOS `.ipa` em macOS (`build-ios-ipa.yml`).
- Raiz (`supabase_client.gs`, `appsscript.json`, `supabase_schema.sql`): Ponte ativa de sincronização bidirecional (`SYNC_SUPABASE_TO_SHEET`) entre Supabase, Edge Functions e Google Sheets.
- `_legado_apps_script/`: Arquivos monolíticos legados do Apps Script (`.gs` e `.html` antigos) isolados e ignorados via `.geminiignore` e `.claspignore`.

---

## 2. Fluxo de Dados e Integrações

```mermaid
flowchart LR
    Client["Cliente Web / Electron / Capacitor (App.tsx)"] --> Repo["dataRepository.ts"]
    Repo -->|Modo SUPABASE + headers x-session-token / x-empresa-id| Supa["Supabase PostgreSQL (RLS Multi-Tenant)"]
    Repo -->|Fallback offline / local| Local["localStorage (LocalDatabase)"]
    Repo -->|Pós-mutação| Bridge["Google Apps Script WebApp (supabase_client.gs)"]
    Bridge --> Sheets["Google Sheets (Espelho / Abas)"]
    WA["WhatsApp (Evolution API)"] -->|Webhook MESSAGES_UPSERT| Bot["Edge Function: bot-pedidos"]
    TG["Telegram Bot API"] -->|Webhook| Bot
    Bot -->|service_role| Supa
    Bot -->|SYNC_SUPABASE_TO_SHEET| Bridge
    Conector["planilha-conector/"] -->|x-sync-token| SyncFn["Edge Function: sync-planilha"]
    SyncFn -->|service_role| Supa
```

### Modo Dual de Persistência (`SUPABASE` vs. `LOCAL`)
- **`SUPABASE` (Padrão em Produção + Contingência Offline Multiplataforma):** Todas as leituras e mutações passam por `getTenantSupabaseClient(sessao)` (`supabaseClient.ts`), que injeta `x-session-token` e `x-empresa-id` no cliente Supabase. A atualização da UI combina carregamento inicial (`obterSnapshotUnidade` com cache local em `gn360_snapshot_cache_<empresaId>`), atualizações incrementais (`atualizarFatiaSnapshot`) e escuta em tempo real via Supabase Realtime (`postgres_changes`) com fallback de polling a cada `10s`. Em quedas de rede no **Web (PWA `public/sw.js`)**, **Electron (`.exe`)**, **Android (`.apk`)** ou **iOS**, vendas no PDV, abertura de comandas e criação de pedidos Delivery são enfileiradas em `offlineSyncService.ts` (`gn360_offline_outbox_<empresaId>`) e sincronizadas em FIFO via `offlineReplayRunner.ts` assim que a conexão retorna.
- **`LOCAL` (Fallback Offline / Demonstração):** Quando o Supabase não está configurado ou em modo local, `dataRepository.ts` persiste um objeto `LocalDatabase` serializado em `localStorage`, mantendo compatibilidade funcional básica sem servidor remoto.

---

## 3. Modelo Multi-Tenant e Camada de Banco de Dados (`schema_saas_v2.sql`)

### Hierarquia de Isolamento
1. **`grupos_empresariais`:** Agrupador raiz do cliente SaaS.
2. **`empresas`:** Unidades vinculadas ao grupo, classificadas em `MATRIZ` ou `FILIAL`, contendo dados cadastrais, plano (`START`, `PRO`, `ENTERPRISE`), `status_assinatura` (`TRIAL`, `ATIVO`, `INADIMPLENTE`, `BLOQUEADO`), `valido_ate` e integrações (`telegram_bot_token`, `planilha_espelho_id`, etc.).
3. **`usuarios`:** Contas por `empresa_id` e `grupo_id`, com perfis `ADMIN`, `DONO`, `GERENTE`, `VENDEDOR`, `MONITOR_PREPARO` e `MONITOR_DELIVERY`.
4. **`sessoes`:** Sessões ativas identificadas por `token`, com `expires_at` e vínculo ao usuário/empresa.

### Autenticação, Validação de Sessão e RLS
- O banco valida requisições autenticadas por meio de funções server-side (`public.current_session()`, `public.current_empresa_id()`, `public.current_grupo_id()`, `public.usuario_pode_acessar_empresa(empresa_id)`), lendo os headers `x-session-token` e `x-empresa-id`.
- As tabelas operacionais (`produtos`, `clientes`, `caixa`, `vendas`, `comandas`, `comanda_itens`, `delivery`, `delivery_itens`, `contas_a_pagar`, `contas_a_receber`, `compras`, `auditoria_logs`, `arquivos_sync`) possuem Row Level Security (RLS) isolando registros por `empresa_id`.
- A migration `saas-app/supabase/migrations/20261202_security_rls_hardening.sql` reforça de forma idempotente `ENABLE ROW LEVEL SECURITY` em todas as 17 tabelas do `schema_saas_v2.sql` (além de `public.config`), cria o índice `idx_sessoes_expires` em `public.sessoes(expires_at)` e adiciona as RPCs `revogar_sessao_usuario` e `validar_sessao_ativa`.
- A migration `saas-app/supabase/migrations/20261206_master_bloquear_usuarios.sql` reforça `public.current_session()` com `JOIN public.usuarios` exigindo `COALESCE(u.ativo, FALSE) = TRUE` (invalidando imediatamente requisições RLS de usuários bloqueados) e cria a policy `"Admin gerencia sessoes"` em `public.sessoes` para que o perfil Master (`ADMIN`) liste e derrube sessões ativas de qualquer usuário.
- A migration `saas-app/supabase/migrations/20261206_evolution_keepalive_cron.sql` adiciona keep-alive server-side (`pg_cron` + `pg_net`) a cada 10 minutos via `public.ping_evolution_keepalive()`.
- A migration `saas-app/supabase/migrations/20261206_session_idle_timeout_30m.sql` define TTL de inatividade de 30 minutos em `public.sessoes`, adiciona a RPC `renovar_sessao_atividade` (sliding window acionada apenas por interação real) e agenda limpeza periódica `limpar_sessoes_expiradas` via `pg_cron` a cada 10 minutos.
- A migration `saas-app/supabase/migrations/20261207_security_p0_hardening.sql` aplica hardening P0: restringe `public.sessoes` a `SELECT`/`DELETE` (bloqueando `INSERT`/`UPDATE` via PostgREST), exige `current_session()` nas RPCs `rpc_criar_empresa_pelo_admin`, `rpc_excluir_empresa_admin` e `definir_senha_usuario`, e remove leitura `anon` irrestrita de `SAAS_MASTER_CONFIG` (expondo campos não-secretos via `obter_config_master_publica()`).
- A tabela `public.config` (pares `chave`/`valor`) utiliza a migration incremental `saas-app/supabase/migrations/20261201_config_rls_multi_tenant.sql`, que restringe acesso por sufixo `_<EMPRESA_ID>`, chaves públicas permitidas (`SAAS_MASTER_CONFIG`), `DELIVERY_ORIGEM_<id>` validado contra `public.delivery` da empresa ativa e acesso administrativo para `ADMIN`.
- Na Edge Function `bot-pedidos`, o módulo `securityGuards.ts` aplica validação de segredo de webhook (`verificarSecretWebhook`), parsing seguro com limite de 512 KB (`MAX_WEBHOOK_BYTES`) e sanitização de textos e nomes.

---

## 4. Mapa de Módulos do Frontend (`saas-app/src/`)

### Componentes Principais (`src/components/`)

| Componente | Responsabilidade |
| :--- | :--- |
| `App.tsx` | Orquestração global de sessão, menu principal em cards, barra KPI com ocultação de valores e carregamento sob demanda (`React.lazy` + `Suspense`) das abas pesadas (`AdminMasterTab`, `FinanceiroTab`, `EstoqueTab`, `CentralOperacionalTab`, `RelatoriosTab`, `ConfigTab`). |
| `hooks/useAutoRefreshSnapshot.ts` / `useAutoPrintQueue.ts` / `useSessionIdleTimeout.ts` | Hooks customizados extraídos do `App.tsx` para Realtime/polling/backup automático/keep-alive Evolution, fila global de auto-impressão Delivery e encerramento automático de sessão após 30 minutos de inatividade humana. |
| `LoginScreen.tsx` | Autenticação multi-tenant, seleção de unidade e fluxo inicial de acesso. |
| `Header.tsx` | Cabeçalho operacional com seletor de unidade, status de sincronização, atalhos financeiros/config e link seguro para planilha. |
| `PdvTab.tsx` | Frente de caixa (PDV Balcão), carrinho, seleção de cliente/pagamento e emissão de venda direta. |
| `ComandasTab.tsx` + `comandas/*` | Orquestrador + hook `useComandas` e subcomponentes (`ComandasAbertasGrid`, `ConfigurarMesasModal`, `ComandaDetalhesModal` com troca exclusiva de `mesa` via `comandasMesaRepo.ts` preservando `cliente`, `FechamentoDivisaoModal`, `ComandasEncerradasList`). |
| `DeliveryTab.tsx` + `delivery/*` | Orquestrador + hook `useDelivery` e subcomponentes (`EntregadoresResumoBar`, `NovoPedidoDeliveryModal`, `DeliveryKanbanList`). |
| `MonitorTab.tsx` | Tela de produção (`Monitor Preparo`) para comandas e pedidos Delivery em preparo. |
| `MonitorDeliveryTab.tsx` | Tela de expedição/motoboys (`Monitor Delivery`) e gestão em 3 cards (`Em Rota`, `Cadastrar Motoboy`, `Motoboys Cadastrados`). |
| `EstoqueTab.tsx` + `estoque/*` | Orquestrador + hook `useEstoque` e subcomponentes (`ProdutosCatalogoTable`, `ProdutoFormModal`, `ProdutoDisponibilidadeField`, `EntradaNotaFiscalModal`, `CompraConversaoBox`, `MovimentacoesValidadePanel`), com suporte a Pratos do Dia / disponibilidade programada (`PRODUTOS_DISPONIBILIDADE_<EMPRESA_ID>` + `utils/produtoDisponibilidade.ts`) refletida em PDV, Comandas, Delivery e `bot-pedidos`, e conversão de unidade/rendimento na entrada de compra (`utils/compraConversao.ts`). |
| `FinanceiroTab.tsx` + `financeiro/*` | Orquestrador + hook `useFinanceiro` e subcomponentes (`DemonstrativoFiscalCard`, `DemonstrativoFiscalModal`, `DemonstrativoGraficosSvg`, `ComissoesTaxasSection`, `ContasPagarSection`, `ContasReceberFiadoSection`, `CaixaMovimentacaoPanel`, `FinanceiroModals`, `FinanceiroReceberModals`), apoiados pelo motor híbrido `utils/demonstrativoContabil.ts`. |
| `CentralOperacionalTab.tsx` + `central-operacional/*` | Orquestrador + hook `useCentralOperacional` e subcomponentes (`PainelInteligenteView` com `DemonstrativoFiscalCard`, `ConferenciaCaixaView`, `FechamentoFiscalView`, `CentralRelatoriosView`). |
| `RelatoriosTab.tsx` | Geração e exportação de relatórios PDF/térmicos com carga sob demanda de histórico para períodos > 7 dias. |
| `ClientesTab.tsx` | Cadastro/gestão de clientes, controle de fiado e visualização de avaliações de atendimento (Dono). |
| `EquipeTab.tsx` | Gestão de colaboradores, perfis (`DONO`, `GERENTE`, `VENDEDOR`, `MONITOR_PREPARO`, `MONITOR_DELIVERY`) e detecção de Telegram Chat ID. |
| `ConfigTab.tsx` + `config/*` | Orquestrador + hook `useConfigTab` e subcomponentes (`ConfigEmpresaForm`, `ConfigImpressoraTermica`, `ConfigIntegracoesBotDrive`, `DiagnosticoLogsPanel`). |
| `DashboardTab.tsx` | Panorama 360° com KPIs financeiros, recebimentos por forma de pagamento, demonstrativo por modo de venda, alertas de validade e fechamento fiscal. |
| `AdminMasterTab.tsx` + `admin-master/*` | Orquestrador + hook `useAdminMaster` e subcomponentes (`MasterResumoKpis`, `EmpresasLicencasTable`, `FaturasComprovantesModal`, `SuporteRemotoPanel`, `PerfilConfigSaasPanel`, `AdminCadastrosModals`, `MasterConviteWhatsAppModal` para convites via WhatsApp). |
| `PagamentoAssinaturaCard.tsx` | Fluxo de pagamento e envio de comprovante de assinatura SaaS. |
| `ClienteQuickModal.tsx` / `PixPaymentBox.tsx` / `NumberStepper.tsx` / `BoasVindasOnboarding.tsx` / `PrimeirosPassosGuia.tsx` / `common/DescontoDinheiroBox.tsx` / `common/CatalogoProdutosGrid.tsx` / `common/LeitorDocumentoBar.tsx` | Modais e widgets reutilizáveis de apoio operacional, incluindo catálogo clicável compartilhado entre PDV e Delivery, guia passo a passo de 1º cadastro (`PrimeirosPassosGuia`), leitor unificado de Boleto/PIX/Chave NF-e/XML (`utils/leitorDocumentosFiscais.ts`) usado em Compras e Contas a Pagar, desconto em dinheiro (%) com teto configurável (`utils/descontoDinheiro.ts`) e contabilização líquida em PDV, Comandas e Delivery. |

### Serviços (`src/services/`)

| Serviço | Responsabilidade |
| :--- | :--- |
| `dataRepository.ts` + `repositories/*` | Barrel enxuto (15 linhas) reexportando os repositórios modulares por domínio (`authRepo`, `snapshotRepo`, `snapshotParcialRepo`, `pdvComandasRepo`, `comandasFechamentoRepo`, `deliveryRepo`, `deliveryOperacoesRepo`, `estoqueRepo`, `financeiroRepo`, `caixaRelatoriosRepo`, `clientesEquipeRepo`, `configEmpresaRepo`, `indicacoesSaasRepo`, `configMasterRepo`, `sharedRepoHelpers`, `localDbSeed`). |
| `loggerService.ts` | Observabilidade operacional estruturada (`registrarErroOperacional`, buffer circular de 100 eventos em memória, persistência offline de erros críticos e `executarComLog`). |
| `supabaseClient.ts` | Configuração dinâmica de URL/Anon Key, cache do `SupabaseClient` e injeção dos headers multi-tenant. |
| `thermalPrintService.ts` | Impressão térmica multiplataforma (Web/Electron/Bluetooth/Serial COM) em 58mm/80mm e geração de extrato de pedido. |
| `googleDriveMirrorService.ts` | Integração OAuth com Google Drive para criação de pastas/planilhas espelho e upload de PDFs/NFs. |
| `whatsappEvolutionService.ts` | Comunicação com Evolution API (wake-up com retries, QR Code, listagem de contatos WhatsApp, teste de envio), geração de links `wa.me` e registro de webhook do Telegram. |
| `telegramService.ts` | Consultas à API do Telegram (info do bot, detecção automática de Chat ID e envio de mensagens). |
| `sheetBridgeService.ts` | Disparo em background/imediato de sincronização com o WebApp do Google Apps Script. |
| `pdfReportService.ts` | Geração de relatórios PDF A4 via `jspdf` / `jspdf-autotable` e compartilhamento multi-dispositivo. |
| `localFolderService.ts` | Persistência local de backups e relatórios em pasta autorizada. |

---

## 5. Governança, Qualidade, Testes e CI/CD

Camadas automatizadas adicionadas para garantir aderência às regras do `AGENTS.md`, segurança multi-tenant e consistência entre Web, Windows, Android, Supabase e Drive:

- **Guardrails de Constituição e Segurança (`saas-app/scripts/`):**
  - `check-constitution.mjs`: verifica ausência de `select('*')` em `src/services/`, bloqueia `catch` vazios em `src/` e `supabase/functions/`, audita o limite de 400 linhas em `src/services/repositories/`, `src/hooks/` e `supabase/functions/bot-pedidos/` (com allowlist legado) e detecta ciclos de importação em `src/services/`.
  - `check-sql-contract.mjs`: extrai tabelas e colunas de `supabase_schema.sql`, `saas-app/supabase/schema_saas_v2.sql` e `saas-app/supabase/migrations/*.sql` e valida queries `.from().select()` em `src/services/repositories/`.
  - `check-security.mjs`: audita exposição de segredos (`service_role`, `sb_secret_`, JWTs) em `src/`, `electron/` e `capacitor.config.ts`, valida `allowMixedContent` fora de produção e confirma `ENABLE ROW LEVEL SECURITY` em todas as tabelas do `schema_saas_v2.sql`.
  - `release-all.mjs`: executa o portão completo e orquestra empacotamento (`--verify-only`, `--win`, `--android`, `--all`), limpando `desktop.ini` no Windows antes do sync Capacitor/Gradle e exibindo hashes SHA-256 dos artefatos.
- **ESLint e Typecheck (`saas-app/eslint.config.mjs`):**
  - Flat config compatível com TypeScript 5.7 e React 18 (`react-hooks/rules-of-hooks`, `no-empty`, `@typescript-eslint/no-unused-vars`, `@typescript-eslint/no-explicit-any`), executado via `npm run lint`.
- **Testes Automatizados (`saas-app/vitest.config.ts` e `src/services/__tests__/`):**
  - Suíte Vitest cobrindo autenticação (`authRepo.test.ts`), financeiro (`financeiroRepo.test.ts`), desconto em dinheiro e fechamento contábil (`descontoDinheiro.test.ts`), observabilidade (`loggerService.test.ts`), parsers e guardas do bot (`botWebhookParsers.test.ts`, `securityGuards.test.ts`) e contrato multiplataforma (`multiplatformContract.test.ts`), executada via `npm test`.
- **Pipeline CI (`.github/workflows/ci.yml`) & Portão `verify:all`:**
  - Acionado em `push` e `pull_request` na branch `main` (Node 20, `working-directory: saas-app`), executando `npm ci`, `npm run check:constitution`, `npm run check:security`, `npm run lint`, `npm test` e `npm run build` — mesmo fluxo consolidado localmente em `npm run verify:all`.

---

## 6. Dívida Técnica, Riscos Mapeados e Plano de Evolução (Roadmap)

### Melhorias Críticas Já Aplicadas
- **Segurança & Auth:** remoção do fallback hardcoded `'admin123'` em `autenticacao_usuarios.gs` e `authRepo.ts`, filtro explícito por `chave`/tenant na leitura de `public.config` em `obterSnapshotUnidade()`, migrations `20261201_config_rls_multi_tenant.sql`, `20261202_auth_bcrypt_pgcrypto.sql` (hash bcrypt via `pgcrypto` com RPCs `autenticar_usuario` e `definir_senha_usuario` e upgrade transparente de SHA-256 legado) e `20261202_security_rls_hardening.sql` (RLS reforçado, índice de sessões e RPCs `revogar_sessao_usuario`/`validar_sessao_ativa`), `securityGuards.ts` na Edge Function `bot-pedidos/` e `allowMixedContent` desativado em produção no `saas-app/capacitor.config.ts`.
- **Performance:** substituição de `select('*')` por colunas explícitas em `obterSnapshotUnidade()` e nos repositórios, janela de 7 dias para `comandas`/`delivery` fechados (com carga sob demanda em `RelatoriosTab.tsx`) e atualização incremental via `atualizarFatiaSnapshot` no `App.tsx`.
- **Modularização & Observabilidade:** fatiamento do antigo `dataRepository.ts` (~7.765 linhas) em repositórios modulares sob `saas-app/src/services/repositories/`, modularização dos 7 maiores módulos do frontend (`AdminMasterTab`, `FinanceiroTab`, `EstoqueTab`, `CentralOperacionalTab`, `ComandasTab`, `DeliveryTab`, `ConfigTab`) com hooks em `src/hooks/` e subcomponentes <= 460 linhas, modularização da Edge Function `bot-pedidos/` (`types.ts`, `webhookParsers.ts`, `messagingClient.ts`, `adminCommands.ts`, `orderStateMachine.ts`, `securityGuards.ts`, `index.ts`), criação de `loggerService.ts` + `DiagnosticoLogsPanel.tsx` e substituição de blocos `catch {}` silenciosos por `registrarErroOperacional`.
- **Code-Splitting (Vite):** `React.lazy` + `Suspense` em `App.tsx` e `manualChunks` (`vendor-react`, `vendor-supabase`, `vendor-pdf`) em `vite.config.ts`, reduzindo o bundle principal inicial de ~1,49 MB para ~425 kB (~115 kB gzip).
- **Governança, Testes & CI/CD:** criação de `AGENTS.md` (regras 1–7), isolamento dos scripts `.gs`/`.html` obsoletos em `_legado_apps_script/` (com `.geminiignore` e `.claspignore`), scripts de guardrail (`check-constitution.mjs`, `check-sql-contract.mjs`, `check-security.mjs`, `release-all.mjs`), ESLint (`eslint.config.mjs`), Vitest (`vitest.config.ts`, `src/services/__tests__/`) e pipeline `.github/workflows/ci.yml`.

### Dívida Técnica Remanescente (Roadmap)
1. **Modularização Incremental (`Baixa`):** fatiar futuramente `PdvTab.tsx` (933 linhas), `EquipeTab.tsx` (736 linhas), `ClientesTab.tsx` (640 linhas) e `orderStateMachine.ts` (871 linhas) quando receberem novas features.

---

## 7. Regras de Ouro para Desenvolvimento Futuro

Checklist obrigatório antes de alterar ou adicionar qualquer funcionalidade (alinhado ao `AGENTS.md`):
1. **Isolamento Multi-Tenant:** toda query no Supabase deve filtrar explicitamente por `empresa_id` (ou `chave` vinculada ao tenant em `public.config`) e listar apenas as colunas necessárias — proibido `select('*')` sem limite.
2. **Isolamento do Legado:** não buscar padrões ou copiar lógica dos scripts `.gs` legados para o `saas-app/`.
3. **Modularização Estrita:** nunca criar arquivos novos acima de **400 linhas**; extrair hooks, subcomponentes ou serviços antes de ultrapassar esse limite.
4. **Compatibilidade Multiplataforma:** toda alteração em `saas-app/src/services/` deve funcionar em **Web**, **Electron (Windows)** e **Capacitor (Android/iOS)** com fallback seguro.
5. **Observabilidade de Erros:** nunca deixar `catch {}` vazio; registrar o erro no console ou logger operacional.
6. **Atualização Documental:** atualizar este `docs/ARCHITECTURE.md` sempre que novas rotas, módulos, integrações, Edge Functions ou tabelas forem adicionados.
7. **Portão de Qualidade (`verify:all`):** rodar `npm run verify:all` (`check:constitution`, `check:security`, `lint`, `test`, `build`) em `saas-app/` antes de finalizar qualquer alteração ou gerar instaladores via `release-all.mjs`.
