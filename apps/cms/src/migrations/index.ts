import * as migration_20261117_175051 from './20261117_175051';
import * as migration_20261117_200000 from './20261117_200000';
import * as migration_20261118_150915_ter9_memberships from './20261118_150915_ter9_memberships';
import * as migration_20261120_020446_ter10_content from './20261120_020446_ter10_content';
import * as migration_20261120_021000_ter10_routes from './20261120_021000_ter10_routes';
import * as migration_20261120_200000_ter10_integrity from './20261120_200000_ter10_integrity';
import * as migration_20261122_230000_ter11_media from './20261122_230000_ter11_media';
import * as migration_20261123_010000_media_governance from './20261123_010000_media_governance';
import * as migration_20261124_024719_private_taxonomies from './20261124_024719_private_taxonomies';
import * as migration_20261124_042958_site_settings from './20261124_042958_site_settings';
import * as migration_20261124_090000_public_image_block from './20261124_090000_public_image_block';
import * as migration_20261124_120000_taxonomy_admin from './20261124_120000_taxonomy_admin';
import * as migration_20261126_041247_ter42_declarative from './20261126_041247_ter42_declarative';
import * as migration_20261126_212926_ter13_public_contract from './20261126_212926_ter13_public_contract';
import * as migration_20261126_221115_ter44_editorial_policies from './20261126_221115_ter44_editorial_policies';
import * as migration_20261126_233411_ter42_declarative_publication from './20261126_233411_ter42_declarative_publication';
import * as migration_20261127_100001_db_authority from './20261127_100001_db_authority';
import * as migration_20261202_120000_identity_attestation from './20261202_120000_identity_attestation';
import * as migration_20261205_025941_unified_pages_components from './20261205_025941_unified_pages_components';
import * as migration_20261205_031000_pages_generic_default from './20261205_031000_pages_generic_default';
import * as migration_20261205_232030_ter46_templates from './20261205_232030_ter46_templates';
import * as migration_20261209_020000_composition_usage_version from './20261209_020000_composition_usage_version';
import * as migration_20261209_020100_composition_usage_path from './20261209_020100_composition_usage_path';
import * as migration_20261205_233000_ter47_promotions from './20261205_233000_ter47_promotions';

import * as migration_20261205_110000_ter45_roles from './20261205_110000_ter45_roles';

import * as migration_20261205_110100_ter44_capability_publication from './20261205_110100_ter44_capability_publication';

import * as migration_20261205_110200_ter45_user_authority from './20261205_110200_ter45_user_authority';

import * as migration_20261206_002754_ter40_site_config from './20261206_002754_ter40_site_config';

import * as migration_20261206_010000_mvp_template_capabilities from './20261206_010000_mvp_template_capabilities';
import * as migration_20261208_000000_templates_review from './20261208_000000_templates_review';

import * as migration_20261206_020000_ter45_separation_of_duties from './20261206_020000_ter45_separation_of_duties';
import * as migration_20261207_010000_profiles from './20261207_010000_profiles';
import * as migration_20261207_010100_profile_identity from './20261207_010100_profile_identity';
import * as migration_20261207_020000_legacy_content_map from './20261207_020000_legacy_content_map';
import * as migration_20261207_030000_legacy_cutover from './20261207_030000_legacy_cutover';
import * as migration_20261209_010000_component_governance from './20261209_010000_component_governance';
import * as migration_20261210_010000_site_frontend_url from './20261210_010000_site_frontend_url';
import * as migration_20261211_175103_site_frontend_base_path from './20261211_175103_site_frontend_base_path';
import * as migration_20261212_032439_page_restorations from './20261212_032439_page_restorations';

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
    up: migration_20261122_230000_ter11_media.up,
    down: migration_20261122_230000_ter11_media.down,
    name: '20261122_230000_ter11_media',
  },
  {
    up: migration_20261123_010000_media_governance.up,
    down: migration_20261123_010000_media_governance.down,
    name: '20261123_010000_media_governance',
  },
  {
    up: migration_20261124_024719_private_taxonomies.up,
    down: migration_20261124_024719_private_taxonomies.down,
    name: '20261124_024719_private_taxonomies',
  },
  {
    up: migration_20261124_042958_site_settings.up,
    down: migration_20261124_042958_site_settings.down,
    name: '20261124_042958_site_settings',
  },
  {
    up: migration_20261124_090000_public_image_block.up,
    down: migration_20261124_090000_public_image_block.down,
    name: '20261124_090000_public_image_block',
  },
  {
    up: migration_20261124_120000_taxonomy_admin.up,
    down: migration_20261124_120000_taxonomy_admin.down,
    name: '20261124_120000_taxonomy_admin',
  },
  {
    up: migration_20261126_041247_ter42_declarative.up,
    down: migration_20261126_041247_ter42_declarative.down,
    name: '20261126_041247_ter42_declarative',
  },
  {
    up: migration_20261126_212926_ter13_public_contract.up,
    down: migration_20261126_212926_ter13_public_contract.down,
    name: '20261126_212926_ter13_public_contract',
  },
  {
    up: migration_20261126_221115_ter44_editorial_policies.up,
    down: migration_20261126_221115_ter44_editorial_policies.down,
    name: '20261126_221115_ter44_editorial_policies',
  },
  {
    up: migration_20261126_233411_ter42_declarative_publication.up,
    down: migration_20261126_233411_ter42_declarative_publication.down,
    name: '20261126_233411_ter42_declarative_publication',
  },
  {
    up: migration_20261127_100001_db_authority.up,
    down: migration_20261127_100001_db_authority.down,
    name: '20261127_100001_db_authority',
  },
  {
    up: migration_20261202_120000_identity_attestation.up,
    down: migration_20261202_120000_identity_attestation.down,
    name: '20261202_120000_identity_attestation',
  },
  {
    up: migration_20261205_025941_unified_pages_components.up,
    down: migration_20261205_025941_unified_pages_components.down,
    name: '20261205_025941_unified_pages_components'
  },
  {
    up: migration_20261205_031000_pages_generic_default.up,
    down: migration_20261205_031000_pages_generic_default.down,
    name: '20261205_031000_pages_generic_default',
  },
  {
    up: migration_20261205_110000_ter45_roles.up,
    down: migration_20261205_110000_ter45_roles.down,
    name: '20261205_110000_ter45_roles',
  },
  {
    up: migration_20261205_110100_ter44_capability_publication.up,
    down: migration_20261205_110100_ter44_capability_publication.down,
    name: '20261205_110100_ter44_capability_publication',
  },
  {
    up: migration_20261205_110200_ter45_user_authority.up,
    down: migration_20261205_110200_ter45_user_authority.down,
    name: '20261205_110200_ter45_user_authority',
  },
  {
    up: migration_20261205_232030_ter46_templates.up,
    down: migration_20261205_232030_ter46_templates.down,
    name: '20261205_232030_ter46_templates',
  },
  {
    up: migration_20261205_233000_ter47_promotions.up,
    down: migration_20261205_233000_ter47_promotions.down,
    name: '20261205_233000_ter47_promotions',
  },
  {
    up: migration_20261206_002754_ter40_site_config.up,
    down: migration_20261206_002754_ter40_site_config.down,
    name: '20261206_002754_ter40_site_config',
  },
  {
    up: migration_20261206_010000_mvp_template_capabilities.up,
    down: migration_20261206_010000_mvp_template_capabilities.down,
    name: '20261206_010000_mvp_template_capabilities',
  },
  {
    up: migration_20261206_020000_ter45_separation_of_duties.up,
    down: migration_20261206_020000_ter45_separation_of_duties.down,
    name: '20261206_020000_ter45_separation_of_duties',
  },
  {
    up: migration_20261207_010000_profiles.up,
    down: migration_20261207_010000_profiles.down,
    name: '20261207_010000_profiles',
  },
  {
    up: migration_20261207_010100_profile_identity.up,
    down: migration_20261207_010100_profile_identity.down,
    name: '20261207_010100_profile_identity',
  },
  {
    up: migration_20261207_020000_legacy_content_map.up,
    down: migration_20261207_020000_legacy_content_map.down,
    name: '20261207_020000_legacy_content_map',
  },
  {
    up: migration_20261207_030000_legacy_cutover.up,
    down: migration_20261207_030000_legacy_cutover.down,
    name: '20261207_030000_legacy_cutover',
  },
  {
    up: migration_20261208_000000_templates_review.up,
    down: migration_20261208_000000_templates_review.down,
    name: '20261208_000000_templates_review',
  },
  {
    up: migration_20261209_010000_component_governance.up,
    down: migration_20261209_010000_component_governance.down,
    name: '20261209_010000_component_governance',
  },
  {
    up: migration_20261209_020000_composition_usage_version.up,
    down: migration_20261209_020000_composition_usage_version.down,
    name: '20261209_020000_composition_usage_version',
  },
  {
    up: migration_20261209_020100_composition_usage_path.up,
    down: migration_20261209_020100_composition_usage_path.down,
    name: '20261209_020100_composition_usage_path',
  },
  {
    up: migration_20261210_010000_site_frontend_url.up,
    down: migration_20261210_010000_site_frontend_url.down,
    name: '20261210_010000_site_frontend_url',
  },
  {
    up: migration_20261211_175103_site_frontend_base_path.up,
    down: migration_20261211_175103_site_frontend_base_path.down,
    name: '20261211_175103_site_frontend_base_path',
  },
  {
    up: migration_20261212_032439_page_restorations.up,
    down: migration_20261212_032439_page_restorations.down,
    name: '20261212_032439_page_restorations',
  },
];
