import * as migration_20261117_200000 from './20261117_200000';
import * as migration_20261117_175051 from './20261117_175051';

export const migrations = [
  {
    up: migration_20261117_175051.up,
    down: migration_20261117_175051.down,
    name: '20261117_175051'
  },
  { up: migration_20261117_200000.up, down: migration_20261117_200000.down, name: '20261117_200000' },
];
