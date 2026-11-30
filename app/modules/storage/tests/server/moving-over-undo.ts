const UNDO_MOVING_OVER: readonly string[] = [
  "DROP TABLE admins_awaiting_login_links",
  `CREATE TABLE admin_setting (
     only_row integer PRIMARY KEY CHECK (only_row = 1),
     identity_name text COLLATE "C" NOT NULL,
     token_hash text COLLATE "C" NOT NULL
   )`,
];

export { UNDO_MOVING_OVER };
