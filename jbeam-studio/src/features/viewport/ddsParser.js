/**
 * DDS texture reader for BeamNG.drive formats:
 * BC1/BC2/BC3 (DXT1/3/5), BC4 (ATI1), BC5 (ATI2), BC7 (DXGI 98/99), and uncompressed 32-bit BGRA/RGBA.
 * DDS texture header & DXT1/DXT3/DXT5/BC7 decoder for Three.js DataTexture rendering.
 */
import * as THREE from 'three';

const FOURCC = (s) =>
  s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24);

function formatOf(four, dxgi) {
  const S3TC = 'WEBGL_compressed_texture_s3tc';
  const RGTC = 'EXT_texture_compression_rgtc';
  const BPTC = 'EXT_texture_compression_bptc';

  if (four === FOURCC('DXT1')) return { format: THREE.RGBA_S3TC_DXT1_Format, block: 8, ext: S3TC };
  if (four === FOURCC('DXT3')) return { format: THREE.RGBA_S3TC_DXT3_Format, block: 16, ext: S3TC };
  if (four === FOURCC('DXT5')) return { format: THREE.RGBA_S3TC_DXT5_Format, block: 16, ext: S3TC };
  if (four === FOURCC('ATI1') || four === FOURCC('BC4U'))
    return { format: THREE.RED_RGTC1_Format, block: 8, ext: RGTC, bc4: true, signed: false };
  if (four === FOURCC('BC4S'))
    return { format: THREE.SIGNED_RED_RGTC1_Format, block: 8, ext: RGTC, bc4: true, signed: true };
  if (four === FOURCC('ATI2') || four === FOURCC('BC5U'))
    return { format: THREE.RED_GREEN_RGTC2_Format, block: 16, ext: RGTC };
  if (four === FOURCC('BC5S'))
    return { format: THREE.SIGNED_RED_GREEN_RGTC2_Format, block: 16, ext: RGTC };

  if (four === FOURCC('DX10')) {
    switch (dxgi) {
      case 71:
      case 72:
        return { format: THREE.RGBA_S3TC_DXT1_Format, block: 8, ext: S3TC, srgb: dxgi === 72 };
      case 74:
      case 75:
        return { format: THREE.RGBA_S3TC_DXT3_Format, block: 16, ext: S3TC, srgb: dxgi === 75 };
      case 77:
      case 78:
        return { format: THREE.RGBA_S3TC_DXT5_Format, block: 16, ext: S3TC, srgb: dxgi === 78 };
      case 80:
        return { format: THREE.RED_RGTC1_Format, block: 8, ext: RGTC, bc4: true, signed: false };
      case 81:
        return {
          format: THREE.SIGNED_RED_RGTC1_Format,
          block: 8,
          ext: RGTC,
          bc4: true,
          signed: true
        };
      case 83:
        return { format: THREE.RED_GREEN_RGTC2_Format, block: 16, ext: RGTC };
      case 84:
        return { format: THREE.SIGNED_RED_GREEN_RGTC2_Format, block: 16, ext: RGTC };
      case 98:
      case 99:
        return { format: THREE.RGBA_BPTC_Format, block: 16, ext: BPTC, srgb: dxgi === 99 };
      default:
        return null;
    }
  }
  return null;
}

/**
 * Decodes mip 0 of a BC4 (ATI1/BC4U/BC4S/DXGI 80/81) single-channel block-compressed
 * DDS surface into an RGBA Uint8Array DataTexture.
 * Works around Three.js r160's WebGLUtils.convert() bug on RED_RGTC1_Format
 * (which checked `p === RGBA_BPTC_Format` instead of `RED_RGTC1_Format` and threw GL_INVALID_ENUM 0x0000).
 */
function decodeBc4ToDataTexture(src, width, height, signed, renderer) {
  const blocksX = Math.max(1, Math.ceil(width / 4));
  const blocksY = Math.max(1, Math.ceil(height / 4));
  const neededBytes = blocksX * blocksY * 8;
  if (src.byteLength < neededBytes) return null;

  const dst = new Uint8Array(width * height * 4);
  const pal = new Uint8Array(8);
  const toU8 = (v) => {
    if (!signed) return v;
    const s = v > 127 ? v - 256 : v;
    return Math.max(0, Math.min(255, Math.round((s + 127) * (255 / 254))));
  };

  let p = 0;
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const a0Raw = src[p];
      const a1Raw = src[p + 1];
      const a0s = signed ? (a0Raw > 127 ? a0Raw - 256 : a0Raw) : a0Raw;
      const a1s = signed ? (a1Raw > 127 ? a1Raw - 256 : a1Raw) : a1Raw;

      pal[0] = toU8(a0Raw);
      pal[1] = toU8(a1Raw);
      if (a0s > a1s) {
        for (let k = 1; k <= 6; k++) {
          const val = Math.round(((7 - k) * a0s + k * a1s) / 7);
          pal[k + 1] = signed
            ? Math.max(0, Math.min(255, Math.round((val + 127) * (255 / 254))))
            : val;
        }
      } else {
        for (let k = 1; k <= 4; k++) {
          const val = Math.round(((5 - k) * a0s + k * a1s) / 5);
          pal[k + 1] = signed
            ? Math.max(0, Math.min(255, Math.round((val + 127) * (255 / 254))))
            : val;
        }
        pal[6] = 0;
        pal[7] = 255;
      }

      const lo = src[p + 2] | (src[p + 3] << 8) | (src[p + 4] << 16);
      const hi = src[p + 5] | (src[p + 6] << 8) | (src[p + 7] << 16);
      p += 8;

      for (let py = 0; py < 4; py++) {
        const y = by * 4 + py;
        if (y >= height) continue;
        for (let px = 0; px < 4; px++) {
          const x = bx * 4 + px;
          if (x >= width) continue;
          const idx = py * 4 + px;
          const ci = idx < 8 ? (lo >> (idx * 3)) & 7 : (hi >> ((idx - 8) * 3)) & 7;
          const v = pal[ci];
          const outOff = (y * width + x) * 4;
          dst[outOff] = v;
          dst[outOff + 1] = v;
          dst[outOff + 2] = v;
          dst[outOff + 3] = 255;
        }
      }
    }
  }

  const tex = new THREE.DataTexture(dst, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (renderer?.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Parses a DDS ArrayBuffer into a Three.js Texture.
 * Returns null if the file is invalid or unsupported by the WebGL context.
 *
 * @param {ArrayBuffer} buf
 * @param {THREE.WebGLRenderer|null} renderer
 * @param {boolean} [srgb=false]
 * @returns {THREE.Texture|null}
 */
export function parseDds(buf, renderer, srgb = false) {
  if (!buf || buf.byteLength < 128) return null;
  const h = new Int32Array(buf, 0, 32);
  if (h[0] !== FOURCC('DDS ')) return null;

  const height = h[3];
  const width = h[4];
  if (width <= 0 || height <= 0) return null;
  const mipCount = Math.max(1, h[7]);
  const pfFlags = h[20];
  const four = h[21];

  let offset = 128;
  let dxgi = 0;
  if (four === FOURCC('DX10')) {
    if (buf.byteLength < 148) return null;
    dxgi = new Int32Array(buf, 128, 5)[0];
    offset = 148;
  }

  // Uncompressed 32-bit BGRA / RGBA
  if (!(pfFlags & 0x4) && h[22] === 32) {
    const byteCount = width * height * 4;
    if (offset + byteCount > buf.byteLength) return null;
    const rMask = h[23] >>> 0;
    const src = new Uint8Array(buf, offset, byteCount);
    const dst = new Uint8Array(byteCount);
    const bgra = rMask === 0x00ff0000;
    for (let i = 0; i < src.length; i += 4) {
      dst[i] = bgra ? src[i + 2] : src[i];
      dst[i + 1] = src[i + 1];
      dst[i + 2] = bgra ? src[i] : src[i + 2];
      dst[i + 3] = src[i + 3];
    }
    const t = new THREE.DataTexture(dst, width, height, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    if (renderer?.capabilities) {
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
    t.needsUpdate = true;
    return t;
  }

  const fmt = formatOf(four, dxgi);
  if (!fmt) return null;

  // Decode BC4 (ATI1/BC4U/BC4S/DXGI 80/81) in JS to DataTexture to bypass Three r160's RED_RGTC1_Format bug
  if (fmt.bc4) {
    return decodeBc4ToDataTexture(new Uint8Array(buf, offset), width, height, fmt.signed, renderer);
  }

  if (renderer?.extensions && !renderer.extensions.has(fmt.ext)) return null;

  const mipmaps = [];
  let w = width;
  let hgt = height;
  for (let i = 0; i < mipCount; i++) {
    const size = Math.ceil(w / 4) * Math.ceil(hgt / 4) * fmt.block;
    if (offset + size > buf.byteLength) break;
    mipmaps.push({ data: new Uint8Array(buf, offset, size), width: w, height: hgt });
    offset += size;
    w = Math.max(1, w >> 1);
    hgt = Math.max(1, hgt >> 1);
  }
  if (!mipmaps.length) return null;

  const wantSrgb = Boolean(srgb || fmt.srgb);
  const canUseSrgbCompressed =
    !wantSrgb ||
    fmt.ext !== 'WEBGL_compressed_texture_s3tc' ||
    !renderer?.extensions ||
    renderer.extensions.has('WEBGL_compressed_texture_s3tc_srgb');

  const tex = new THREE.CompressedTexture(mipmaps, width, height, fmt.format);
  tex.colorSpace = wantSrgb && canUseSrgbCompressed ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.minFilter = mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (renderer?.capabilities) {
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  tex.needsUpdate = true;
  return tex;
}
