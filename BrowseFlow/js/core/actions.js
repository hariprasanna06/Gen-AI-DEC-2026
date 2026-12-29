import { safeUrl } from './validation.js';
import { recordAction } from './storage.js';
export async function queryTabs() { return (await chrome.tabs.query({})).filter(tab => !tab.incognito); }
export async function openUrl(input, active = true) {
    const url = safeUrl(input);
    const tab = await chrome.tabs.create({ url, active });
    await recordAction('url_opened');
    return tab;
}
export async function closeTabs(ids, protectActive = true) {
    if (!Array.isArray(ids) || !ids.length) return 0;
    const tabs = await queryTabs();
    const protectedIds = new Set(tabs.filter(tab => tab.active || tab.pinned).map(tab => tab.id));
    const closable = ids.filter(id => Number.isInteger(id) && (!protectActive || !protectedIds.has(id)));
    if (!closable.length) return 0;
    await chrome.tabs.remove(closable);
    await recordAction('tabs_closed', closable.length);
    return closable.length;
}
export async function togglePin(tabId, pinned) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.incognito) throw new Error('Incognito tabs are excluded from BrowseFlow.');
    await chrome.tabs.update(tabId, { pinned });
    await recordAction('tab_pinned');
}
export async function sortTabs() {
    const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(tab => !tab.incognito).sort((a, b) => (a.url || '').localeCompare(b.url || ''));
    for (let index = 0; index < tabs.length; index++) await chrome.tabs.move(tabs[index].id, { index });
    await recordAction('tabs_sorted', tabs.length);
    return tabs.length;
}
export async function duplicateTabGroups(tabs) {
    const groups = new Map();
    for (const tab of tabs) {
        if (!tab.url || !/^https?:/.test(tab.url)) continue;
        const key = new URL(tab.url).href;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(tab);
    }
    return [...groups.values()].filter(items => items.length > 1);
}
