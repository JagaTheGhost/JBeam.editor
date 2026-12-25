/**
 * JBeam.editor - Optional Hardware Specifications Collector (Main Process)
 * Collects ONLY four normalized fields when explicitly requested by the user:
 *   - cpu: Processor model name
 *   - gpu: Graphics card model name
 *   - ram: Total physical system memory (GB)
 *   - vram: Dedicated GPU memory (GB), or 'Unknown' when unavailable / shared
 *
 * Never collects serial numbers, machine IDs, hostnames, usernames, or IPs.
 */
const os = require('os');
const { execFile } = require('child_process');

const UNKNOWN = 'Unknown';
const MAX_FIELD_LEN = 120;

const VIRTUAL_GPU_PATTERN =
  /\b(microsoft basic display|basic render|remote display|rdp|virtualbox|vmware|hyper-v|parsec|citrix|vnc)\b/i;

const INTEGRATED_GPU_PATTERN =
  /\b(uhd graphics|hd graphics|iris(?:\s+xe|\s+plus|\s+pro)?\s+graphics|radeon\(tm\)\s+graphics|vega\s+\d+\s+graphics|apple\s+m\d+)\b/i;

function sanitizeHwString(val, maxLen = MAX_FIELD_LEN) {
  if (typeof val !== 'string') return UNKNOWN;
  const cleaned = val
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return UNKNOWN;
  return cleaned.slice(0, maxLen);
}

function sanitizeHardwareSpecs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  return {
    cpu: sanitizeHwString(raw.cpu),
    gpu: sanitizeHwString(raw.gpu),
    ram: sanitizeHwString(raw.ram, 32),
    vram: sanitizeHwString(raw.vram, 32)
  };
}

function formatBytesToGb(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return UNKNOWN;
  }
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb < 0.5) return UNKNOWN;
  const rounded = gb >= 2 ? Math.round(gb) : Math.round(gb * 10) / 10;
  return `${rounded} GB`;
}

function isIntegratedOrSharedGpu(gpuName) {
  if (!gpuName || gpuName === UNKNOWN) return true;
  if (INTEGRATED_GPU_PATTERN.test(gpuName)) return true;
  // Intel integrated graphics (anything Intel except Intel Arc discrete)
  if (/\bintel\b/i.test(gpuName) && !/\barc\b/i.test(gpuName)) return true;
  return false;
}

function parseRegQwordOrBinary(type, rawValue) {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (type === 'REG_QWORD' || type === 'REG_DWORD') {
    const num = Number.parseInt(trimmed, trimmed.startsWith('0x') ? 16 : 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  if (type === 'REG_BINARY') {
    // Windows REG_BINARY for qwMemorySize is 8 bytes little-endian hex (16 hex chars)
    const hex = trimmed.replace(/\s+/g, '');
    if (/^[0-9a-fA-F]{8,16}$/.test(hex)) {
      let bytes = 0;
      for (let i = 0; i < hex.length; i += 2) {
        const byteVal = Number.parseInt(hex.slice(i, i + 2), 16);
        bytes += byteVal * Math.pow(256, i / 2);
      }
      return Number.isFinite(bytes) && bytes > 0 ? bytes : null;
    }
  }
  return null;
}

function parseWindowsDisplayRegistry(stdout) {
  if (typeof stdout !== 'string' || !stdout.trim()) return [];
  const blocks = stdout.split(/\r?\n\s*\r?\n/);
  const adapters = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let driverDesc = null;
    let qwMemorySize = null;

    for (const line of lines) {
      const descMatch = line.match(/^\s*DriverDesc\s+REG_\w+\s+(.+)$/i);
      if (descMatch) {
        driverDesc = descMatch[1].trim();
      }
      const memMatch = line.match(
        /^\s*HardwareInformation\.qwMemorySize\s+(REG_\w+)\s+(.+)$/i
      );
      if (memMatch) {
        qwMemorySize = parseRegQwordOrBinary(memMatch[1].toUpperCase(), memMatch[2]);
      }
    }

    if (driverDesc && !VIRTUAL_GPU_PATTERN.test(driverDesc)) {
      adapters.push({ name: driverDesc, vramBytes: qwMemorySize });
    }
  }

  return adapters;
}

function selectPrimaryAdapter(adapters, activeVendorId = null) {
  if (!Array.isArray(adapters) || adapters.length === 0) return null;

  const vendorMatch = (name, vendorId) => {
    if (!vendorId) return false;
    if (vendorId === 0x10de) return /\bnvidia\b/i.test(name);
    if (vendorId === 0x1002) return /\b(amd|radeon|ati)\b/i.test(name);
    if (vendorId === 0x8086) return /\bintel\b/i.test(name);
    return false;
  };

  if (activeVendorId) {
    const matched = adapters.find((a) => vendorMatch(a.name, activeVendorId));
    if (matched) return matched;
  }

  // Prefer discrete GPU over integrated graphics when multiple adapters exist
  const discrete = adapters.find((a) => !isIntegratedOrSharedGpu(a.name));
  return discrete || adapters[0];
}

function extractGpuFromElectronInfo(gpuInfo) {
  if (!gpuInfo || typeof gpuInfo !== 'object') return { name: UNKNOWN, activeVendorId: null };

  let activeVendorId = null;
  if (Array.isArray(gpuInfo.gpuDevice)) {
    const active = gpuInfo.gpuDevice.find((d) => d && d.active) || gpuInfo.gpuDevice[0];
    if (active && typeof active.vendorId === 'number') {
      activeVendorId = active.vendorId;
    }
  }

  const glRenderer = gpuInfo.auxAttributes?.glRenderer;
  if (typeof glRenderer === 'string' && glRenderer.trim()) {
    // Example: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)"
    const angleMatch = glRenderer.match(/ANGLE\s*\([^,]+,\s*([^(,]+)/i);
    if (angleMatch && angleMatch[1]) {
      const candidate = angleMatch[1].trim();
      if (candidate && !VIRTUAL_GPU_PATTERN.test(candidate)) {
        return { name: candidate, activeVendorId };
      }
    }
    if (!/ANGLE|SwiftShader|llvmpipe/i.test(glRenderer) && !VIRTUAL_GPU_PATTERN.test(glRenderer)) {
      return { name: glRenderer.trim(), activeVendorId };
    }
  }

  return { name: UNKNOWN, activeVendorId };
}

function execFilePromise(execFileFn, cmd, args, timeoutMs = 3000) {
  return new Promise((resolve) => {
    try {
      execFileFn(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
        if (err) {
          resolve('');
          return;
        }
        resolve(typeof stdout === 'string' ? stdout : '');
      });
    } catch {
      resolve('');
    }
  });
}

/**
 * Collects the four approved hardware fields on demand.
 * Never returns raw system objects or identifying metadata.
 */
async function collectHardwareSpecs({
  app = null,
  osModule = os,
  execFileFn = execFile,
  platform = process.platform
} = {}) {
  let cpu = UNKNOWN;
  try {
    const cpus = typeof osModule?.cpus === 'function' ? osModule.cpus() : [];
    const model = cpus?.[0]?.model;
    if (typeof model === 'string' && model.trim()) {
      cpu = sanitizeHwString(model);
    }
  } catch {
    cpu = UNKNOWN;
  }

  let ram = UNKNOWN;
  try {
    const totalMem = typeof osModule?.totalmem === 'function' ? osModule.totalmem() : 0;
    ram = formatBytesToGb(totalMem);
  } catch {
    ram = UNKNOWN;
  }

  let gpu = UNKNOWN;
  let vram = UNKNOWN;
  let activeVendorId = null;

  try {
    if (app && typeof app.getGPUInfo === 'function') {
      const gpuInfo = await app.getGPUInfo('complete').catch(() => null);
      const parsed = extractGpuFromElectronInfo(gpuInfo);
      if (parsed.name !== UNKNOWN) {
        gpu = sanitizeHwString(parsed.name);
      }
      activeVendorId = parsed.activeVendorId;
    }
  } catch {
    // Ignore Electron GPU info failure
  }

  if (platform === 'win32') {
    try {
      const regOutput = await execFilePromise(execFileFn, 'reg.exe', [
        'query',
        'HKLM\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}',
        '/s'
      ]);
      const adapters = parseWindowsDisplayRegistry(regOutput);
      const selected = selectPrimaryAdapter(adapters, activeVendorId);
      if (selected) {
        if (selected.name && !VIRTUAL_GPU_PATTERN.test(selected.name)) {
          gpu = sanitizeHwString(selected.name);
        }
        if (!isIntegratedOrSharedGpu(gpu) && selected.vramBytes) {
          vram = formatBytesToGb(selected.vramBytes);
        } else {
          vram = UNKNOWN;
        }
      }
    } catch {
      // Keep fallback values
    }
  }

  return {
    cpu,
    gpu,
    ram,
    vram
  };
}

module.exports = {
  UNKNOWN,
  collectHardwareSpecs,
  sanitizeHardwareSpecs,
  formatBytesToGb,
  isIntegratedOrSharedGpu,
  parseWindowsDisplayRegistry,
  selectPrimaryAdapter,
  extractGpuFromElectronInfo
};
