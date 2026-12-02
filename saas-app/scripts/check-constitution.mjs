import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAAS_APP_DIR = path.resolve(__dirname, '..');

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs']);
const MAX_LINES = 400;

// Arquivos legados pré-existentes acima de 400 linhas (reportados como warning;
// novos arquivos ou arquivos fora desta lista falham acima de 400 linhas).
const LEGACY_SIZE_ALLOWLIST = new Set([
  'src/services/repositories/sharedRepoHelpers.ts',
  'src/services/repositories/financeiroRepo.ts',
  'src/services/repositories/configMasterRepo.ts',
  'src/services/repositories/authRepo.ts',
  'src/services/repositories/estoqueRepo.ts',
  'src/services/repositories/pdvComandasRepo.ts',
  'src/services/repositories/clientesEquipeRepo.ts',
  'src/services/repositories/snapshotRepo.ts',
  'src/services/repositories/deliveryRepo.ts',
  'src/services/repositories/caixaRelatoriosRepo.ts',
  'src/services/repositories/configEmpresaRepo.ts',
  'src/hooks/useEstoque.ts',
  'src/hooks/useAdminMaster.ts',
  'src/hooks/useCentralOperacional.tsx',
  'src/hooks/useFinanceiro.ts',
  'src/hooks/useComandas.ts',
  'src/hooks/useConfigTab.ts',
  'supabase/functions/bot-pedidos/orderStateMachine.ts'
]);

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

function checkSelectStar(errors) {
  const servicesDir = path.join(SAAS_APP_DIR, 'src', 'services');
  const files = walkFiles(servicesDir);
  const selectStarRe = /\.select\s*\(\s*(['"`])\s*\*\s*\1/g;
  const allowRe = /(?:\/\/|\/\*)\s*allow-select-star:\s*\S+/i;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    let match;
    selectStarRe.lastIndex = 0;
    while ((match = selectStarRe.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      const currentLine = lines[lineNum - 1] || '';
      const prevLine = lineNum > 1 ? lines[lineNum - 2] || '' : '';
      if (!allowRe.test(currentLine) && !allowRe.test(prevLine)) {
        errors.push(
          `[select('*')] ${toPosixRel(file)}:${lineNum} usa select('*') sem comentário "// allow-select-star: <justificativa>".`
        );
      }
    }
  }
}

function findMatchingBrace(content, openBraceIdx) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = openBraceIdx; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inSingle) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function checkEmptyCatchBlocks(errors) {
  const targetDirs = [
    path.join(SAAS_APP_DIR, 'src'),
    path.join(SAAS_APP_DIR, 'supabase', 'functions')
  ];
  const catchRe = /\bcatch\s*(?:\([^)]*\))?\s*\{/g;

  for (const dir of targetDirs) {
    for (const file of walkFiles(dir)) {
      const content = fs.readFileSync(file, 'utf8');
      let match;
      catchRe.lastIndex = 0;
      while ((match = catchRe.exec(content)) !== null) {
        const openBraceIdx = match.index + match[0].length - 1;
        const closeBraceIdx = findMatchingBrace(content, openBraceIdx);
        if (closeBraceIdx === -1) continue;

        const body = content.slice(openBraceIdx + 1, closeBraceIdx);
        const trimmed = body.trim();
        if (trimmed.length === 0) {
          const lineNum = getLineNumber(content, match.index);
          errors.push(
            `[empty-catch] ${toPosixRel(file)}:${lineNum} possui bloco catch vazio sem console., registrarErroOperacional ou comentário.`
          );
        }
      }
    }
  }
}

function checkFileSizes(errors, warnings) {
  const targetDirs = [
    path.join(SAAS_APP_DIR, 'src', 'services', 'repositories'),
    path.join(SAAS_APP_DIR, 'src', 'hooks'),
    path.join(SAAS_APP_DIR, 'supabase', 'functions', 'bot-pedidos')
  ];

  for (const dir of targetDirs) {
    for (const file of walkFiles(dir)) {
      const content = fs.readFileSync(file, 'utf8');
      const lineCount = content.split(/\r?\n/).length;
      if (lineCount > MAX_LINES) {
        const rel = toPosixRel(file);
        if (LEGACY_SIZE_ALLOWLIST.has(rel)) {
          warnings.push(`[size-legacy] ${rel} tem ${lineCount} linhas (limite ${MAX_LINES}, legado na allowlist).`);
        } else {
          errors.push(`[size-limit] ${rel} tem ${lineCount} linhas (excede o limite de ${MAX_LINES} linhas).`);
        }
      }
    }
  }
}

function resolveImportPath(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js')
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) {
      return path.normalize(c);
    }
  }
  return null;
}

function checkImportCycles(errors) {
  const servicesDir = path.join(SAAS_APP_DIR, 'src', 'services');
  const files = walkFiles(servicesDir).map((f) => path.normalize(f));
  const fileSet = new Set(files);
  const graph = new Map();

  // Ignora "import type ..." / "export type ..." pois são apagados em runtime pelo TypeScript
  const importRe = /^(?!\s*(?:import|export)\s+type\b)\s*(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/gm;

  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const deps = [];
    let match;
    importRe.lastIndex = 0;
    while ((match = importRe.exec(content)) !== null) {
      const resolved = resolveImportPath(file, match[1]);
      if (resolved && fileSet.has(resolved)) {
        deps.push(resolved);
      }
    }
    graph.set(file, deps);
  }

  const state = new Map(); // 0/undefined = unvisited, 1 = visiting, 2 = visited
  const stack = [];
  const reportedCycles = new Set();

  function dfs(node) {
    state.set(node, 1);
    stack.push(node);

    for (const dep of graph.get(node) || []) {
      const depState = state.get(dep);
      if (depState === 1) {
        const cycleStart = stack.indexOf(dep);
        const cycle = stack.slice(cycleStart).concat(dep).map(toPosixRel);
        const key = [...cycle].sort().join('|');
        if (!reportedCycles.has(key)) {
          reportedCycles.add(key);
          errors.push(`[import-cycle] Ciclo detectado em src/services/: ${cycle.join(' -> ')}`);
        }
      } else if (!depState) {
        dfs(dep);
      }
    }

    stack.pop();
    state.set(node, 2);
  }

  for (const file of files) {
    if (!state.get(file)) dfs(file);
  }
}

function main() {
  const errors = [];
  const warnings = [];

  checkSelectStar(errors);
  checkEmptyCatchBlocks(errors);
  checkFileSizes(errors, warnings);
  checkImportCycles(errors);

  console.log('=== Constitution Guard (saas-app) ===');
  for (const w of warnings) console.warn(`WARN: ${w}`);
  for (const e of errors) console.error(`FAIL: ${e}`);

  if (errors.length > 0) {
    console.error(`\nConstitution check falhou com ${errors.length} erro(s) e ${warnings.length} aviso(s).`);
    process.exit(1);
  }

  console.log(`\nConstitution check OK (0 erros, ${warnings.length} aviso(s) legado).`);
}

main();
