#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(rootDir);

const args = process.argv.slice(2);
const force = args.includes('--force');
const useMain = args.includes('--main');
const requestedRef = args.find((a) => !a.startsWith('-'));

function git(gitArgs, { allowFail = false } = {}) {
  try {
    return execFileSync('git', gitArgs, {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    if (allowFail) return null;
    const msg = err?.stderr?.toString()?.trim() || err?.message || 'Git gagal dijalankan.';
    throw new Error(msg);
  }
}

function runCommand(cmd, cmdArgs) {
  const res = spawnSync(cmd, cmdArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    throw new Error(`Perintah "${cmd} ${cmdArgs.join(' ')}" gagal dengan kode ${res.status ?? 1}.`);
  }
}

function readAppVersion() {
  try {
    const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    return pkg.version ? `v${String(pkg.version).replace(/^v/, '')}` : 'unknown';
  } catch {
    return 'unknown';
  }
}

function hasDockerComposeRunning() {
  const res = spawnSync('docker', ['compose', 'ps', '-q'], {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return res.status === 0 && Boolean(res.stdout?.trim());
}

function detectDefaultBranch() {
  const remoteHead = git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], {
    allowFail: true,
  });
  if (remoteHead) return remoteHead.replace(/^origin\//, '');
  if (git(['rev-parse', '--verify', 'origin/main'], { allowFail: true })) return 'main';
  if (git(['rev-parse', '--verify', 'origin/master'], { allowFail: true })) return 'master';
  return git(['branch', '--show-current'], { allowFail: true }) || 'main';
}

function main() {
  console.log('=== MENERIMAINFO / MEDKOMU Auto-Updater ===');

  if (!existsSync(path.join(rootDir, '.git'))) {
    console.error('Direktori ini bukan repositori Git. Clone dari GitHub terlebih dahulu.');
    process.exit(1);
  }

  const dirty = git(['status', '--porcelain', '--untracked-files=no']);
  if (dirty && !force) {
    console.error('Ada perubahan lokal yang belum di-commit:');
    console.error(dirty);
    console.error('Commit/stash perubahan Anda terlebih dahulu, atau jalankan dengan --force.');
    process.exit(1);
  }
  if (dirty && force) {
    console.log('Menyimpan perubahan lokal sementara (git stash)...');
    git(['stash', 'push', '-m', `auto-update-${Date.now()}`]);
  }

  const currentVersion = readAppVersion();
  const currentSha = git(['rev-parse', 'HEAD'], { allowFail: true }) || '';
  const currentTag = git(['describe', '--tags', '--exact-match'], { allowFail: true });
  console.log(
    `Versi saat ini: ${currentTag || currentVersion} (${currentSha.slice(0, 7) || 'no-commit'})`,
  );

  console.log('Mengambil daftar versi terbaru dari GitHub (origin)...');
  git(['fetch', 'origin', '--tags', '--prune']);

  const defaultBranch = detectDefaultBranch();
  let targetRef = requestedRef;
  let targetLabel = requestedRef;

  if (!targetRef) {
    if (useMain) {
      targetRef = `origin/${defaultBranch}`;
      targetLabel = defaultBranch;
    } else {
      const tagsRaw = git(['tag', '-l', 'v*', '--sort=-v:refname'], { allowFail: true }) || '';
      const latestTag = tagsRaw
        .split(/\r?\n/)
        .map((t) => t.trim())
        .find(Boolean);
      if (latestTag) {
        targetRef = latestTag;
        targetLabel = latestTag;
      } else {
        targetRef = `origin/${defaultBranch}`;
        targetLabel = defaultBranch;
      }
    }
  }

  const targetSha = git(['rev-parse', `${targetRef}^{commit}`], { allowFail: true });
  if (!targetSha) {
    console.error(`Target versi/branch "${targetRef}" tidak ditemukan di GitHub.`);
    process.exit(1);
  }

  if (currentSha === targetSha) {
    console.log(`Aplikasi sudah pada versi terbaru (${targetLabel}). Tidak perlu update.`);
    return;
  }

  console.log(`Versi baru ditemukan: ${targetLabel} (${targetSha.slice(0, 7)})`);

  const dockerActive = hasDockerComposeRunning();
  if (dockerActive && existsSync(path.join(rootDir, 'backup.sh')) && process.platform !== 'win32') {
    console.log('Membuat backup database & media sebelum update...');
    runCommand('bash', ['backup.sh']);
  }

  console.log(`Mengunduh dan menerapkan ${targetLabel}...`);
  const localBranch = git(['branch', '--show-current'], { allowFail: true });
  if (localBranch === defaultBranch) {
    const merged = git(['merge', '--ff-only', targetSha], { allowFail: true });
    if (merged === null) {
      git(['checkout', targetRef]);
    }
  } else {
    const canResetMain =
      git(['rev-parse', '--verify', defaultBranch], { allowFail: true }) &&
      git(['merge-base', '--is-ancestor', defaultBranch, targetSha], { allowFail: true }) !== null;
    if (canResetMain) {
      git(['checkout', defaultBranch]);
      git(['merge', '--ff-only', targetSha]);
    } else {
      git(['checkout', targetRef]);
    }
  }

  if (dockerActive) {
    console.log('Membangun ulang dan memulai ulang container Docker...');
    runCommand('docker', ['compose', 'build']);
    runCommand('docker', ['compose', 'up', '-d', '--remove-orphans=false']);
    runCommand('docker', ['compose', 'ps']);
  } else {
    console.log('Menginstal dependensi dan membangun aplikasi...');
    runCommand('npm', ['ci']);
    runCommand('npm', ['run', 'build']);
  }

  const newVersion = readAppVersion();
  console.log(`Update selesai! Versi aktif sekarang: ${targetLabel} (${newVersion})`);
}

try {
  main();
} catch (err) {
  console.error('Update gagal:', err?.message || err);
  process.exit(1);
}
