export function safeUrl(value) {
    const text = String(value ?? '').trim();
    if (!text || text.length > 2048) throw new Error('Enter a URL under 2,048 characters.');
    const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`;
    let parsed;
    try { parsed = new URL(candidate); } catch { throw new Error('That URL is not valid.'); }
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Only http and https URLs are allowed.');
    if (!parsed.hostname || parsed.username || parsed.password) throw new Error('Enter a public URL without embedded credentials.');
    return parsed.href;
}
export function safeImport(data, kind) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Import must be a JSON object.');
    const items = data[kind];
    if (!Array.isArray(items) || items.length > 100) throw new Error(`Import must contain up to 100 ${kind}.`);
    return items;
}
export function cleanText(value, max = 500) { return String(value ?? '').trim().slice(0, max); }
export function isWebUrl(value) { try { safeUrl(value); return true; } catch { return false; } }
