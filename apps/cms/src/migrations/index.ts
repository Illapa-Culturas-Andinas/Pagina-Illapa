import * as editorialPolicies from './20261126_221115_ter44_editorial_policies';
import * as taxonomyAdmin from './20261124_120000_taxonomy_admin'
import * as migration_20261117_175051 from './20261117_175051';
import * as migration_20261117_200000 from './20261117_200000';
import * as migration_20261118_150915_ter9_memberships from './20261118_150915_ter9_memberships';
import * as migration_20261120_020446_ter10_content from './20261120_020446_ter10_content';
import * as migration_20261120_021000_ter10_routes from './20261120_021000_ter10_routes';
import * as migration_20261120_200000_ter10_integrity from './20261120_200000_ter10_integrity';
import * as media from './20261122_230000_ter11_media';
import * as governance from './20261123_010000_media_governance';
import * as migration_20261124_024719_private_taxonomies from './20261124_024719_private_taxonomies';
import * as migration_20261124_042958_site_settings from './20261124_042958_site_settings';
import * as publicImageBlock from './20261124_090000_public_image_block';
import * as declarative from './20261126_041247_ter42_declarative';
import * as publicContract from './20261126_212926_ter13_public_contract';
import * as declarativePublication from './20261126_233411_ter42_declarative_publication';
import * as dbAuthority from './20261127_100001_db_authority';
import * as identityAttestation from './20261202_120000_identity_attestation';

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
  { ...media, name: '20261122_230000_ter11_media' },
  { ...governance, name: '20261123_010000_media_governance' },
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
  { ...publicImageBlock, name: '20261124_090000_public_image_block' },
  { ...taxonomyAdmin, name: '20261124_120000_taxonomy_admin' },
  { ...declarative, name: '20261126_041247_ter42_declarative' },
  { ...publicContract, name: '20261126_212926_ter13_public_contract' },
  { ...editorialPolicies, name: '20261126_221115_ter44_editorial_policies' },
  { ...declarativePublication, name: '20261126_233411_ter42_declarative_publication' },
  { ...dbAuthority, name: '20261127_100001_db_authority' },
  { ...identityAttestation, name: '20261202_120000_identity_attestation' },
];
