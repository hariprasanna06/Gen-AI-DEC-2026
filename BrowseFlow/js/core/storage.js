const defaults = { theme: 'system', favorites: [], aliases: [{ alias: 'gh', url: 'https://github.com/' }, { alias: 'yt', url: 'https://youtube.com/' }, { alias: 'mail', url: 'https://mail.google.com/' }], workspaces: [], settings: { autoGroup: false, removeDuplicates: false, excludedDomains: [], analytics: true, searchEngine: 'https://www.google.com/search?q=', historyEnabled: false }, actions: [], createdAt: Date.now() };
export async function getState() {
    const data = await chrome.storage.local.get(null);
    const merged = { ...defaults, ...data, settings: { ...defaults.settings, ...(data.settings || {}) } };
    return merged;
}
export async function saveState(patch) {
    const current = await getState();
    const next = { ...current, ...patch, settings: { ...current.settings, ...(patch.settings || {}) } };
    await chrome.storage.local.set(next);
    return next;
}
export async function updateState(mutator) {
    const state = await getState();
    const patch = await mutator(state);
    if (patch && typeof patch === 'object') return saveState(patch);
    return state;
}
export async function recordAction(type, count = 1) {
    const state = await getState();
    if (!state.settings.analytics) return;
    const recordedCount = Math.max(0, Number(count) || 0);
    if (!recordedCount) return;
    const actions = [...state.actions, { type: String(type).slice(0, 40), count: recordedCount, at: Date.now() }].slice(-1000);
    await chrome.storage.local.set({ actions });
}
export async function resetState() { await chrome.storage.local.clear(); return getState(); }
export { defaults };
