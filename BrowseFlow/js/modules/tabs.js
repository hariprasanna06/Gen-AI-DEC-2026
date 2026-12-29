import { queryTabs, closeTabs, sortTabs, togglePin, duplicateTabGroups } from '../core/actions.js';
export async function render() {
    const tabs = await queryTabs();
    return `<div class="row spread"><div><h1>Tabs</h1><p class="subhead">Organize your current browsing session.</p></div><span class="pill">${tabs.length} open</span></div><div class="toolbar"><input id="tab-filter" class="input" placeholder="Filter by title or URL" aria-label="Filter tabs"><button class="button secondary" data-action="sort-tabs">Sort</button></div><div class="section row"><button class="button secondary" data-action="group-tabs">Group domains</button><button class="button secondary" data-action="find-duplicates">Review duplicates</button><button class="button danger small" data-action="close-inactive">Close inactive</button></div><div class="section list" id="tab-list">${tabs.map(row).join('') || '<div class="empty"><b>No tabs found</b>Open a tab to see it here.</div>'}</div>`;
}
function row(tab) {
    const title = escapeHtml(tab.title || tab.url || 'New tab');
    const url = escapeHtml(tab.url || '');
    const searchable = escapeHtml(`${title} ${url}`.toLowerCase());
    return `<div class="list-row tab-row" data-search="${searchable}" data-tab-id="${tab.id}"><span class="favicon">${tab.pinned ? '◆' : '↗'}</span><div class="row-copy"><strong>${title}</strong><small>${url || 'Browser internal page'}</small></div><button class="icon-button" data-action="focus-tab" data-id="${tab.id}" title="Switch to tab" aria-label="Switch to tab">↗</button><button class="icon-button" data-action="move-tab" data-id="${tab.id}" title="Move tab" aria-label="Move tab">⇢</button><button class="icon-button" data-action="pin-tab" data-id="${tab.id}" data-pinned="${!tab.pinned}" title="${tab.pinned ? 'Unpin' : 'Pin'}" aria-label="${tab.pinned ? 'Unpin' : 'Pin'} tab">${tab.pinned ? '◆' : '◇'}</button><button class="icon-button" data-action="close-tab" data-id="${tab.id}" title="Close tab" aria-label="Close tab">×</button></div>`;
}
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
export { closeTabs, sortTabs, togglePin, duplicateTabGroups };
