import * as migration_20261117_175051 from './20261117_175051';
import * as migration_20261117_200000 from './20261117_200000';
import * as migration_20261118_150915_ter9_memberships from './20261118_150915_ter9_memberships';

export const migrations = [
  {
    up: migration_20261117_175051.up,
    down: migration_20261117_175051.down,
    name: '20261117_175051',
  },
  {
    up: migration_20261117_200000.up,
    down: migration_20261117_200000.down,
    name: '20261117_200000',
  },
  {
    up: migration_20261118_150915_ter9_memberships.up,
    down: migration_20261118_150915_ter9_memberships.down,
    name: '20261118_150915_ter9_memberships',
  },
];
