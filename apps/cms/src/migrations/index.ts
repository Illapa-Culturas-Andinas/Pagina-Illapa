import * as migration_20261213_232017_inicial from './20261213_232017_inicial';
import * as migration_20261214_005026_componentes_seo_redirecciones from './20261214_005026_componentes_seo_redirecciones';
import * as migration_20261214_023451_politicas_y_datos from './20261214_023451_politicas_y_datos';
import * as migration_20261214_153846_titulos_cabecera_y_presentacion from './20261214_153846_titulos_cabecera_y_presentacion';
import * as migration_20261214_170031_papelera_medios_y_dos_pasos from './20261214_170031_papelera_medios_y_dos_pasos';
import * as migration_20261215_220816_destinos_temas_y_autoria from './20261215_220816_destinos_temas_y_autoria';
import * as migration_20261216_180755_ruc_del_sitio from './20261216_180755_ruc_del_sitio';

export const migrations = [
  {
    up: migration_20261213_232017_inicial.up,
    down: migration_20261213_232017_inicial.down,
    name: '20261213_232017_inicial',
  },
  {
    up: migration_20261214_005026_componentes_seo_redirecciones.up,
    down: migration_20261214_005026_componentes_seo_redirecciones.down,
    name: '20261214_005026_componentes_seo_redirecciones',
  },
  {
    up: migration_20261214_023451_politicas_y_datos.up,
    down: migration_20261214_023451_politicas_y_datos.down,
    name: '20261214_023451_politicas_y_datos',
  },
  {
    up: migration_20261214_153846_titulos_cabecera_y_presentacion.up,
    down: migration_20261214_153846_titulos_cabecera_y_presentacion.down,
    name: '20261214_153846_titulos_cabecera_y_presentacion',
  },
  {
    up: migration_20261214_170031_papelera_medios_y_dos_pasos.up,
    down: migration_20261214_170031_papelera_medios_y_dos_pasos.down,
    name: '20261214_170031_papelera_medios_y_dos_pasos',
  },
  {
    up: migration_20261215_220816_destinos_temas_y_autoria.up,
    down: migration_20261215_220816_destinos_temas_y_autoria.down,
    name: '20261215_220816_destinos_temas_y_autoria',
  },
  {
    up: migration_20261216_180755_ruc_del_sitio.up,
    down: migration_20261216_180755_ruc_del_sitio.down,
    name: '20261216_180755_ruc_del_sitio'
  },
];
