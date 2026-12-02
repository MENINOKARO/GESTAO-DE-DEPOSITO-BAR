import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SAAS_APP_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const flags = new Set(argv.slice(2));
  const validFlags = new Set(['--verify-only', '--win', '--android', '--all', '--help', '-h']);

  for (const flag of flags) {
    if (!validFlags.has(flag)) {
      console.error(`[release-all] Flag desconhecida: ${flag}`);
      process.exit(1);
    }
  }

  if (flags.has('--help') || flags.has('-h')) {
    console.log(
      'Uso: node scripts/release-all.mjs [--verify-only | --win | --android | --all]'
    );
    process.exit(0);
  }

  const buildAll = flags.has('--all');
  const buildWin = buildAll || flags.has('--win');
  const buildAndroid = buildAll || flags.has('--android');
  const verifyOnly = flags.has('--verify-only') || (!buildWin && !buildAndroid);

  return { verifyOnly, buildWin, buildAndroid };
}

function runCommand(command, args, cwd = SAAS_APP_DIR) {
  const label = `${command} ${args.join(' ')}`.trim();
  console.log(`\n[release-all] Executando: ${label}`);
  const result = spawnSync(label, {
    cwd,
    stdio: 'inherit',
    shell: true,
  });

  if (result.error) {
    console.error(`[release-all] Erro ao iniciar "${label}":`, result.error);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error(`[release-all] Comando falhou com código ${result.status}: ${label}`);
    process.exit(result.status ?? 1);
  }
}

function removeDesktopIni(targetDir) {
  if (!fs.existsSync(targetDir)) return 0;
  let removed = 0;

  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    const fullPath = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      removed += removeDesktopIni(fullPath);
    } else if (entry.name.toLowerCase() === 'desktop.ini') {
      try {
        fs.unlinkSync(fullPath);
        removed += 1;
        console.log(`[release-all] Removido desktop.ini: ${path.relative(SAAS_APP_DIR, fullPath)}`);
      } catch (err) {
        console.error(`[release-all] Falha ao remover ${fullPath}:`, err);
        process.exit(1);
      }
    }
  }

  return removed;
}

function cleanWindowsDesktopIni() {
  const targets = [
    path.join(SAAS_APP_DIR, 'android'),
    path.join(SAAS_APP_DIR, 'node_modules', '@capacitor', 'android'),
  ];

  let total = 0;
  for (const dir of targets) {
    total += removeDesktopIni(dir);
  }
  console.log(`[release-all] Limpeza de desktop.ini concluída (${total} arquivo(s) removido(s)).`);
}

function collectArtifacts(dir, extensions) {
  if (!fs.existsSync(dir)) return [];
  const found = [];

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...collectArtifacts(fullPath, extensions));
    } else if (extensions.has(path.extname(entry.name).toLowerCase())) {
      found.push(fullPath);
    }
  }

  return found;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function printArtifactsSummary({ buildWin, buildAndroid, verifyOnly }) {
  const candidates = [];

  if (buildWin || verifyOnly) {
    candidates.push(
      ...collectArtifacts(path.join(SAAS_APP_DIR, 'release'), new Set(['.exe', '.msi']))
    );
  }

  if (buildAndroid || verifyOnly) {
    candidates.push(
      ...collectArtifacts(
        path.join(SAAS_APP_DIR, 'android', 'app', 'build', 'outputs', 'apk'),
        new Set(['.apk'])
      )
    );
  }

  console.log('\n[release-all] Resumo de artefatos:');
  if (candidates.length === 0) {
    console.log('  Nenhum artefato encontrado.');
    return;
  }

  for (const artifactPath of candidates) {
    const relPath = path.relative(SAAS_APP_DIR, artifactPath);
    const sizeMb = (fs.statSync(artifactPath).size / (1024 * 1024)).toFixed(2);
    const hash = sha256File(artifactPath);
    console.log(`  - ${relPath} (${sizeMb} MB) | SHA-256: ${hash}`);
  }
}

function main() {
  const options = parseArgs(process.argv);
  const mode = options.verifyOnly
    ? 'verify-only'
    : [options.buildWin ? 'win' : null, options.buildAndroid ? 'android' : null]
        .filter(Boolean)
        .join('+');

  console.log(`[release-all] Iniciando pipeline (modo: ${mode})`);

  const gates = [
    ['npm', ['run', 'check:constitution']],
    ['npm', ['run', 'check:security']],
    ['npm', ['run', 'lint']],
    ['npm', ['test']],
    ['npm', ['run', 'build']],
  ];

  for (const [cmd, args] of gates) {
    runCommand(cmd, args);
  }

  cleanWindowsDesktopIni();

  if (options.buildAndroid) {
    runCommand('npx', ['cap', 'sync', 'android']);
    const gradleCmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
    runCommand(gradleCmd, ['assembleDebug'], path.join(SAAS_APP_DIR, 'android'));
  }

  if (options.buildWin) {
    runCommand('npm', ['run', 'dist:win']);
  }

  printArtifactsSummary(options);
  console.log('\n[release-all] Concluído com sucesso.');
}

main();
