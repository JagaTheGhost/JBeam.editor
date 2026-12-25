/**
 * Runtime BeamNG UI / Drivetrain / World Editor Icon Loader with Clean SVG Fallbacks.
 * Extracts icons on demand from the user's local BeamNG install via IPC (never bundling game assets)
 * and falls back to crisp built-in vector SVGs when BeamNG is not detected.
 */

const DRIVETRAIN_FALLBACK_SVGS = {
  engine: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 6h8v3h3l2 2v5h-3v2H7v-3H4V9h3V6z"/><path d="M10 3h4M12 3v3"/></svg>`,
  turbo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="13" r="6"/><circle cx="11" cy="13" r="2"/><path d="M11 7h8v4h-3"/></svg>`,
  transmission: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8v8M12 8v8M16 8v4M8 12h8"/></svg>`,
  transfercase: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><path d="M10.5 10.5l3 3M8 11v7M16 6v7"/></svg>`,
  differential: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M2 12h6M16 12h6M12 3v5"/></svg>`,
  wheel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5M4 12h5M15 12h5"/></svg>`,
  shaft: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M9 5h6M9 19h6"/></svg>`,
  clutch: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="5" width="3" height="14" rx="1"/><rect x="14" y="5" width="3" height="14" rx="1"/><path d="M3 12h4M17 12h4"/></svg>`
};

function svgToDataUrl(svg) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

let cachedIconsPromise = null;
let cachedIconsMap = null;

export async function loadBeamngDrivetrainIcons(gamePath = null) {
  if (cachedIconsMap) return cachedIconsMap;
  if (!cachedIconsPromise) {
    cachedIconsPromise = (async () => {
      const fallbacks = {};
      for (const [k, svg] of Object.entries(DRIVETRAIN_FALLBACK_SVGS)) {
        fallbacks[k] = svgToDataUrl(svg);
      }
      try {
        const res = await window.jbeamAPI?.readBeamngUiIcons?.({
          gamePath,
          names: Object.keys(DRIVETRAIN_FALLBACK_SVGS)
        });
        cachedIconsMap = { ...fallbacks, ...(res?.icons || {}) };
      } catch {
        cachedIconsMap = fallbacks;
      }
      return cachedIconsMap;
    })();
  }
  return cachedIconsPromise;
}

export function getFallbackDrivetrainIconUrl(name) {
  const svg = DRIVETRAIN_FALLBACK_SVGS[String(name || '').toLowerCase()];
  return svg ? svgToDataUrl(svg) : null;
}
