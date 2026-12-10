// Drizzle schema for this space. The file tree itself lives on disk and
// is never stored here; the only persisted state is the operation log
// (one row per mutating file operation and per validation run).

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const opLog = sqliteTable("op_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  op: text("op").notNull(),
  path: text("path").notNull(),
  detail: text("detail").notNull(),
  ok: integer("ok").notNull().default(1),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
