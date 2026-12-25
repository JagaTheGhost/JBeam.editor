/**
 * GitHub App JWT & Installation Token Authentication (Web Crypto RS256).
 * Compatible with Cloudflare Workers and Node.js >= 20.
 */

function base64UrlEncode(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeDerLength(len) {
  if (len < 128) return [len];
  const bytes = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

/**
 * Wraps a PKCS#1 RSAPrivateKey DER buffer in a PKCS#8 PrivateKeyInfo envelope
 * so GitHub App default keys (BEGIN RSA PRIVATE KEY) work with Web Crypto.
 */
function wrapPkcs1InPkcs8(pkcs1Bytes) {
  const version = [0x02, 0x01, 0x00];
  // rsaEncryption OID 1.2.840.113549.1.1.1 + NULL
  const algId = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];
  const octetHeader = [0x04, ...encodeDerLength(pkcs1Bytes.length)];
  const innerLen = version.length + algId.length + octetHeader.length + pkcs1Bytes.length;
  const seqHeader = [0x30, ...encodeDerLength(innerLen)];

  const out = new Uint8Array(seqHeader.length + innerLen);
  let offset = 0;
  for (const part of [seqHeader, version, algId, octetHeader]) {
    out.set(part, offset);
    offset += part.length;
  }
  out.set(pkcs1Bytes, offset);
  return out.buffer;
}

function pemToPkcs8Buffer(pem) {
  const normalized = String(pem).replace(/\\n/g, '\n').trim();
  const isPkcs1 = normalized.includes('BEGIN RSA PRIVATE KEY');
  const b64 = normalized
    .replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----/g, '')
    .replace(/-----END (?:RSA )?PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  if (!b64 || b64.length < 64) {
    const err = new Error('GitHub App private key PEM is empty or truncated (single-line paste?).');
    err.code = 'invalid-pem-truncated';
    throw err;
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return isPkcs1 ? wrapPkcs1InPkcs8(bytes) : bytes.buffer;
}

export async function createGitHubAppJwt(appId, privateKeyPem, nowSec = Math.floor(Date.now() / 1000)) {
  if (!appId || !privateKeyPem) {
    throw new Error('Missing GitHub App credentials.');
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iat: nowSec - 60,
      exp: nowSec + 540,
      iss: String(appId)
    })
  );
  const signingInput = `${header}.${payload}`;

  let key;
  try {
    key = await crypto.subtle.importKey(
      'pkcs8',
      pemToPkcs8Buffer(privateKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
  } catch (err) {
    const wrapped = new Error(err?.code ? err.message : 'Failed to import GitHub App private key.');
    wrapped.code = err?.code || 'key-import-failed';
    throw wrapped;
  }

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput)
  );

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

export async function getInstallationToken({
  appId,
  privateKeyPem,
  installationId,
  fetchImpl = fetch
}) {
  if (!appId || !privateKeyPem || !installationId) {
    throw new Error('GitHub App configuration is incomplete.');
  }

  const jwt = await createGitHubAppJwt(appId, privateKeyPem);
  const res = await fetchImpl(
    `https://api.github.com/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'JBeam.editor-Feedback-Backend/1.0',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    }
  );

  if (!res.ok) {
    const err = new Error(`GitHub App authentication failed (${res.status}).`);
    err.code = `github-auth-${res.status}`;
    throw err;
  }

  const data = await res.json();
  if (!data?.token) {
    const err = new Error('GitHub App token response missing token.');
    err.code = 'github-token-missing';
    throw err;
  }

  // Enforce minimum required permission check if GitHub returns permissions map
  if (data.permissions && data.permissions.issues !== 'write') {
    const err = new Error('GitHub App installation lacks required issues:write permission.');
    err.code = 'missing-issues-write-permission';
    throw err;
  }

  return data.token;
}
