import {sqliteTable, integer, text} from 'drizzle-orm/sqlite-core';
export const users = sqliteTable('users', {
  id: integer('id').primaryKey(), email: text('email').notNull().unique(),
  name: text('name').notNull(), group: text('group_name').notNull().default(''),
  passwordHash: text('password_hash').notNull()
});
export const subjects = sqliteTable('subjects', {
  id: integer('id').primaryKey(), name: text('name').notNull().unique()
});
export const tasks = sqliteTable('tasks', {
  id: integer('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, {onDelete:'cascade'}),
  subjectId: integer('subject_id').notNull().references(() => subjects.id, {onDelete:'restrict'}),
  title: text('title').notNull(), date: text('date').notNull(), priority: text('priority').notNull(),
  done: integer('done', {mode:'boolean'}).notNull().default(false)
});
