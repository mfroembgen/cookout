import type { IdentityName } from "../../sdk/index.ts";

type PeopleRoute =
  | { readonly name: "people"; readonly page?: number }
  | { readonly name: "profile"; readonly identity: IdentityName; readonly page?: number };

interface Named {
  readonly name: string;
}

const MISSING = { name: "missing" } as const;
const PAGE_QUERY = /\?page=(?<page>[1-9]\d{0,5})$/u;
const WITH_PAGE = /^.*\?page=(?<page>[1-9]\d{0,5})$/u;
const FIRST_PAGE = 1;

function unpaged(route: PeopleRoute): PeopleRoute {
  if (route.name === "people") {
    return { name: "people" };
  }
  return { identity: route.identity, name: "profile" };
}

interface Paging {
  readonly route: PeopleRoute;
  readonly page: number;
}

interface PagedHash<Route> {
  readonly hash: string;
  readonly routeOf: (unpagedHash: string) => Route;
}

function withPage({ page, route }: Paging): PeopleRoute {
  if (page <= FIRST_PAGE) {
    return unpaged(route);
  }
  return { ...unpaged(route), page };
}

function pageOf(route: PeopleRoute): number {
  return route.page ?? FIRST_PAGE;
}

function pageQuery(route: PeopleRoute): string {
  const page = pageOf(route);
  if (page <= FIRST_PAGE) {
    return "";
  }
  return `?page=${String(page)}`;
}

function isPeopleRoute(route: Named): route is PeopleRoute {
  return route.name === "people" || route.name === "profile";
}

function pagedRouteOf<Route extends Named>({ hash, routeOf }: PagedHash<Route>): Route | PeopleRoute | typeof MISSING {
  if (!PAGE_QUERY.test(hash)) {
    return routeOf(hash);
  }
  const route = routeOf(hash.replace(PAGE_QUERY, ""));
  if (!isPeopleRoute(route)) {
    return MISSING;
  }
  return withPage({ page: Number(hash.replace(WITH_PAGE, "$<page>")), route });
}

export { type PeopleRoute, isPeopleRoute, pagedRouteOf, pageOf, pageQuery, withPage };
