import * as migration_20261117_175051 from './20261117_175051';
import * as migration_20261117_200000 from './20261117_200000';
import * as migration_20261118_150915_ter9_memberships from './20261118_150915_ter9_memberships';
import * as migration_20261120_020446_ter10_content from './20261120_020446_ter10_content';
import * as migration_20261120_021000_ter10_routes from './20261120_021000_ter10_routes';
import * as migration_20261120_200000_ter10_integrity from './20261120_200000_ter10_integrity';
import * as migration_20261124_024719_private_taxonomies from './20261124_024719_private_taxonomies';
import * as migration_20261124_042958_site_settings from './20261124_042958_site_settings';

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
  {
    up: migration_20261120_020446_ter10_content.up,
    down: migration_20261120_020446_ter10_content.down,
    name: '20261120_020446_ter10_content',
  },
  {
    up: migration_20261120_021000_ter10_routes.up,
    down: migration_20261120_021000_ter10_routes.down,
    name: '20261120_021000_ter10_routes',
  },
  {
    up: migration_20261120_200000_ter10_integrity.up,
    down: migration_20261120_200000_ter10_integrity.down,
    name: '20261120_200000_ter10_integrity',
  },
  {
    up: migration_20261124_024719_private_taxonomies.up,
    down: migration_20261124_024719_private_taxonomies.down,
    name: '20261124_024719_private_taxonomies'
  },
  {
    up: migration_20261124_042958_site_settings.up,
    down: migration_20261124_042958_site_settings.down,
    name: '20261124_042958_site_settings'
  },
];
