// Page-to-page routing for Learnora's workspaces, built on the History API.
// URL shape:  /<role>/<view>[/<tab>]   e.g. /learner/discover, /parent/family/academics
// Signed-out visitors stay on "/" (the landing page). Every route is still
// checked against the account's authorised roles and views in App.tsx: a URL
// can choose a page, never grant access to one.

export type RouteRole = 'learner' | 'parent_guardian' | 'educator' | 'institution' | 'platform_admin';
export type Route = { role?: RouteRole; view?: string; tab?: string };

const ROLE_TO_SLUG: Record<RouteRole, string> = { learner: 'learner', parent_guardian: 'parent', educator: 'educator', institution: 'institution', platform_admin: 'admin' };
const SLUG_TO_ROLE = Object.fromEntries(Object.entries(ROLE_TO_SLUG).map(([r, s]) => [s, r])) as Record<string, RouteRole>;
const SAFE = /^[a-z][a-z0-9-]{0,40}$/;

export function parsePath(pathname: string): Route {
  const [roleSlug, view, tab] = pathname.split('/').filter(Boolean).map((p) => decodeURIComponent(p).toLowerCase());
  const role = roleSlug ? SLUG_TO_ROLE[roleSlug] : undefined;
  if (!role) return {};
  return { role, view: view && SAFE.test(view) ? view : undefined, tab: tab && SAFE.test(tab) ? tab : undefined };
}

export function buildPath(route: Route): string {
  if (!route.role) return '/';
  const parts = [ROLE_TO_SLUG[route.role], route.view, route.tab].filter(Boolean);
  return '/' + parts.join('/');
}

const TITLES: Record<string, string> = {
  overview: 'Home', discover: 'Discover', 'my-learning': 'My learning', 'study-plan': 'Study plan', practice: 'Practice', resources: 'Resources',
  'live-classes': 'Live classes', opportunities: 'Opportunities', progress: 'Progress', communities: 'Communities', calendar: 'Calendar',
  notifications: 'Notifications', settings: 'Settings', teach: 'Educator studio', 'educator-application': 'Educator application', ai: 'Learnora AI',
  institution: 'Institution', family: 'Family', academic: 'Academic', admin: 'Administration', 'role-applications': 'Role applications',
  'role-pending': 'Awaiting approval', invitations: 'Invitations', plans: 'Plans & usage', 'starting-point': 'Starting point', 'memory-forge': 'Memory Forge', 'science-labs': 'Science Labs', 'exam-practice': 'Exam practice', 'learning-lab': 'Learning Lab', chemlab: 'ChemLab', classroom: 'My classroom', 'class-work': 'Class work', 'science-teach': 'Science practicals', physicslab: 'PhysicsLab',
};
export function titleFor(route: Route): string {
  const page = route.view ? TITLES[route.view] ?? route.view : '';
  return page ? `${page} · Learnora` : 'Learnora · The Future Of Learning';
}

/** Push (or replace) the route if it differs from the address bar. Keeps any query string on replace. */
export function syncUrl(route: Route, mode: 'push' | 'replace') {
  const path = buildPath(route);
  document.title = titleFor(route);
  if (window.location.pathname === path) return;
  if (mode === 'replace') window.history.replaceState({ learnora: route }, '', path + window.location.search);
  else window.history.pushState({ learnora: route }, '', path);
}
