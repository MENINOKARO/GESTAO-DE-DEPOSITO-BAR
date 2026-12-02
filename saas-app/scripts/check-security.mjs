import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAAS_APP_DIR = path.resolve(__dirname, '..');

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);

function toPosixRel(absPath) {
  return path.relative(SAAS_APP_DIR, absPath).split(path.sep).join('/');
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (CODE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(fullPath);
    }
  }
  return results;
}

function getLineNumber(content, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ');
}

function checkHardcodedSecrets(errors) {
  const targetDirs = [
    path.join(SAAS_APP_DIR, 'src'),
    path.join(SAAS_APP_DIR, 'electron')
  ];
  const files = targetDirs.flatMap((d) => walkFiles(d));
  const capConfig = path.join(SAAS_APP_DIR, 'capacitor.config.ts');
  if (fs.existsSync(capConfig)) files.push(capConfig);

  const jwtRe = /(['"`])eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\1/g;
  const secretKeyRe = /(['"`])sb_secret_[A-Za-z0-9_-]{10,}\1/g;
  const serviceRoleEnvRe = /\b(?:(?:VITE_|SUPABASE_)SERVICE_ROLE(?:_KEY)?|SERVICE_ROLE_KEY)\b/gi;
  const serviceRoleLiteralRe = /(['"`])service_role\1/gi;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    const rel = toPosixRel(file);

    let match;
    jwtRe.lastIndex = 0;
    while ((match = jwtRe.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      errors.push(`[jwt-hardcoded] ${rel}:${lineNum} contém JWT hardcoded.`);
    }

    secretKeyRe.lastIndex = 0;
    while ((match = secretKeyRe.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      errors.push(`[secret-key] ${rel}:${lineNum} contém chave sb_secret_ hardcoded.`);
    }

    serviceRoleEnvRe.lastIndex = 0;
    while ((match = serviceRoleEnvRe.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      errors.push(`[service-role] ${rel}:${lineNum} referencia variável service_role em código cliente/electron.`);
    }

    serviceRoleLiteralRe.lastIndex = 0;
    while ((match = serviceRoleLiteralRe.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      const lineText = lines[lineNum - 1] || '';
      const isDefensiveCheck =
        /\.includes\s*\(\s*(['"`])service_role\1\s*\)/.test(lineText) ||
        /(!==|===)\s*(['"`])service_role\2/.test(lineText);
      if (!isDefensiveCheck) {
        errors.push(`[service-role-literal] ${rel}:${lineNum} contém literal 'service_role' fora de validação defensiva.`);
      }
    }
  }
}

function checkCapacitorMixedContent(errors) {
  const capPath = path.join(SAAS_APP_DIR, 'capacitor.config.ts');
  if (!fs.existsSync(capPath)) {
    errors.push('[capacitor] capacitor.config.ts não encontrado.');
    return;
  }

  const raw = fs.readFileSync(capPath, 'utf8');
  const content = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\r\n]*/g, '');

  const match = content.match(/allowMixedContent\s*:\s*([^\r\n,}]+)/);
  if (!match) return;

  const valueExpr = match[1].trim();
  if (valueExpr === 'false') return;

  if (valueExpr === 'true') {
    errors.push('[capacitor] allowMixedContent está definido como true incondicionalmente em capacitor.config.ts.');
    return;
  }

  const guardsProd =
    /NODE_ENV\s*!==\s*(['"`])production\1/.test(valueExpr) ||
    /NODE_ENV\s*===\s*(['"`])development\1/.test(valueExpr);

  if (!guardsProd) {
    errors.push(
      `[capacitor] allowMixedContent em capacitor.config.ts ("${valueExpr}") deve restringir explicitamente fora de produção.`
    );
  }
}

function checkSchemaRls(errors) {
  const schemaPath = path.join(SAAS_APP_DIR, 'supabase', 'schema_saas_v2.sql');
  if (!fs.existsSync(schemaPath)) {
    errors.push('[rls] supabase/schema_saas_v2.sql não encontrado.');
    return { tablesCount: 0, rlsCount: 0 };
  }

  const schemaSql = stripSqlComments(fs.readFileSync(schemaPath, 'utf8'));
  const tables = new Set();
  const createTableRe = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?("?[a-zA-Z_][a-zA-Z0-9_]*"?)\s*\(/gi;
  let match;
  while ((match = createTableRe.exec(schemaSql)) !== null) {
    tables.add(match[1].replace(/^"|"$/g, '').toLowerCase());
  }

  const sqlFiles = [schemaPath];
  const migrationsDir = path.join(SAAS_APP_DIR, 'supabase', 'migrations');
  if (fs.existsSync(migrationsDir)) {
    for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
      sqlFiles.push(path.join(migrationsDir, file));
    }
  }

  const rlsEnabled = new Set();
  const rlsRe = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?("?[a-zA-Z_][a-zA-Z0-9_]*"?)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi;
  for (const filePath of sqlFiles) {
    const sql = stripSqlComments(fs.readFileSync(filePath, 'utf8'));
    rlsRe.lastIndex = 0;
    while ((match = rlsRe.exec(sql)) !== null) {
      rlsEnabled.add(match[1].replace(/^"|"$/g, '').toLowerCase());
    }
  }

  for (const table of tables) {
    if (!rlsEnabled.has(table)) {
      errors.push(`[rls] Tabela public.${table} de schema_saas_v2.sql não possui ENABLE ROW LEVEL SECURITY declarado.`);
    }
  }

  return { tablesCount: tables.size, rlsCount: rlsEnabled.size };
}

function main() {
  const errors = [];
  checkHardcodedSecrets(errors);
  checkCapacitorMixedContent(errors);
  const { tablesCount, rlsCount } = checkSchemaRls(errors);

  console.log('=== Security & RLS Audit (saas-app) ===');
  console.log(`Tabelas em schema_saas_v2.sql: ${tablesCount} | Tabelas com RLS habilitado: ${rlsCount}`);

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`ERRO: ${err}`);
    }
    console.error(`\nSecurity check FALHOU (${errors.length} erro(s)).`);
    process.exit(1);
  }

  console.log('\nSecurity check OK (0 erros).');
}

main();
