/**
 * Every collection keeps the `app_` prefix the Postgres tables used, so the
 * data migration maps table -> collection one to one.
 */
export const collectionName = <TName extends string>(name: TName) =>
  `app_${name}` as const;
