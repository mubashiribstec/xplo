import type { Metadata } from "next";
import Link from "next/link";
import { Prisma } from "@prisma/client";
import JobCard from "@/components/shared/JobCard";
import { prisma } from "@/lib/prisma";
import { searchClient } from "@/core/search/postgres";
import { encodeCursor } from "@/core/search/query";
import type { JobHit } from "@/core/search/postgres";
import SaveSearchButton from "@/components/shared/SaveSearchButton";
import { getSession } from "@/core/auth/session";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("jobs");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    openGraph: { title: t("metaTitle"), description: t("metaDescription"), type: "website" },
    alternates: { canonical: "/jobs" },
  };
}

interface SearchParams {
  regionSlug?: string;
  remoteType?: string;
  employmentType?: string;
  experienceLevel?: string;
  minSalary?: string;
  maxSalary?: string;
  keyword?: string;
  sort?: string;
  page?: string;
  verified?: string;
}

const REMOTE_TYPES = ["All", "ONSITE", "HYBRID", "REMOTE"] as const;
const REMOTE_LABEL_KEYS = { All: "all", ONSITE: "onsite", HYBRID: "hybrid", REMOTE: "remote" } as const;
const EMPLOYMENT_TYPES = ["All", "FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "FREELANCE"] as const;
const EMPLOYMENT_LABEL_KEYS = {
  All: "all",
  FULL_TIME: "fullTime",
  PART_TIME: "partTime",
  CONTRACT: "contract",
  INTERNSHIP: "internship",
  FREELANCE: "freelance",
} as const;
const EXPERIENCE_LEVELS = ["All", "ENTRY", "MID", "SENIOR", "LEAD"] as const;
const EXPERIENCE_LABEL_KEYS = { All: "all", ENTRY: "entry", MID: "mid", SENIOR: "senior", LEAD: "lead" } as const;
const SORT_OPTIONS = [
  { key: "newest", label: "sortNewest" },
  { key: "relevance", label: "sortRelevance" },
  { key: "salary_asc", label: "sortSalaryAsc" },
  { key: "salary_desc", label: "sortSalaryDesc" },
] as const;

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // Everything that doesn't depend on another query runs at once: this page
  // used to wait on five round trips in a row, which is slow against a
  // remote database.
  const [sp, session, t, regions] = await Promise.all([
    searchParams,
    getSession(),
    getTranslations("jobs"),
    prisma.region.findMany({
      select: { id: true, name: true, slug: true, city: true },
      orderBy: [{ city: "asc" }, { name: "asc" }],
    }),
  ]);
  const sessionUser = session?.user as { role?: string; id?: string } | undefined;
  const isAuthenticated = !!sessionUser;
  // Anyone may start a job post; visitors sign in first and come back to the form.
  const postJobHref = isAuthenticated ? "/me/employer/jobs/new" : "/login?callbackUrl=/me/employer/jobs/new";
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const limit = 20;

  const regionId = sp.regionSlug ? regions.find((r) => r.slug === sp.regionSlug)?.id : undefined;

  const filters: Record<string, unknown> = {};
  if (regionId) filters.regionId = regionId;
  if (sp.remoteType && sp.remoteType !== "All") filters.remoteType = sp.remoteType.toUpperCase();
  if (sp.employmentType && sp.employmentType !== "All") filters.employmentType = sp.employmentType;
  if (sp.experienceLevel && sp.experienceLevel !== "All") filters.experienceLevel = sp.experienceLevel;
  if (sp.minSalary) filters.salaryMin = parseInt(sp.minSalary, 10);
  if (sp.maxSalary) filters.salaryMax = parseInt(sp.maxSalary, 10);
  if (sp.verified === "true") filters.verified = true;

  const VALID_SORTS = ["relevance", "newest", "salary_asc", "salary_desc"] as const;
  type JobSort = typeof VALID_SORTS[number];
  const sort: JobSort = (VALID_SORTS as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as JobSort) : "newest";
  const cursor = page > 1 ? encodeCursor((page - 1) * limit) : undefined;

  // Count with the same rules as the search: active and not past its expiry date.
  const countWhere: Record<string, unknown> = {
    status: "ACTIVE",
    OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
  };
  if (regionId) countWhere.regionId = regionId;
  if (sp.remoteType && sp.remoteType !== "All") countWhere.remoteType = sp.remoteType.toUpperCase();
  if (sp.employmentType && sp.employmentType !== "All") countWhere.employmentType = sp.employmentType;
  if (sp.experienceLevel && sp.experienceLevel !== "All") countWhere.experienceLevel = sp.experienceLevel;
  if (sp.keyword) countWhere.title = { contains: sp.keyword, mode: "insensitive" };
  if (sp.verified === "true") countWhere.company = { verifiedEmployer: true };
  if (sp.minSalary || sp.maxSalary) {
    const salaryFilter: Record<string, number> = {};
    if (sp.minSalary) salaryFilter.gte = parseInt(sp.minSalary, 10);
    if (sp.maxSalary) salaryFilter.lte = parseInt(sp.maxSalary, 10);
    countWhere.salaryMin = salaryFilter;
  }

  const [result, total] = await Promise.all([
    searchClient.search<JobHit>({
      vertical: "jobs",
      query: sp.keyword ?? "",
      filters,
      sort,
      cursor,
      limit,
    }),
    prisma.jobPosting.count({ where: countWhere as Prisma.JobPostingWhereInput }),
  ]);

  const pages = Math.ceil(total / limit);

  // Which of these jobs the signed-in user has saved
  let favouritedIds = new Set<string>();
  if (sessionUser?.id && result.hits.length > 0) {
    const favRows = await prisma.jobFavourite.findMany({
      where: { userId: sessionUser.id, jobPostingId: { in: result.hits.map((h) => h.id) } },
      select: { jobPostingId: true },
    });
    favouritedIds = new Set(favRows.map((f) => f.jobPostingId));
  }

  // Location select: cities in order, each with its areas.
  const regionsByCity = new Map<string, typeof regions>();
  for (const r of regions) {
    const list = regionsByCity.get(r.city) ?? [];
    list.push(r);
    regionsByCity.set(r.city, list);
  }

  // Map JobHit to the shape JobCard expects
  const jobs = result.hits.map((hit) => ({
    id: hit.id,
    title: hit.title,
    remoteType: hit.remoteType,
    salaryMin: hit.salaryMin ?? null,
    salaryMax: hit.salaryMax ?? null,
    currency: hit.currency,
    createdAt: hit.createdAt instanceof Date ? hit.createdAt.toISOString() : String(hit.createdAt),
    company: {
      id: hit.companyId,
      name: hit.companyName,
      verifiedEmployer: hit.verifiedEmployer,
    },
    region: { name: hit.regionName, city: hit.regionCity },
  }));

  const spRecord: Record<string, string> = {};
  if (sp.regionSlug) spRecord.regionSlug = sp.regionSlug;
  if (sp.remoteType) spRecord.remoteType = sp.remoteType;
  if (sp.employmentType) spRecord.employmentType = sp.employmentType;
  if (sp.experienceLevel) spRecord.experienceLevel = sp.experienceLevel;
  if (sp.minSalary) spRecord.minSalary = sp.minSalary;
  if (sp.maxSalary) spRecord.maxSalary = sp.maxSalary;
  if (sp.keyword) spRecord.keyword = sp.keyword;
  if (sp.sort) spRecord.sort = sp.sort;
  if (sp.verified) spRecord.verified = sp.verified;

  const activeSort = sp.sort ?? "newest";

  return (
    <main style={{ minHeight: "100vh" }}>
      {/* Hero header */}
      <div
        className="aurora"
        style={{
          borderBottom: "1px solid var(--glass-border)",
          padding: "40px 0 28px",
        }}
      >
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 clamp(16px, 4vw, 24px)" }}>
          <p
            style={{
              fontFamily: "var(--body)",
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "var(--clay-text)",
              marginBottom: 8,
            }}
          >
            {t("eyebrow")}
          </p>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h1
                style={{
                  fontFamily: "var(--display)",
                  fontWeight: 800,
                  fontSize: "clamp(28px, 5vw, 36px)",
                  color: "var(--ink)",
                  lineHeight: 1.1,
                  margin: 0,
                }}
              >
                {t("title")}
              </h1>
              <p style={{ fontFamily: "var(--body)", fontSize: 15, color: "var(--ink-soft)", marginTop: 8 }}>
                {t("count", { count: total })}
              </p>
            </div>
            {(
              <Link
                href={postJobHref}
                data-testid="post-job"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "10px 20px",
                  background: "var(--clay)",
                  color: "var(--on-accent)",
                  border: "none",
                  borderRadius: 10,
                  fontSize: 14,
                  fontWeight: 600,
                  fontFamily: "var(--body)",
                  textDecoration: "none",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                {t("postJob")}
              </Link>
            )}
          </div>

          {/* Search + filter bar */}
          <form
            method="GET"
            action="/jobs"
            style={{
              marginTop: 20,
              display: "flex",
              gap: 10,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <div style={{ position: "relative", flex: "1 1 240px", minWidth: 180 }}>
              <svg
                style={{ position: "absolute", insetInlineStart: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
                width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--ink-faint)" strokeWidth="2"
              >
                <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
              </svg>
              <input
                type="search"
                name="keyword"
                defaultValue={sp.keyword ?? ""}
                aria-label={t("searchLabel")}
                placeholder={t("searchPlaceholder")}
                style={{
                  width: "100%",
                  paddingInlineStart: 38,
                  paddingInlineEnd: 14,
                  paddingTop: 10,
                  paddingBottom: 10,
                  border: "1.5px solid var(--line)",
                  borderRadius: 10,
                  fontFamily: "var(--body)",
                  fontSize: 14,
                  color: "var(--ink)",
                  background: "var(--paper)",
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>
            <select
              name="regionSlug"
              aria-label={t("location")}
              defaultValue={sp.regionSlug ?? ""}
              style={{
                padding: "10px 14px",
                border: "1.5px solid var(--line)",
                borderRadius: 10,
                fontFamily: "var(--body)",
                fontSize: 14,
                color: sp.regionSlug ? "var(--ink)" : "var(--ink-faint)",
                background: "var(--paper)",
                outline: "none",
                flex: "1 1 160px",
                minWidth: 0,
                maxWidth: "100%",
              }}
            >
              <option value="">{t("anyLocation")}</option>
              {[...regionsByCity.entries()].map(([city, list]) =>
                list.length === 1 && (list[0].name === city || list[0].slug === "remote-worldwide") ? (
                  <option key={list[0].id} value={list[0].slug}>
                    {list[0].slug === "remote-worldwide" ? t("remoteWorldwide") : city}
                  </option>
                ) : (
                  <optgroup key={city} label={city}>
                    {list.map((r) => (
                      <option key={r.id} value={r.slug}>{r.name}</option>
                    ))}
                  </optgroup>
                ),
              )}
            </select>
            {/* Remote type chips in search bar */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {REMOTE_TYPES.map((rt) => {
                const isActive = (sp.remoteType ?? "All").toUpperCase() === rt;
                return (
                  <Link
                    key={rt}
                    href={`/jobs?${new URLSearchParams({ ...spRecord, remoteType: rt === "All" ? "" : rt, page: "1" }).toString()}`}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 99,
                      fontFamily: "var(--body)",
                      fontSize: 13,
                      fontWeight: isActive ? 600 : 500,
                      border: `1.5px solid ${isActive ? "var(--clay)" : "var(--line)"}`,
                      background: isActive ? "var(--clay)" : "var(--white)",
                      color: isActive ? "var(--white)" : "var(--ink-soft)",
                      textDecoration: "none",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {t(REMOTE_LABEL_KEYS[rt])}
                  </Link>
                );
              })}
            </div>
            <button
              type="submit"
              style={{
                padding: "10px 20px",
                background: "var(--clay)",
                color: "var(--on-accent)",
                border: "none",
                borderRadius: 10,
                fontFamily: "var(--body)",
                fontWeight: 600,
                fontSize: 14,
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              {t("search")}
            </button>
            <SaveSearchButton
              vertical="jobs"
              queryJson={{
                keyword: sp.keyword,
                regionSlug: sp.regionSlug,
                remoteType: sp.remoteType,
                employmentType: sp.employmentType,
                experienceLevel: sp.experienceLevel,
                minSalary: sp.minSalary,
                maxSalary: sp.maxSalary,
                sort: sp.sort,
              }}
              defaultName={sp.keyword ? sp.keyword : t("saveSearchDefault")}
            />
          </form>

          {/* Employment type chips */}
          <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
            {EMPLOYMENT_TYPES.map((type) => {
              const isActive = (sp.employmentType ?? "All") === type;
              const href = `/jobs?${new URLSearchParams({ ...spRecord, employmentType: type === "All" ? "" : type, page: "1" }).toString()}`;
              return (
                <Link
                  key={type}
                  href={href}
                  style={{
                    padding: "5px 14px",
                    borderRadius: 99,
                    fontFamily: "var(--body)",
                    fontSize: 12,
                    fontWeight: isActive ? 600 : 500,
                    border: `1px solid ${isActive ? "var(--clay)" : "var(--line)"}`,
                    background: isActive ? "var(--clay)" : "var(--paper-2)",
                    color: isActive ? "var(--white)" : "var(--ink-soft)",
                    textDecoration: "none",
                  }}
                >
                  {t(EMPLOYMENT_LABEL_KEYS[type])}
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main layout: sidebar + feed */}
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px clamp(16px, 4vw, 24px)" }}>
        <div className="x-grid-sidebar" style={{ display: "grid", gridTemplateColumns: "256px 1fr", gap: 24, alignItems: "start" }}>
          {/* Mobile: filters collapse behind a toggle (CSS-only, see globals.css .jf-*) */}
          <input type="checkbox" id="jobs-filters-toggle" className="jf-toggle" aria-label={t("showFilters")} />
          <label htmlFor="jobs-filters-toggle" className="jf-label">{t("filters")}</label>

          {/* Sidebar */}
          <aside className="jf-panel" style={{ position: "sticky", top: "calc(62px + 24px)" }}>
            <div
              className="glass"
              style={{
                borderRadius: 18,
                padding: "20px 18px",
                display: "flex",
                flexDirection: "column",
                gap: 20,
              }}
            >
              <p style={{ fontFamily: "var(--body)", fontWeight: 700, fontSize: 13, color: "var(--ink)", margin: 0 }}>
                {t("filters")}
              </p>

              {/* Salary range */}
              <div>
                <p style={{ fontFamily: "var(--body)", fontSize: 11, fontWeight: 600, color: "var(--ink-faint)", letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 8 }}>
                  {t("salaryRange")}
                </p>
                <form method="GET" action="/jobs" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {Object.entries(spRecord).filter(([k]) => k !== "minSalary" && k !== "maxSalary").map(([k, v]) => (
                    <input key={k} type="hidden" name={k} value={v} />
                  ))}
                  <input
                    type="number"
                    name="minSalary"
                    defaultValue={sp.minSalary ?? ""}
                    placeholder={t("minSalary")}
                    aria-label={t("minSalary")}
                    style={{
                      padding: "8px 10px",
                      border: "1.5px solid var(--line)",
                      borderRadius: 8,
                      fontFamily: "var(--body)",
                      fontSize: 13,
                      color: "var(--ink)",
                      background: "var(--paper)",
                      outline: "none",
                      width: "100%",
                      boxSizing: "border-box",
                    }}
                  />
                  <input
                    type="number"
                    name="maxSalary"
                    defaultValue={sp.maxSalary ?? ""}
                    placeholder={t("maxSalary")}
                    aria-label={t("maxSalary")}
                    style={{
                      padding: "8px 10px",
                      border: "1.5px solid var(--line)",
                      borderRadius: 8,
                      fontFamily: "var(--body)",
                      fontSize: 13,
                      color: "var(--ink)",
                      background: "var(--paper)",
                      outline: "none",
                      width: "100%",
                      boxSizing: "border-box",
                    }}
                  />
                  <button
                    type="submit"
                    style={{
                      padding: "7px 0",
                      background: "var(--paper-3)",
                      border: "1px solid var(--line)",
                      borderRadius: 8,
                      fontFamily: "var(--body)",
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--ink-soft)",
                      cursor: "pointer",
                    }}
                  >
                    {t("apply")}
                  </button>
                </form>
              </div>

              {/* Remote type */}
              <div>
                <p style={{ fontFamily: "var(--body)", fontSize: 11, fontWeight: 600, color: "var(--ink-faint)", letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 8 }}>
                  {t("workType")}
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {REMOTE_TYPES.map((rt) => {
                    const val = rt === "All" ? "" : rt;
                    const isActive = (sp.remoteType ?? "") === val;
                    return (
                      <Link
                        key={rt}
                        href={`/jobs?${new URLSearchParams({ ...spRecord, remoteType: val, page: "1" }).toString()}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "6px 10px",
                          borderRadius: 8,
                          background: isActive ? "rgba(160,78,55,.08)" : "transparent",
                          border: `1px solid ${isActive ? "rgba(160,78,55,.3)" : "transparent"}`,
                          fontFamily: "var(--body)",
                          fontSize: 13,
                          fontWeight: isActive ? 600 : 400,
                          color: isActive ? "var(--clay-text)" : "var(--ink-soft)",
                          textDecoration: "none",
                        }}
                      >
                        {t(REMOTE_LABEL_KEYS[rt])}
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Employment type */}
              <div>
                <p style={{ fontFamily: "var(--body)", fontSize: 11, fontWeight: 600, color: "var(--ink-faint)", letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 8 }}>
                  {t("employmentType")}
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {EMPLOYMENT_TYPES.map((type) => {
                    const isActive = (sp.employmentType ?? "All") === type;
                    return (
                      <Link
                        key={type}
                        href={`/jobs?${new URLSearchParams({ ...spRecord, employmentType: type === "All" ? "" : type, page: "1" }).toString()}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "6px 10px",
                          borderRadius: 8,
                          background: isActive ? "rgba(160,78,55,.08)" : "transparent",
                          border: `1px solid ${isActive ? "rgba(160,78,55,.3)" : "transparent"}`,
                          fontFamily: "var(--body)",
                          fontSize: 13,
                          fontWeight: isActive ? 600 : 400,
                          color: isActive ? "var(--clay-text)" : "var(--ink-soft)",
                          textDecoration: "none",
                        }}
                      >
                        {t(EMPLOYMENT_LABEL_KEYS[type])}
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Experience level */}
              <div>
                <p style={{ fontFamily: "var(--body)", fontSize: 11, fontWeight: 600, color: "var(--ink-faint)", letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 8 }}>
                  {t("experience")}
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {EXPERIENCE_LEVELS.map((lvl) => {
                    const isActive = (sp.experienceLevel ?? "All") === lvl;
                    return (
                      <Link
                        key={lvl}
                        href={`/jobs?${new URLSearchParams({ ...spRecord, experienceLevel: lvl === "All" ? "" : lvl, page: "1" }).toString()}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "6px 10px",
                          borderRadius: 8,
                          background: isActive ? "rgba(160,78,55,.08)" : "transparent",
                          border: `1px solid ${isActive ? "rgba(160,78,55,.3)" : "transparent"}`,
                          fontFamily: "var(--body)",
                          fontSize: 13,
                          fontWeight: isActive ? 600 : 400,
                          color: isActive ? "var(--clay-text)" : "var(--ink-soft)",
                          textDecoration: "none",
                        }}
                      >
                        {t(EXPERIENCE_LABEL_KEYS[lvl])}
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Verified employers only */}
              <div>
                <p style={{ fontFamily: "var(--body)", fontSize: 11, fontWeight: 600, color: "var(--ink-faint)", letterSpacing: ".08em", textTransform: "uppercase", marginBottom: 8 }}>
                  {t("employer")}
                </p>
                <Link
                  href={`/jobs?${new URLSearchParams({ ...spRecord, verified: sp.verified === "true" ? "" : "true", page: "1" }).toString()}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 10px",
                    borderRadius: 8,
                    background: sp.verified === "true" ? "rgba(14,158,110,.08)" : "transparent",
                    border: `1px solid ${sp.verified === "true" ? "rgba(14,158,110,.3)" : "transparent"}`,
                    fontFamily: "var(--body)",
                    fontSize: 13,
                    fontWeight: sp.verified === "true" ? 600 : 400,
                    color: sp.verified === "true" ? "var(--green-text)" : "var(--ink-soft)",
                    textDecoration: "none",
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 16 18" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M8 1L14 3.5V9C14 12.3 11.4 15.3 8 17C4.6 15.3 2 12.3 2 9V3.5L8 1Z" strokeLinejoin="round" />
                    <path d="M5.5 9L7 10.5L10.5 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {t("verifiedOnly")}
                </Link>
              </div>

              {/* Reset */}
              <Link
                href="/jobs"
                style={{
                  display: "block",
                  textAlign: "center",
                  padding: "7px 0",
                  border: "1px solid var(--line)",
                  borderRadius: 8,
                  fontFamily: "var(--body)",
                  fontSize: 12,
                  color: "var(--ink-faint)",
                  textDecoration: "none",
                }}
              >
                {t("reset")}
              </Link>
            </div>
          </aside>

          {/* Main feed */}
          <section>
            {/* Sort chips */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--body)", fontSize: 13, color: "var(--ink-faint)", marginInlineEnd: 4 }}>
                {t("sort")}
              </span>
              {SORT_OPTIONS.map((opt) => (
                <Link
                  key={opt.key}
                  href={`/jobs?${new URLSearchParams({ ...spRecord, sort: opt.key, page: "1" }).toString()}`}
                  style={{
                    padding: "5px 12px",
                    borderRadius: 99,
                    fontFamily: "var(--body)",
                    fontSize: 12,
                    fontWeight: activeSort === opt.key ? 600 : 500,
                    border: `1.5px solid ${activeSort === opt.key ? "var(--ink)" : "var(--line)"}`,
                    background: activeSort === opt.key ? "var(--ink)" : "var(--white)",
                    color: activeSort === opt.key ? "var(--white)" : "var(--ink-soft)",
                    textDecoration: "none",
                  }}
                >
                  {t(opt.label)}
                </Link>
              ))}
            </div>

            {jobs.length === 0 ? (
              <div
                style={{
                  background: "var(--white)",
                  border: "1.5px solid var(--line)",
                  borderRadius: 18,
                  padding: "60px 24px",
                  textAlign: "center",
                }}
              >
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--paper-3)" strokeWidth="1.5" style={{ margin: "0 auto 16px" }}>
                  <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>
                </svg>
                <p style={{ fontFamily: "var(--display)", fontWeight: 600, fontSize: 18, color: "var(--ink)", marginBottom: 8 }}>
                  {t("emptyTitle")}
                </p>
                <p style={{ fontFamily: "var(--body)", fontSize: 14, color: "var(--ink-faint)" }}>
                  {t("emptyBody")}{" "}
                  <Link href="/jobs" style={{ color: "var(--clay-text)", textDecoration: "none", fontWeight: 600 }}>
                    {t("emptyClear")}
                  </Link>
                </p>
              </div>
            ) : (
              <div className="stagger" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {jobs.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    favourited={favouritedIds.has(job.id)}
                    isAuthenticated={isAuthenticated}
                  />
                ))}
              </div>
            )}

            {pages > 1 && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, paddingTop: 24 }}>
                {page > 1 && (
                  <Link
                    href={`/jobs?${new URLSearchParams({ ...spRecord, page: String(page - 1) }).toString()}`}
                    style={{
                      padding: "8px 16px",
                      fontFamily: "var(--body)",
                      fontSize: 13,
                      fontWeight: 500,
                      background: "var(--white)",
                      border: "1.5px solid var(--line)",
                      borderRadius: 8,
                      color: "var(--ink-soft)",
                      textDecoration: "none",
                    }}
                  >
                    {t("previous")}
                  </Link>
                )}
                <span style={{ fontFamily: "var(--body)", fontSize: 13, color: "var(--ink-faint)" }}>
                  {t("page", { current: page, total: pages })}
                </span>
                {page < pages && (
                  <Link
                    href={`/jobs?${new URLSearchParams({ ...spRecord, page: String(page + 1) }).toString()}`}
                    style={{
                      padding: "8px 16px",
                      fontFamily: "var(--body)",
                      fontSize: 13,
                      fontWeight: 500,
                      background: "var(--white)",
                      border: "1.5px solid var(--line)",
                      borderRadius: 8,
                      color: "var(--ink-soft)",
                      textDecoration: "none",
                    }}
                  >
                    {t("next")}
                  </Link>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
