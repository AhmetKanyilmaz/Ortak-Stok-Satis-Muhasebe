export interface DrizzleMigrationJournalEntry {
  idx: number;
  when: number;
  tag: string;
  breakpoints: boolean;
}

export interface DrizzleMigrationBundle {
  journal: {
    entries: DrizzleMigrationJournalEntry[];
  };
  migrations: Record<string, string>;
}

declare const migrations: DrizzleMigrationBundle;
export default migrations;
