import { handleTabChange } from './js/core/automation.js';
chrome.tabs.onCreated.addListener(tab => { if (tab.id != null) void handleTabChange(tab.id); });
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => { if (changeInfo.url || changeInfo.status === 'complete') void handleTabChange(tabId); });
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'BROWSEFLOW_GROUP_TABS') return;
    (async () => {
        try {
            const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(tab => !tab.incognito);
            const groups = new Map();
            for (const tab of tabs) {
                if (tab.id == null || tab.pinned || !/^https?:/.test(tab.url || '')) continue;
                const domain = new URL(tab.url).hostname.replace(/^www\./, '');
                if (!groups.has(domain)) groups.set(domain, []);
                groups.get(domain).push(tab.id);
            }
            let changed = 0;
            for (const [domain, ids] of groups) if (ids.length > 1) {
                const id = await chrome.tabs.group({ tabIds: ids });
                await chrome.tabGroups.update(id, { title: domain.slice(0, 24), color: 'blue' });
                changed += ids.length;
            }
            sendResponse({ ok: true, changed });
        } catch (error) { sendResponse({ ok: false, error: error?.message || 'Grouping failed.' }); }
    })();
    return true;
});
