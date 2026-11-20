import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { assertDisposableDown } from '../operations/disposableDatabase'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_tours_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum_tours_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum_tours_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum_tours_difficulty" AS ENUM('easy', 'moderate', 'challenging', 'expert');
  CREATE TYPE "public"."enum_tours_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__tours_v_version_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum__tours_v_version_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum__tours_v_version_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum__tours_v_version_difficulty" AS ENUM('easy', 'moderate', 'challenging', 'expert');
  CREATE TYPE "public"."enum__tours_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__tours_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TYPE "public"."enum_destinations_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum_destinations_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum_destinations_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum_destinations_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__destinations_v_version_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum__destinations_v_version_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum__destinations_v_version_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum__destinations_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__destinations_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TYPE "public"."enum_experiences_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum_experiences_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum_experiences_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum_experiences_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__experiences_v_version_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum__experiences_v_version_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum__experiences_v_version_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum__experiences_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__experiences_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TYPE "public"."enum_articles_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum_articles_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum_articles_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum_articles_editorial_kind" AS ENUM('guide', 'pillar', 'cluster', 'comparison');
  CREATE TYPE "public"."enum_articles_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__articles_v_version_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum__articles_v_version_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum__articles_v_version_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum__articles_v_version_editorial_kind" AS ENUM('guide', 'pillar', 'cluster', 'comparison');
  CREATE TYPE "public"."enum__articles_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__articles_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TYPE "public"."enum_pages_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum_pages_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum_pages_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum_pages_page_kind" AS ENUM('home', 'institutional', 'commercial-hub', 'library');
  CREATE TYPE "public"."enum_pages_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__pages_v_version_media_references_usage" AS ENUM('gallery', 'social');
  CREATE TYPE "public"."enum__pages_v_version_route_change_decision" AS ENUM('replace', 'redirect-proposal');
  CREATE TYPE "public"."enum__pages_v_version_seo_index_intent" AS ENUM('noindex', 'index');
  CREATE TYPE "public"."enum__pages_v_version_page_kind" AS ENUM('home', 'institutional', 'commercial-hub', 'library');
  CREATE TYPE "public"."enum__pages_v_version_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__pages_v_published_locale" AS ENUM('en', 'es', 'pt');
  CREATE TABLE "tours_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum_tours_media_references_usage"
  );

  CREATE TABLE "tours_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "tours_itinerary" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "stage" numeric,
    "title" varchar,
    "description" jsonb
  );

  CREATE TABLE "tours_inclusions" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "item" varchar
  );

  CREATE TABLE "tours_exclusions" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "item" varchar
  );

  CREATE TABLE "tours_faq" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "question" varchar,
    "answer" varchar
  );

  CREATE TABLE "tours_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "caption" varchar
  );

  CREATE TABLE "tours" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "summary" varchar,
    "body" jsonb,
    "pathname" varchar,
    "route_change_reason" varchar,
    "route_change_decision" "enum_tours_route_change_decision",
    "route_change_note" varchar,
    "seo_title" varchar,
    "seo_description" varchar,
    "seo_open_graph_title" varchar,
    "seo_open_graph_description" varchar,
    "seo_index_intent" "enum_tours_seo_index_intent" DEFAULT 'noindex',
    "seo_primary_topic" varchar,
    "seo_search_intent" varchar,
    "seo_market" varchar,
    "seo_review_at" timestamp(3) with time zone,
    "product_identity" varchar,
    "duration_days" numeric,
    "difficulty" "enum_tours_difficulty",
    "cta_label" varchar,
    "cta_commercial_reference" varchar,
    "cta_verification_evidence" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_tours_status" DEFAULT 'draft'
  );

  CREATE TABLE "tours_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "_tours_v_version_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum__tours_v_version_media_references_usage",
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v_version_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v_version_itinerary" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "stage" numeric,
    "title" varchar,
    "description" jsonb,
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v_version_inclusions" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "item" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v_version_exclusions" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "item" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v_version_faq" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "question" varchar,
    "answer" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v_version_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "caption" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_tours_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_summary" varchar,
    "version_body" jsonb,
    "version_pathname" varchar,
    "version_route_change_reason" varchar,
    "version_route_change_decision" "enum__tours_v_version_route_change_decision",
    "version_route_change_note" varchar,
    "version_seo_title" varchar,
    "version_seo_description" varchar,
    "version_seo_open_graph_title" varchar,
    "version_seo_open_graph_description" varchar,
    "version_seo_index_intent" "enum__tours_v_version_seo_index_intent" DEFAULT 'noindex',
    "version_seo_primary_topic" varchar,
    "version_seo_search_intent" varchar,
    "version_seo_market" varchar,
    "version_seo_review_at" timestamp(3) with time zone,
    "version_product_identity" varchar,
    "version_duration_days" numeric,
    "version_difficulty" "enum__tours_v_version_difficulty",
    "version_cta_label" varchar,
    "version_cta_commercial_reference" varchar,
    "version_cta_verification_evidence" varchar,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__tours_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__tours_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE "_tours_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "destinations_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum_destinations_media_references_usage"
  );

  CREATE TABLE "destinations_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "destinations_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "caption" varchar
  );

  CREATE TABLE "destinations" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "summary" varchar,
    "body" jsonb,
    "pathname" varchar,
    "route_change_reason" varchar,
    "route_change_decision" "enum_destinations_route_change_decision",
    "route_change_note" varchar,
    "seo_title" varchar,
    "seo_description" varchar,
    "seo_open_graph_title" varchar,
    "seo_open_graph_description" varchar,
    "seo_index_intent" "enum_destinations_seo_index_intent" DEFAULT 'noindex',
    "seo_primary_topic" varchar,
    "seo_search_intent" varchar,
    "seo_market" varchar,
    "seo_review_at" timestamp(3) with time zone,
    "parent_id" integer,
    "geographic_description" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_destinations_status" DEFAULT 'draft'
  );

  CREATE TABLE "destinations_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "_destinations_v_version_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum__destinations_v_version_media_references_usage",
    "_uuid" varchar
  );

  CREATE TABLE "_destinations_v_version_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_destinations_v_version_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "caption" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_destinations_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_summary" varchar,
    "version_body" jsonb,
    "version_pathname" varchar,
    "version_route_change_reason" varchar,
    "version_route_change_decision" "enum__destinations_v_version_route_change_decision",
    "version_route_change_note" varchar,
    "version_seo_title" varchar,
    "version_seo_description" varchar,
    "version_seo_open_graph_title" varchar,
    "version_seo_open_graph_description" varchar,
    "version_seo_index_intent" "enum__destinations_v_version_seo_index_intent" DEFAULT 'noindex',
    "version_seo_primary_topic" varchar,
    "version_seo_search_intent" varchar,
    "version_seo_market" varchar,
    "version_seo_review_at" timestamp(3) with time zone,
    "version_parent_id" integer,
    "version_geographic_description" varchar,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__destinations_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__destinations_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE "_destinations_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "experiences_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum_experiences_media_references_usage"
  );

  CREATE TABLE "experiences_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "experiences_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "caption" varchar
  );

  CREATE TABLE "experiences" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "summary" varchar,
    "body" jsonb,
    "pathname" varchar,
    "route_change_reason" varchar,
    "route_change_decision" "enum_experiences_route_change_decision",
    "route_change_note" varchar,
    "seo_title" varchar,
    "seo_description" varchar,
    "seo_open_graph_title" varchar,
    "seo_open_graph_description" varchar,
    "seo_index_intent" "enum_experiences_seo_index_intent" DEFAULT 'noindex',
    "seo_primary_topic" varchar,
    "seo_search_intent" varchar,
    "seo_market" varchar,
    "seo_review_at" timestamp(3) with time zone,
    "activity_identity" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_experiences_status" DEFAULT 'draft'
  );

  CREATE TABLE "experiences_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "_experiences_v_version_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum__experiences_v_version_media_references_usage",
    "_uuid" varchar
  );

  CREATE TABLE "_experiences_v_version_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_experiences_v_version_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "caption" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_experiences_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_summary" varchar,
    "version_body" jsonb,
    "version_pathname" varchar,
    "version_route_change_reason" varchar,
    "version_route_change_decision" "enum__experiences_v_version_route_change_decision",
    "version_route_change_note" varchar,
    "version_seo_title" varchar,
    "version_seo_description" varchar,
    "version_seo_open_graph_title" varchar,
    "version_seo_open_graph_description" varchar,
    "version_seo_index_intent" "enum__experiences_v_version_seo_index_intent" DEFAULT 'noindex',
    "version_seo_primary_topic" varchar,
    "version_seo_search_intent" varchar,
    "version_seo_market" varchar,
    "version_seo_review_at" timestamp(3) with time zone,
    "version_activity_identity" varchar,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__experiences_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__experiences_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE "_experiences_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "articles_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum_articles_media_references_usage"
  );

  CREATE TABLE "articles_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "articles_sources" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar,
    "url" varchar,
    "consulted_at" timestamp(3) with time zone
  );

  CREATE TABLE "articles_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "caption" varchar
  );

  CREATE TABLE "articles" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "summary" varchar,
    "body" jsonb,
    "pathname" varchar,
    "route_change_reason" varchar,
    "route_change_decision" "enum_articles_route_change_decision",
    "route_change_note" varchar,
    "seo_title" varchar,
    "seo_description" varchar,
    "seo_open_graph_title" varchar,
    "seo_open_graph_description" varchar,
    "seo_index_intent" "enum_articles_seo_index_intent" DEFAULT 'noindex',
    "seo_primary_topic" varchar,
    "seo_search_intent" varchar,
    "seo_market" varchar,
    "seo_review_at" timestamp(3) with time zone,
    "primary_topic" varchar,
    "search_intent" varchar,
    "author_name" varchar,
    "editorial_kind" "enum_articles_editorial_kind",
    "reviewed_at" timestamp(3) with time zone,
    "content_updated_at" timestamp(3) with time zone,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_articles_status" DEFAULT 'draft'
  );

  CREATE TABLE "articles_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "_articles_v_version_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum__articles_v_version_media_references_usage",
    "_uuid" varchar
  );

  CREATE TABLE "_articles_v_version_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_articles_v_version_sources" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "url" varchar,
    "consulted_at" timestamp(3) with time zone,
    "_uuid" varchar
  );

  CREATE TABLE "_articles_v_version_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "caption" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_articles_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_summary" varchar,
    "version_body" jsonb,
    "version_pathname" varchar,
    "version_route_change_reason" varchar,
    "version_route_change_decision" "enum__articles_v_version_route_change_decision",
    "version_route_change_note" varchar,
    "version_seo_title" varchar,
    "version_seo_description" varchar,
    "version_seo_open_graph_title" varchar,
    "version_seo_open_graph_description" varchar,
    "version_seo_index_intent" "enum__articles_v_version_seo_index_intent" DEFAULT 'noindex',
    "version_seo_primary_topic" varchar,
    "version_seo_search_intent" varchar,
    "version_seo_market" varchar,
    "version_seo_review_at" timestamp(3) with time zone,
    "version_primary_topic" varchar,
    "version_search_intent" varchar,
    "version_author_name" varchar,
    "version_editorial_kind" "enum__articles_v_version_editorial_kind",
    "version_reviewed_at" timestamp(3) with time zone,
    "version_content_updated_at" timestamp(3) with time zone,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__articles_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__articles_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE "_articles_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "pages_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum_pages_media_references_usage"
  );

  CREATE TABLE "pages_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "label" varchar
  );

  CREATE TABLE "pages_blocks_prose" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar,
    "body" jsonb,
    "block_name" varchar
  );

  CREATE TABLE "pages_blocks_selection" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "heading" varchar,
    "block_name" varchar
  );

  CREATE TABLE "pages_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" varchar PRIMARY KEY NOT NULL,
    "caption" varchar
  );

  CREATE TABLE "pages" (
    "id" serial PRIMARY KEY NOT NULL,
    "site_id" integer,
    "title" varchar,
    "summary" varchar,
    "body" jsonb,
    "pathname" varchar,
    "route_change_reason" varchar,
    "route_change_decision" "enum_pages_route_change_decision",
    "route_change_note" varchar,
    "seo_title" varchar,
    "seo_description" varchar,
    "seo_open_graph_title" varchar,
    "seo_open_graph_description" varchar,
    "seo_index_intent" "enum_pages_seo_index_intent" DEFAULT 'noindex',
    "seo_primary_topic" varchar,
    "seo_search_intent" varchar,
    "seo_market" varchar,
    "seo_review_at" timestamp(3) with time zone,
    "page_kind" "enum_pages_page_kind",
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_pages_status" DEFAULT 'draft'
  );

  CREATE TABLE "pages_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  CREATE TABLE "_pages_v_version_media_references" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "asset_reference" varchar,
    "rights_evidence" varchar,
    "alt" varchar,
    "usage" "enum__pages_v_version_media_references_usage",
    "_uuid" varchar
  );

  CREATE TABLE "_pages_v_version_contextual_links" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "label" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_pages_v_blocks_prose" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "body" jsonb,
    "_uuid" varchar,
    "block_name" varchar
  );

  CREATE TABLE "_pages_v_blocks_selection" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "_path" text NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "heading" varchar,
    "_uuid" varchar,
    "block_name" varchar
  );

  CREATE TABLE "_pages_v_version_highlights" (
    "_order" integer NOT NULL,
    "_parent_id" integer NOT NULL,
    "id" serial PRIMARY KEY NOT NULL,
    "caption" varchar,
    "_uuid" varchar
  );

  CREATE TABLE "_pages_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" integer,
    "version_site_id" integer,
    "version_title" varchar,
    "version_summary" varchar,
    "version_body" jsonb,
    "version_pathname" varchar,
    "version_route_change_reason" varchar,
    "version_route_change_decision" "enum__pages_v_version_route_change_decision",
    "version_route_change_note" varchar,
    "version_seo_title" varchar,
    "version_seo_description" varchar,
    "version_seo_open_graph_title" varchar,
    "version_seo_open_graph_description" varchar,
    "version_seo_index_intent" "enum__pages_v_version_seo_index_intent" DEFAULT 'noindex',
    "version_seo_primary_topic" varchar,
    "version_seo_search_intent" varchar,
    "version_seo_market" varchar,
    "version_seo_review_at" timestamp(3) with time zone,
    "version_page_kind" "enum__pages_v_version_page_kind",
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__pages_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "snapshot" boolean,
    "published_locale" "enum__pages_v_published_locale",
    "latest" boolean
  );

  CREATE TABLE "_pages_v_rels" (
    "id" serial PRIMARY KEY NOT NULL,
    "order" integer,
    "parent_id" integer NOT NULL,
    "path" varchar NOT NULL,
    "tours_id" integer,
    "destinations_id" integer,
    "experiences_id" integer,
    "articles_id" integer,
    "pages_id" integer
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "tours_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "destinations_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "experiences_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "articles_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "pages_id" integer;
  ALTER TABLE "tours_media_references" ADD CONSTRAINT "tours_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_contextual_links" ADD CONSTRAINT "tours_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_itinerary" ADD CONSTRAINT "tours_itinerary_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_inclusions" ADD CONSTRAINT "tours_inclusions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_exclusions" ADD CONSTRAINT "tours_exclusions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_faq" ADD CONSTRAINT "tours_faq_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_highlights" ADD CONSTRAINT "tours_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours" ADD CONSTRAINT "tours_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "tours_rels" ADD CONSTRAINT "tours_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_media_references" ADD CONSTRAINT "_tours_v_version_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_contextual_links" ADD CONSTRAINT "_tours_v_version_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_itinerary" ADD CONSTRAINT "_tours_v_version_itinerary_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_inclusions" ADD CONSTRAINT "_tours_v_version_inclusions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_exclusions" ADD CONSTRAINT "_tours_v_version_exclusions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_faq" ADD CONSTRAINT "_tours_v_version_faq_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_version_highlights" ADD CONSTRAINT "_tours_v_version_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v" ADD CONSTRAINT "_tours_v_parent_id_tours_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."tours"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_tours_v" ADD CONSTRAINT "_tours_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_tours_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_tours_v_rels" ADD CONSTRAINT "_tours_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_media_references" ADD CONSTRAINT "destinations_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_contextual_links" ADD CONSTRAINT "destinations_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_highlights" ADD CONSTRAINT "destinations_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations" ADD CONSTRAINT "destinations_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "destinations" ADD CONSTRAINT "destinations_parent_id_destinations_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."destinations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "destinations_rels" ADD CONSTRAINT "destinations_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_version_media_references" ADD CONSTRAINT "_destinations_v_version_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_destinations_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_version_contextual_links" ADD CONSTRAINT "_destinations_v_version_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_destinations_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_version_highlights" ADD CONSTRAINT "_destinations_v_version_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_destinations_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v" ADD CONSTRAINT "_destinations_v_parent_id_destinations_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."destinations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_destinations_v" ADD CONSTRAINT "_destinations_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_destinations_v" ADD CONSTRAINT "_destinations_v_version_parent_id_destinations_id_fk" FOREIGN KEY ("version_parent_id") REFERENCES "public"."destinations"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_destinations_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_destinations_v_rels" ADD CONSTRAINT "_destinations_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_media_references" ADD CONSTRAINT "experiences_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_contextual_links" ADD CONSTRAINT "experiences_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_highlights" ADD CONSTRAINT "experiences_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences" ADD CONSTRAINT "experiences_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "experiences_rels" ADD CONSTRAINT "experiences_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_version_media_references" ADD CONSTRAINT "_experiences_v_version_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_experiences_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_version_contextual_links" ADD CONSTRAINT "_experiences_v_version_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_experiences_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_version_highlights" ADD CONSTRAINT "_experiences_v_version_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_experiences_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v" ADD CONSTRAINT "_experiences_v_parent_id_experiences_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."experiences"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_experiences_v" ADD CONSTRAINT "_experiences_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_experiences_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_experiences_v_rels" ADD CONSTRAINT "_experiences_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_media_references" ADD CONSTRAINT "articles_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_contextual_links" ADD CONSTRAINT "articles_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_sources" ADD CONSTRAINT "articles_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_highlights" ADD CONSTRAINT "articles_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles" ADD CONSTRAINT "articles_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_media_references" ADD CONSTRAINT "_articles_v_version_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_contextual_links" ADD CONSTRAINT "_articles_v_version_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_sources" ADD CONSTRAINT "_articles_v_version_sources_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_version_highlights" ADD CONSTRAINT "_articles_v_version_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_parent_id_articles_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_articles_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_media_references" ADD CONSTRAINT "pages_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_contextual_links" ADD CONSTRAINT "pages_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_prose" ADD CONSTRAINT "pages_blocks_prose_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_blocks_selection" ADD CONSTRAINT "pages_blocks_selection_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_highlights" ADD CONSTRAINT "pages_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages" ADD CONSTRAINT "pages_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "pages_rels" ADD CONSTRAINT "pages_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_version_media_references" ADD CONSTRAINT "_pages_v_version_media_references_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_version_contextual_links" ADD CONSTRAINT "_pages_v_version_contextual_links_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_prose" ADD CONSTRAINT "_pages_v_blocks_prose_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_blocks_selection" ADD CONSTRAINT "_pages_v_blocks_selection_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_version_highlights" ADD CONSTRAINT "_pages_v_version_highlights_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_parent_id_pages_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."pages"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v" ADD CONSTRAINT "_pages_v_version_site_id_sites_id_fk" FOREIGN KEY ("version_site_id") REFERENCES "public"."sites"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."_pages_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_pages_v_rels" ADD CONSTRAINT "_pages_v_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "tours_media_references_order_idx" ON "tours_media_references" USING btree ("_order");
  CREATE INDEX "tours_media_references_parent_id_idx" ON "tours_media_references" USING btree ("_parent_id");
  CREATE INDEX "tours_contextual_links_order_idx" ON "tours_contextual_links" USING btree ("_order");
  CREATE INDEX "tours_contextual_links_parent_id_idx" ON "tours_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "tours_itinerary_order_idx" ON "tours_itinerary" USING btree ("_order");
  CREATE INDEX "tours_itinerary_parent_id_idx" ON "tours_itinerary" USING btree ("_parent_id");
  CREATE INDEX "tours_inclusions_order_idx" ON "tours_inclusions" USING btree ("_order");
  CREATE INDEX "tours_inclusions_parent_id_idx" ON "tours_inclusions" USING btree ("_parent_id");
  CREATE INDEX "tours_exclusions_order_idx" ON "tours_exclusions" USING btree ("_order");
  CREATE INDEX "tours_exclusions_parent_id_idx" ON "tours_exclusions" USING btree ("_parent_id");
  CREATE INDEX "tours_faq_order_idx" ON "tours_faq" USING btree ("_order");
  CREATE INDEX "tours_faq_parent_id_idx" ON "tours_faq" USING btree ("_parent_id");
  CREATE INDEX "tours_highlights_order_idx" ON "tours_highlights" USING btree ("_order");
  CREATE INDEX "tours_highlights_parent_id_idx" ON "tours_highlights" USING btree ("_parent_id");
  CREATE INDEX "tours_site_idx" ON "tours" USING btree ("site_id");
  CREATE INDEX "tours_updated_at_idx" ON "tours" USING btree ("updated_at");
  CREATE INDEX "tours_created_at_idx" ON "tours" USING btree ("created_at");
  CREATE INDEX "tours__status_idx" ON "tours" USING btree ("_status");
  CREATE INDEX "tours_rels_order_idx" ON "tours_rels" USING btree ("order");
  CREATE INDEX "tours_rels_parent_idx" ON "tours_rels" USING btree ("parent_id");
  CREATE INDEX "tours_rels_path_idx" ON "tours_rels" USING btree ("path");
  CREATE INDEX "tours_rels_tours_id_idx" ON "tours_rels" USING btree ("tours_id");
  CREATE INDEX "tours_rels_destinations_id_idx" ON "tours_rels" USING btree ("destinations_id");
  CREATE INDEX "tours_rels_experiences_id_idx" ON "tours_rels" USING btree ("experiences_id");
  CREATE INDEX "tours_rels_articles_id_idx" ON "tours_rels" USING btree ("articles_id");
  CREATE INDEX "tours_rels_pages_id_idx" ON "tours_rels" USING btree ("pages_id");
  CREATE INDEX "_tours_v_version_media_references_order_idx" ON "_tours_v_version_media_references" USING btree ("_order");
  CREATE INDEX "_tours_v_version_media_references_parent_id_idx" ON "_tours_v_version_media_references" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_version_contextual_links_order_idx" ON "_tours_v_version_contextual_links" USING btree ("_order");
  CREATE INDEX "_tours_v_version_contextual_links_parent_id_idx" ON "_tours_v_version_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_version_itinerary_order_idx" ON "_tours_v_version_itinerary" USING btree ("_order");
  CREATE INDEX "_tours_v_version_itinerary_parent_id_idx" ON "_tours_v_version_itinerary" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_version_inclusions_order_idx" ON "_tours_v_version_inclusions" USING btree ("_order");
  CREATE INDEX "_tours_v_version_inclusions_parent_id_idx" ON "_tours_v_version_inclusions" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_version_exclusions_order_idx" ON "_tours_v_version_exclusions" USING btree ("_order");
  CREATE INDEX "_tours_v_version_exclusions_parent_id_idx" ON "_tours_v_version_exclusions" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_version_faq_order_idx" ON "_tours_v_version_faq" USING btree ("_order");
  CREATE INDEX "_tours_v_version_faq_parent_id_idx" ON "_tours_v_version_faq" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_version_highlights_order_idx" ON "_tours_v_version_highlights" USING btree ("_order");
  CREATE INDEX "_tours_v_version_highlights_parent_id_idx" ON "_tours_v_version_highlights" USING btree ("_parent_id");
  CREATE INDEX "_tours_v_parent_idx" ON "_tours_v" USING btree ("parent_id");
  CREATE INDEX "_tours_v_version_version_site_idx" ON "_tours_v" USING btree ("version_site_id");
  CREATE INDEX "_tours_v_version_version_updated_at_idx" ON "_tours_v" USING btree ("version_updated_at");
  CREATE INDEX "_tours_v_version_version_created_at_idx" ON "_tours_v" USING btree ("version_created_at");
  CREATE INDEX "_tours_v_version_version__status_idx" ON "_tours_v" USING btree ("version__status");
  CREATE INDEX "_tours_v_created_at_idx" ON "_tours_v" USING btree ("created_at");
  CREATE INDEX "_tours_v_updated_at_idx" ON "_tours_v" USING btree ("updated_at");
  CREATE INDEX "_tours_v_snapshot_idx" ON "_tours_v" USING btree ("snapshot");
  CREATE INDEX "_tours_v_published_locale_idx" ON "_tours_v" USING btree ("published_locale");
  CREATE INDEX "_tours_v_latest_idx" ON "_tours_v" USING btree ("latest");
  CREATE INDEX "_tours_v_rels_order_idx" ON "_tours_v_rels" USING btree ("order");
  CREATE INDEX "_tours_v_rels_parent_idx" ON "_tours_v_rels" USING btree ("parent_id");
  CREATE INDEX "_tours_v_rels_path_idx" ON "_tours_v_rels" USING btree ("path");
  CREATE INDEX "_tours_v_rels_tours_id_idx" ON "_tours_v_rels" USING btree ("tours_id");
  CREATE INDEX "_tours_v_rels_destinations_id_idx" ON "_tours_v_rels" USING btree ("destinations_id");
  CREATE INDEX "_tours_v_rels_experiences_id_idx" ON "_tours_v_rels" USING btree ("experiences_id");
  CREATE INDEX "_tours_v_rels_articles_id_idx" ON "_tours_v_rels" USING btree ("articles_id");
  CREATE INDEX "_tours_v_rels_pages_id_idx" ON "_tours_v_rels" USING btree ("pages_id");
  CREATE INDEX "destinations_media_references_order_idx" ON "destinations_media_references" USING btree ("_order");
  CREATE INDEX "destinations_media_references_parent_id_idx" ON "destinations_media_references" USING btree ("_parent_id");
  CREATE INDEX "destinations_contextual_links_order_idx" ON "destinations_contextual_links" USING btree ("_order");
  CREATE INDEX "destinations_contextual_links_parent_id_idx" ON "destinations_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "destinations_highlights_order_idx" ON "destinations_highlights" USING btree ("_order");
  CREATE INDEX "destinations_highlights_parent_id_idx" ON "destinations_highlights" USING btree ("_parent_id");
  CREATE INDEX "destinations_site_idx" ON "destinations" USING btree ("site_id");
  CREATE INDEX "destinations_parent_idx" ON "destinations" USING btree ("parent_id");
  CREATE INDEX "destinations_updated_at_idx" ON "destinations" USING btree ("updated_at");
  CREATE INDEX "destinations_created_at_idx" ON "destinations" USING btree ("created_at");
  CREATE INDEX "destinations__status_idx" ON "destinations" USING btree ("_status");
  CREATE INDEX "destinations_rels_order_idx" ON "destinations_rels" USING btree ("order");
  CREATE INDEX "destinations_rels_parent_idx" ON "destinations_rels" USING btree ("parent_id");
  CREATE INDEX "destinations_rels_path_idx" ON "destinations_rels" USING btree ("path");
  CREATE INDEX "destinations_rels_tours_id_idx" ON "destinations_rels" USING btree ("tours_id");
  CREATE INDEX "destinations_rels_destinations_id_idx" ON "destinations_rels" USING btree ("destinations_id");
  CREATE INDEX "destinations_rels_experiences_id_idx" ON "destinations_rels" USING btree ("experiences_id");
  CREATE INDEX "destinations_rels_articles_id_idx" ON "destinations_rels" USING btree ("articles_id");
  CREATE INDEX "destinations_rels_pages_id_idx" ON "destinations_rels" USING btree ("pages_id");
  CREATE INDEX "_destinations_v_version_media_references_order_idx" ON "_destinations_v_version_media_references" USING btree ("_order");
  CREATE INDEX "_destinations_v_version_media_references_parent_id_idx" ON "_destinations_v_version_media_references" USING btree ("_parent_id");
  CREATE INDEX "_destinations_v_version_contextual_links_order_idx" ON "_destinations_v_version_contextual_links" USING btree ("_order");
  CREATE INDEX "_destinations_v_version_contextual_links_parent_id_idx" ON "_destinations_v_version_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "_destinations_v_version_highlights_order_idx" ON "_destinations_v_version_highlights" USING btree ("_order");
  CREATE INDEX "_destinations_v_version_highlights_parent_id_idx" ON "_destinations_v_version_highlights" USING btree ("_parent_id");
  CREATE INDEX "_destinations_v_parent_idx" ON "_destinations_v" USING btree ("parent_id");
  CREATE INDEX "_destinations_v_version_version_site_idx" ON "_destinations_v" USING btree ("version_site_id");
  CREATE INDEX "_destinations_v_version_version_parent_idx" ON "_destinations_v" USING btree ("version_parent_id");
  CREATE INDEX "_destinations_v_version_version_updated_at_idx" ON "_destinations_v" USING btree ("version_updated_at");
  CREATE INDEX "_destinations_v_version_version_created_at_idx" ON "_destinations_v" USING btree ("version_created_at");
  CREATE INDEX "_destinations_v_version_version__status_idx" ON "_destinations_v" USING btree ("version__status");
  CREATE INDEX "_destinations_v_created_at_idx" ON "_destinations_v" USING btree ("created_at");
  CREATE INDEX "_destinations_v_updated_at_idx" ON "_destinations_v" USING btree ("updated_at");
  CREATE INDEX "_destinations_v_snapshot_idx" ON "_destinations_v" USING btree ("snapshot");
  CREATE INDEX "_destinations_v_published_locale_idx" ON "_destinations_v" USING btree ("published_locale");
  CREATE INDEX "_destinations_v_latest_idx" ON "_destinations_v" USING btree ("latest");
  CREATE INDEX "_destinations_v_rels_order_idx" ON "_destinations_v_rels" USING btree ("order");
  CREATE INDEX "_destinations_v_rels_parent_idx" ON "_destinations_v_rels" USING btree ("parent_id");
  CREATE INDEX "_destinations_v_rels_path_idx" ON "_destinations_v_rels" USING btree ("path");
  CREATE INDEX "_destinations_v_rels_tours_id_idx" ON "_destinations_v_rels" USING btree ("tours_id");
  CREATE INDEX "_destinations_v_rels_destinations_id_idx" ON "_destinations_v_rels" USING btree ("destinations_id");
  CREATE INDEX "_destinations_v_rels_experiences_id_idx" ON "_destinations_v_rels" USING btree ("experiences_id");
  CREATE INDEX "_destinations_v_rels_articles_id_idx" ON "_destinations_v_rels" USING btree ("articles_id");
  CREATE INDEX "_destinations_v_rels_pages_id_idx" ON "_destinations_v_rels" USING btree ("pages_id");
  CREATE INDEX "experiences_media_references_order_idx" ON "experiences_media_references" USING btree ("_order");
  CREATE INDEX "experiences_media_references_parent_id_idx" ON "experiences_media_references" USING btree ("_parent_id");
  CREATE INDEX "experiences_contextual_links_order_idx" ON "experiences_contextual_links" USING btree ("_order");
  CREATE INDEX "experiences_contextual_links_parent_id_idx" ON "experiences_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "experiences_highlights_order_idx" ON "experiences_highlights" USING btree ("_order");
  CREATE INDEX "experiences_highlights_parent_id_idx" ON "experiences_highlights" USING btree ("_parent_id");
  CREATE INDEX "experiences_site_idx" ON "experiences" USING btree ("site_id");
  CREATE INDEX "experiences_updated_at_idx" ON "experiences" USING btree ("updated_at");
  CREATE INDEX "experiences_created_at_idx" ON "experiences" USING btree ("created_at");
  CREATE INDEX "experiences__status_idx" ON "experiences" USING btree ("_status");
  CREATE INDEX "experiences_rels_order_idx" ON "experiences_rels" USING btree ("order");
  CREATE INDEX "experiences_rels_parent_idx" ON "experiences_rels" USING btree ("parent_id");
  CREATE INDEX "experiences_rels_path_idx" ON "experiences_rels" USING btree ("path");
  CREATE INDEX "experiences_rels_tours_id_idx" ON "experiences_rels" USING btree ("tours_id");
  CREATE INDEX "experiences_rels_destinations_id_idx" ON "experiences_rels" USING btree ("destinations_id");
  CREATE INDEX "experiences_rels_experiences_id_idx" ON "experiences_rels" USING btree ("experiences_id");
  CREATE INDEX "experiences_rels_articles_id_idx" ON "experiences_rels" USING btree ("articles_id");
  CREATE INDEX "experiences_rels_pages_id_idx" ON "experiences_rels" USING btree ("pages_id");
  CREATE INDEX "_experiences_v_version_media_references_order_idx" ON "_experiences_v_version_media_references" USING btree ("_order");
  CREATE INDEX "_experiences_v_version_media_references_parent_id_idx" ON "_experiences_v_version_media_references" USING btree ("_parent_id");
  CREATE INDEX "_experiences_v_version_contextual_links_order_idx" ON "_experiences_v_version_contextual_links" USING btree ("_order");
  CREATE INDEX "_experiences_v_version_contextual_links_parent_id_idx" ON "_experiences_v_version_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "_experiences_v_version_highlights_order_idx" ON "_experiences_v_version_highlights" USING btree ("_order");
  CREATE INDEX "_experiences_v_version_highlights_parent_id_idx" ON "_experiences_v_version_highlights" USING btree ("_parent_id");
  CREATE INDEX "_experiences_v_parent_idx" ON "_experiences_v" USING btree ("parent_id");
  CREATE INDEX "_experiences_v_version_version_site_idx" ON "_experiences_v" USING btree ("version_site_id");
  CREATE INDEX "_experiences_v_version_version_updated_at_idx" ON "_experiences_v" USING btree ("version_updated_at");
  CREATE INDEX "_experiences_v_version_version_created_at_idx" ON "_experiences_v" USING btree ("version_created_at");
  CREATE INDEX "_experiences_v_version_version__status_idx" ON "_experiences_v" USING btree ("version__status");
  CREATE INDEX "_experiences_v_created_at_idx" ON "_experiences_v" USING btree ("created_at");
  CREATE INDEX "_experiences_v_updated_at_idx" ON "_experiences_v" USING btree ("updated_at");
  CREATE INDEX "_experiences_v_snapshot_idx" ON "_experiences_v" USING btree ("snapshot");
  CREATE INDEX "_experiences_v_published_locale_idx" ON "_experiences_v" USING btree ("published_locale");
  CREATE INDEX "_experiences_v_latest_idx" ON "_experiences_v" USING btree ("latest");
  CREATE INDEX "_experiences_v_rels_order_idx" ON "_experiences_v_rels" USING btree ("order");
  CREATE INDEX "_experiences_v_rels_parent_idx" ON "_experiences_v_rels" USING btree ("parent_id");
  CREATE INDEX "_experiences_v_rels_path_idx" ON "_experiences_v_rels" USING btree ("path");
  CREATE INDEX "_experiences_v_rels_tours_id_idx" ON "_experiences_v_rels" USING btree ("tours_id");
  CREATE INDEX "_experiences_v_rels_destinations_id_idx" ON "_experiences_v_rels" USING btree ("destinations_id");
  CREATE INDEX "_experiences_v_rels_experiences_id_idx" ON "_experiences_v_rels" USING btree ("experiences_id");
  CREATE INDEX "_experiences_v_rels_articles_id_idx" ON "_experiences_v_rels" USING btree ("articles_id");
  CREATE INDEX "_experiences_v_rels_pages_id_idx" ON "_experiences_v_rels" USING btree ("pages_id");
  CREATE INDEX "articles_media_references_order_idx" ON "articles_media_references" USING btree ("_order");
  CREATE INDEX "articles_media_references_parent_id_idx" ON "articles_media_references" USING btree ("_parent_id");
  CREATE INDEX "articles_contextual_links_order_idx" ON "articles_contextual_links" USING btree ("_order");
  CREATE INDEX "articles_contextual_links_parent_id_idx" ON "articles_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "articles_sources_order_idx" ON "articles_sources" USING btree ("_order");
  CREATE INDEX "articles_sources_parent_id_idx" ON "articles_sources" USING btree ("_parent_id");
  CREATE INDEX "articles_highlights_order_idx" ON "articles_highlights" USING btree ("_order");
  CREATE INDEX "articles_highlights_parent_id_idx" ON "articles_highlights" USING btree ("_parent_id");
  CREATE INDEX "articles_site_idx" ON "articles" USING btree ("site_id");
  CREATE INDEX "articles_updated_at_idx" ON "articles" USING btree ("updated_at");
  CREATE INDEX "articles_created_at_idx" ON "articles" USING btree ("created_at");
  CREATE INDEX "articles__status_idx" ON "articles" USING btree ("_status");
  CREATE INDEX "articles_rels_order_idx" ON "articles_rels" USING btree ("order");
  CREATE INDEX "articles_rels_parent_idx" ON "articles_rels" USING btree ("parent_id");
  CREATE INDEX "articles_rels_path_idx" ON "articles_rels" USING btree ("path");
  CREATE INDEX "articles_rels_tours_id_idx" ON "articles_rels" USING btree ("tours_id");
  CREATE INDEX "articles_rels_destinations_id_idx" ON "articles_rels" USING btree ("destinations_id");
  CREATE INDEX "articles_rels_experiences_id_idx" ON "articles_rels" USING btree ("experiences_id");
  CREATE INDEX "articles_rels_articles_id_idx" ON "articles_rels" USING btree ("articles_id");
  CREATE INDEX "articles_rels_pages_id_idx" ON "articles_rels" USING btree ("pages_id");
  CREATE INDEX "_articles_v_version_media_references_order_idx" ON "_articles_v_version_media_references" USING btree ("_order");
  CREATE INDEX "_articles_v_version_media_references_parent_id_idx" ON "_articles_v_version_media_references" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_contextual_links_order_idx" ON "_articles_v_version_contextual_links" USING btree ("_order");
  CREATE INDEX "_articles_v_version_contextual_links_parent_id_idx" ON "_articles_v_version_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_sources_order_idx" ON "_articles_v_version_sources" USING btree ("_order");
  CREATE INDEX "_articles_v_version_sources_parent_id_idx" ON "_articles_v_version_sources" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_version_highlights_order_idx" ON "_articles_v_version_highlights" USING btree ("_order");
  CREATE INDEX "_articles_v_version_highlights_parent_id_idx" ON "_articles_v_version_highlights" USING btree ("_parent_id");
  CREATE INDEX "_articles_v_parent_idx" ON "_articles_v" USING btree ("parent_id");
  CREATE INDEX "_articles_v_version_version_site_idx" ON "_articles_v" USING btree ("version_site_id");
  CREATE INDEX "_articles_v_version_version_updated_at_idx" ON "_articles_v" USING btree ("version_updated_at");
  CREATE INDEX "_articles_v_version_version_created_at_idx" ON "_articles_v" USING btree ("version_created_at");
  CREATE INDEX "_articles_v_version_version__status_idx" ON "_articles_v" USING btree ("version__status");
  CREATE INDEX "_articles_v_created_at_idx" ON "_articles_v" USING btree ("created_at");
  CREATE INDEX "_articles_v_updated_at_idx" ON "_articles_v" USING btree ("updated_at");
  CREATE INDEX "_articles_v_snapshot_idx" ON "_articles_v" USING btree ("snapshot");
  CREATE INDEX "_articles_v_published_locale_idx" ON "_articles_v" USING btree ("published_locale");
  CREATE INDEX "_articles_v_latest_idx" ON "_articles_v" USING btree ("latest");
  CREATE INDEX "_articles_v_rels_order_idx" ON "_articles_v_rels" USING btree ("order");
  CREATE INDEX "_articles_v_rels_parent_idx" ON "_articles_v_rels" USING btree ("parent_id");
  CREATE INDEX "_articles_v_rels_path_idx" ON "_articles_v_rels" USING btree ("path");
  CREATE INDEX "_articles_v_rels_tours_id_idx" ON "_articles_v_rels" USING btree ("tours_id");
  CREATE INDEX "_articles_v_rels_destinations_id_idx" ON "_articles_v_rels" USING btree ("destinations_id");
  CREATE INDEX "_articles_v_rels_experiences_id_idx" ON "_articles_v_rels" USING btree ("experiences_id");
  CREATE INDEX "_articles_v_rels_articles_id_idx" ON "_articles_v_rels" USING btree ("articles_id");
  CREATE INDEX "_articles_v_rels_pages_id_idx" ON "_articles_v_rels" USING btree ("pages_id");
  CREATE INDEX "pages_media_references_order_idx" ON "pages_media_references" USING btree ("_order");
  CREATE INDEX "pages_media_references_parent_id_idx" ON "pages_media_references" USING btree ("_parent_id");
  CREATE INDEX "pages_contextual_links_order_idx" ON "pages_contextual_links" USING btree ("_order");
  CREATE INDEX "pages_contextual_links_parent_id_idx" ON "pages_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_prose_order_idx" ON "pages_blocks_prose" USING btree ("_order");
  CREATE INDEX "pages_blocks_prose_parent_id_idx" ON "pages_blocks_prose" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_prose_path_idx" ON "pages_blocks_prose" USING btree ("_path");
  CREATE INDEX "pages_blocks_selection_order_idx" ON "pages_blocks_selection" USING btree ("_order");
  CREATE INDEX "pages_blocks_selection_parent_id_idx" ON "pages_blocks_selection" USING btree ("_parent_id");
  CREATE INDEX "pages_blocks_selection_path_idx" ON "pages_blocks_selection" USING btree ("_path");
  CREATE INDEX "pages_highlights_order_idx" ON "pages_highlights" USING btree ("_order");
  CREATE INDEX "pages_highlights_parent_id_idx" ON "pages_highlights" USING btree ("_parent_id");
  CREATE INDEX "pages_site_idx" ON "pages" USING btree ("site_id");
  CREATE INDEX "pages_updated_at_idx" ON "pages" USING btree ("updated_at");
  CREATE INDEX "pages_created_at_idx" ON "pages" USING btree ("created_at");
  CREATE INDEX "pages__status_idx" ON "pages" USING btree ("_status");
  CREATE INDEX "pages_rels_order_idx" ON "pages_rels" USING btree ("order");
  CREATE INDEX "pages_rels_parent_idx" ON "pages_rels" USING btree ("parent_id");
  CREATE INDEX "pages_rels_path_idx" ON "pages_rels" USING btree ("path");
  CREATE INDEX "pages_rels_tours_id_idx" ON "pages_rels" USING btree ("tours_id");
  CREATE INDEX "pages_rels_destinations_id_idx" ON "pages_rels" USING btree ("destinations_id");
  CREATE INDEX "pages_rels_experiences_id_idx" ON "pages_rels" USING btree ("experiences_id");
  CREATE INDEX "pages_rels_articles_id_idx" ON "pages_rels" USING btree ("articles_id");
  CREATE INDEX "pages_rels_pages_id_idx" ON "pages_rels" USING btree ("pages_id");
  CREATE INDEX "_pages_v_version_media_references_order_idx" ON "_pages_v_version_media_references" USING btree ("_order");
  CREATE INDEX "_pages_v_version_media_references_parent_id_idx" ON "_pages_v_version_media_references" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_version_contextual_links_order_idx" ON "_pages_v_version_contextual_links" USING btree ("_order");
  CREATE INDEX "_pages_v_version_contextual_links_parent_id_idx" ON "_pages_v_version_contextual_links" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_prose_order_idx" ON "_pages_v_blocks_prose" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_prose_parent_id_idx" ON "_pages_v_blocks_prose" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_prose_path_idx" ON "_pages_v_blocks_prose" USING btree ("_path");
  CREATE INDEX "_pages_v_blocks_selection_order_idx" ON "_pages_v_blocks_selection" USING btree ("_order");
  CREATE INDEX "_pages_v_blocks_selection_parent_id_idx" ON "_pages_v_blocks_selection" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_blocks_selection_path_idx" ON "_pages_v_blocks_selection" USING btree ("_path");
  CREATE INDEX "_pages_v_version_highlights_order_idx" ON "_pages_v_version_highlights" USING btree ("_order");
  CREATE INDEX "_pages_v_version_highlights_parent_id_idx" ON "_pages_v_version_highlights" USING btree ("_parent_id");
  CREATE INDEX "_pages_v_parent_idx" ON "_pages_v" USING btree ("parent_id");
  CREATE INDEX "_pages_v_version_version_site_idx" ON "_pages_v" USING btree ("version_site_id");
  CREATE INDEX "_pages_v_version_version_updated_at_idx" ON "_pages_v" USING btree ("version_updated_at");
  CREATE INDEX "_pages_v_version_version_created_at_idx" ON "_pages_v" USING btree ("version_created_at");
  CREATE INDEX "_pages_v_version_version__status_idx" ON "_pages_v" USING btree ("version__status");
  CREATE INDEX "_pages_v_created_at_idx" ON "_pages_v" USING btree ("created_at");
  CREATE INDEX "_pages_v_updated_at_idx" ON "_pages_v" USING btree ("updated_at");
  CREATE INDEX "_pages_v_snapshot_idx" ON "_pages_v" USING btree ("snapshot");
  CREATE INDEX "_pages_v_published_locale_idx" ON "_pages_v" USING btree ("published_locale");
  CREATE INDEX "_pages_v_latest_idx" ON "_pages_v" USING btree ("latest");
  CREATE INDEX "_pages_v_rels_order_idx" ON "_pages_v_rels" USING btree ("order");
  CREATE INDEX "_pages_v_rels_parent_idx" ON "_pages_v_rels" USING btree ("parent_id");
  CREATE INDEX "_pages_v_rels_path_idx" ON "_pages_v_rels" USING btree ("path");
  CREATE INDEX "_pages_v_rels_tours_id_idx" ON "_pages_v_rels" USING btree ("tours_id");
  CREATE INDEX "_pages_v_rels_destinations_id_idx" ON "_pages_v_rels" USING btree ("destinations_id");
  CREATE INDEX "_pages_v_rels_experiences_id_idx" ON "_pages_v_rels" USING btree ("experiences_id");
  CREATE INDEX "_pages_v_rels_articles_id_idx" ON "_pages_v_rels" USING btree ("articles_id");
  CREATE INDEX "_pages_v_rels_pages_id_idx" ON "_pages_v_rels" USING btree ("pages_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tours_fk" FOREIGN KEY ("tours_id") REFERENCES "public"."tours"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_destinations_fk" FOREIGN KEY ("destinations_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_experiences_fk" FOREIGN KEY ("experiences_id") REFERENCES "public"."experiences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_articles_fk" FOREIGN KEY ("articles_id") REFERENCES "public"."articles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_pages_fk" FOREIGN KEY ("pages_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_tours_id_idx" ON "payload_locked_documents_rels" USING btree ("tours_id");
  CREATE INDEX "payload_locked_documents_rels_destinations_id_idx" ON "payload_locked_documents_rels" USING btree ("destinations_id");
  CREATE INDEX "payload_locked_documents_rels_experiences_id_idx" ON "payload_locked_documents_rels" USING btree ("experiences_id");
  CREATE INDEX "payload_locked_documents_rels_articles_id_idx" ON "payload_locked_documents_rels" USING btree ("articles_id");
  CREATE INDEX "payload_locked_documents_rels_pages_id_idx" ON "payload_locked_documents_rels" USING btree ("pages_id");`)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  await assertDisposableDown(db)
  await db.execute(sql`
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_tours_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_destinations_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_experiences_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_articles_fk";
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_pages_fk";
   ALTER TABLE "tours_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_itinerary" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_inclusions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_exclusions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_faq" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "tours_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_itinerary" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_inclusions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_exclusions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_faq" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_version_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_tours_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "destinations_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "destinations_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "destinations_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "destinations" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "destinations_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_destinations_v_version_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_destinations_v_version_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_destinations_v_version_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_destinations_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_destinations_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "experiences_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "experiences_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "experiences_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "experiences" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "experiences_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_experiences_v_version_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_experiences_v_version_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_experiences_v_version_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_experiences_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_experiences_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "articles_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "articles_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "articles_sources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "articles_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "articles" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "articles_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_sources" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_version_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_articles_v_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_prose" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_blocks_selection" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "pages_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_version_media_references" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_version_contextual_links" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_prose" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_blocks_selection" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_version_highlights" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "_pages_v_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "tours_media_references" CASCADE;
  DROP TABLE "tours_contextual_links" CASCADE;
  DROP TABLE "tours_itinerary" CASCADE;
  DROP TABLE "tours_inclusions" CASCADE;
  DROP TABLE "tours_exclusions" CASCADE;
  DROP TABLE "tours_faq" CASCADE;
  DROP TABLE "tours_highlights" CASCADE;
  DROP TABLE "tours" CASCADE;
  DROP TABLE "tours_rels" CASCADE;
  DROP TABLE "_tours_v_version_media_references" CASCADE;
  DROP TABLE "_tours_v_version_contextual_links" CASCADE;
  DROP TABLE "_tours_v_version_itinerary" CASCADE;
  DROP TABLE "_tours_v_version_inclusions" CASCADE;
  DROP TABLE "_tours_v_version_exclusions" CASCADE;
  DROP TABLE "_tours_v_version_faq" CASCADE;
  DROP TABLE "_tours_v_version_highlights" CASCADE;
  DROP TABLE "_tours_v" CASCADE;
  DROP TABLE "_tours_v_rels" CASCADE;
  DROP TABLE "destinations_media_references" CASCADE;
  DROP TABLE "destinations_contextual_links" CASCADE;
  DROP TABLE "destinations_highlights" CASCADE;
  DROP TABLE "destinations" CASCADE;
  DROP TABLE "destinations_rels" CASCADE;
  DROP TABLE "_destinations_v_version_media_references" CASCADE;
  DROP TABLE "_destinations_v_version_contextual_links" CASCADE;
  DROP TABLE "_destinations_v_version_highlights" CASCADE;
  DROP TABLE "_destinations_v" CASCADE;
  DROP TABLE "_destinations_v_rels" CASCADE;
  DROP TABLE "experiences_media_references" CASCADE;
  DROP TABLE "experiences_contextual_links" CASCADE;
  DROP TABLE "experiences_highlights" CASCADE;
  DROP TABLE "experiences" CASCADE;
  DROP TABLE "experiences_rels" CASCADE;
  DROP TABLE "_experiences_v_version_media_references" CASCADE;
  DROP TABLE "_experiences_v_version_contextual_links" CASCADE;
  DROP TABLE "_experiences_v_version_highlights" CASCADE;
  DROP TABLE "_experiences_v" CASCADE;
  DROP TABLE "_experiences_v_rels" CASCADE;
  DROP TABLE "articles_media_references" CASCADE;
  DROP TABLE "articles_contextual_links" CASCADE;
  DROP TABLE "articles_sources" CASCADE;
  DROP TABLE "articles_highlights" CASCADE;
  DROP TABLE "articles" CASCADE;
  DROP TABLE "articles_rels" CASCADE;
  DROP TABLE "_articles_v_version_media_references" CASCADE;
  DROP TABLE "_articles_v_version_contextual_links" CASCADE;
  DROP TABLE "_articles_v_version_sources" CASCADE;
  DROP TABLE "_articles_v_version_highlights" CASCADE;
  DROP TABLE "_articles_v" CASCADE;
  DROP TABLE "_articles_v_rels" CASCADE;
  DROP TABLE "pages_media_references" CASCADE;
  DROP TABLE "pages_contextual_links" CASCADE;
  DROP TABLE "pages_blocks_prose" CASCADE;
  DROP TABLE "pages_blocks_selection" CASCADE;
  DROP TABLE "pages_highlights" CASCADE;
  DROP TABLE "pages" CASCADE;
  DROP TABLE "pages_rels" CASCADE;
  DROP TABLE "_pages_v_version_media_references" CASCADE;
  DROP TABLE "_pages_v_version_contextual_links" CASCADE;
  DROP TABLE "_pages_v_blocks_prose" CASCADE;
  DROP TABLE "_pages_v_blocks_selection" CASCADE;
  DROP TABLE "_pages_v_version_highlights" CASCADE;
  DROP TABLE "_pages_v" CASCADE;
  DROP TABLE "_pages_v_rels" CASCADE;





  DROP INDEX "payload_locked_documents_rels_tours_id_idx";
  DROP INDEX "payload_locked_documents_rels_destinations_id_idx";
  DROP INDEX "payload_locked_documents_rels_experiences_id_idx";
  DROP INDEX "payload_locked_documents_rels_articles_id_idx";
  DROP INDEX "payload_locked_documents_rels_pages_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "tours_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "destinations_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "experiences_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "articles_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "pages_id";
  DROP TYPE "public"."enum_tours_media_references_usage";
  DROP TYPE "public"."enum_tours_route_change_decision";
  DROP TYPE "public"."enum_tours_seo_index_intent";
  DROP TYPE "public"."enum_tours_difficulty";
  DROP TYPE "public"."enum_tours_status";
  DROP TYPE "public"."enum__tours_v_version_media_references_usage";
  DROP TYPE "public"."enum__tours_v_version_route_change_decision";
  DROP TYPE "public"."enum__tours_v_version_seo_index_intent";
  DROP TYPE "public"."enum__tours_v_version_difficulty";
  DROP TYPE "public"."enum__tours_v_version_status";
  DROP TYPE "public"."enum__tours_v_published_locale";
  DROP TYPE "public"."enum_destinations_media_references_usage";
  DROP TYPE "public"."enum_destinations_route_change_decision";
  DROP TYPE "public"."enum_destinations_seo_index_intent";
  DROP TYPE "public"."enum_destinations_status";
  DROP TYPE "public"."enum__destinations_v_version_media_references_usage";
  DROP TYPE "public"."enum__destinations_v_version_route_change_decision";
  DROP TYPE "public"."enum__destinations_v_version_seo_index_intent";
  DROP TYPE "public"."enum__destinations_v_version_status";
  DROP TYPE "public"."enum__destinations_v_published_locale";
  DROP TYPE "public"."enum_experiences_media_references_usage";
  DROP TYPE "public"."enum_experiences_route_change_decision";
  DROP TYPE "public"."enum_experiences_seo_index_intent";
  DROP TYPE "public"."enum_experiences_status";
  DROP TYPE "public"."enum__experiences_v_version_media_references_usage";
  DROP TYPE "public"."enum__experiences_v_version_route_change_decision";
  DROP TYPE "public"."enum__experiences_v_version_seo_index_intent";
  DROP TYPE "public"."enum__experiences_v_version_status";
  DROP TYPE "public"."enum__experiences_v_published_locale";
  DROP TYPE "public"."enum_articles_media_references_usage";
  DROP TYPE "public"."enum_articles_route_change_decision";
  DROP TYPE "public"."enum_articles_seo_index_intent";
  DROP TYPE "public"."enum_articles_editorial_kind";
  DROP TYPE "public"."enum_articles_status";
  DROP TYPE "public"."enum__articles_v_version_media_references_usage";
  DROP TYPE "public"."enum__articles_v_version_route_change_decision";
  DROP TYPE "public"."enum__articles_v_version_seo_index_intent";
  DROP TYPE "public"."enum__articles_v_version_editorial_kind";
  DROP TYPE "public"."enum__articles_v_version_status";
  DROP TYPE "public"."enum__articles_v_published_locale";
  DROP TYPE "public"."enum_pages_media_references_usage";
  DROP TYPE "public"."enum_pages_route_change_decision";
  DROP TYPE "public"."enum_pages_seo_index_intent";
  DROP TYPE "public"."enum_pages_page_kind";
  DROP TYPE "public"."enum_pages_status";
  DROP TYPE "public"."enum__pages_v_version_media_references_usage";
  DROP TYPE "public"."enum__pages_v_version_route_change_decision";
  DROP TYPE "public"."enum__pages_v_version_seo_index_intent";
  DROP TYPE "public"."enum__pages_v_version_page_kind";
  DROP TYPE "public"."enum__pages_v_version_status";
  DROP TYPE "public"."enum__pages_v_published_locale";`)
}
