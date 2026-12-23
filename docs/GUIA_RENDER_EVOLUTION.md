# Guia: Como Criar seu Próprio Servidor WhatsApp (Evolution API) no Render (Plano Grátis)

Este passo a passo orienta o cliente a criar sua própria instância da **Evolution API v2.3.8** no **Render** (plano **Hobby / Free**, sem necessidade de cartão de crédito) para conectar o WhatsApp ao **MK Gestão de Negócios 360°**.

---

## Passo 1 — Criar conta gratuita no Render
1. Acesse **[https://dashboard.render.com/](https://dashboard.render.com/)**.
2. Entre com sua conta **Google** ou **GitHub** (plano **Hobby / Free**).

---

## Passo 2 — Criar o Web Service via Imagem Docker
1. No painel do Render, clique em **New +** → **Web Service**.
2. Selecione a opção **Existing Image** (*Deploy an existing image from a registry*).
3. No campo **Image URL**, cole exatamente:
   ```text
   evoapicloud/evolution-api:v2.3.8
   ```
4. Clique em **Connect** / **Next**.

---

## Passo 3 — Nome, Região e Plano Free
1. Em **Name**, digite um nome curto para o servidor (ex.: `whatsapp-minhaempresa`).
2. Em **Region**, escolha `Oregon (US West)` ou `Ohio (US East)`.
3. Em **Instance Type**, selecione **Free ($0 / month)**.

---

## Passo 4 — Preencher Variáveis de Ambiente (`Environment Variables`)
Role até a seção **Environment Variables** (ou acesse o menu lateral **Environment** após criar).  
Para cada linha abaixo, clique em **+ Add Environment Variable**, preencha o campo **Name** (esquerda) e o campo **Value** (direita):

| Name (Campo da esquerda) | Value (Campo da direita) | Para que serve |
| :--- | :--- | :--- |
| `AUTHENTICATION_API_KEY` | Ex.: `MK-EVO-2026-MINHACHAVE` | Senha secreta da sua API. Você usará **esta mesma chave** no campo *API Key* do MK Gestão 360°. |
| `CONFIG_SESSION_PHONE_CLIENT` | `MK Gestao 360` | Nome que aparecerá no seu WhatsApp em *Aparelhos conectados*. |
| `CONFIG_SESSION_PHONE_NAME` | `Chrome` | Navegador exibido na sessão do WhatsApp. |
| `DEL_INSTANCE` | `false` | Impede que a instância seja apagada automaticamente se houver queda temporária. |
| `DATABASE_ENABLED` | `false` | Mantém o serviço leve no plano Free sem precisar de banco Postgres externo. |

### Sobre a variável `SERVER_URL`
1. Clique primeiro em **Deploy Web Service**.
2. Assim que o Render gerar a URL do seu servidor no topo da página (ex.: `https://whatsapp-minhaempresa.onrender.com`), entre no menu lateral **Environment** → **+ Add Environment Variable**.
3. Adicione:
   - **Name:** `SERVER_URL`
   - **Value:** `https://whatsapp-minhaempresa.onrender.com` *(sem barra `/` no final)*
4. Clique em **Save, rebuild, and deploy**.

---

## Passo 5 — Aguardar o status `Live`
- Aguarde cerca de **2 minutos** até o indicador verde **`Live`** aparecer.
- Copie a URL `https://....onrender.com` exibida logo abaixo do nome do serviço.

---

## Passo 6 — Vincular no MK Gestão de Negócios 360°
1. No sistema, vá em **Configurações → WhatsApp Delivery Automático (Evolution API)**.
2. Preencha os 3 campos:
   - **URL:** `https://sua-instancia.onrender.com`
   - **Instância:** um nome curto sem espaços (ex.: `mk-minhaempresa`)
   - **API Key:** a mesma senha definida em `AUTHENTICATION_API_KEY`
3. Clique em **Salvar Integrações** e depois em **Gerar QR Code WhatsApp**.
4. Leia o QR Code pelo WhatsApp do celular (**Aparelhos conectados → Conectar aparelho**).

> **Observação sobre o plano Free do Render:**  
> O plano Free coloca o servidor em repouso após 15 minutos sem tráfego (levando ~50 segundos para acordar na primeira requisição). O próprio MK Gestão 360° possui keep-alive automático para ajudar a manter sua instância acordada.
