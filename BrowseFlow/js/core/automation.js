import { getState, recordAction } from './storage.js';
const inFlight = new Set();
export async function handleTabChange(tabId) {
    if (inFlight.has(tabId)) return;
    inFlight.add(tabId);
    try {
        const state = await getState();
        const tab = await chrome.tabs.get(tabId);
        if (!tab || tab.incognito || !/^https?:/.test(tab.url || '')) return;
        const domain = new URL(tab.url).hostname.replace(/^www\./, '');
        const excluded = (state.settings.excludedDomains || []).some(rule => domain === rule || domain.endsWith(`.${rule}`));
        if (state.settings.removeDuplicates && !tab.active && !tab.pinned) {
            const peers = await chrome.tabs.query({ url: tab.url });
            if (peers.some(peer => peer.id !== tabId && !peer.incognito && (peer.active || peer.pinned))) {
                await chrome.tabs.remove(tabId);
                await recordAction('automatic_duplicate_removed');
                return;
            }
        }
        if (!state.settings.autoGroup || excluded || tab.pinned || !chrome.tabGroups || tab.groupId >= 0) return;
        const all = await chrome.tabs.query({ currentWindow: true });
        const peers = all.filter(item => item.id !== tabId && !item.incognito && !item.pinned && /^https?:/.test(item.url || '') && new URL(item.url).hostname.replace(/^www\./, '') === domain);
        if (!peers.length) return;
        const existingGroup = peers.find(item => item.groupId >= 0)?.groupId;
        const addIds = [tabId, ...peers.filter(item => existingGroup === undefined || item.groupId < 0).map(item => item.id)];
        const groupId = await chrome.tabs.group({ tabIds: addIds, ...(existingGroup === undefined ? {} : { groupId: existingGroup }) });
        await chrome.tabGroups.update(groupId, { title: domain.slice(0, 24), color: 'blue' });
        await recordAction('automatic_tabs_grouped', addIds.length);
    } catch (error) {
        console.warn('BrowseFlow automation skipped:', error?.message || error);
    } finally { inFlight.delete(tabId); }
}
