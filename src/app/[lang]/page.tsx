import { cache, Suspense } from "react";
import { getSession } from "@/lib/session";
import { isValidLocale, DEFAULT_LOCALE, type Locale } from "@/i18n";
import PublicShell from "@/components/PublicShell";
import CatalogSection from "@/components/CatalogSection";
import InvestmentSimulator from "@/components/InvestmentSimulator";
import AuthCTASection from "@/components/AuthCTASection";
import FeaturedUnitsHero, { type FeaturedUnit } from "@/components/FeaturedUnitsHero";
import ContactSection from "@/components/ContactSection";
import DeveloperAllianceSection, { type FeaturedDeveloper } from "@/components/DeveloperAllianceSection";
import ScrollReveal from "@/components/ScrollReveal";
import StoryImage from "@/components/StoryImage";
import CountUpNumber from "@/components/CountUpNumber";
import Skeleton from "@/components/Skeleton";
import db from "@/lib/db";
import type { Development, Unit } from "@/components/CatalogSection";
import { MIN_ENTRY_PCT } from "@/lib/investmentTiers";

const STORY_STEPS = [
  {
    img: "/images/story/fideicomiso.svg",
    title: "Se constituye un fideicomiso",
    desc: "Una fiduciaria de confianza arma el fideicomiso donde queda registrado cada socio inversor, con su porcentaje y condiciones.",
  },
  {
    img: "/images/story/persona-juridica.svg",
    title: "Una única persona jurídica invierte por vos",
    desc: "El fideicomiso pasa a ser la persona jurídica que compra y participa en la inversión, respaldando legalmente a todos los socios.",
  },
  {
    img: "/images/story/unidad-asignada.svg",
    title: "Se asigna una unidad específica",
    desc: "A ese fideicomiso se le asigna una unidad puntual del desarrollo —por ejemplo, la 1A del proyecto Carranza— donde queda reflejada tu inversión.",
  },
  {
    img: "/images/story/venta-participacion.svg",
    title: "Vendé tu participación cuando quieras",
    desc: "Cada inversor puede vender su porcentaje en cualquier momento, con un proceso simple, documentado y transparente.",
  },
];

const EXIT_TIMELINE = [
  { when: "Octubre 2026", label: "Invertís el 20% de una unidad en construcción", amount: "USD 20.000", note: "sobre un valor total de USD 100.000" },
  { when: "Octubre 2029", label: "Se entrega la obra y sube el valor estimado", amount: "USD 140.000", note: "valor proyectado de la unidad terminada" },
  { when: "Agosto – Noviembre 2029", label: "1er plazo de venta (4 meses)", amount: "USD 145.000", note: "precio de salida objetivo" },
  { when: "Diciembre 2029 – Enero 2030", label: "2do plazo de venta (2 meses)", amount: "USD 130.000", note: "si no se concretó la venta anterior" },
  { when: "Desde febrero 2030", label: "Nuevos plazos, precio decreciente", amount: "USD 125.000 en adelante", note: "hasta un valor mínimo preestablecido, o se alquila la unidad" },
];

type DevRow = Omit<Development, "unit_count"> & { unit_count: number; completion_date: Date | string | null };
type UnitRow = Omit<Unit, "price_usd" | "current_price_usd" | "available_pct" | "group_expires_at"> & {
  price_usd: number | string;
  current_price_usd: number | string | null;
  available_pct: number | string;
  group_expires_at: Date | string | null;
};

// Everything the DB-dependent sections need, fetched once per request and
// shared (via React's cache()) between the two independent Suspense
// boundaries below — so splitting the page into streamed chunks doesn't
// mean querying the DB twice.
const getHomeData = cache(async () => {
  const session = await getSession();
  const isInvestor = session?.role === "investor";

  const [
    [phoneRow],
    developments,
    units,
    featuredUnitRows,
    investedRows,
    favoriteRows,
    featuredDeveloperRows,
  ] = await Promise.all([
    isInvestor
      ? db<{ phone: string | null }[]>`SELECT phone FROM users WHERE id = ${Number(session!.sub)}`
      : Promise.resolve([null]),
    db<DevRow[]>`
      SELECT d.id, d.name, d.address, d.description, d.status,
             d.completion_date, d.amenities, d.images, d.slug,
             d.developer_id, dv.name AS developer_name,
             COUNT(u.id)::int AS unit_count
      FROM developments d
      LEFT JOIN units u ON u.development_id = d.id
      LEFT JOIN developers dv ON dv.id = d.developer_id
      WHERE d.status = 'active' AND d.visible = true
      GROUP BY d.id, dv.name
      ORDER BY d.updated_at DESC
    `,
    db<UnitRow[]>`
      SELECT u.id, u.development_id, u.identifier, u.floor,
             u.total_m2, u.covered_m2, u.rooms, u.bedrooms,
             u.orientation, u.price_usd, u.current_price_usd, u.status, u.images, u.description,
             100 - COALESCE((
               SELECT SUM(percentage) FROM investments
               WHERE unit_id = u.id AND status = 'approved'
             ), 0) AS available_pct,
             CASE WHEN u.group_duration_months IS NOT NULL THEN
               (SELECT MIN(i2.created_at) + (u.group_duration_months || ' months')::interval
                FROM investments i2 WHERE i2.unit_id = u.id AND i2.status = 'approved')
             ELSE NULL END AS group_expires_at
      FROM units u
      JOIN developments d ON d.id = u.development_id
      WHERE d.status = 'active' AND d.visible = true
      ORDER BY u.updated_at DESC
    `,
    db<(FeaturedUnit & { price_usd: string | number; available_pct: string | number })[]>`
      SELECT u.id, u.identifier, u.images, u.price_usd, u.total_m2, u.rooms,
             d.id AS development_id, d.name AS development_name, d.address AS development_address,
             d.slug AS development_slug, d.amenities,
             100 - COALESCE((
               SELECT SUM(percentage) FROM investments
               WHERE unit_id = u.id AND status = 'approved'
             ), 0) AS available_pct
      FROM units u
      JOIN developments d ON d.id = u.development_id
      WHERE u.featured = true AND d.status = 'active' AND d.visible = true AND u.status != 'sold'
      ORDER BY u.featured_order
      LIMIT 8
    `,
    isInvestor
      ? db`
          SELECT DISTINCT unit_id FROM investments
          WHERE user_id = ${Number(session!.sub)} AND status IN ('pending', 'approved')
        `
      : Promise.resolve([]),
    session
      ? db`SELECT unit_id FROM favorites WHERE user_id = ${Number(session.sub)}`
      : Promise.resolve([]),
    // Featured developer for the alliance band — only if it has published developments.
    db<FeaturedDeveloper[]>`
      SELECT dv.id, dv.name, dv.logo,
             ARRAY_AGG(d.id ORDER BY d.updated_at DESC) AS development_ids
      FROM developers dv
      JOIN developments d ON d.developer_id = dv.id
      WHERE dv.featured = true AND d.status = 'active' AND d.visible = true
      GROUP BY dv.id
      LIMIT 1
    `,
  ]);

  const hasPhone = !!phoneRow?.phone?.trim();
  const featuredUnits8: (FeaturedUnit & { available_pct: number })[] = featuredUnitRows.map((u) => ({
    ...u,
    price_usd: Number(u.price_usd),
    available_pct: Number(u.available_pct),
  }));
  const myInvestedUnitIds: number[] = investedRows.map((r) => Number(r.unit_id));
  const myFavoriteUnitIds: number[] = favoriteRows.map((r) => Number(r.unit_id));

  const investableUnits = units.filter((u) => u.status !== "sold");
  const minInvestUsd = investableUnits.length > 0
    ? Math.min(...investableUnits.map((u) => Number(u.price_usd))) * MIN_ENTRY_PCT
    : null;

  // Price per m² (own), averaged over units that have m² recorded — never a return promise, just sqm pricing
  const avgPricePerM2 = (list: { price_usd: number | string; total_m2?: number | string | null }[]): number | null => {
    const valid = list.filter((u) => u.total_m2 != null && Number(u.total_m2) > 0);
    if (valid.length === 0) return null;
    const total = valid.reduce((sum, u) => sum + Number(u.price_usd) / Number(u.total_m2), 0);
    return total / valid.length;
  };
  const overallPricePerM2 = avgPricePerM2(units);

  const serialized = {
    developments: developments.map((d) => ({
      ...d,
      completion_date: d.completion_date ? new Date(d.completion_date).toISOString() : null,
    })),
    units: units.map((u) => ({
      ...u,
      price_usd: u.price_usd != null ? Number(u.price_usd) : null,
      current_price_usd: u.current_price_usd != null ? Number(u.current_price_usd) : null,
      available_pct: Number(u.available_pct),
      group_expires_at: u.group_expires_at ? new Date(u.group_expires_at as string).toISOString() : null,
    })),
  };

  return {
    session, isInvestor, hasPhone,
    units, featuredUnits8, myInvestedUnitIds, myFavoriteUnitIds,
    minInvestUsd, overallPricePerM2, serialized,
    featuredDeveloper: (featuredDeveloperRows[0] ?? null) as FeaturedDeveloper | null,
  };
});

export default function Home({ params }: { params: { lang: string } }) {
  const lang: Locale = isValidLocale(params.lang) ? params.lang : DEFAULT_LOCALE;

  return (
    <PublicShell lang={lang}>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media (max-width: 760px) {
          .stats-strip { grid-template-columns: 1fr 1fr !important; }
          .stats-strip > div:nth-child(2) { border-right: none !important; }
          .how-grid { grid-template-columns: 1fr !important; }
          .story-row { grid-template-columns: 1fr !important; gap: 1.25rem !important; }
          .story-row > div { order: initial !important; }
        }
        @media (max-width: 480px) {
          .stats-strip { grid-template-columns: 1fr !important; }
          .stats-strip > div {
            border-right: none !important;
            border-bottom: 1px solid var(--c-border-soft) !important;
          }
          .stats-strip > div:last-child { border-bottom: none !important; }
        }
      `,
        }}
      />

      {/* ─── Featured units + stats — needs DB data, streams in on its own ── */}
      <Suspense fallback={<HeroStatsSkeleton />}>
        <HomeHeroAndStats lang={lang} />
      </Suspense>

      {/* ─── How it works — static, renders immediately ─────────────────── */}
      <section id="how-it-works" style={howSection}>
        <div style={howInner}>
          <div style={howHeader}>
            <div style={{ ...eyebrow, color: "#7fa0ff" }}>Cómo funciona</div>
            <h2 style={howTitle}>Invertí en tres pasos simples</h2>
          </div>
          <div style={howGrid} className="how-grid">
            {[
              { n: "01", title: "Elegí tu unidad", desc: "Explorá nuestro catálogo de departamentos disponibles para invertir." },
              { n: "02", title: "Definí tu porcentaje", desc: "Invertí desde el 5% hasta el 100% del valor de la propiedad." },
              { n: "03", title: "Formalizá tu inversión", desc: "Completá el proceso de forma segura acordando previamente una reunión presencial." },
            ].map((s) => (
              <div key={s.n} style={howCard}>
                <span style={howNum}>{s.n}</span>
                <h3 style={howCardTitle}>{s.title}</h3>
                <p style={howCardDesc}>{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Qué pasa después de formalizar la inversión — light band ───── */}
      <section style={storySection}>
        <div style={storySectionInner}>
          <div style={storyIntro}>
            <h3 style={storyIntroTitle}>¿Qué pasa una vez que formalizás tu inversión?</h3>
          </div>

          <div style={storyList}>
            {STORY_STEPS.map((step, i) => (
              <ScrollReveal key={step.title} direction={i % 2 === 0 ? "left" : "right"}>
                <div style={storyRow} className="story-row">
                  <div style={{ order: i % 2 === 0 ? 1 : 2 }}>
                    <StoryImage src={step.img} alt={step.title} />
                  </div>
                  <div style={{ ...storyTextWrap, order: i % 2 === 0 ? 2 : 1 }}>
                    <h4 style={storyStepTitle}>{step.title}</h4>
                    <p style={storyStepDesc}>{step.desc}</p>
                  </div>
                </div>
              </ScrollReveal>
            ))}
          </div>

          {/* ─── Ejemplo de venta y salida ─────────────────────────────── */}
          <ScrollReveal>
            <div style={exampleCard}>
              <div style={eyebrow}>Ejemplo</div>
              <h4 style={exampleTitle}>Así se define la salida de una inversión</h4>
              <p style={exampleIntro}>
                Como en toda inversión, se espera que el valor de la unidad aumente a medida que avanza la obra.
                Por eso, desde el inicio se fijan los plazos y precios de salida —así todos los socios saben qué esperar.
              </p>
              <div style={timelineWrap}>
                {EXIT_TIMELINE.map((e, i) => (
                  <div key={e.when} style={timelineItem}>
                    <div style={timelineDotCol}>
                      <span style={timelineDot} />
                      {i < EXIT_TIMELINE.length - 1 && <span style={timelineLine} />}
                    </div>
                    <div style={timelineContent}>
                      <span style={timelineWhen}>{e.when}</span>
                      <span style={timelineLabel}>{e.label}</span>
                      <span style={timelineAmount}>
                        {e.amount} <span style={timelineNote}>{e.note}</span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              <p style={exampleClosing}>
                Cuando la venta se concreta —en cualquiera de esas etapas, o incluso alquilando la unidad mientras tanto—
                lo recaudado se reparte entre los inversores en partes proporcionales a su participación.
              </p>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ─── Simulator + catalog + auth CTA — needs DB data ──────────────── */}
      <Suspense fallback={<SimulatorCatalogSkeleton />}>
        <HomeSimulatorCatalogAndCTA lang={lang} />
      </Suspense>

      {/* ─── Contact — static, renders immediately ───────────────────────── */}
      <ContactSection />
    </PublicShell>
  );
}

async function HomeHeroAndStats({ lang }: { lang: Locale }) {
  const { session, isInvestor, units, featuredUnits8, minInvestUsd, overallPricePerM2, featuredDeveloper } = await getHomeData();

  return (
    <>
      {/* ─── Featured units ──────────────────────────── */}
      <div id="featured">
        <FeaturedUnitsHero
          units={featuredUnits8}
          lang={lang}
          minInvestUsd={minInvestUsd}
          totalUnitsCount={units.length}
          hasSession={!!session}
          isInvestor={isInvestor}
          fullName={session?.fullName}
        />
      </div>

      {/* ─── Alianza con constructora destacada ──────── */}
      {featuredDeveloper && <DeveloperAllianceSection developer={featuredDeveloper} lang={lang} />}

      {/* ─── Stats strip ─────────────────────────────── */}
      <section style={statsSection}>
        <div style={statsCard} className="stats-strip">
          <div style={statCell}>
            <div style={statNum}><CountUpNumber value={units.length} delay={0} /></div>
            <div style={statLabel}>Unidades disponibles</div>
          </div>
          <div style={statCell}>
            <div style={{ ...statNum, color: "var(--c-accent)" }}>
              <CountUpNumber value={5} delay={100} suffix="%" />
            </div>
            <div style={statLabel}>Mínimo de inversión</div>
          </div>
          <div style={{ ...statCell, borderRight: "none" }}>
            <div style={{ ...statNum, color: "var(--c-positive)" }}>
              {overallPricePerM2 != null ? (
                <CountUpNumber value={overallPricePerM2} delay={200} prefix="USD " suffix="/m²" locale="es-AR" />
              ) : (
                "—"
              )}
            </div>
            <div style={statLabel}>Valor m² promedio <span style={{ color: "var(--c-text-faint)" }}>· en cartera</span></div>
          </div>
        </div>
      </section>
    </>
  );
}

async function HomeSimulatorCatalogAndCTA({ lang }: { lang: Locale }) {
  const { session, isInvestor, hasPhone, serialized, featuredUnits8, myInvestedUnitIds, myFavoriteUnitIds } = await getHomeData();

  return (
    <>
      {/* ─── Simulador de inversión ─────────────────── */}
      <div id="simulator">
        <InvestmentSimulator units={featuredUnits8} lang={lang} />
      </div>

      {/* ─── Full catalog ───────────────────────────── */}
      <div id="catalog">
        <CatalogSection
          developments={serialized.developments as Parameters<typeof CatalogSection>[0]["developments"]}
          units={serialized.units as Parameters<typeof CatalogSection>[0]["units"]}
          isInvestor={isInvestor}
          hasPhone={hasPhone}
          myInvestedUnitIds={myInvestedUnitIds}
          isAuthenticated={!!session}
          myFavoriteUnitIds={myFavoriteUnitIds}
          lang={lang}
          limit={8}
          seeAllHref={`/${lang}/propiedades`}
        />
      </div>

      {/* ─── Auth CTA (only for unauthenticated visitors) ── */}
      {!session && <AuthCTASection lang={lang} />}
    </>
  );
}

/* ─── Suspense fallbacks ────────────────────────── */

function HeroStatsSkeleton() {
  return (
    <div style={{ background: "var(--c-bg)" }}>
      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "3rem 1.5rem 2.5rem", display: "grid", gridTemplateColumns: "1.05fr 0.95fr", gap: "3.5rem", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
          <Skeleton style={{ width: 220, height: 30 }} />
          <Skeleton style={{ width: "90%", height: 56 }} />
          <Skeleton style={{ width: "70%", height: 56 }} />
          <Skeleton style={{ width: "85%", height: 24, marginTop: "0.5rem" }} />
          <Skeleton style={{ width: "60%", height: 24 }} />
          <div style={{ display: "flex", gap: "0.85rem", marginTop: "0.5rem" }}>
            <Skeleton style={{ width: 180, height: 52, borderRadius: 11 }} />
            <Skeleton style={{ width: 160, height: 52, borderRadius: 11 }} />
          </div>
        </div>
        <Skeleton style={{ aspectRatio: "4 / 4.4", borderRadius: 22 }} />
      </section>
      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "0 1.5rem 3.5rem" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1px", border: "1px solid var(--c-border)", borderRadius: 18, overflow: "hidden" }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} style={{ padding: "1.4rem 1.6rem", background: "var(--c-surface)" }}>
              <Skeleton style={{ width: 70, height: 34, marginBottom: "0.4rem" }} />
              <Skeleton style={{ width: "80%", height: 16 }} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function SimulatorCatalogSkeleton() {
  return (
    <div style={{ background: "var(--c-bg)" }}>
      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "5rem 1.5rem", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3rem", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <Skeleton style={{ width: 160, height: 20 }} />
          <Skeleton style={{ width: "80%", height: 34 }} />
          <Skeleton style={{ width: "95%", height: 18, marginTop: "0.5rem" }} />
          <Skeleton style={{ width: "70%", height: 18 }} />
        </div>
        <Skeleton style={{ height: 320, borderRadius: 18 }} />
      </section>
      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "0 1.5rem 4rem" }}>
        <Skeleton style={{ width: 260, height: 32, margin: "0 auto 0.6rem" }} />
        <Skeleton style={{ width: 360, height: 18, margin: "0 auto 1.75rem" }} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1rem", marginBottom: "2.5rem" }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} style={{ height: 110, borderRadius: 14 }} />
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "1.5rem" }}>
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i}>
              <Skeleton style={{ height: 160, borderRadius: "14px 14px 0 0" }} />
              <div style={{ border: "1px solid var(--c-border)", borderTop: "none", borderRadius: "0 0 14px 14px", padding: "1.1rem 1.2rem" }}>
                <Skeleton style={{ width: "60%", height: 22, marginBottom: "0.5rem" }} />
                <Skeleton style={{ width: "85%", height: 14, marginBottom: "0.75rem" }} />
                <Skeleton style={{ width: "100%", height: 38 }} />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ─── Styles ────────────────────────────────────── */

/* Stats strip */
const statsSection: React.CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "1.5rem 1.5rem 3.5rem" };
const statsCard: React.CSSProperties = {
  background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 18,
  padding: "0.4rem", display: "grid", gridTemplateColumns: "repeat(3, 1fr)",
};
const statCell: React.CSSProperties = { padding: "1.4rem 1.6rem", borderRight: "1px solid var(--c-border-soft)" };
const statNum: React.CSSProperties = { fontFamily: "var(--font-display)", fontSize: "2.1rem", fontWeight: 800, color: "var(--c-ink)", letterSpacing: "-0.03em" };
const statLabel: React.CSSProperties = { fontSize: "0.85rem", color: "var(--c-text-secondary)", fontWeight: 500, marginTop: "0.1rem" };

const eyebrow: React.CSSProperties = { fontSize: "0.8rem", fontWeight: 700, letterSpacing: "0.08em", color: "var(--c-accent)", textTransform: "uppercase", marginBottom: "0.7rem" };

/* How it works */
const howSection: React.CSSProperties = { background: "var(--c-ink)", marginTop: "1.5rem" };
const howInner: React.CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "5rem 1.5rem" };
const howHeader: React.CSSProperties = { maxWidth: 560, marginBottom: "3rem" };
const howTitle: React.CSSProperties = { fontSize: "2.25rem", fontWeight: 800, letterSpacing: "-0.03em", margin: 0, color: "#fff", lineHeight: 1.1 };
const howGrid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "1.5rem" };
const howCard: React.CSSProperties = {
  display: "flex", flexDirection: "column", gap: "0.6rem",
  padding: "2rem", borderRadius: 18, border: "1px solid var(--c-ink-border)",
  background: "var(--c-ink-soft)",
};
const howNum: React.CSSProperties = { fontFamily: "var(--font-display)", fontSize: "0.95rem", fontWeight: 800, color: "#7fa0ff", marginBottom: "2.5rem" };
const howCardTitle: React.CSSProperties = { fontSize: "1.3rem", fontWeight: 700, margin: 0, color: "#fff" };
const howCardDesc: React.CSSProperties = { color: "var(--c-text-on-dark)", fontSize: "0.95rem", lineHeight: 1.55, margin: 0 };

/* Storytelling: qué pasa después de invertir — light band */
const storySection: React.CSSProperties = { background: "var(--c-border-soft)" };
const storySectionInner: React.CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "5rem 1.5rem" };
const storyIntro: React.CSSProperties = { width: "100%", textAlign: "center", marginBottom: "3rem" };
const storyIntroTitle: React.CSSProperties = { fontSize: "1.9rem", fontWeight: 800, letterSpacing: "-0.02em", margin: 0, color: "var(--c-ink)", lineHeight: 1.2 };
const storyList: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "3.5rem", marginBottom: "4rem" };
const storyRow: React.CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2.5rem", alignItems: "center" };
const storyTextWrap: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "0.6rem" };
const storyStepTitle: React.CSSProperties = { fontSize: "1.4rem", fontWeight: 700, margin: 0, color: "var(--c-ink)" };
const storyStepDesc: React.CSSProperties = { color: "var(--c-text-secondary)", fontSize: "1rem", lineHeight: 1.6, margin: 0 };

/* Storytelling: ejemplo de venta y salida */
const exampleCard: React.CSSProperties = { background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 20, padding: "2.5rem" };
const exampleTitle: React.CSSProperties = { fontSize: "1.5rem", fontWeight: 800, margin: "0.5rem 0 0.75rem", color: "var(--c-ink)" };
const exampleIntro: React.CSSProperties = { color: "var(--c-text-secondary)", fontSize: "1rem", lineHeight: 1.6, margin: "0 0 2rem", maxWidth: 720 };
const timelineWrap: React.CSSProperties = { display: "flex", flexDirection: "column" };
const timelineItem: React.CSSProperties = { display: "grid", gridTemplateColumns: "24px 1fr", gap: "1.25rem" };
const timelineDotCol: React.CSSProperties = { display: "flex", flexDirection: "column", alignItems: "center" };
const timelineDot: React.CSSProperties = { width: 12, height: 12, borderRadius: "50%", background: "var(--c-accent)", flexShrink: 0, marginTop: 4 };
const timelineLine: React.CSSProperties = { flex: 1, width: 2, background: "var(--c-border)", margin: "4px 0" };
const timelineContent: React.CSSProperties = { display: "flex", flexDirection: "column", gap: "0.15rem", paddingBottom: "1.75rem" };
const timelineWhen: React.CSSProperties = { fontSize: "0.78rem", fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--c-accent)" };
const timelineLabel: React.CSSProperties = { fontSize: "1rem", fontWeight: 600, color: "var(--c-ink)" };
const timelineAmount: React.CSSProperties = { fontSize: "1.05rem", fontWeight: 800, color: "var(--c-ink)" };
const timelineNote: React.CSSProperties = { fontSize: "0.85rem", fontWeight: 500, color: "var(--c-text-secondary)" };
const exampleClosing: React.CSSProperties = { color: "var(--c-text-secondary)", fontSize: "0.95rem", lineHeight: 1.6, margin: "1rem 0 0", paddingTop: "1.5rem", borderTop: "1px solid var(--c-border)" };
