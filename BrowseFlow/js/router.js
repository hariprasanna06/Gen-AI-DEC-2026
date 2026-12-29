const routes = new Set(['home', 'tabs', 'spaces', 'tools', 'settings', 'insights', 'navigation', 'automation']);
export function getRoute() { const route = location.hash.slice(1); return routes.has(route) ? route : 'home'; }
export function navigate(route) { if (routes.has(route)) location.hash = route; }
export function onRouteChange(handler) { window.addEventListener('hashchange', handler); return () => window.removeEventListener('hashchange', handler); }
