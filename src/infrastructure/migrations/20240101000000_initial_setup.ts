import { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  // Tasks Table
  await knex.schema.createTable("tasks", (table) => {
    table.uuid("id").primary();
    table.string("tenant_id").notNullable();
    table.string("workspace_id").notNullable();
    table.string("title", 120).notNullable();
    table.string("priority").notNullable().defaultTo("MEDIUM");
    table.string("state").notNullable().defaultTo("NEW");
    table.string("assignee_id").nullable();
    table.integer("version").notNullable().defaultTo(1);
    table.timestamp("created_at").defaultTo(knex.fn.now());
    table.timestamp("updated_at").defaultTo(knex.fn.now());

    table.index(["workspace_id", "state", "assignee_id"]);
    table.index(["workspace_id", "created_at"]); // for cursor pagination
  });

  // Task Events (Outbox)
  await knex.schema.createTable("task_events", (table) => {
    table.increments("id").primary(); // auto-increment integer
    table.uuid("task_id").notNullable().index();
    table.string("event_type").notNullable();
    table.json("payload").notNullable();
    table.timestamp("created_at").defaultTo(knex.fn.now());
  });

  // Idempotency Keys
  await knex.schema.createTable("idempotency_keys", (table) => {
    table.string("key").primary();
    table.json("response").notNullable();
    table.timestamp("created_at").defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("idempotency_keys");
  await knex.schema.dropTableIfExists("task_events");
  await knex.schema.dropTableIfExists("tasks");
}
