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
- `saas-app/`: Aplicação principal (frontend React, Electron, Capacitor Android/iOS, serviços de dados e Edge Functions/migrations Supabase).
- `planilha-conector/`: Conector leve (`conector_planilha_cliente.gs`) para sincronização espelho na planilha do cliente via Edge Function `sync-planilha`.
- `.github/workflows/`: Workflows de CI/CD (ex.: build iOS `.ipa` em macOS).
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
- **`SUPABASE` (Padrão em Produção):** Todas as leituras e mutações passam por `getTenantSupabaseClient(sessao)` (`supabaseClient.ts`), que injeta `x-session-token` e `x-empresa-id` no cliente Supabase. A atualização da UI combina carregamento inicial (`obterSnapshotUnidade`), atualizações incrementais (`atualizarFatiaSnapshot`) e escuta em tempo real via Supabase Realtime (`postgres_changes`) com fallback de polling a cada `10s`.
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
- A tabela `public.config` (pares `chave`/`valor`) utiliza a migration incremental `saas-app/supabase/migrations/20261201_config_rls_multi_tenant.sql`, que restringe acesso por sufixo `_<EMPRESA_ID>`, chaves públicas permitidas (`SAAS_MASTER_CONFIG`), `DELIVERY_ORIGEM_<id>` validado contra `public.delivery` da empresa ativa e acesso administrativo para `ADMIN`.

---

## 4. Mapa de Módulos do Frontend (`saas-app/src/`)

### Componentes Principais (`src/components/`)

| Componente | Responsabilidade |
| :--- | :--- |
| `App.tsx` | Orquestração global de sessão, menu principal em cards, barra KPI com ocultação de valores, Realtime granular, auto-print Delivery, backup automático e keep-alive Evolution. |
| `LoginScreen.tsx` | Autenticação multi-tenant, seleção de unidade e fluxo inicial de acesso. |
| `Header.tsx` | Cabeçalho operacional com seletor de unidade, status de sincronização, atalhos financeiros/config e link seguro para planilha. |
| `PdvTab.tsx` | Frente de caixa (PDV Balcão), carrinho, seleção de cliente/pagamento e emissão de venda direta. |
| `ComandasTab.tsx` | Abertura, lançamento de itens, abatimentos parciais, fechamento e histórico de comandas de balcão. |
| `DeliveryTab.tsx` | Criação de pedidos Delivery, fila por ordem cronológica, despacho com motoboy, lembrete PIX e atalhos para monitores. |
| `MonitorTab.tsx` | Tela de produção (`Monitor Preparo`) para comandas e pedidos Delivery em preparo. |
| `MonitorDeliveryTab.tsx` | Tela de expedição/motoboys (`Monitor Delivery`) e gestão em 3 cards (`Em Rota`, `Cadastrar Motoboy`, `Motoboys Cadastrados`). |
| `EstoqueTab.tsx` | Catálogo de produtos, preços/margens, validades, entrada de compras e recálculo de estoque. |
| `FinanceiroTab.tsx` | Navegação em 5 cards: `Extrato do Caixa`, `Contas a Pagar` (incluindo comissões e taxas de motoboy), `Contas a Receber / Fiados`, `Conferência de Caixa` e `Fechamento Fiscal`. |
| `CentralOperacionalTab.tsx` | Painel Inteligente com Conferência de Caixa, Fechamento Fiscal mensal e Central de Relatórios. |
| `RelatoriosTab.tsx` | Geração e exportação de relatórios PDF/térmicos com carga sob demanda de histórico para períodos > 7 dias. |
| `ClientesTab.tsx` | Cadastro/gestão de clientes, controle de fiado e visualização de avaliações de atendimento (Dono). |
| `EquipeTab.tsx` | Gestão de colaboradores, perfis (`DONO`, `GERENTE`, `VENDEDOR`, `MONITOR_PREPARO`, `MONITOR_DELIVERY`) e detecção de Telegram Chat ID. |
| `ConfigTab.tsx` | Containers separados para Assinatura, Dados da Empresa, PIX/Taxa Delivery, Telegram, WhatsApp Evolution, Impressora Térmica, Google Drive/Planilha e Backup. |
| `DashboardTab.tsx` | Panorama 360° com KPIs financeiros, recebimentos por forma de pagamento, demonstrativo por modo de venda, alertas de validade e fechamento fiscal. |
| `AdminMasterTab.tsx` | Painel SaaS global exclusivo do `ADMIN` (gestão de empresas, planos, cobrança MRR/por movimentação e acesso de suporte). |
| `PagamentoAssinaturaCard.tsx` | Fluxo de pagamento e envio de comprovante de assinatura SaaS. |
| `ClienteQuickModal.tsx` / `PixPaymentBox.tsx` / `NumberStepper.tsx` / `BoasVindasOnboarding.tsx` | Modais e widgets reutilizáveis de apoio operacional. |

### Serviços (`src/services/`)

| Serviço | Responsabilidade |
| :--- | :--- |
| `dataRepository.ts` + `repositories/*` | Barrel enxuto (15 linhas) reexportando os repositórios modulares por domínio (`authRepo`, `snapshotRepo`, `snapshotParcialRepo`, `pdvComandasRepo`, `comandasFechamentoRepo`, `deliveryRepo`, `deliveryOperacoesRepo`, `estoqueRepo`, `financeiroRepo`, `caixaRelatoriosRepo`, `clientesEquipeRepo`, `configEmpresaRepo`, `indicacoesSaasRepo`, `configMasterRepo`, `sharedRepoHelpers`, `localDbSeed`). |
| `loggerService.ts` | Observabilidade operacional estruturada (`registrarErroOperacional`, buffer circular de 100 eventos em memória, persistência offline de erros críticos e `executarComLog`). |
| `supabaseClient.ts` | Configuração dinâmica de URL/Anon Key, cache do `SupabaseClient` e injeção dos headers multi-tenant. |
| `thermalPrintService.ts` | Impressão térmica multiplataforma (Web/Electron/Bluetooth/Serial COM) em 58mm/80mm e geração de extrato de pedido. |
| `googleDriveMirrorService.ts` | Integração OAuth com Google Drive para criação de pastas/planilhas espelho e upload de PDFs/NFs. |
| `whatsappEvolutionService.ts` | Comunicação com Evolution API (wake-up com retries, QR Code, teste de envio) e registro de webhook do Telegram. |
| `telegramService.ts` | Consultas à API do Telegram (info do bot, detecção automática de Chat ID e envio de mensagens). |
| `sheetBridgeService.ts` | Disparo em background/imediato de sincronização com o WebApp do Google Apps Script. |
| `pdfReportService.ts` | Geração de relatórios PDF A4 via `jspdf` / `jspdf-autotable` e compartilhamento multi-dispositivo. |
| `localFolderService.ts` | Persistência local de backups e relatórios em pasta autorizada. |

---

## 5. Dívida Técnica, Riscos Mapeados e Plano de Evolução (Roadmap)

### Melhorias Críticas Já Aplicadas
- **Segurança & Auth:** remoção do fallback hardcoded `'admin123'` em `autenticacao_usuarios.gs` e `authRepo.ts`, filtro explícito por `chave`/tenant na leitura de `public.config` em `obterSnapshotUnidade()`, migration `20261201_config_rls_multi_tenant.sql`, migration `20261202_auth_bcrypt_pgcrypto.sql` (hash bcrypt via `pgcrypto` com RPCs `autenticar_usuario` e `definir_senha_usuario` e upgrade transparente de SHA-256 legado) e `allowMixedContent` desativado em produção no `saas-app/capacitor.config.ts`.
- **Performance:** substituição de `select('*')` por colunas explícitas em `obterSnapshotUnidade()`, janela de 7 dias para `comandas`/`delivery` fechados (com carga sob demanda em `RelatoriosTab.tsx`) e atualização incremental via `atualizarFatiaSnapshot` no `App.tsx`.
- **Modularização & Observabilidade:** fatiamento do antigo `dataRepository.ts` (~7.765 linhas) em repositórios modulares por domínio sob `saas-app/src/services/repositories/` (com barrel retrocompatível), criação de `loggerService.ts` e substituição de blocos `catch {}` silenciosos por `registrarErroOperacional`.
- **Governança & Legado:** criação de `AGENTS.md` com as 6 regras oficiais do projeto e isolamento dos scripts `.gs`/`.html` obsoletos em `_legado_apps_script/` (com `.geminiignore` e `.claspignore`).

### Dívida Técnica Remanescente (Roadmap)
1. **Modularização de Componentes > 1.000 linhas (`Média`):** extrair subcomponentes e hooks customizados de `AdminMasterTab.tsx`, `FinanceiroTab.tsx`, `EstoqueTab.tsx`, `App.tsx`, `CentralOperacionalTab.tsx`, `ComandasTab.tsx`, `ConfigTab.tsx` e `DeliveryTab.tsx`, além de modularizar a Edge Function `bot-pedidos/index.ts`.
2. **Code-Splitting (`Baixa`):** aplicar `React.lazy` e `manualChunks` no Vite para reduzir o bundle único (~1,49 MB).

---

## 6. Regras de Ouro para Desenvolvimento Futuro

Checklist obrigatório antes de alterar ou adicionar qualquer funcionalidade (alinhado ao `AGENTS.md`):
1. **Isolamento Multi-Tenant:** toda query no Supabase deve filtrar explicitamente por `empresa_id` (ou `chave` vinculada ao tenant em `public.config`) e listar apenas as colunas necessárias — proibido `select('*')` sem limite.
2. **Isolamento do Legado:** não buscar padrões ou copiar lógica dos scripts `.gs` legados para o `saas-app/`.
3. **Modularização Estrita:** nunca criar arquivos novos acima de **400 linhas**; extrair hooks, subcomponentes ou serviços antes de ultrapassar esse limite.
4. **Compatibilidade Multiplataforma:** toda alteração em `saas-app/src/services/` deve funcionar em **Web**, **Electron (Windows)** e **Capacitor (Android/iOS)** com fallback seguro.
5. **Observabilidade de Erros:** nunca deixar `catch {}` vazio; registrar o erro no console ou logger operacional.
6. **Atualização Documental:** atualizar este `docs/ARCHITECTURE.md` sempre que novas rotas, módulos, integrações, Edge Functions ou tabelas forem adicionados.
