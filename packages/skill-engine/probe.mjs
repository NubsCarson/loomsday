#!/usr/bin/env node
// Universal hardware, toolchain, and agent-host probe for local studio video skills.
// Zero external dependencies. Works on Windows, macOS (Apple Silicon & Intel), and Linux.
// Usage: node skills/probe.mjs [--json] [--prefer-cloud]

import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const IS_LINUX = process.platform === 'linux';

function runCmd(cmd, args = [], opts = {}) {
  try {
    const res = spawnSync(cmd, args, {
      encoding: 'utf8',
      timeout: opts.timeout ?? 5000,
      windowsHide: true,
      shell: opts.shell ?? IS_WIN,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (res.error) return { ok: false, stdout: '', stderr: String(res.error.message || res.error), status: -1 };
    return {
      ok: res.status === 0,
      stdout: (res.stdout || '').trim(),
      stderr: (res.stderr || '').trim(),
      status: res.status ?? -1,
    };
  } catch (err) {
    return { ok: false, stdout: '', stderr: String(err?.message || err), status: -1 };
  }
}

function firstLine(str) {
  return (str || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '';
}

function extractVersion(text) {
  const m = (text || '').match(/v?(\d+\.\d+(?:\.\d+)?(?:-[\w.]+)?)/);
  return m ? m[1] : null;
}

function probeBinary(cmd, args = ['--version'], matcher = null) {
  const res = runCmd(cmd, args);
  const combined = [res.stdout, res.stderr].filter(Boolean).join('\n');
  if (!res.ok) return { installed: false, version: null, raw: null, command: cmd };
  if (matcher && !matcher.test(combined)) {
    return { installed: false, version: null, raw: null, command: cmd };
  }
  const line = firstLine(res.stdout) || firstLine(res.stderr);
  return {
    installed: true,
    version: extractVersion(combined) || line || 'unknown',
    raw: line,
    command: cmd,
  };
}

function probePython() {
  // On Windows, `python3` is often a Microsoft Store stub that exits non-zero or prints Store guidance.
  const candidates = IS_WIN ? ['python', 'py', 'python3'] : ['python3', 'python'];
  for (const cmd of candidates) {
    const args = cmd === 'py' ? ['-3', '--version'] : ['--version'];
    const r = probeBinary(cmd, args, /^Python\s+\d+\.\d+/im);
    if (r.installed) {
      return {
        installed: true,
        command: cmd === 'py' ? 'py -3' : cmd,
        version: r.version,
        raw: r.raw,
      };
    }
  }
  return { installed: false, command: null, version: null, raw: null };
}

function findPlaywrightBrowserDir() {
  const roots = [];
  if (process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0') {
    roots.push(process.env.PLAYWRIGHT_BROWSERS_PATH);
  }
  const home = os.homedir();
  if (IS_WIN) {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    roots.push(path.join(localAppData, 'ms-playwright'));
  } else if (IS_MAC) {
    roots.push(path.join(home, 'Library', 'Caches', 'ms-playwright'));
  } else {
    roots.push(path.join(home, '.cache', 'ms-playwright'));
  }

  for (const dir of roots) {
    try {
      if (!fs.existsSync(dir)) continue;
      const entries = fs.readdirSync(dir);
      const chromiumDir = entries.find((e) => /^chromium(?:_headless_shell)?-\d+/.test(e));
      const ffmpegDir = entries.find((e) => /^ffmpeg-\d+/.test(e));
      if (chromiumDir || ffmpegDir) {
        return {
          cachePresent: true,
          chromiumRevision: chromiumDir || null,
          ffmpegRevision: ffmpegDir || null,
        };
      }
    } catch {
      // ignore permission errors
    }
  }
  return { cachePresent: false, chromiumRevision: null, ffmpegRevision: null };
}

function probeSystemBrowser() {
  const pf = process.env.PROGRAMFILES || '';
  const pf86 = process.env['PROGRAMFILES(X86)'] || '';
  const candidates = IS_WIN
    ? [
        pf && path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        pf86 && path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        pf86 && path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        pf && path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      ].filter(Boolean)
    : IS_MAC
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : [
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/google-chrome',
          '/usr/bin/google-chrome-stable',
        ];

  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return { installed: true, binaryName: path.basename(p) };
    } catch {
      // ignore
    }
  }
  for (const cmd of ['chromium', 'chromium-browser', 'google-chrome']) {
    const r = probeBinary(cmd, ['--version']);
    if (r.installed) return { installed: true, binaryName: cmd, version: r.version };
  }
  return { installed: false, binaryName: null };
}

function probeGpu(totalRamGb) {
  // 1. NVIDIA CUDA via nvidia-smi
  const nv = runCmd('nvidia-smi', [
    '--query-gpu=name,memory.total,driver_version',
    '--format=csv,noheader,nounits',
  ]);
  if (nv.ok && nv.stdout) {
    const gpus = nv.stdout
      .split(/\r?\n/)
      .map((line) => line.split(',').map((s) => s.trim()))
      .filter((cols) => cols.length >= 2 && cols[0])
      .map(([name, memMiB, driver]) => {
        const mb = Number(memMiB) || 0;
        return {
          name,
          vramGb: +(mb / 1024).toFixed(1),
          vramMiB: mb,
          driver: driver || null,
        };
      });
    if (gpus.length > 0) {
      gpus.sort((a, b) => b.vramMiB - a.vramMiB);
      const primary = gpus[0];
      return {
        vendor: 'nvidia',
        backend: 'cuda',
        name: primary.name,
        vramGb: primary.vramGb,
        driver: primary.driver,
        unifiedMemory: false,
        count: gpus.length,
        devices: gpus,
      };
    }
  }

  // 2. Apple Silicon unified memory via sysctl
  if (IS_MAC && process.arch === 'arm64') {
    const brand = runCmd('sysctl', ['-n', 'machdep.cpu.brand_string'], { shell: false });
    const mem = runCmd('sysctl', ['-n', 'hw.memsize'], { shell: false });
    const memBytes = Number(mem.stdout) || os.totalmem();
    const unifiedGb = +(memBytes / (1024 ** 3)).toFixed(1);
    return {
      vendor: 'apple',
      backend: 'metal',
      name: firstLine(brand.stdout) || 'Apple Silicon GPU',
      vramGb: unifiedGb,
      driver: null,
      unifiedMemory: true,
      count: 1,
      devices: [{ name: firstLine(brand.stdout) || 'Apple Silicon GPU', vramGb: unifiedGb }],
    };
  }

  // 3. AMD ROCm via rocm-smi
  const rocm = runCmd('rocm-smi', ['--showproductname', '--showmeminfo', 'vram', '--json']);
  if (rocm.ok && rocm.stdout) {
    try {
      const parsed = JSON.parse(rocm.stdout);
      const cards = Object.values(parsed).filter((v) => v && typeof v === 'object');
      if (cards.length > 0) {
        const first = cards[0];
        const name = first['Card series'] || first['Card model'] || 'AMD ROCm GPU';
        const totalBytes = Number(first['VRAM Total Memory (B)']) || 0;
        const vramGb = totalBytes > 0 ? +(totalBytes / (1024 ** 3)).toFixed(1) : 0;
        return {
          vendor: 'amd',
          backend: 'rocm',
          name,
          vramGb,
          driver: null,
          unifiedMemory: false,
          count: cards.length,
          devices: [{ name, vramGb }],
        };
      }
    } catch {
      const rocmTxt = runCmd('rocm-smi', ['--showproductname']);
      if (rocmTxt.ok && rocmTxt.stdout) {
        return {
          vendor: 'amd',
          backend: 'rocm',
          name: firstLine(rocmTxt.stdout) || 'AMD ROCm GPU',
          vramGb: 0,
          driver: null,
          unifiedMemory: false,
          count: 1,
          devices: [{ name: firstLine(rocmTxt.stdout) || 'AMD ROCm GPU', vramGb: 0 }],
        };
      }
    }
  }

  // 4. Fallback: CPU-only (or Intel Mac with VideoToolbox)
  return {
    vendor: 'none',
    backend: 'cpu',
    name: IS_MAC ? 'Apple Intel / CPU' : 'CPU-only (no CUDA/Metal/ROCm GPU detected)',
    vramGb: IS_MAC ? Math.min(4, totalRamGb) : 0,
    driver: null,
    unifiedMemory: false,
    count: 0,
    devices: [],
  };
}

function detectAgentHost() {
  const keys = Object.keys(process.env);
  const hasPrefix = (p) => keys.some((k) => k.startsWith(p));
  let host = 'standalone';
  const signals = [];

  if (hasPrefix('ANTIGRAVITY_')) {
    host = 'antigravity';
    signals.push('ANTIGRAVITY_*');
  } else if (process.env.CLAUDECODE || hasPrefix('CLAUDE_CODE_')) {
    host = 'claude-code';
    signals.push('CLAUDECODE');
  } else if (hasPrefix('CODEX_')) {
    host = 'codex';
    signals.push('CODEX_*');
  } else if (hasPrefix('CURSOR_')) {
    host = 'cursor';
    signals.push('CURSOR_*');
  } else if (hasPrefix('WINDSURF_')) {
    host = 'windsurf';
    signals.push('WINDSURF_*');
  } else if (hasPrefix('OPENCLAW_')) {
    host = 'openclaw';
    signals.push('OPENCLAW_*');
  }

  const cloudKeys = {
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
    openai: Boolean(process.env.OPENAI_API_KEY),
  };

  return { host, signals, cloudKeys };
}

function buildMissingDeps(tools, gpu, profile) {
  const missing = [];
  const add = (tool, scope, reason, install) => missing.push({ tool, scope, reason, install });

  const nodeMajor = Number((tools.node.version || '0').split('.')[0]) || 0;
  if (!tools.node.installed || nodeMajor < 20) {
    add(
      'node',
      'core',
      'Node.js 20+ (26+ for VibeStack) is required for Remotion, Playwright, and probe/SFX scripts.',
      IS_WIN
        ? 'winget install OpenJS.NodeJS.LTS'
        : IS_MAC
          ? 'brew install node'
          : 'curl -fsSL https://fnm.vercel.app/install | bash && fnm install 22'
    );
  }

  if (!tools.pnpm.installed) {
    add(
      'pnpm',
      'vibestack',
      'pnpm is required by VibeStack scaffolding and workspace checks.',
      'corepack enable && corepack prepare pnpm@latest --activate'
    );
  }

  if (!tools.python.installed) {
    add(
      'python',
      'voice',
      'Python 3.10+ is required for voice-auto.py local TTS, Whisper WER scoring, and -16 LUFS normalization.',
      IS_WIN
        ? 'winget install Python.Python.3.12'
        : IS_MAC
          ? 'brew install python@3.12'
          : 'sudo apt-get update && sudo apt-get install -y python3 python3-venv python3-pip'
    );
  }

  if (!tools.ffmpeg.installed) {
    add(
      'ffmpeg',
      'video',
      tools.playwright.ffmpegRevision
        ? 'Global ffmpeg not on PATH (Playwright bundled ffmpeg found; Remotion also bundles ffmpeg, or install system ffmpeg for voice-auto.py).'
        : 'ffmpeg is required for 48kHz audio loudness limiting, frame assembly, and H.264 MP4 encoding.',
      IS_WIN
        ? 'winget install Gyan.FFmpeg'
        : IS_MAC
          ? 'brew install ffmpeg'
          : 'sudo apt-get update && sudo apt-get install -y ffmpeg'
    );
  }

  if (!tools.playwright.chromiumAvailable) {
    add(
      'chromium',
      'capture',
      'Playwright Chromium is required for real DPR=2 browser screencast capture.',
      'npx playwright install chromium'
    );
  }

  if (!tools.gh.installed) {
    add(
      'gh',
      'github-recipes',
      'GitHub CLI speeds up authenticated ShipLog, PRWalk, GitWrapped, ReleaseCast, and RepoTour fetches.',
      IS_WIN
        ? 'winget install GitHub.cli'
        : IS_MAC
          ? 'brew install gh'
          : 'sudo apt-get update && sudo apt-get install -y gh'
    );
  }

  if (!tools.uv.installed) {
    add(
      'uv',
      'voice-optional',
      'uv provides fast isolated Python virtual environments for voice-auto.py dependencies.',
      IS_WIN
        ? 'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"'
        : 'curl -LsSf https://astral.sh/uv/install.sh | sh'
    );
  }

  if (!tools.dafny.installed || !tools.quint.installed) {
    add(
      'vibestack-formal-toolchain',
      'vibedrop-optional',
      'Dafny 4.11 + Z3 and Quint are used by VibeDrop / VibeStack formal verification (`pnpm check`).',
      'pnpm exec vibestack doctor --install'
    );
  }

  // Tier-specific Python package hint (informational only if user runs voice-auto.py)
  if (profile.voiceTier === 'cuda-qwen3-tts') {
    // Only note when python exists but no venv check was made
    add(
      'voice-python-deps-cuda',
      'voice-venv',
      'Install inside a dedicated .venv before running skills/voice-auto.py on CUDA.',
      'pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124 && pip install qwen-tts transformers soundfile pyloudnorm imageio-ffmpeg accelerate'
    );
  } else if (profile.voiceTier === 'mlx-kokoro') {
    add(
      'voice-python-deps-mlx',
      'voice-venv',
      'Install inside a dedicated .venv before running skills/voice-auto.py on Apple Silicon.',
      'pip install mlx-audio mlx-whisper soundfile pyloudnorm imageio-ffmpeg numpy'
    );
  } else if (profile.voiceTier === 'cpu-kokoro') {
    add(
      'voice-python-deps-cpu',
      'voice-venv',
      'Install inside a dedicated .venv before running skills/voice-auto.py on CPU.',
      'pip install kokoro-onnx edge-tts faster-whisper soundfile pyloudnorm imageio-ffmpeg numpy'
    );
  }

  return missing;
}

export function probeEnvironment(options = {}) {
  const preferCloud = Boolean(options.preferCloud || process.env.STUDIO_PREFER_CLOUD === '1' || process.env.PREFER_CLOUD === '1');
  const cpus = os.cpus() || [];
  const totalRamGb = +(os.totalmem() / (1024 ** 3)).toFixed(1);
  const freeRamGb = +(os.freemem() / (1024 ** 3)).toFixed(1);

  const gpu = probeGpu(totalRamGb);
  const agent = detectAgentHost();

  const pwCache = findPlaywrightBrowserDir();
  const sysBrowser = probeSystemBrowser();
  const pwCli = probeBinary('npx', ['--no-install', 'playwright', '--version']);

  const tools = {
    node: { installed: true, version: process.version.replace(/^v/, ''), raw: process.version, command: 'node' },
    pnpm: probeBinary('pnpm', ['--version']),
    npm: probeBinary('npm', ['--version']),
    python: probePython(),
    uv: probeBinary('uv', ['--version']),
    ffmpeg: probeBinary('ffmpeg', ['-version'], /^ffmpeg version/im),
    gh: probeBinary('gh', ['--version'], /^gh version/im),
    git: probeBinary('git', ['--version'], /^git version/im),
    dafny: probeBinary('dafny', ['--version']),
    quint: probeBinary('quint', ['--version']),
    playwright: {
      cliInstalled: pwCli.installed,
      cliVersion: pwCli.version,
      cachePresent: pwCache.cachePresent,
      chromiumRevision: pwCache.chromiumRevision,
      ffmpegRevision: pwCache.ffmpegRevision,
      systemBrowser: sysBrowser.installed ? sysBrowser.binaryName : null,
      chromiumAvailable: Boolean(pwCache.chromiumRevision || sysBrowser.installed),
    },
  };

  // Determine recommended voice tier
  const hasCloudKey = agent.cloudKeys.elevenlabs || agent.cloudKeys.openai;
  let voiceTier = 'cpu-kokoro';
  let ttsEngine = 'kokoro-onnx (fallback: edge-tts)';
  let asrEngine = 'faster-whisper (base.en, int8)';
  let voiceNotes = 'CPU-friendly neural TTS with faster-whisper int8 word alignment.';

  if (preferCloud && hasCloudKey) {
    voiceTier = 'cloud-api';
    ttsEngine = agent.cloudKeys.elevenlabs ? 'elevenlabs-api' : 'openai-tts-api';
    asrEngine = gpu.backend === 'cuda' ? 'openai/whisper-large-v3-turbo' : 'faster-whisper (base.en, int8)';
    voiceNotes = 'Cloud TTS explicitly preferred via flag/env and API key is present.';
  } else if (gpu.vendor === 'nvidia' && gpu.vramGb >= 8) {
    voiceTier = 'cuda-qwen3-tts';
    ttsEngine = 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice (bf16, 4-take WER selection)';
    asrEngine = 'openai/whisper-large-v3-turbo (fp16)';
    voiceNotes = `NVIDIA CUDA detected (${gpu.name}, ${gpu.vramGb} GB VRAM >= 8 GB): full local studio narration + word timestamps.`;
  } else if (gpu.vendor === 'apple' && gpu.vramGb >= 16) {
    voiceTier = 'mlx-kokoro';
    ttsEngine = 'mlx-audio (Kokoro-82M / Qwen3-TTS MLX)';
    asrEngine = 'mlx-whisper (whisper-large-v3-turbo-mlx)';
    voiceNotes = `Apple Silicon detected (${gpu.name}, ${gpu.vramGb} GB unified RAM >= 16 GB): Metal-accelerated local narration.`;
  }

  // Determine video encoder + Remotion concurrency
  let videoEncoder = 'libx264';
  let remotionGl = 'swangle';
  if (gpu.vendor === 'nvidia') {
    videoEncoder = 'h264_nvenc';
    remotionGl = 'angle';
  } else if (IS_MAC) {
    videoEncoder = 'h264_videotoolbox';
    remotionGl = 'angle';
  } else if (gpu.vendor === 'amd') {
    videoEncoder = 'libx264';
    remotionGl = 'angle';
  }

  const coreCount = Math.max(1, cpus.length);
  const ramBound = Math.max(1, Math.floor(totalRamGb / 3));
  const coreBound = Math.max(1, Math.floor(coreCount / 2));
  const remotionConcurrency = Math.max(1, Math.min(gpu.vendor === 'nvidia' ? 6 : 8, coreBound, ramBound));

  const profile = {
    voiceTier,
    ttsEngine,
    asrEngine,
    voiceNotes,
    cloudFallbackAvailable: hasCloudKey,
    videoEncoder,
    remotionConcurrency,
    remotionGl,
    captureDpr: 2,
    outputTargets: ['1920x1080@30fps (16:9)', '1080x1920@30fps (9:16)'],
    loudnessTargetLufs: -16.0,
    audioSampleRateHz: 48000,
    vibestackReady: Boolean(
      tools.pnpm.installed &&
        tools.dafny.installed &&
        tools.quint.installed &&
        Number((tools.node.version || '0').split('.')[0]) >= 26
    ),
  };

  const missingDeps = buildMissingDeps(tools, gpu, profile);

  return {
    schemaVersion: '1.0',
    probedAt: new Date().toISOString(),
    system: {
      platform: process.platform,
      osName: IS_WIN ? 'Windows' : IS_MAC ? 'macOS' : IS_LINUX ? 'Linux' : process.platform,
      release: os.release(),
      arch: process.arch,
      cpuModel: cpus[0]?.model?.trim() || 'unknown',
      cpuCores: coreCount,
      ramTotalGb: totalRamGb,
      ramFreeGb: freeRamGb,
    },
    gpu,
    agent,
    tools,
    profile,
    missingDeps,
  };
}

function formatHuman(report) {
  const lines = [];
  const { system, gpu, agent, tools, profile, missingDeps } = report;
  lines.push('Studio Cinema Environment Probe');
  lines.push('===============================');
  lines.push(`Host OS       : ${system.osName} (${system.platform}/${system.arch}, release ${system.release})`);
  lines.push(`CPU / RAM     : ${system.cpuModel} (${system.cpuCores} cores) | ${system.ramTotalGb} GB RAM (${system.ramFreeGb} GB free)`);
  lines.push(`GPU           : ${gpu.name} [${gpu.vendor}/${gpu.backend}, ${gpu.vramGb} GB${gpu.unifiedMemory ? ' unified' : ' VRAM'}${gpu.driver ? `, driver ${gpu.driver}` : ''}]`);
  lines.push(`Agent Host    : ${agent.host}${agent.signals.length ? ` (${agent.signals.join(', ')})` : ''}`);
  lines.push(`Cloud TTS Keys: elevenlabs=${agent.cloudKeys.elevenlabs ? 'set' : 'unset'}, openai=${agent.cloudKeys.openai ? 'set' : 'unset'}`);
  lines.push('');
  lines.push('Recommended Execution Profile');
  lines.push('-----------------------------');
  lines.push(`Voice Tier    : ${profile.voiceTier}`);
  lines.push(`TTS Engine    : ${profile.ttsEngine}`);
  lines.push(`ASR Engine    : ${profile.asrEngine}`);
  lines.push(`Video Encoder : ${profile.videoEncoder} (Remotion concurrency=${profile.remotionConcurrency}, gl=${profile.remotionGl})`);
  lines.push(`Audio Spec    : ${profile.loudnessTargetLufs} LUFS @ ${profile.audioSampleRateHz} Hz PCM`);
  lines.push(`VibeStack     : ${profile.vibestackReady ? 'ready' : 'run `pnpm exec vibestack doctor --install` when scaffolding'}`);
  lines.push('');
  lines.push('Toolchain');
  lines.push('---------');
  const fmt = (t) => (t.installed ? `installed (${t.version})` : 'missing');
  lines.push(`node=${fmt(tools.node)} | pnpm=${fmt(tools.pnpm)} | npm=${fmt(tools.npm)}`);
  lines.push(`python=${fmt(tools.python)} | uv=${fmt(tools.uv)} | ffmpeg=${fmt(tools.ffmpeg)}`);
  lines.push(`git=${fmt(tools.git)} | gh=${fmt(tools.gh)} | dafny=${fmt(tools.dafny)} | quint=${fmt(tools.quint)}`);
  lines.push(
    `chromium=${tools.playwright.chromiumAvailable ? 'available' : 'missing'} ` +
      `(playwrightCache=${tools.playwright.chromiumRevision || 'none'}, system=${tools.playwright.systemBrowser || 'none'})`
  );
  if (missingDeps.length > 0) {
    lines.push('');
    lines.push('Minimal Install Commands (Only Missing/Optional Items)');
    lines.push('------------------------------------------------------');
    for (const d of missingDeps) {
      lines.push(`- [${d.scope}] ${d.tool}: ${d.install}`);
    }
  }
  return lines.join('\n');
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  } catch {
    return false;
  }
})();

if (isMain) {
  const args = new Set(process.argv.slice(2));
  const report = probeEnvironment({ preferCloud: args.has('--prefer-cloud') });
  if (args.has('--json')) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } else {
    process.stdout.write(formatHuman(report) + '\n');
  }
}
