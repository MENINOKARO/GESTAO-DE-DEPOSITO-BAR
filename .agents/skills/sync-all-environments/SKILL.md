---
name: sync-all-environments
description: >-
  Runbook completo para validar e sincronizar todas as entregas do Gestão de Negócios 360°
  entre GitHub, Web/Vite, Windows (Electron .exe), Android (Capacitor .apk), Supabase e Google Drive.
  Use sempre que uma atualização validada precisar ser publicada ou quando o usuário pedir para
  atualizar todos os ambientes.
---

# Sincronização Completa de Ambientes — Gestão de Negócios 360°

Siga esta ordem obrigatória para garantir zero divergência entre código, banco, Edge Functions e instaladores:

## 1. Portão de Qualidade (`saas-app/`)
1. Execute `npm run verify:all` em `saas-app/` (`check:constitution`, `check:security`, `lint`, `test`, `build`).
2. Só prossiga se todos os passos terminarem com `exit code 0`.

## 2. GitHub (`main`)
1. Revise `git status` e `git diff`.
2. Faça commit das alterações validadas e `git push origin main` (quando autorizado/solicitado para publicação).

## 3. Supabase (Banco & Edge Functions)
1. Se houver novas migrations em `saas-app/supabase/migrations/`, aplique-as no projeto `qohqsrgvxwkzsprggkvs` e valide com uma query/RPC de fumaça.
2. Se houver alterações em `saas-app/supabase/functions/bot-pedidos/`, faça o deploy da Edge Function e confirme status `ACTIVE`.

## 4. Builds & Instaladores (`Windows` + `Android` + `iOS sync`)
1. Execute `node scripts/release-all.mjs --all` em `saas-app/` (que já executa `verify:all`, remove arquivos ocultos `desktop.ini` antes do Gradle, gera o `.apk` em `android/app/build/outputs/apk/debug/app-debug.apk` e o instalador Windows em `release/Gestao-Negocios-360-Setup-<versao>.exe`).
2. Se aplicável, rode `npx cap sync ios` para manter o projeto iOS alinhado para o workflow `.github/workflows/build-ios-ipa.yml`.

## 5. Google Drive (Instaladores Oficiais)
1. Atualize os arquivos no Google Drive preservando os IDs oficiais (via `gdrive` CLI):
   - **Windows (`Gestao-Negocios-360-Setup-2.0.1.exe`)**: `1wvhOTaWZUNxHzpDX9Uk3N61hQRWrLhA_`
   - **Android (`Gestao-Negocios-360-v2.0.1.apk`)**: `1tFvqTw6FdYEYDbfl2jAiPqH3q7FiEC2Z`
2. Confirme via `gdrive readonly info` que os tamanhos, datas de modificação e hashes batem com os binários recém-gerados.
