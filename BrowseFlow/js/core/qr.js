// Dependency-free QR Model 2 byte-mode encoder for versions 1–4, error correction L.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{
    let value = 1;
    for (let i = 0; i < 255; i++) { EXP[i] = value; LOG[value] = i; value <<= 1; if (value & 0x100) value ^= 0x11d; }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
function multiply(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }
function makeEcc(data, count) {
    let generator = [1];
    for (let i = 0; i < count; i++) {
        const next = new Array(generator.length + 1).fill(0);
        for (let j = 0; j < generator.length; j++) { next[j] ^= generator[j]; next[j + 1] ^= multiply(generator[j], EXP[i]); }
        generator = next;
    }
    const result = new Array(count).fill(0);
    for (const byte of data) {
        const factor = byte ^ result.shift();
        result.push(0);
        for (let i = 0; i < count; i++) result[i] ^= multiply(generator[i + 1], factor);
    }
    return result;
}
function appendBits(target, value, length) { for (let i = length - 1; i >= 0; i--) target.push((value >>> i) & 1); }

export function makeQrSvg(text) {
    const bytes = [...new TextEncoder().encode(String(text))];
    if (!bytes.length) throw new Error('Enter text to encode.');
    const capacities = [19, 34, 55, 80], eccLengths = [7, 10, 15, 20], totalLengths = [26, 44, 70, 100];
    const version = capacities.findIndex(capacity => 4 + 8 + bytes.length * 8 <= capacity * 8) + 1;
    if (!version) throw new Error('QR version 4-L supports up to 78 UTF-8 bytes.');
    const dataLength = capacities[version - 1], eccLength = eccLengths[version - 1], size = 17 + version * 4;
    const bits = [];
    appendBits(bits, 4, 4); appendBits(bits, bytes.length, 8);
    for (const byte of bytes) appendBits(bits, byte, 8);
    appendBits(bits, 0, Math.min(4, dataLength * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0));
    for (let pad = 0; data.length < dataLength; pad++) data.push(pad % 2 ? 0x11 : 0xec);
    const codewords = [...data, ...makeEcc(data, eccLength)];
    if (codewords.length !== totalLengths[version - 1]) throw new Error('QR encoding failed.');

    const matrix = Array.from({ length: size }, () => Array(size).fill(null));
    function set(x, y, dark) { if (x >= 0 && y >= 0 && x < size && y < size) matrix[y][x] = Boolean(dark); }
    function finder(left, top) {
        for (let dy = -1; dy <= 7; dy++) for (let dx = -1; dx <= 7; dx++) {
            const x = left + dx, y = top + dy;
            if (x < 0 || y < 0 || x >= size || y >= size) continue;
            set(x, y, dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)));
        }
    }
    finder(0, 0); finder(size - 7, 0); finder(0, size - 7);
    if (version >= 2) {
        const center = size - 7;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(center + dx, center + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
    let format = 8, remainder = format;
    for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
    format = ((format << 10) | remainder) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
        const dark = ((format >>> i) & 1) !== 0;
        if (i < 6) set(8, i, dark);
        else if (i < 8) set(8, i + 1, dark);
        else if (i === 8) set(7, 8, dark);
        else set(14 - i, 8, dark);
        if (i < 8) set(size - 1 - i, 8, dark);
        else set(8, size - 15 + i, dark);
    }
    set(8, size - 8, true);

    const stream = codewords.flatMap(byte => Array.from({ length: 8 }, (_, bit) => (byte >>> (7 - bit)) & 1));
    let index = 0, upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right--;
        for (let vertical = 0; vertical < size; vertical++) {
            const y = upward ? size - 1 - vertical : vertical;
            for (let side = 0; side < 2; side++) {
                const x = right - side;
                if (matrix[y][x] !== null) continue;
                const bit = index < stream.length ? stream[index++] : 0;
                set(x, y, Boolean(bit) !== ((x + y) % 2 === 0));
            }
        }
        upward = !upward;
    }
    const quiet = 4, scale = 5, squares = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (matrix[y][x]) squares.push(`<rect x="${x + quiet}" y="${y + quiet}" width="1" height="1"/>`);
    const dimension = size + quiet * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dimension} ${dimension}" width="${dimension * scale}" height="${dimension * scale}" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><g fill="#111">${squares.join('')}</g></svg>`;
}
