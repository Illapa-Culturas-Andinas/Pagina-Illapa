import * as migration_20261213_232017_inicial from './20261213_232017_inicial';
import * as migration_20261214_005026_componentes_seo_redirecciones from './20261214_005026_componentes_seo_redirecciones';

export const migrations = [
  {
    up: migration_20261213_232017_inicial.up,
    down: migration_20261213_232017_inicial.down,
    name: '20261213_232017_inicial',
  },
  {
    up: migration_20261214_005026_componentes_seo_redirecciones.up,
    down: migration_20261214_005026_componentes_seo_redirecciones.down,
    name: '20261214_005026_componentes_seo_redirecciones'
  },
];
