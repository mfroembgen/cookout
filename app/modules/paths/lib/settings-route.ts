const settingsSections = ["account", "appearance", "session"] as const;

type SettingsSection = (typeof settingsSections)[number];

interface SettingsRoute {
  readonly name: "settings";
  readonly section: SettingsSection | null;
}

const MOVED: ReadonlyMap<string, SettingsSection> = new Map([
  ["agents", "account"],
  ["display", "appearance"],
  ["profile", "account"],
  ["theme", "appearance"],
]);

const SETTINGS = /^#\/settings$/u;
const SECTION = /^#\/settings\/(?<section>[^/]+)$/u;
const MISSING = { name: "missing" } as const;

function sectionOf(text: string): SettingsSection | null {
  for (const each of settingsSections) {
    if (each === text) {
      return each;
    }
  }
  return MOVED.get(text) ?? null;
}

function settingsMatch(hash: string): SettingsRoute | typeof MISSING | false {
  if (SETTINGS.test(hash)) {
    return { name: "settings", section: null };
  }
  if (!SECTION.test(hash)) {
    return false;
  }
  const section = sectionOf(hash.replace(SECTION, "$<section>"));
  if (section === null) {
    return MISSING;
  }
  return { name: "settings", section };
}

function settingsHref(section: SettingsSection | null): string {
  if (section === null) {
    return "#/settings";
  }
  return `#/settings/${section}`;
}

export { type SettingsRoute, type SettingsSection, settingsHref, settingsMatch };
