# Regras Oficiais — Gestão de Negócios 360°

Estas regras se aplicam a todo desenvolvimento, refatoração e auditoria neste repositório:

1. **Isolamento do Legado:** Ignore completamente a pasta `_legado_apps_script/` ao buscar referências, padrões ou código para o `saas-app/`.
2. **Consultas Supabase Seguras:** Toda query no Supabase deve filtrar explicitamente por `empresa_id` (ou `chave` vinculada ao tenant em `public.config`) e listar apenas as colunas necessárias — é proibido usar `select('*')` sem limite.
3. **Modularização Estrita:** Nunca crie arquivos novos com mais de 400 linhas; extraia serviços, hooks ou subcomponentes antes de ultrapassar esse limite.
4. **Compatibilidade Multiplataforma:** Toda alteração em serviços (`saas-app/src/services/`) deve manter compatibilidade com **Web**, **Electron (Windows)** e **Capacitor (Android/iOS)**, evitando APIs exclusivas de uma única plataforma sem fallback seguro.
5. **Observabilidade de Erros:** Nunca deixe blocos `catch {}` vazios; registre o erro no console ou logger operacional antes de aplicar qualquer fallback.
6. **Documentação Viva (`docs/ARCHITECTURE.md`):** Sempre consulte `docs/ARCHITECTURE.md` antes de planejar ou alterar qualquer módulo do **Gestão de Negócios 360°**, e atualize-o sempre que novas rotas, tabelas, Edge Functions ou módulos forem adicionados ou refatorados.
7. **Portão de Qualidade & Sincronização Obrigatória (`verify:all`):** Toda alteração deve passar por `npm run verify:all` (`check:constitution`, `check:security`, `lint`, `test`, `build`) em `saas-app/` antes de finalizar ou publicar. Sempre que uma atualização validada subir para produção/ambientes, **todos os ambientes** devem ser atualizados em conjunto (**GitHub `main`**, **Web/Vite**, **Windows `.exe`**, **Android `.apk`**, **Supabase Migrations/Edge Functions** e **Google Drive**), usando a skill `sync-all-environments` para não deixar nenhum instalador ou serviço defasado.
