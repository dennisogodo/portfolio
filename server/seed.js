'use strict';
// Demo data: printers around the world, their gigs and some reviews.
// All demo accounts use the password "password123".
const { db, tx } = require('./db');
const { hashPassword } = require('./auth');

const PRINTERS = [
  {
    name: 'Amara Okafor', email: 'amara@demo.print', business: 'Lagos Press Hub', country: 'Nigeria', city: 'Lagos',
    tagline: 'Same-day business printing on the Island', color: '#00b39f', worldwide: 0,
    equipment: 'Konica Minolta C14000, Roland VersaCAMM, guillotine & lamination line',
    bio: 'Ten years printing for startups, churches and events across Lagos. Free delivery on Lagos Island & VI.',
  },
  {
    name: 'Jonas Becker', email: 'jonas@demo.print', business: 'Druckwerk Berlin', country: 'Germany', city: 'Berlin',
    tagline: 'Offset & letterpress for people who love paper', color: '#2d3436', worldwide: 1,
    equipment: 'Heidelberg Speedmaster SM52, Heidelberg Windmill letterpress, Polar 78 cutter',
    bio: 'Small studio running offset and letterpress. FSC-certified stock, worldwide shipping via DHL.',
  },
  {
    name: 'Priya Raman', email: 'priya@demo.print', business: 'Chennai Print Co.', country: 'India', city: 'Chennai',
    tagline: 'Bulk printing at honest prices', color: '#e84393', worldwide: 1,
    equipment: 'Komori Lithrone, Epson SureColor wide format, automatic box die-cutter',
    bio: 'High-volume flyers, packaging and books. Export-ready packing for international orders.',
  },
  {
    name: 'Marcus Lee', email: 'marcus@demo.print', business: 'Thread & Ink', country: 'United States', city: 'Austin',
    tagline: 'Screen printing & DTG apparel, no minimums on DTG', color: '#0984e3', worldwide: 0,
    equipment: 'M&R Sportsman 6-colour press, Brother GTX Pro DTG, heat presses',
    bio: 'Band merch, team shirts and company swag. Ships anywhere in the US.',
  },
  {
    name: 'Sofia Martins', email: 'sofia@demo.print', business: 'Layer Lab 3D', country: 'Portugal', city: 'Lisbon',
    tagline: 'FDM & resin 3D printing for prototypes and minis', color: '#16a085', worldwide: 1,
    equipment: 'Bambu Lab X1C farm (6), Formlabs Form 4, Elegoo Saturn',
    bio: 'Engineering prototypes, cosplay parts and tabletop miniatures. Send STL/3MF and get a quote in hours.',
  },
  {
    name: 'Kwame Mensah', email: 'kwame@demo.print', business: 'Accra Signs & Banners', country: 'Ghana', city: 'Accra',
    tagline: 'Big, bold, weatherproof signage', color: '#ff7a59', worldwide: 0,
    equipment: 'Mimaki JV330 wide-format, CNC router, vinyl plotter',
    bio: 'Billboards, roll-up banners, shopfront signs and vehicle wraps across Greater Accra.',
  },
  {
    name: 'Emily Clarke', email: 'emily@demo.print', business: 'Paper Petal Studio', country: 'United Kingdom', city: 'Manchester',
    tagline: 'Wedding stationery & fine art prints', color: '#8e44ad', worldwide: 1,
    equipment: 'Canon imagePROGRAF PRO-1000, foil fuser, Cricut Maker',
    bio: 'Invitations, place cards and giclée prints on cotton rag. Gold foil is my love language.',
  },
];

const P = (tier, name, quantity, price, days, description, revisions = 1) => ({ tier, name, quantity, price, days, description, revisions });

const GIGS = {
  'amara@demo.print': [
    {
      title: 'Premium business cards printed & delivered in Lagos',
      category: 'business-cards', tags: 'business cards, matte, gloss, lagos, same day',
      description: '350gsm card, full colour both sides. Matte or gloss lamination included. Upload your design or let us tidy it up for free.',
      packages: [P('basic', 'Starter', '100 cards', 12, 2, 'Single-sided, matte'), P('standard', 'Pro', '250 cards', 25, 2, 'Double-sided, matte or gloss lamination'), P('premium', 'Executive', '500 cards', 55, 3, 'Spot UV + rounded corners, double-sided', 3)],
    },
    {
      title: 'Event flyers and brochures with overnight turnaround',
      category: 'flyers-brochures', tags: 'flyers, brochures, church, event, a5, a4',
      description: 'A5/A4 flyers on 150gsm gloss, or trifold brochures. Order by midnight, collect next morning.',
      packages: [P('basic', 'A5 Flyers', '500 flyers', 30, 1, 'Single-sided 150gsm gloss'), P('standard', 'A4 Flyers', '500 flyers', 48, 1, 'Double-sided 170gsm'), P('premium', 'Trifold', '1,000 brochures', 140, 3, 'A4 trifold, 170gsm silk, folded', 2)],
    },
  ],
  'jonas@demo.print': [
    {
      title: 'Letterpress business cards on 600gsm cotton paper',
      category: 'business-cards', tags: 'letterpress, cotton, luxury, deboss, edge painting',
      description: 'Deep-impression letterpress on 600gsm cotton. Up to 2 Pantone colours, optional coloured edges. Shipped worldwide.',
      packages: [P('basic', '1 Colour', '100 cards', 95, 7, 'One Pantone colour, single-sided'), P('standard', '2 Colours', '200 cards', 165, 8, 'Two Pantone colours, double-sided', 2), P('premium', 'Signature', '250 cards', 260, 10, 'Two colours + edge painting + hot foil', 3)],
    },
    {
      title: 'Offset-printed zines and booklets, saddle-stitched',
      category: 'books-booklets', tags: 'zine, booklet, offset, saddle stitch, catalogue',
      description: 'A5 booklets 8–48 pages on uncoated or silk stock. Ideal for zines, catalogues and artist books.',
      packages: [P('basic', 'Short run', '50 × 16pp', 140, 7, 'A5, 16 pages, digital'), P('standard', 'Offset', '250 × 24pp', 420, 10, 'A5, 24 pages, offset', 2), P('premium', 'Collector', '500 × 48pp', 980, 14, 'A5, 48pp, Pantone cover + numbered', 3)],
    },
  ],
  'priya@demo.print': [
    {
      title: 'Bulk flyer printing — 5,000+ at wholesale prices',
      category: 'flyers-brochures', tags: 'bulk, flyers, leaflets, wholesale, export',
      description: 'Massive runs on our offset press. We ship by sea or air freight worldwide.',
      packages: [P('basic', '5k', '5,000 A5 flyers', 85, 5, '130gsm gloss single-sided'), P('standard', '10k', '10,000 A5 flyers', 150, 6, 'Double-sided 130gsm'), P('premium', '25k', '25,000 A4 flyers', 520, 8, 'Double-sided 150gsm silk', 2)],
    },
    {
      title: 'Custom printed mailer boxes and product packaging',
      category: 'packaging', tags: 'mailer box, packaging, cosmetics, ecommerce, kraft',
      description: 'Corrugated mailer boxes, folding cartons and kraft boxes with full-colour print inside & out. Free 3D mockup.',
      packages: [P('basic', 'Sample run', '50 boxes', 120, 10, 'Single-colour kraft mailer'), P('standard', 'Brand', '500 boxes', 690, 14, 'Full colour outside', 2), P('premium', 'Unboxing', '1,000 boxes', 1450, 18, 'Full colour in & out + soft-touch', 3)],
    },
    {
      title: 'Paperback book printing for self-publishers',
      category: 'books-booklets', tags: 'book, paperback, novel, self publishing, perfect bound',
      description: 'Perfect-bound paperbacks, 80–600 pages, cream or white paper, matte or gloss cover.',
      packages: [P('basic', 'Proof', '10 copies', 60, 6, 'Up to 200pp, B&W interior'), P('standard', 'Launch', '100 copies', 380, 9, 'Up to 300pp'), P('premium', 'Bestseller', '500 copies', 1400, 14, 'Up to 400pp + french flaps', 2)],
    },
  ],
  'marcus@demo.print': [
    {
      title: 'Screen-printed t-shirts for bands, teams and events',
      category: 'apparel', tags: 't-shirt, screen print, merch, band, team, hoodie',
      description: 'Gildan or Bella+Canvas tees, up to 6 colours. Free mockup and colour separation.',
      packages: [P('basic', '1 Colour', '24 tees', 260, 7, '1-colour front print'), P('standard', '3 Colours', '50 tees', 640, 8, 'Front + back, up to 3 colours', 2), P('premium', 'Merch drop', '100 tees + 25 hoodies', 2100, 12, 'Up to 6 colours, neck labels, folded & bagged', 3)],
    },
    {
      title: 'Direct-to-garment custom shirts — order just one',
      category: 'apparel', tags: 'dtg, custom shirt, single, gift, photo shirt',
      description: 'Full-colour DTG printing, no minimum. Great for gifts or testing designs.',
      packages: [P('basic', 'Single', '1 tee', 24, 3, 'Front print, full colour'), P('standard', 'Pack', '10 tees', 180, 4, 'Front + back'), P('premium', 'Hoodies', '10 hoodies', 390, 5, 'Front + sleeve print', 2)],
    },
    {
      title: 'Branded mugs, tote bags and promo swag',
      category: 'promo-items', tags: 'mugs, tote bag, swag, promo, corporate gift',
      description: 'Sublimated mugs, printed totes and conference swag kits.',
      packages: [P('basic', 'Mugs', '12 mugs', 96, 5, '11oz ceramic, wraparound print'), P('standard', 'Totes', '50 totes', 310, 7, 'Natural cotton, 1-colour'), P('premium', 'Swag kit', '50 kits', 1250, 10, 'Mug + tote + tee + stickers', 2)],
    },
  ],
  'sofia@demo.print': [
    {
      title: 'Fast FDM 3D printing for prototypes and functional parts',
      category: '3d-printing', tags: '3d print, pla, petg, abs, prototype, stl',
      description: 'PLA, PETG, ABS, TPU and carbon-fibre nylon. Send STL/3MF/STEP and get a print-ready check within hours.',
      packages: [P('basic', 'Small part', 'Up to 10×10×10 cm', 18, 2, 'PLA/PETG, 0.2mm layers'), P('standard', 'Medium', 'Up to 20×20×20 cm', 55, 3, 'Any FDM material, 0.12mm', 2), P('premium', 'Batch', 'Up to 20 parts', 240, 5, 'Mixed materials, post-processing', 3)],
    },
    {
      title: 'High-detail resin printing for miniatures & jewellery masters',
      category: '3d-printing', tags: 'resin, miniature, tabletop, jewellery, sla',
      description: '8K resin printing at 25 micron. Supports removed and cured.',
      packages: [P('basic', 'Mini', '5 × 32mm minis', 20, 3, 'Grey resin, supports removed'), P('standard', 'Squad', '20 minis', 65, 4, 'Grey or clear resin'), P('premium', 'Bust / master', '1 large piece', 120, 6, 'Castable or tough resin, primed', 2)],
    },
  ],
  'kwame@demo.print': [
    {
      title: 'Roll-up banners and flex banners for events',
      category: 'banners-signage', tags: 'roll up, banner, flex, pull up, event, outdoor',
      description: 'Weatherproof flex banners with eyelets, or roll-ups with carry bag. Free installation in Accra.',
      packages: [P('basic', 'Flex banner', '2m × 1m', 25, 1, '440gsm flex with eyelets'), P('standard', 'Roll-up', '1 roll-up 85×200cm', 70, 2, 'Aluminium stand + bag'), P('premium', 'Event pack', '2 roll-ups + 3 flex', 230, 3, 'Includes design & installation', 2)],
    },
    {
      title: 'Shopfront signage, 3D letters and vehicle branding',
      category: 'banners-signage', tags: 'signage, 3d letters, lightbox, vehicle wrap, shop sign',
      description: 'From a simple ACP sign to illuminated 3D letters and full vehicle wraps.',
      packages: [P('basic', 'ACP sign', 'Up to 2m²', 160, 5, 'Printed vinyl on ACP'), P('standard', 'Lightbox', 'Up to 3m²', 480, 8, 'LED-lit, double-sided', 2), P('premium', '3D letters', 'Up to 4m wide', 1200, 14, 'Illuminated acrylic letters, installed', 3)],
    },
  ],
  'emily@demo.print': [
    {
      title: 'Gold-foil wedding invitations, printed and posted',
      category: 'invitations-stationery', tags: 'wedding, invitation, foil, rsvp, save the date',
      description: 'Choose a design or send yours. Heavy 400gsm card, real gold/silver/rose foil, matching envelopes.',
      packages: [P('basic', 'Classic', '50 invites + envelopes', 120, 7, 'Flat print, 400gsm'), P('standard', 'Foiled', '80 invites + RSVP', 260, 10, 'Gold foil, RSVP cards', 3), P('premium', 'Suite', '100 full suites', 520, 14, 'Foil, vellum wrap, wax seal, guest addressing', 5)],
    },
    {
      title: 'Museum-grade giclée art prints on cotton rag',
      category: 'photo-canvas', tags: 'giclee, art print, fine art, photo, canvas, hahnemuhle',
      description: 'Archival pigment prints on Hahnemühle Photo Rag 308gsm. Colour-proofed before printing.',
      packages: [P('basic', 'A4', '1 print', 22, 3, 'A4 Photo Rag'), P('standard', 'A2', '1 print', 58, 4, 'A2 Photo Rag + proof'), P('premium', 'Canvas', '1 × 60×90cm', 140, 6, 'Stretched canvas, gallery wrap', 2)],
    },
    {
      title: 'Custom die-cut stickers and product labels',
      category: 'stickers-labels', tags: 'stickers, die cut, vinyl, labels, holographic',
      description: 'Waterproof vinyl stickers in any shape, plus roll labels for jars and bottles.',
      packages: [P('basic', 'Stickers', '50 × 7cm', 28, 4, 'Glossy vinyl, die cut'), P('standard', 'Holo', '200 × 7cm', 85, 5, 'Holographic or matte vinyl'), P('premium', 'Roll labels', '1,000 labels', 160, 7, 'Paper or BOPP on roll', 2)],
    },
  ],
};

const BUYERS = [
  { name: 'Demo Buyer', email: 'buyer@demo.print', country: 'Kenya', city: 'Nairobi', color: '#6d5dfc' },
  { name: 'Lucía Fernández', email: 'lucia@demo.print', country: 'Spain', city: 'Madrid', color: '#d35400' },
  { name: 'Tunde Bakare', email: 'tunde@demo.print', country: 'Nigeria', city: 'Abuja', color: '#0984e3' },
  { name: 'Hannah Schmidt', email: 'hannah@demo.print', country: 'Germany', city: 'Hamburg', color: '#c0392b' },
];

const COMMENTS = [
  [5, 'Absolutely brilliant quality and super fast. Will order again!'],
  [5, 'Great communication — they spotted a bleed issue in my file and fixed it before printing.'],
  [4, 'Very good result, delivery was a day later than planned but they kept me updated.'],
  [5, 'Colours came out exactly like my proof. Highly recommended.'],
  [5, 'Packaging was excellent and everything arrived perfect.'],
  [4, 'Solid work for the price.'],
];

function seed({ reset = false } = {}) {
  if (reset) {
    db.exec('DELETE FROM reviews; DELETE FROM orders; DELETE FROM messages; DELETE FROM offers; DELETE FROM conversations; DELETE FROM packages; DELETE FROM gigs; DELETE FROM sessions; DELETE FROM users;');
  }
  const pw = hashPassword('password123');
  tx(() => {
    const insUser = db.prepare(
      `INSERT INTO users (name, email, password_hash, role, country, city, bio, business_name, tagline, equipment, ships_worldwide, avatar_color, last_seen)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))`
    );
    const buyerIds = BUYERS.map((b) =>
      Number(insUser.run(b.name, b.email, pw, 'buyer', b.country, b.city, '', '', '', '', 0, b.color, '-1 hours').lastInsertRowid)
    );
    const insGig = db.prepare('INSERT INTO gigs (printer_id, title, category, description, tags) VALUES (?, ?, ?, ?, ?)');
    const insPkg = db.prepare(
      'INSERT INTO packages (gig_id, tier, name, description, quantity, price_cents, delivery_days, revisions) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const insOrder = db.prepare(
      `INSERT INTO orders (buyer_id, printer_id, gig_id, package_id, title, price_cents, delivery_days, requirements, status, created_at, due_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completed', datetime('now', ?), datetime('now', ?))`
    );
    const insReview = db.prepare(
      `INSERT INTO reviews (order_id, gig_id, printer_id, buyer_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?))`
    );
    let k = 0;
    PRINTERS.forEach((p, pi) => {
      const pid = Number(
        insUser.run(p.name, p.email, pw, 'printer', p.country, p.city, p.bio, p.business, p.tagline, p.equipment, p.worldwide, p.color, `-${pi * 7} minutes`).lastInsertRowid
      );
      for (const g of GIGS[p.email]) {
        const gid = Number(insGig.run(pid, g.title, g.category, g.description, g.tags).lastInsertRowid);
        const pkgIds = g.packages.map((x) =>
          Number(insPkg.run(gid, x.tier, x.name, x.description, x.quantity, Math.round(x.price * 100), x.days, x.revisions).lastInsertRowid)
        );
        const reviews = 1 + ((gid * 7) % 4);
        for (let r = 0; r < reviews; r++, k++) {
          const buyer = buyerIds[k % buyerIds.length];
          const pkgIdx = k % g.packages.length;
          const pk = g.packages[pkgIdx];
          const ago = `-${3 + k * 2} days`;
          const oid = Number(
            insOrder.run(buyer, pid, gid, pkgIds[pkgIdx], `${g.title} — ${pk.name}`, Math.round(pk.price * 100), pk.days, 'Demo order', ago, ago).lastInsertRowid
          );
          const [rating, comment] = COMMENTS[k % COMMENTS.length];
          insReview.run(oid, gid, pid, buyer, rating, comment, ago);
        }
      }
    });
  });
  console.log('Seeded demo marketplace. Demo logins (password: password123): buyer@demo.print, amara@demo.print, jonas@demo.print …');
}

module.exports = { seed };

if (require.main === module) seed({ reset: process.argv.includes('--reset') });
