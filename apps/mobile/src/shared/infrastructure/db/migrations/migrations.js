// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import journal from './meta/_journal.json';
import m0000 from './0000_graceful_bucky.sql';
import m0001 from './0001_complete_machine_man.sql';
import m0002 from './0002_good_stardust.sql';
import m0003 from './0003_absent_shadow_king.sql';
import m0004 from './0004_serious_wild_child.sql';
import m0005 from './0005_damp_white_queen.sql';
import m0006 from './0006_daffy_mastermind.sql';

  export default {
    journal,
    migrations: {
      m0000,
m0001,
m0002,
m0003,
m0004,
m0005,
m0006
    }
  }
  