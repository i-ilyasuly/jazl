/** Сид филиалдарын тәулік бойы ашық қылады — уақытқа тәуелсіз интеграциялық тестілер үшін */
export const openSeedBranches = (pool: { query: (sql: string) => Promise<unknown> }) =>
  pool.query("update app.branches set is_247 = true");
