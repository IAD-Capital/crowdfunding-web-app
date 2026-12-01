import Link from "next/link";
import Image from "next/image";
import styles from "./DeveloperAllianceSection.module.scss";

export type FeaturedDeveloper = {
  id: number;
  name: string;
  logo: string | null;
  development_ids: number[];
};

type Props = {
  developer: FeaturedDeveloper;
  lang: string;
};

/**
 * "IAD Capital y <constructora> se unen" — highlights the developer marked
 * as featured in the admin. Both logos are rendered in monochrome via CSS so
 * any uploaded logo (color, photo, transparent PNG) looks consistent.
 */
export default function DeveloperAllianceSection({ developer, lang }: Props) {
  // One development → go straight to it; several → catalog filtered by developer.
  const href =
    developer.development_ids.length === 1
      ? `/${lang}/developments/${developer.development_ids[0]}`
      : `/${lang}/propiedades?developer=${developer.id}`;

  return (
    <section style={section}>
      <div style={card} className={styles.card}>
        <div style={logosRow}>
          <div style={logoBox}>
            <Image src="/iad-logo.svg" alt="IAD Capital" fill sizes="160px" style={logoImg} />
          </div>
          <span style={times} aria-hidden="true">×</span>
          <div style={logoBox}>
            {developer.logo ? (
              <Image src={developer.logo} alt={developer.name} fill sizes="160px" style={logoImg} />
            ) : (
              <span style={logoFallback}>{developer.name}</span>
            )}
          </div>
        </div>

        <h2 style={title}>IAD Capital y {developer.name} se unen</h2>
        <p style={desc}>
          Trabajamos con desarrolladoras con obra comprobada para que cada unidad que ves tenga respaldo real.
        </p>

        <Link href={href} style={cta}>
          Ver sus emprendimientos
        </Link>
      </div>
    </section>
  );
}

const section: React.CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "1.5rem 1.5rem 0" };
const card: React.CSSProperties = {
  background: "var(--c-surface)", border: "1px solid var(--c-border)", borderRadius: 18,
  padding: "2.75rem 1.5rem", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center",
};
const logosRow: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "center", gap: "2rem",
  marginBottom: "1.75rem", flexWrap: "wrap",
};
const logoBox: React.CSSProperties = { position: "relative", width: 160, height: 64 };
const logoImg: React.CSSProperties = { objectFit: "contain", filter: "grayscale(1) contrast(1.1)" };
const logoFallback: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "center", height: "100%",
  fontFamily: "var(--font-display)", fontWeight: 800, fontSize: "1.1rem", color: "var(--c-ink)",
};
const times: React.CSSProperties = { fontSize: "1.6rem", fontWeight: 300, color: "var(--c-text-faint)" };
const title: React.CSSProperties = {
  fontSize: "1.75rem", fontWeight: 800, letterSpacing: "-0.02em", margin: "0 0 0.6rem",
  color: "var(--c-ink)", lineHeight: 1.2,
};
const desc: React.CSSProperties = {
  color: "var(--c-text-secondary)", fontSize: "1rem", lineHeight: 1.6, margin: "0 0 1.75rem", maxWidth: 520,
};
const cta: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", padding: "0.8rem 1.5rem", borderRadius: 11,
  background: "var(--c-ink)", color: "#fff", fontWeight: 600, fontSize: "0.95rem", textDecoration: "none",
};
