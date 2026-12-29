import { getState, saveState, updateState, recordAction, resetState } from './core/storage.js';
import { safeUrl, safeImport } from './core/validation.js';
import { openUrl, queryTabs, closeTabs, sortTabs, togglePin, duplicateTabGroups } from './core/actions.js';
import { getRoute, onRouteChange, navigate } from './router.js';
import * as Home from './modules/home.js';
import * as Navigation from './modules/navigation.js';
import * as Workspaces from './modules/workspaces.js';
import * as Tools from './modules/tools.js';
import * as Insights from './modules/insights.js';
import * as Settings from './modules/settings.js';
import * as Automation from './modules/automation.js';
import * as Tabs from './modules/tabs.js';

const view = document.querySelector('#view');
const modules = { home: Home, tabs: Tabs, spaces: Workspaces, tools: Tools, settings: Settings, insights: Insights, navigation: Navigation, automation: Automation };
let renderToken = 0;

function toast(message, error = false) {
    const el = document.createElement('div');
    el.className = `toast${error ? ' error' : ''}`;
    el.textContent = message;
    document.querySelector('#toast-region').append(el);
    setTimeout(() => el.remove(), 3000);
}
function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
async function confirmAction(title, message) {
    const dialog = document.querySelector('#confirm-dialog');
    document.querySelector('#confirm-title').textContent = title;
    document.querySelector('#confirm-copy').textContent = message;
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true }));
}
async function askValue(title, message, value, multiline = false) {
    const dialog = document.querySelector('#confirm-dialog');
    const copy = document.querySelector('#confirm-copy');
    copy.textContent = message;
    const field = document.createElement(multiline ? 'textarea' : 'input');
    field.className = multiline ? 'textarea' : 'input';
    field.value = value;
    field.setAttribute('aria-label', title);
    copy.after(field);
    document.querySelector('#confirm-title').textContent = title;
    dialog.showModal();
    field.focus();
    return new Promise(resolve => dialog.addEventListener('close', () => {
        const result = dialog.returnValue === 'confirm' ? field.value : null;
        field.remove();
        resolve(result);
    }, { once: true }));
}
async function render() {
    const token = ++renderToken;
    const route = getRoute();
    document.querySelectorAll('[data-route]').forEach(button => button.classList.toggle('active', button.dataset.route === route));
    try {
        view.innerHTML = await modules[route].render();
        if (token !== renderToken) return;
        const state = await getState();
        document.documentElement.dataset.theme = state.theme || 'system';
        view.focus({ preventScroll: true });
    } catch (error) {
        view.innerHTML = `<div class="empty"><b>Could not load this view</b>${escapeHtml(error.message || 'Unexpected browser error.')}</div>`;
    }
}
onRouteChange(() => void render());
document.querySelectorAll('[data-route]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.route)));
document.querySelector('[data-action="open-settings"]').addEventListener('click', () => navigate('settings'));
document.querySelector('.brand').addEventListener('click', event => { event.preventDefault(); navigate('home'); });

view.addEventListener('input', event => {
    if (event.target.id === 'tab-filter') {
        const query = event.target.value.toLowerCase();
        view.querySelectorAll('.tab-row').forEach(row => row.hidden = !row.dataset.search.includes(query));
    }
    if (event.target.id === 'universal-search') void renderSearch(event.target.value);
});
view.addEventListener('change', async event => {
    try {
        if (event.target.id === 'theme-select') {
            await saveState({ theme: event.target.value });
            document.documentElement.dataset.theme = event.target.value;
        }
        if (event.target.id === 'engine-select') await saveState({ settings: { searchEngine: event.target.value } });
        if (event.target.matches('[data-setting]')) {
            await saveState({ settings: { [event.target.dataset.setting]: event.target.checked } });
            toast('Preference saved.');
        }
    } catch (error) { toast(error.message, true); }
});
view.addEventListener('click', async event => {
    const routeButton = event.target.closest('[data-route]');
    if (routeButton) { navigate(routeButton.dataset.route); return; }
    const openButton = event.target.closest('[data-open-url]');
    if (openButton) {
        event.preventDefault();
        try { await openUrl(openButton.dataset.openUrl); toast('Opened in a new tab.'); }
        catch (error) { toast(error.message, true); }
        return;
    }
    const formatButton = event.target.closest('[data-format]');
    if (formatButton) { formatText(formatButton.dataset.format); return; }
    const button = event.target.closest('[data-action]');
    if (!button) return;
    try { await runAction(button.dataset.action, button); }
    catch (error) { toast(error.message || 'That action failed.', true); }
});

async function runAction(action, button) {
    switch (action) {
        case 'nav-open': {
            const url = await Navigation.resolveAlias(view.querySelector('#nav-url').value);
            await openUrl(url);
            toast('Opened destination.');
            break;
        }
        case 'bulk-open': {
            const lines = view.querySelector('#bulk-urls').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
            if (!lines.length) throw Error('Enter at least one URL.');
            if (lines.length > 20) throw Error('Open no more than 20 URLs at once.');
            const urls = lines.map(safeUrl);
            for (const url of urls) await openUrl(url, false);
            toast(`Opened ${urls.length} tabs.`);
            break;
        }
        case 'add-alias': {
            const alias = view.querySelector('#alias-name').value.trim().toLowerCase();
            const url = safeUrl(view.querySelector('#alias-url').value);
            if (!/^[a-z][a-z0-9_-]{0,20}$/.test(alias)) throw Error('Alias must start with a letter and use up to 21 letters, digits, _ or -.');
            await updateState(state => {
                if (state.aliases.some(item => item.alias.toLowerCase() === alias)) throw Error('That alias already exists.');
                return { aliases: [...state.aliases, { alias, url }] };
            });
            toast('Alias saved.');
            await render();
            break;
        }
        case 'remove-alias':
            await updateState(state => ({ aliases: state.aliases.filter((_, index) => index !== Number(button.dataset.index)) }));
            toast('Alias removed.');
            await render();
            break;
        case 'save-favorite': {
            const title = view.querySelector('#favorite-title').value.trim();
            const url = safeUrl(view.querySelector('#favorite-url').value);
            await updateState(state => ({ favorites: [...state.favorites, { title: title.slice(0, 80) || new URL(url).hostname, url }] }));
            toast('Favorite saved.');
            await render();
            break;
        }
        case 'remove-favorite':
            await updateState(state => ({ favorites: state.favorites.filter((_, index) => index !== Number(button.dataset.index)) }));
            toast('Favorite removed.');
            await render();
            break;
        case 'toggle-history': {
            const enabling = button.textContent.includes('Enable');
            if (enabling) {
                const granted = await chrome.permissions.request({ permissions: ['history'] });
                if (!granted) throw Error('History permission was not granted.');
                await saveState({ settings: { historyEnabled: true } });
                toast('History access enabled.');
            } else {
                await chrome.permissions.remove({ permissions: ['history'] });
                await saveState({ settings: { historyEnabled: false } });
                toast('History access disabled.');
            }
            await render();
            break;
        }
        case 'sort-tabs': {
            const count = await sortTabs();
            toast(`Sorted ${count} tabs.`);
            await render();
            break;
        }
        case 'group-tabs': {
            const result = await chrome.runtime.sendMessage({ type: 'BROWSEFLOW_GROUP_TABS' });
            if (!result?.ok) throw Error(result?.error || 'Grouping failed.');
            await recordAction('tabs_grouped', result.changed);
            toast(result.changed ? `Grouped ${result.changed} tabs.` : 'No matching domains with multiple tabs.');
            await render();
            break;
        }
        case 'find-duplicates': await showDuplicates(); break;
        case 'close-inactive': {
            const tabs = await queryTabs();
            const ids = tabs.filter(tab => !tab.active && !tab.pinned).map(tab => tab.id);
            if (!ids.length) { toast('No safe inactive tabs to close.'); break; }
            if (await confirmAction('Close inactive tabs?', `Close ${ids.length} inactive unpinned tabs? Active and pinned tabs are protected.`)) {
                toast(`Closed ${await closeTabs(ids)} tabs.`);
                await render();
            }
            break;
        }
        case 'close-tab': {
            const tab = await chrome.tabs.get(Number(button.dataset.id));
            if (tab.active || tab.pinned) throw Error('Active and pinned tabs are protected.');
            if (await confirmAction('Close this tab?', tab.title || tab.url || 'This tab will be closed.')) {
                await closeTabs([tab.id]);
                toast('Tab closed.');
                await render();
            }
            break;
        }
        case 'move-tab': {
            const tabs = await chrome.tabs.query({ currentWindow: true });
            const tabId = Number(button.dataset.id);
            const position = await askValue('Move tab', `Enter a position from 1 to ${tabs.length}.`, String(tabs.findIndex(tab => tab.id === tabId) + 1));
            if (position === null) break;
            const index = Number(position);
            if (!Number.isInteger(index) || index < 1 || index > tabs.length) throw Error(`Enter a whole number from 1 to ${tabs.length}.`);
            await chrome.tabs.move(tabId, { index: index - 1 });
            await recordAction('tab_moved');
            toast('Tab moved.');
            await render();
            break;
        }
        case 'focus-tab': await chrome.tabs.update(Number(button.dataset.id), { active: true }); break;
        case 'pin-tab':
            await togglePin(Number(button.dataset.id), button.dataset.pinned === 'true');
            toast(button.dataset.pinned === 'true' ? 'Tab pinned.' : 'Tab unpinned.');
            await render();
            break;
        case 'save-space':
            await Workspaces.saveCurrent(view.querySelector('#space-name').value);
            toast('Space saved.');
            await render();
            break;
        case 'launch-space': {
            const state = await getState();
            const space = state.workspaces[Number(button.dataset.index)];
            if (!space) throw Error('Space not found.');
            for (const url of space.urls) await openUrl(safeUrl(url), false);
            await recordAction('workspace_launched', 1);
            toast(`Launched ${space.urls.length} tabs.`);
            break;
        }
        case 'delete-space': {
            const index = Number(button.dataset.index);
            if (await confirmAction('Delete this space?', 'This cannot be undone.')) {
                await updateState(state => ({ workspaces: state.workspaces.filter((_, i) => i !== index) }));
                toast('Space deleted.');
                await render();
            }
            break;
        }
        case 'edit-space': {
            const state = await getState();
            const index = Number(button.dataset.index);
            const space = state.workspaces[index];
            if (!space) throw Error('Space not found.');
            const text = await askValue('Edit space URLs', 'Enter one web URL per line.', space.urls.join('\n'), true);
            if (text === null) break;
            const urls = text.split(/\r?\n/).map(value => value.trim()).filter(Boolean).map(safeUrl);
            if (!urls.length || urls.length > 100) throw Error('A space must contain 1–100 URLs.');
            await updateState(current => ({ workspaces: current.workspaces.map((item, i) => i === index ? { ...item, urls, updatedAt: Date.now() } : item) }));
            toast('Space updated.');
            await render();
            break;
        }
        case 'save-session': {
            const tabs = await chrome.tabs.query({ currentWindow: true });
            const urls = tabs.filter(tab => !tab.incognito && /^https?:/.test(tab.url || '')).map(tab => tab.url);
            await saveState({ session: urls });
            toast(`Session saved (${urls.length} URLs).`);
            break;
        }
        case 'restore-session': {
            const state = await getState();
            if (!state.session?.length) { toast('No saved session.'); break; }
            if (await confirmAction('Restore saved session?', `Open ${state.session.length} URLs in new tabs?`)) {
                for (const url of state.session) await openUrl(url, false);
                toast('Session restored.');
            }
            break;
        }
        case 'export-spaces': {
            const state = await getState();
            downloadJson({ version: 1, workspaces: state.workspaces }, 'browseflow-spaces.json');
            break;
        }
        case 'export-one-space': {
            const state = await getState();
            downloadJson({ version: 1, workspaces: [state.workspaces[Number(button.dataset.index)]].filter(Boolean) }, 'browseflow-space.json');
            break;
        }
        case 'export-session': {
            const state = await getState();
            downloadJson({ version: 1, session: state.session || [] }, 'browseflow-session.json');
            break;
        }
        case 'import-session': view.querySelector('#session-import-file').click(); break;
        case 'import-spaces': view.querySelector('#import-file').click(); break;
        case 'export-all': {
            const state = await getState();
            downloadJson({ version: 1, theme: state.theme, favorites: state.favorites, aliases: state.aliases, workspaces: state.workspaces, settings: state.settings }, 'browseflow-settings.json');
            break;
        }
        case 'import-all': view.querySelector('#settings-import-file').click(); break;
        case 'save-domain-rules': {
            const lines = view.querySelector('#excluded-domains').value.split(/\r?\n/).map(line => line.trim().toLowerCase()).filter(Boolean);
            if (lines.length > 50 || lines.some(domain => !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain))) throw Error('Enter up to 50 valid hostnames, one per line.');
            await saveState({ settings: { excludedDomains: [...new Set(lines)] } });
            toast('Domain exclusions saved.');
            break;
        }
        case 'preset-focus': {
            const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
            const tabs = await chrome.tabs.query({ currentWindow: true });
            const ids = tabs.filter(tab => tab.id !== active?.id && !tab.active && !tab.pinned).map(tab => tab.id);
            if (!ids.length) { if (active?.id) await chrome.tabs.update(active.id, { pinned: true }); toast('Active tab pinned; no inactive tabs to close.'); break; }
            if (await confirmAction('Run focus preset?', `Pin the active tab and close ${ids.length} inactive unpinned tabs?`)) {
                if (active?.id) await chrome.tabs.update(active.id, { pinned: true });
                toast(`Focus preset complete: closed ${await closeTabs(ids)} tabs.`);
                await render();
            }
            break;
        }
        case 'preset-organize': {
            const count = await sortTabs();
            const result = await chrome.runtime.sendMessage({ type: 'BROWSEFLOW_GROUP_TABS' });
            if (!result?.ok) throw Error(result?.error || 'Grouping failed.');
            await recordAction('tabs_grouped', result.changed);
            toast(`Sorted ${count}; grouped ${result.changed} tabs.`);
            await render();
            break;
        }
        case 'clean-url': cleanUrl(); break;
        case 'make-qr': makeQr(); break;
        case 'copy-format': await copyText(view.querySelector('#format-output').textContent); toast('Copied.'); break;
        case 'copy-tabs': {
            const tabs = await queryTabs();
            const text = tabs.filter(tab => /^https?:/.test(tab.url || '')).map(tab => `${tab.title || tab.url}\n${tab.url}`).join('\n\n');
            if (!text) throw Error('No web tab links to copy.');
            await copyText(text);
            toast('Tab links copied.');
            break;
        }
        case 'reset-data':
            if (await confirmAction('Reset BrowseFlow data?', 'All saved spaces, favorites, preferences and local action history will be permanently deleted.')) {
                await resetState();
                try { await chrome.permissions.remove({ permissions: ['history'] }); } catch { /* Optional permission may not be granted. */ }
                toast('Local data cleared.');
                await render();
            }
            break;
        default: throw Error('Unknown action.');
    }
}

async function showDuplicates() {
    const groups = await duplicateTabGroups(await queryTabs());
    if (!groups.length) { toast('No duplicate web tabs found.'); return; }
    const candidates = groups.flatMap(group => {
        const keep = group.find(tab => tab.active) || group.find(tab => tab.pinned) || group[0];
        return group.filter(tab => tab !== keep && !tab.active && !tab.pinned);
    });
    if (!candidates.length) { toast('Duplicates exist, but all redundant copies are active or pinned.'); return; }
    if (await confirmAction('Remove duplicate tabs?', `Close ${candidates.length} duplicate tabs? Active and pinned tabs are protected.`)) {
        toast(`Closed ${await closeTabs(candidates.map(tab => tab.id))} duplicate tabs.`);
        await render();
    }
}
async function renderSearch(query) {
    const box = view.querySelector('#search-results');
    if (!box) return;
    const value = query.trim().toLowerCase();
    if (!value) { box.hidden = true; return; }
    const commands = [['Group tabs by domain', 'group-tabs'], ['Find duplicate tabs', 'find-duplicates'], ['Sort tabs by URL', 'sort-tabs'], ['Close inactive tabs', 'close-inactive'], ['Open Navigation', 'route:navigation'], ['Save workspace', 'route:spaces'], ['Open Tools', 'route:tools'], ['Open Insights', 'route:insights'], ['Open Settings', 'route:settings'], ['Open Gmail', 'url:https://mail.google.com/'], ['Open Calendar', 'url:https://calendar.google.com/'], ['Open GitHub', 'url:https://github.com/'], ['Open YouTube', 'url:https://youtube.com/']];
    const results = commands.filter(([name]) => name.toLowerCase().includes(value)).map(([name, action]) => ({ name, action }));
    const tabs = (await queryTabs()).filter(tab => `${tab.title || ''} ${tab.url || ''}`.toLowerCase().includes(value)).slice(0, 4);
    results.push(...tabs.map(tab => ({ name: tab.title || tab.url, action: `tab:${tab.id}` })));
    box.innerHTML = results.length ? results.slice(0, 8).map(item => `<div class="result-item" tabindex="0" data-search-action="${escapeHtml(item.action)}">${escapeHtml(item.name)}</div>`).join('') : `<div class="result-item muted">Press Enter to search the web for “${escapeHtml(query)}”</div>`;
    box.hidden = false;
    box.querySelectorAll('[data-search-action]').forEach(item => {
        const choose = () => void selectSearch(item.dataset.searchAction);
        item.addEventListener('click', choose);
        item.addEventListener('keydown', event => { if (event.key === 'Enter') choose(); });
    });
    const input = view.querySelector('#universal-search');
    input.onkeydown = async event => {
        if (event.key !== 'Enter') return;
        const first = box.querySelector('[data-search-action]');
        if (first) { await selectSearch(first.dataset.searchAction); return; }
        try { const state = await getState(); await openUrl(state.settings.searchEngine + encodeURIComponent(query)); }
        catch (error) { toast(error.message, true); }
    };
}
async function selectSearch(action) {
    if (action.startsWith('route:')) navigate(action.slice(6));
    else if (action.startsWith('tab:')) await chrome.tabs.update(Number(action.slice(4)), { active: true });
    else if (action.startsWith('url:')) await openUrl(action.slice(4));
    else await runAction(action, document.createElement('button'));
}
function cleanUrl() {
    const url = new URL(safeUrl(view.querySelector('#clean-url').value));
    const remove = new Set(['fbclid', 'gclid', 'dclid', 'msclkid', 'igshid', 'mc_cid', 'mc_eid', 'ref', 'ref_src']);
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key) || remove.has(key.toLowerCase())) url.searchParams.delete(key);
    const output = view.querySelector('#clean-output');
    output.textContent = url.href;
    output.hidden = false;
}
function makeQr() {
    const svg = Tools.makeQrSvg(view.querySelector('#qr-value').value);
    view.querySelector('#qr-output').innerHTML = svg;
}
function formatText(kind) {
    const input = view.querySelector('#format-input').value;
    let output = input;
    switch (kind) {
        case 'upper': output = input.toUpperCase(); break;
        case 'lower': output = input.toLowerCase(); break;
        case 'title': output = input.toLowerCase().replace(/\b[\p{L}\p{N}]/gu, char => char.toUpperCase()); break;
        case 'sentence': output = input.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu, (_, prefix, char) => prefix + char.toUpperCase()); break;
        case 'words': output = `Word count: ${(input.match(/[\p{L}\p{N}_'-]+/gu) || []).length}\nCharacter count: ${input.length}`; break;
        case 'encode': output = encodeURIComponent(input); break;
        case 'decode': try { output = decodeURIComponent(input); } catch { toast('Input contains invalid URL encoding.', true); return; } break;
        case 'dedupe': output = [...new Set(input.split(/\r?\n/))].join('\n'); break;
    }
    const target = view.querySelector('#format-output');
    target.textContent = output;
    target.hidden = false;
}
async function copyText(text) {
    if (!navigator.clipboard?.writeText) throw Error('Clipboard access is unavailable.');
    await navigator.clipboard.writeText(text);
}
function downloadJson(value, name) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Export downloaded.');
}

for (const id of ['import-file', 'settings-import-file', 'session-import-file']) document.addEventListener('change', async event => {
    if (event.target.id !== id || !event.target.files?.[0]) return;
    try {
        const file = event.target.files[0];
        if (file.size > 1024 * 1024) throw Error('Import files must be smaller than 1 MB.');
        const text = await file.text();
        if (id === 'import-file') toast(`Imported ${await Workspaces.importData(text)} spaces.`);
        else if (id === 'session-import-file') toast(`Imported session (${await Workspaces.importSession(text)} URLs).`);
        else await importAll(text);
        await render();
    } catch (error) { toast(error.message || 'Import failed.', true); }
    finally { event.target.value = ''; }
});
async function importAll(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw Error('The selected file is not valid JSON.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.version !== 1) throw Error('Unsupported settings export format.');
    const patch = {};
    if (data.theme !== undefined) {
        if (!['system', 'dark', 'light'].includes(data.theme)) throw Error('Invalid theme value.');
        patch.theme = data.theme;
    }
    if (data.favorites !== undefined) {
        if (!Array.isArray(data.favorites) || data.favorites.length > 200) throw Error('Invalid favorites list.');
        patch.favorites = data.favorites.map(favorite => ({ title: String(favorite.title || '').slice(0, 80), url: safeUrl(favorite.url) }));
    }
    if (data.workspaces !== undefined) {
        safeImport(data, 'workspaces');
        patch.workspaces = data.workspaces.map((space, index) => {
            if (!space || typeof space.name !== 'string' || !Array.isArray(space.urls) || space.urls.length < 1 || space.urls.length > 100) throw Error(`Invalid workspace ${index + 1}.`);
            return { id: crypto.randomUUID(), name: space.name.slice(0, 60), urls: space.urls.map(safeUrl), createdAt: Date.now(), updatedAt: Date.now() };
        });
    }
    if (data.aliases !== undefined) {
        if (!Array.isArray(data.aliases) || data.aliases.length > 50) throw Error('Invalid aliases.');
        patch.aliases = data.aliases.map(alias => {
            if (!alias || !/^[a-z][a-z0-9_-]{0,20}$/i.test(alias.alias)) throw Error('Invalid alias name.');
            return { alias: alias.alias, url: safeUrl(alias.url) };
        });
        if (new Set(patch.aliases.map(alias => alias.alias.toLowerCase())).size !== patch.aliases.length) throw Error('Aliases must be unique.');
    }
    if (data.settings !== undefined) {
        if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings)) throw Error('Invalid settings object.');
        const allowedEngines = ['https://www.google.com/search?q=', 'https://www.bing.com/search?q=', 'https://duckduckgo.com/?q='];
        const settings = data.settings;
        if (settings.searchEngine && !allowedEngines.includes(settings.searchEngine)) throw Error('Unsupported search engine.');
        const excludedDomains = settings.excludedDomains === undefined ? undefined : settings.excludedDomains;
        if (excludedDomains && (!Array.isArray(excludedDomains) || excludedDomains.length > 50 || excludedDomains.some(domain => typeof domain !== 'string' || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain)))) throw Error('Invalid excluded domain list.');
        patch.settings = {
            analytics: Boolean(settings.analytics), autoGroup: Boolean(settings.autoGroup), removeDuplicates: Boolean(settings.removeDuplicates),
            ...(settings.searchEngine ? { searchEngine: settings.searchEngine } : {}),
            ...(excludedDomains ? { excludedDomains } : {})
        };
    }
    await saveState(patch);
    toast('Settings imported.');
}
document.addEventListener('keydown', event => {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const routesByNumber = { '1': 'home', '2': 'tabs', '3': 'spaces', '4': 'tools', '5': 'settings' };
    const route = routesByNumber[event.key];
    if (route) { event.preventDefault(); navigate(route); }
});
void render();
