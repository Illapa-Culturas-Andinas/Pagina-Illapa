import * as migration_20261213_232017_inicial from './20261213_232017_inicial';

export const migrations = [
  {
    up: migration_20261213_232017_inicial.up,
    down: migration_20261213_232017_inicial.down,
    name: '20261213_232017_inicial'
  },
];
