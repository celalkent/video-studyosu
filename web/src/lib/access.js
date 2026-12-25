// Restricted accounts: `areas` lists the only pages the user may see (null = everything). The server
// enforces the same list on /api/<area>; this only keeps the panel from showing what would be refused.
export const canSee = (areas, page) => !areas || areas.includes(page);
export const allowedRoute = (route, areas) => (canSee(areas, route.page) ? route : { page: areas[0], id: null });
