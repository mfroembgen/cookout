const ADMIN_SETTING_MIGRATION = `CREATE TABLE admin_setting (
     only_row INTEGER PRIMARY KEY CHECK (only_row = 1),
     identity_name TEXT NOT NULL,
     token_hash TEXT NOT NULL
   ) STRICT;`;

const POSTGRES_ADMIN_SETTING_MIGRATION: readonly string[] = [
  `CREATE TABLE admin_setting (
     only_row integer PRIMARY KEY CHECK (only_row = 1),
     identity_name text COLLATE "C" NOT NULL,
     token_hash text COLLATE "C" NOT NULL
   )`,
];

export { ADMIN_SETTING_MIGRATION, POSTGRES_ADMIN_SETTING_MIGRATION };
