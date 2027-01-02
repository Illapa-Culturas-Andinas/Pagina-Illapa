import * as migration_20261213_232017_inicial from './20261213_232017_inicial';
import * as migration_20261214_005026_componentes_seo_redirecciones from './20261214_005026_componentes_seo_redirecciones';
import * as migration_20261214_023451_politicas_y_datos from './20261214_023451_politicas_y_datos';
import * as migration_20261214_153846_titulos_cabecera_y_presentacion from './20261214_153846_titulos_cabecera_y_presentacion';
import * as migration_20261214_170031_papelera_medios_y_dos_pasos from './20261214_170031_papelera_medios_y_dos_pasos';
import * as migration_20261215_220816_destinos_temas_y_autoria from './20261215_220816_destinos_temas_y_autoria';
import * as migration_20261216_180755_ruc_del_sitio from './20261216_180755_ruc_del_sitio';
import * as migration_20261216_201917_componente_equipo from './20261216_201917_componente_equipo';
import * as migration_20261219_155711_componente_campanas from './20261219_155711_componente_campanas';
import * as migration_20261220_154415_componente_resenas from './20261220_154415_componente_resenas';
import * as migration_20261220_190000_limite_de_intentos from './20261220_190000_limite_de_intentos';
import * as migration_20261221_052022_imagen_de_origen from './20261221_052022_imagen_de_origen';
import * as migration_20261228_171517_codigos_por_correo from './20261228_171517_codigos_por_correo';
import * as migration_20261228_180508_administrador_principal from './20261228_180508_administrador_principal';
import * as migration_20261230_165327_cambio_de_correo from './20261230_165327_cambio_de_correo';
import * as migration_20261230_204912_servicio_de_imagenes from './20261230_204912_servicio_de_imagenes';
import * as migration_20261231_181417_foto_para_movil from './20261231_181417_foto_para_movil';
import * as migration_20270102_033949_areas from './20270102_033949_areas';
import * as migration_20270102_045841_titulo_de_categoria from './20270102_045841_titulo_de_categoria';
import * as migration_20270102_060527_seo_con_el_equipo from './20270102_060527_seo_con_el_equipo';
import * as migration_20270102_063919_medicion_y_revisiones from './20270102_063919_medicion_y_revisiones';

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
    name: '20261216_180755_ruc_del_sitio',
  },
  {
    up: migration_20261216_201917_componente_equipo.up,
    down: migration_20261216_201917_componente_equipo.down,
    name: '20261216_201917_componente_equipo',
  },
  {
    up: migration_20261219_155711_componente_campanas.up,
    down: migration_20261219_155711_componente_campanas.down,
    name: '20261219_155711_componente_campanas',
  },
  {
    up: migration_20261220_154415_componente_resenas.up,
    down: migration_20261220_154415_componente_resenas.down,
    name: '20261220_154415_componente_resenas',
  },
  {
    up: migration_20261220_190000_limite_de_intentos.up,
    down: migration_20261220_190000_limite_de_intentos.down,
    name: '20261220_190000_limite_de_intentos',
  },
  {
    up: migration_20261221_052022_imagen_de_origen.up,
    down: migration_20261221_052022_imagen_de_origen.down,
    name: '20261221_052022_imagen_de_origen',
  },
  {
    up: migration_20261228_171517_codigos_por_correo.up,
    down: migration_20261228_171517_codigos_por_correo.down,
    name: '20261228_171517_codigos_por_correo',
  },
  {
    up: migration_20261228_180508_administrador_principal.up,
    down: migration_20261228_180508_administrador_principal.down,
    name: '20261228_180508_administrador_principal',
  },
  {
    up: migration_20261230_165327_cambio_de_correo.up,
    down: migration_20261230_165327_cambio_de_correo.down,
    name: '20261230_165327_cambio_de_correo',
  },
  {
    up: migration_20261230_204912_servicio_de_imagenes.up,
    down: migration_20261230_204912_servicio_de_imagenes.down,
    name: '20261230_204912_servicio_de_imagenes',
  },
  {
    up: migration_20261231_181417_foto_para_movil.up,
    down: migration_20261231_181417_foto_para_movil.down,
    name: '20261231_181417_foto_para_movil',
  },
  {
    up: migration_20270102_033949_areas.up,
    down: migration_20270102_033949_areas.down,
    name: '20270102_033949_areas',
  },
  {
    up: migration_20270102_045841_titulo_de_categoria.up,
    down: migration_20270102_045841_titulo_de_categoria.down,
    name: '20270102_045841_titulo_de_categoria',
  },
  {
    up: migration_20270102_060527_seo_con_el_equipo.up,
    down: migration_20270102_060527_seo_con_el_equipo.down,
    name: '20270102_060527_seo_con_el_equipo',
  },
  {
    up: migration_20270102_063919_medicion_y_revisiones.up,
    down: migration_20270102_063919_medicion_y_revisiones.down,
    name: '20270102_063919_medicion_y_revisiones'
  },
];
