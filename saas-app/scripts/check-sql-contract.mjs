import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAAS_APP_DIR = path.resolve(__dirname, '..');
const REPO_ROOT_DIR = path.resolve(SAAS_APP_DIR, '..');

function toPosixRel(absPath) {
  return path.relative(SAAS_APP_DIR, absPath).split(path.sep).join('/');
}

function stripSqlComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ');
}

function findMatchingParen(str, openIdx) {
  let depth = 0;
  let inSingle = false;
  for (let i = openIdx; i < str.length; i++) {
    const ch = str[i];
    if (inSingle) {
      if (ch === "'" && str[i + 1] === "'") {
        i++;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelCommas(str) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let start = 0;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inSingle) {
      if (ch === "'" && str[i + 1] === "'") {
        i++;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(str.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(str.slice(start));
  return parts;
}

function normalizeIdentifier(raw) {
  return raw.replace(/^["`]|["`]$/g, '').trim().toLowerCase();
}

function parseSqlSchema(sqlFiles) {
  const schema = new Map();

  function ensureTable(tableName) {
    const key = normalizeIdentifier(tableName.replace(/^public\./i, ''));
    if (!schema.has(key)) schema.set(key, new Set());
    return schema.get(key);
  }

  for (const filePath of sqlFiles) {
    if (!fs.existsSync(filePath)) continue;
    const rawSql = fs.readFileSync(filePath, 'utf8');
    const sql = stripSqlComments(rawSql);

    // 1. CREATE TABLE [IF NOT EXISTS] [public.]<table> ( ... )
    const createTableRe = /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?("?[a-zA-Z_][a-zA-Z0-9_]*"?)\s*\(/gi;
    let match;
    while ((match = createTableRe.exec(sql)) !== null) {
      const tableName = match[1];
      const openParenIdx = match.index + match[0].length - 1;
      const closeParenIdx = findMatchingParen(sql, openParenIdx);
      if (closeParenIdx === -1) continue;

      const body = sql.slice(openParenIdx + 1, closeParenIdx);
      const cols = ensureTable(tableName);

      for (const item of splitTopLevelCommas(body)) {
        const trimmed = item.trim();
        if (!trimmed) continue;
        if (/^(?:CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY|EXCLUDE)\b/i.test(trimmed)) {
          continue;
        }
        const colMatch = trimmed.match(/^("?[a-zA-Z_][a-zA-Z0-9_]*"?)\s+/);
        if (colMatch) {
          cols.add(normalizeIdentifier(colMatch[1]));
        }
      }
    }

    // 2. ALTER TABLE [IF EXISTS] [public.]<table> ADD [COLUMN] [IF NOT EXISTS] <col>
    const alterAddRe = /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:public\.)?("?[a-zA-Z_][a-zA-Z0-9_]*"?)\s+ADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?("?[a-zA-Z_][a-zA-Z0-9_]*"?)\b/gi;
    while ((match = alterAddRe.exec(sql)) !== null) {
      const cols = ensureTable(match[1]);
      cols.add(normalizeIdentifier(match[2]));
    }
  }

  return schema;
}

function getSqlFiles() {
  const files = [];
  const rootSchema = path.join(REPO_ROOT_DIR, 'supabase_schema.sql');
  if (fs.existsSync(rootSchema)) files.push(rootSchema);

  const v2Schema = path.join(SAAS_APP_DIR, 'supabase', 'schema_saas_v2.sql');
  if (fs.existsSync(v2Schema)) files.push(v2Schema);

  const migrationsDir = path.join(SAAS_APP_DIR, 'supabase', 'migrations');
  if (fs.existsSync(migrationsDir)) {
    const migFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => path.join(migrationsDir, f));
    files.push(...migFiles);
  }
  return files;
}

function getLineNumber(content, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function parseSelectedColumns(selectArg) {
  const columns = [];
  for (const rawPart of splitTopLevelCommas(selectArg)) {
    let part = rawPart.trim();
    if (!part || part === '*') continue;

    // Ignora embeds de relacionamento PostgREST: tabela(...) ou tabela!inner(...)
    if (/\([\s\S]*\)$/.test(part)) continue;

    // Remove alias: "alias:col" -> "col"
    if (part.includes(':')) {
      const colonIdx = part.indexOf(':');
      // Evita quebrar "::type" (cast PostgreSQL)
      if (part[colonIdx + 1] !== ':') {
        part = part.slice(colonIdx + 1).trim();
      }
    }

    // Remove cast "::type" e operadores JSON "->'key'" / "->>'key'"
    part = part.replace(/::[\w\s[\]]+$/g, '').split(/->>?/)[0].trim();

    // Remove modificadores PostgREST como "!inner" ou funções agregadas simples
    if (!part || part === '*' || /\s/.test(part)) continue;
    columns.push(part.toLowerCase());
  }
  return columns;
}

function checkRepositories(schema) {
  const reposDir = path.join(SAAS_APP_DIR, 'src', 'services', 'repositories');
  if (!fs.existsSync(reposDir)) return { errors: [], checkedQueries: 0 };

  const files = fs
    .readdirSync(reposDir)
    .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
    .map((f) => path.join(reposDir, f));

  const errors = [];
  let checkedQueries = 0;

  // Encontra .from('tabela') e procura .select('...') na mesma cadeia antes de ';' ou próximo '.from('
  const fromRe = /\.from\(\s*(['"`])([a-zA-Z_][a-zA-Z0-9_]*)\1\s*\)/g;
  const selectRe = /\.select\(\s*(['"`])([\s\S]*?)\1(?:\s*,\s*\{[^}]*\})?\s*\)/g;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    let fromMatch;
    fromRe.lastIndex = 0;

    while ((fromMatch = fromRe.exec(content)) !== null) {
      const tableName = fromMatch[2].toLowerCase();
      const afterFromIdx = fromMatch.index + fromMatch[0].length;
      const nextSemi = content.indexOf(';', afterFromIdx);
      const nextFrom = content.indexOf('.from(', afterFromIdx);
      let endIdx = content.length;
      if (nextSemi !== -1) endIdx = Math.min(endIdx, nextSemi);
      if (nextFrom !== -1) endIdx = Math.min(endIdx, nextFrom);

      const chain = content.slice(afterFromIdx, endIdx);
      // Só valida .select() que pertence à leitura direta ou retorno após insert/update/upsert
      selectRe.lastIndex = 0;
      let selMatch;
      while ((selMatch = selectRe.exec(chain)) !== null) {
        const selectArg = selMatch[2];
        if (selectArg.includes('${')) continue;
        checkedQueries++;

        const tableCols = schema.get(tableName);
        const lineNum = getLineNumber(content, fromMatch.index);

        if (!tableCols) {
          errors.push(
            `[sql-contract] ${toPosixRel(file)}:${lineNum} referencia tabela "${tableName}" não encontrada no schema SQL.`
          );
          continue;
        }

        const selectedCols = parseSelectedColumns(selectArg);
        for (const col of selectedCols) {
          if (!tableCols.has(col)) {
            errors.push(
              `[sql-contract] ${toPosixRel(file)}:${lineNum} seleciona coluna inexistente "${col}" na tabela "${tableName}".`
            );
          }
        }
      }
    }
  }

  return { errors, checkedQueries };
}

function main() {
  const sqlFiles = getSqlFiles();
  const schema = parseSqlSchema(sqlFiles);
  const { errors, checkedQueries } = checkRepositories(schema);

  console.log('=== SQL Contract Guard (saas-app) ===');
  console.log(`Tabelas mapeadas: ${schema.size} | Queries .select() verificadas: ${checkedQueries}`);

  for (const e of errors) console.error(`FAIL: ${e}`);

  if (errors.length > 0) {
    console.error(`\nSQL contract check falhou com ${errors.length} erro(s).`);
    process.exit(1);
  }

  console.log('\nSQL contract check OK (0 divergências).');
}

main();
