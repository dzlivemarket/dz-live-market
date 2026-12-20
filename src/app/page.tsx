const live = [
  { name: 'Tech Store DZ', category: 'Électronique', viewers: '1 248', price: 'À partir de 2 500 DA' },
  { name: 'Maison & Déco', category: 'Maison', viewers: '836', price: 'Offres en direct' },
  { name: 'Mode Algérie', category: 'Mode', viewers: '512', price: 'Nouveautés' },
  { name: 'Auto Pièces', category: 'Auto', viewers: '294', price: 'Promotions' },
];

const categories = ['Électronique', 'Mode', 'Maison', 'Beauté', 'Auto & Moto', 'Sport', 'Bébé', 'Alimentation', 'Artisanat', 'Autres'];

export default function Home() {
  return (
    <main className="container" style={{ paddingTop: 24, paddingBottom: 60 }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', padding: '14px 0 26px' }}>
        <div>
          <div className="gold" style={{ fontSize: 12, fontWeight: 800, letterSpacing: 3 }}>DZ LIVE MARKET</div>
          <div className="muted" style={{ fontSize: 12 }}>LE COMMERCE ALGÉRIEN EN DIRECT</div>
        </div>
        <nav style={{ display: 'flex', gap: 18, fontSize: 14 }}>
          <a href="/shop">Boutique</a><a href="#live">Direct</a><a href="#categories">Catégories</a><a href="#seller">Devenir vendeur</a>
        </nav>
        <div style={{ display: 'flex', gap: 10 }}>
          <a href="/login" className="panel" style={{ padding: "10px 14px" }}>Connexion</a>
          <a href="/shop" style={{ background: "var(--gold)", color: "#171717", border: 0, borderRadius: 10, padding: "10px 16px", fontWeight: 700 }}>Explorer la boutique</a>
        </div>
      </header>

      <section className="panel" style={{ padding: 'clamp(22px,5vw,56px)', background: 'linear-gradient(115deg,#202638,#141821 65%,#302719)' }}>
        <div className="gold" style={{ fontSize: 12, fontWeight: 800, letterSpacing: 2 }}>ACHETEZ AUTREMENT</div>
        <h1 style={{ fontSize: 'clamp(30px,5vw,58px)', lineHeight: 1.08, maxWidth: 760, margin: '14px 0' }}>
          Découvrez les produits. <span className="gold">Vivez le direct.</span> Achetez en confiance.
        </h1>
        <p className="muted" style={{ maxWidth: 650, lineHeight: 1.8 }}>Rencontrez les vendeurs algériens, posez vos questions en direct et commandez vos articles en quelques instants.</p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 24 }}>
          <a href="#live" style={{ background: 'var(--gold)', color: '#171717', borderRadius: 10, padding: '13px 20px', fontWeight: 800 }}>Explorer les lives</a>
          <a className="panel" href="#seller" style={{ padding: '13px 20px' }}>Ouvrir ma boutique</a>
        </div>
      </section>

      <section id="categories" style={{ paddingTop: 34 }}>
        <h2 style={{ fontSize: 22 }}>Explorer les catégories</h2>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
          {categories.map((category) => <span key={category} className="panel" style={{ padding: '10px 15px', fontSize: 13 }}>{category}</span>)}
        </div>
      </section>

      <section id="live" style={{ paddingTop: 34 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div><div className="gold" style={{ fontSize: 11, fontWeight: 800 }}>MAINTENANT</div><h2 style={{ fontSize: 24, margin: '6px 0' }}>Ventes en direct</h2></div>
          <span className="muted" style={{ fontSize: 13 }}>Aperçu de démonstration</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,250px),1fr))', gap: 16, marginTop: 16 }}>
          {live.map((item, index) => (
            <article className="panel" key={item.name} style={{ overflow: 'hidden' }}>
              <div style={{ height: 170, background: ['linear-gradient(135deg,#353a4b,#171b25)', 'linear-gradient(135deg,#433b30,#171b25)', 'linear-gradient(135deg,#473342,#171b25)', 'linear-gradient(135deg,#30434a,#171b25)'][index], display: 'grid', placeItems: 'center', position: 'relative' }}>
                <span style={{ fontSize: 42 }}>▶</span>
                <span style={{ position: 'absolute', top: 12, left: 12, background: '#c63d46', padding: '5px 8px', borderRadius: 6, fontSize: 10, fontWeight: 800 }}>APERÇU</span>
                <span style={{ position: 'absolute', bottom: 12, right: 12, background: '#08090ccc', padding: '5px 8px', borderRadius: 6, fontSize: 11 }}>● {item.viewers}</span>
              </div>
              <div style={{ padding: 15 }}>
                <div className="muted" style={{ fontSize: 12 }}>{item.category}</div>
                <h3 style={{ margin: '6px 0', fontSize: 17 }}>{item.name}</h3>
                <div className="gold" style={{ fontSize: 13 }}>{item.price}</div>
                <p className="muted" style={{ fontSize: 11, marginBottom: 0 }}>Démonstration UI — flux vidéo à connecter</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="seller" className="panel" style={{ padding: 24, marginTop: 36 }}>
        <h2 style={{ marginTop: 0 }}>Vous êtes vendeur en Algérie ?</h2>
        <p className="muted">Créez votre boutique, présentez vos produits en direct et développez votre clientèle.</p>
        <a href="/seller/apply" style={{ display: 'inline-block', background: 'var(--gold)', color: '#171717', borderRadius: 10, padding: '12px 18px', fontWeight: 800 }}>Déposer ma demande vendeur</a>
      </section>
      <footer className="muted" style={{ padding: '28px 0', fontSize: 12 }}>DZ Live Market · Algérie · Prix en DZD · Français / العربية</footer>
    </main>
  );
}
