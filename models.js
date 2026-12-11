// Procedural building models.
// buildParts(properties) returns a list of parts in local metres around the building centre:
//   { shape: 'box' | 'cyl' | 'ball', x, y, z, sx, sy, sz, color: [r,g,b], gloss: 0..1 }
// x = east, y = north, z = up (z is the centre of the part). The caller rotates by the
// footprint heading and places the result on the ground. Everything is plain data so the
// same generator works for any project added to the GeoJSON files.
(function () {
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const C = {
    sand: hex('#e6d6bb'), stone: hex('#d8c3a0'), white: hex('#f2efe8'), warm: hex('#efe3cf'),
    slab: hex('#f5f3ee'), roof: hex('#cfc6b6'), dark: hex('#3b4148'),
    glassBlue: hex('#4f6d86'), glassSea: hex('#5c8196'), glassBronze: hex('#6d5a46'), glassGrey: hex('#56616b'),
    wood: hex('#8b6a48'), pool: hex('#39b4c6'), lawn: hex('#7c9a4f'), garden: hex('#6a8a45'),
    paving: hex('#dcd5c6'), leaf1: hex('#4e6e33'), leaf2: hex('#5f7f3c'), leaf3: hex('#6f8a3e'), trunk: hex('#6b5238'), palm: hex('#58783a'),
    sea: hex('#2f7f8f'), ground: hex('#cdbfa4'), asphalt: hex('#8f8c86'), pad: hex('#d9cfbd'), mud: hex('#6d6a52'), mg1: hex('#2f4a2a'), mg2: hex('#3a5631'),
    canopy: hex('#cfe3ea'), beach: hex('#eadcbf'), umbrella: hex('#f4efe4'), hull: hex('#f7f7f5'), hull2: hex('#2f3a44'),
  };

  function rng(seedStr) {
    let h = 2166136261;
    for (const ch of seedStr) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  }

  const box = (out, x, y, z0, sx, sy, sz, color, gloss = 0) => out.push({ shape: 'box', x, y, z: z0 + sz / 2, sx, sy, sz, color, gloss });
  const cyl = (out, x, y, z0, r, h, color) => out.push({ shape: 'cyl', x, y, z: z0 + h / 2, sx: r * 2, sy: r * 2, sz: h, color, gloss: 0 });
  const ball = (out, x, y, z, rx, rz, color, gloss = 0) => out.push({ shape: 'ball', x, y, z, sx: rx * 2, sy: rx * 2, sz: rz * 2, color, gloss });
  const cone = (out, x, y, z0, r, h, color, gloss = 0) => out.push({ shape: 'cone', x, y, z: z0 + h / 2, sx: r * 2, sy: r * 2, sz: h, color, gloss });
  // Box rotated about the vertical axis (degrees, counter-clockwise).
  const rbox = (out, x, y, z0, sx, sy, sz, rot, color, gloss = 0) => out.push({ shape: 'box', x, y, z: z0 + sz / 2, sx, sy, sz, rot, color, gloss });

  function tree(out, x, y, r, kind) {
    if (kind === 'palm') {
      const h = 6 + r() * 4;
      cyl(out, x, y, 0, 0.28, h, C.trunk);
      ball(out, x, y, h + 0.4, 2.6, 0.9, C.palm);
    } else {
      const h = 2 + r() * 1.5, cr = 1.8 + r() * 1.8;
      cyl(out, x, y, 0, 0.22, h, C.trunk);
      ball(out, x, y, h + cr * 0.7, cr, cr * 0.85, [C.leaf1, C.leaf2, C.leaf3][Math.floor(r() * 3)]);
    }
  }

  // Ground plate with paving and planting around a footprint.
  function plot(out, w, d, r, margin = 8, trees = 6) {
    box(out, 0, 0, 0, w + margin * 2, d + margin * 2, 0.25, C.paving);
    box(out, 0, -(d / 2 + margin * 0.55), 0.25, w + margin * 1.6, margin * 0.7, 0.12, C.lawn);
    for (let i = 0; i < trees; i++) {
      const side = i % 4, t = r() - 0.5;
      const x = side < 2 ? t * (w + margin) : (side === 2 ? -1 : 1) * (w / 2 + margin * 0.6);
      const y = side >= 2 ? t * (d + margin) : (side === 0 ? -1 : 1) * (d / 2 + margin * 0.6);
      tree(out, x, y, r, r() < 0.4 ? 'palm' : 'tree');
    }
  }

  function tower(out, p, r, style) {
    const w = p.footprint?.widthM || 36, d = p.footprint?.depthM || 32;
    const H = p.renderH, fh = style === 'office' ? 4.2 : 3.5;
    const glass = style === 'office' ? C.glassBlue : style === 'hotel' ? C.glassBronze : (r() < 0.5 ? C.glassSea : C.glassGrey);
    const wall = [C.sand, C.white, C.warm, C.stone][Math.floor(r() * 4)];
    plot(out, w + 10, d + 10, r, 10, 8);
    // Podium
    const podH = Math.min(14, H * 0.12);
    box(out, 0, 0, 0.25, w + 10, d + 10, podH, wall);
    box(out, 0, -(d + 10) / 2 - 0.05, 0.25, w + 8, 0.3, podH * 0.55, glass, 0.8);
    box(out, 0, 0, podH + 0.25, w + 8, d + 8, 0.4, C.lawn);
    // Shaft, with setbacks for tall towers
    const tiers = H > 200 ? 4 : H > 120 ? 2 : 1;
    let z = podH + 0.25, tw = w, td = d;
    const shaftH = H - podH;
    for (let t = 0; t < tiers; t++) {
      const th = shaftH * (tiers === 1 ? 1 : [0.42, 0.28, 0.18, 0.12][t] / (tiers === 2 ? 0.7 : 1));
      box(out, 0, 0, z, tw - 1.5, td - 1.5, th, glass, style === 'residential' ? 0.6 : 0.85);
      const n = Math.max(1, Math.floor(th / fh));
      for (let i = 1; i <= n; i++) {
        const zi = z + i * (th / n) - 0.3;
        if (style === 'office') box(out, 0, 0, zi, tw - 1.2, td - 1.2, 0.3, C.slab);
        else box(out, 0, 0, zi, tw + 1.4, td + 1.4, 0.35, C.slab);
      }
      // Vertical piers / fins
      const fin = style === 'office' ? 0.5 : 1.6, finC = style === 'office' ? C.slab : wall;
      for (const [fx, fy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(out, fx * (tw / 2 - fin / 2), fy * (td / 2 - fin / 2), z, fin, fin, th, finC);
      if (style !== 'office') {
        box(out, 0, -(td / 2), z, 2.2, 1.2, th, wall);
        box(out, 0, td / 2, z, 2.2, 1.2, th, wall);
      } else {
        for (const k of [-1, 1]) {
          box(out, k * tw / 6, -td / 2 + 0.2, z, 0.35, 0.8, th, C.slab);
          box(out, k * tw / 6, td / 2 - 0.2, z, 0.35, 0.8, th, C.slab);
        }
      }
      z += th; tw *= 0.8; td *= 0.8;
    }
    // Crown
    box(out, 0, 0, z, tw * 0.9, td * 0.9, 0.6, C.roof);
    box(out, tw * 0.1, 0, z + 0.6, tw * 0.45, td * 0.4, 4.5, C.dark);
    if (style === 'hotel' || r() < 0.3) box(out, -tw * 0.2, 0, z + 0.6, tw * 0.35, td * 0.5, 0.3, C.pool, 0.9);
    if (H > 200) box(out, 0, 0, z + 0.6, 1.2, 1.2, H * 0.12, C.slab);
  }

  function midrise(out, p, r) {
    const w = p.footprint?.widthM || 55, d = p.footprint?.depthM || 30, H = p.renderH;
    const wall = [C.white, C.warm, C.sand][Math.floor(r() * 3)];
    plot(out, w, d, r, 9, 10);
    const n = Math.max(2, Math.round(H / 3.5));
    for (let i = 0; i < n; i++) {
      const z = 0.25 + i * 3.5, inset = i % 2 ? 1.2 : 0;
      box(out, inset, 0, z, w - 2 - inset, d - 3, 3.5, i === 0 ? C.glassGrey : wall, i === 0 ? 0.7 : 0);
      box(out, inset, -(d - 3) / 2 - 0.1, z + 0.6, (w - 4) * 0.7, 0.3, 2.3, C.glassSea, 0.8);
      box(out, 0, -1.2, z + 3.2, w, d - 1, 0.3, C.slab);
    }
    const top = 0.25 + n * 3.5;
    for (let s = 0; s < 8; s++) box(out, -w / 2 + 4 + s * 1.4, 0, top + 2.8, 0.3, d * 0.45, 0.3, C.wood);
    for (const k of [-1, 1]) box(out, k * (w / 2 - 4), 0, top, 0.4, 0.4, 3, C.wood);
  }

  function villa(out, p, r) {
    const w = (p.footprint?.widthM || 16) + 4, d = (p.footprint?.depthM || 22) + 2;
    const wall = [C.warm, C.sand, C.white, C.stone][Math.floor(r() * 4)];
    // Garden plot, hedge and pool
    box(out, 0, 0, 0, w + 10, d + 12, 0.2, C.garden);
    box(out, 0, d / 2 + 4, 0.2, w + 10, 4, 0.05, C.paving);
    box(out, -(w + 10) / 2 + 0.5, 0, 0.2, 1, d + 12, 1.4, C.leaf2);
    box(out, (w + 10) / 2 - 0.5, 0, 0.2, 1, d + 12, 1.4, C.leaf2);
    box(out, w * 0.1, -(d / 2 + 2.5), 0.2, w * 0.55, 3.6, 0.15, C.pool, 0.95);
    box(out, w * 0.1, -(d / 2 + 2.5), 0.2, w * 0.55 + 1.5, 5.1, 0.08, C.paving);
    // Stepped volumes with deep terraces
    const off = (r() - 0.5) * w * 0.25;
    box(out, 0, 0, 0.2, w, d * 0.72, 3.8, wall);
    box(out, 0, -d * 0.36 - 0.1, 0.6, w * 0.8, 0.3, 2.8, C.glassGrey, 0.85);
    box(out, 0, 0, 4.0, w + 1.2, d * 0.72 + 1.2, 0.35, C.slab);
    box(out, off, d * 0.06, 4.35, w * 0.72, d * 0.55, 3.5, wall);
    box(out, off, d * 0.06 - d * 0.275 - 0.1, 4.8, w * 0.6, 0.3, 2.5, C.glassGrey, 0.85);
    box(out, off, d * 0.06, 7.85, w * 0.72 + 1, d * 0.55 + 1, 0.35, C.slab);
    if ((p.floors || 2) >= 3) {
      box(out, off - w * 0.12, d * 0.12, 8.2, w * 0.42, d * 0.38, 3.2, wall);
      box(out, off - w * 0.12, d * 0.12, 11.4, w * 0.42 + 0.8, d * 0.38 + 0.8, 0.3, C.slab);
    }
    // Timber pergola on the terrace
    for (let s = 0; s < 6; s++) box(out, -w / 2 + 1 + s * (w * 0.08), -d * 0.28, 7.9, 0.25, d * 0.22, 0.25, C.wood);
    for (let i = 0; i < 3; i++) tree(out, (r() - 0.5) * (w + 6), d / 2 + 1 + r() * 3, r, r() < 0.5 ? 'palm' : 'tree');
    tree(out, -(w / 2 + 2), -(d / 2 + 3), r, 'palm');
  }

  function podium(out, p, r) {
    const w = p.footprint?.widthM || 90, d = p.footprint?.depthM || 60, H = p.renderH || 15;
    plot(out, w, d, r, 10, 14);
    box(out, 0, 0, 0.25, w, d, H, C.sand);
    box(out, 0, -d / 2 - 0.1, 0.25, w - 6, 0.3, Math.min(6, H * 0.5), C.glassBronze, 0.8);
    box(out, 0, 0, H + 0.25, w - 4, d - 4, 0.4, C.lawn);
    for (let i = 0; i < 8; i++) {
      const before = out.length;
      tree(out, (r() - 0.5) * (w - 12), (r() - 0.5) * (d - 12), r, 'tree');
      for (let k = before; k < out.length; k++) out[k].z += H + 0.6;
    }
    for (let s = 0; s < 10; s++) box(out, -w / 2 + 6 + s * (w - 12) / 9, -d / 2 + 6, H + 0.6, 0.4, 10, 3.5, C.wood);
  }

  function station(out, p, r) {
    const w = p.footprint?.widthM || 130, d = p.footprint?.depthM || 55;
    plot(out, w, d, r, 12, 16);
    box(out, 0, 0, 0.25, w * 0.9, d * 0.7, 7, C.glassSea, 0.85);
    for (let i = 0; i < 12; i++) {
      const x = -w / 2 + (i + 0.5) * (w / 12);
      box(out, x, 0, 8 + Math.sin(i / 11 * Math.PI) * 6, w / 12 + 0.3, d, 0.8, C.white);
    }
    for (const k of [-1, 1]) for (let i = 0; i < 6; i++) box(out, -w / 2 + 8 + i * (w - 16) / 5, k * d * 0.4, 0.25, 0.8, 0.8, 8, C.white);
  }

  function cultural(out, p, r) {
    const w = p.footprint?.widthM || 110, d = p.footprint?.depthM || 80, H = p.renderH || 35;
    plot(out, w, d, r, 14, 18);
    box(out, 0, 0, 0.25, w, d, 6, C.stone);
    for (let i = 0; i < 5; i++) {
      const s = 1 - i * 0.16;
      box(out, (i - 2) * 4, 0, 6.25 + i * (H - 6) / 5, w * s * 0.85, d * s * 0.85, (H - 6) / 5, i % 2 ? C.white : C.sand);
    }
    box(out, 0, -d / 2 - 0.1, 0.25, w * 0.7, 0.3, 5, C.glassBronze, 0.85);
  }


  // ---------- Bespoke models for key landmark buildings ----------
  // Facade fins on the four faces of a w x d prism from z0 to z1.
  function fins(out, w, d, z0, z1, spacing, color, depth = 0.6, width = 0.35, ox = 0, oy = 0) {
    const h = z1 - z0;
    for (let x = -w / 2 + spacing / 2; x < w / 2; x += spacing) {
      box(out, ox + x, oy - d / 2 - depth / 2, z0, width, depth, h, color);
      box(out, ox + x, oy + d / 2 + depth / 2, z0, width, depth, h, color);
    }
    for (let y = -d / 2 + spacing / 2; y < d / 2; y += spacing) {
      box(out, ox - w / 2 - depth / 2, oy + y, z0, depth, width, h, color);
      box(out, ox + w / 2 + depth / 2, oy + y, z0, depth, width, h, color);
    }
  }

  // L'IMAD Towers: slender twin office towers with a cluster of stepped, fluted prisms
  // rising to a needle (after Modon's AlMarkaz skyline render).
  function limad(out, p, r) {
    const H = p.renderH || 280;
    const glass = [0.70, 0.75, 0.80], silver = [0.86, 0.88, 0.90];
    box(out, 0, 0, 0, 70, 70, 0.3, C.paving);
    // Lobby
    box(out, 0, 0, 0.3, 46, 46, 14, C.glassGrey, 0.85);
    box(out, 0, 0, 14.3, 48, 48, 1.2, C.slab);
    // Central core prism
    const coreTop = H * 0.86;
    box(out, 0, 0, 15.5, 26, 26, coreTop - 15.5, glass, 0.9);
    fins(out, 26, 26, 15.5, coreTop, 2.6, silver, 0.5, 0.3);
    // Eight flutes (two per face) stepping back at different heights
    const flutes = [[-1, 0, 0.62], [1, 0, 0.74], [0, -1, 0.80], [0, 1, 0.68], [-1, -1, 0.50], [1, 1, 0.56], [-1, 1, 0.44], [1, -1, 0.40]];
    for (const [fx, fy, k] of flutes) {
      const w = fx && fy ? 9 : fx ? 8 : 16, d = fx && fy ? 9 : fx ? 16 : 8;
      const x = fx * (fx && fy ? 15 : 17), y = fy * (fx && fy ? 15 : 17);
      const top = H * k;
      box(out, x, y, 15.5, w, d, top - 15.5, glass, 0.9);
      fins(out, w, d, 15.5, top, 2.6, silver, 0.4, 0.25, x, y);
      // stepped cap of each flute
      box(out, x, y, top, w + 0.6, d + 0.6, 1.2, silver);
      box(out, x * 0.85, y * 0.85, top + 1.2, w * 0.6, d * 0.6, 6, glass, 0.9);
    }
    // Crown: narrowing stages and spire
    let z = coreTop, s = 22;
    for (let i = 0; i < 4; i++) {
      box(out, 0, 0, z, s + 0.8, s + 0.8, 1, silver);
      box(out, 0, 0, z + 1, s, s, H * 0.025, glass, 0.9);
      z += 1 + H * 0.025; s *= 0.72;
    }
    box(out, 0, 0, z, 2.2, 2.2, H - z + H * 0.06, silver, 0.4);
    // Floor lines every three floors
    for (let zz = 20; zz < coreTop; zz += 12.6) box(out, 0, 0, zz, 26.8, 26.8, 0.5, silver);
  }

  // "Interlock" podium between the L'IMAD towers: stacked, offset white lattice blocks with green terraces.
  function interlock(out, p, r) {
    const w = p.footprint?.widthM || 150, d = p.footprint?.depthM || 60;
    plot(out, w, d, r, 10, 18);
    const blocks = [[-w * 0.3, 0, 0, w * 0.38, d * 0.9, 12], [w * 0.25, -d * 0.1, 0, w * 0.45, d * 0.8, 12], [-w * 0.05, d * 0.05, 12, w * 0.5, d * 0.7, 10], [w * 0.3, d * 0.1, 12, w * 0.3, d * 0.6, 10], [-w * 0.32, -d * 0.05, 12, w * 0.25, d * 0.6, 10], [w * 0.05, 0, 22, w * 0.35, d * 0.55, 9]];
    for (const [x, y, z, bw, bd, bh] of blocks) {
      box(out, x, y, 0.25 + z, bw - 2, bd - 2, bh, C.glassGrey, 0.8);
      // lattice: white frame with vertical and horizontal bars
      for (let xx = -bw / 2; xx <= bw / 2 + 0.01; xx += 4) {
        box(out, x + xx, y - bd / 2, 0.25 + z, 0.6, 0.8, bh, C.white);
        box(out, x + xx, y + bd / 2, 0.25 + z, 0.6, 0.8, bh, C.white);
      }
      for (let zz = 0; zz <= bh; zz += bh / 3) box(out, x, y, 0.25 + z + zz - (zz >= bh ? 0.6 : 0), bw, bd, 0.6, C.white);
      box(out, x, y, 0.25 + z + bh, bw - 3, bd - 3, 0.4, C.lawn);
      for (let i = 0; i < 4; i++) {
        const b = out.length; tree(out, x + (r() - 0.5) * (bw - 8), y + (r() - 0.5) * (bd - 8), r, 'tree');
        for (let k = b; k < out.length; k++) out[k].z += 0.25 + z + bh + 0.4;
      }
    }
  }

  // AlMarkaz residential towers D12 / D13: white wraparound balconies, planters every third floor,
  // sand-coloured vertical frames and a rooftop amenity deck.
  function markazResidence(out, p, r) {
    const w = p.footprint?.widthM || 38, d = p.footprint?.depthM || 32, F = p.floors || 36, fh = 3.5;
    plot(out, w + 8, d + 8, r, 10, 10);
    box(out, 0, 0, 0.25, w + 8, d + 8, 8, C.sand);
    box(out, 0, -(d + 8) / 2 - 0.1, 0.25, w + 4, 0.3, 5.5, C.glassBronze, 0.85);
    box(out, 0, 0, 8.25, w + 6, d + 6, 0.4, C.lawn);
    const z0 = 8.65, top = z0 + F * fh;
    box(out, 0, 0, z0, w - 3, d - 3, F * fh, C.glassSea, 0.8);
    for (let i = 1; i <= F; i++) {
      const z = z0 + i * fh - 0.3, deep = i % 2 ? 2.2 : 1.4;
      box(out, 0, 0, z, w + deep, d + deep, 0.3, C.slab);
      if (i % 3 === 0) {
        box(out, 0, -(d + deep) / 2 + 0.4, z + 0.3, w * 0.7, 0.8, 0.7, C.leaf2);
        box(out, 0, (d + deep) / 2 - 0.4, z + 0.3, w * 0.7, 0.8, 0.7, C.leaf2);
      }
    }
    for (const fx of [-0.5, -0.17, 0.17, 0.5]) {
      box(out, fx * (w - 1), -d / 2, z0, 1.2, 1.6, F * fh, C.sand);
      box(out, fx * (w - 1), d / 2, z0, 1.2, 1.6, F * fh, C.sand);
    }
    box(out, 0, 0, top, w + 1, d + 1, 0.8, C.slab);
    box(out, -w * 0.15, 0, top + 0.8, w * 0.5, d * 0.45, 0.3, C.pool, 0.95);
    for (let s = 0; s < 10; s++) box(out, w * 0.2, -d * 0.3 + s * d * 0.066, top + 4, w * 0.3, 0.3, 0.3, C.wood);
    for (const k of [-1, 1]) box(out, w * 0.2 + k * w * 0.14, 0, top + 0.8, 0.4, 0.4, 3.2, C.wood);
    box(out, w * 0.3, d * 0.3, top + 0.8, w * 0.25, d * 0.25, 5, C.dark);
  }

  // One Maryah Place: two Grade A office towers on a shared podium, with sloped crowns.
  function oneMaryah(out, p, r) {
    plot(out, 90, 50, r, 10, 12);
    box(out, 0, 0, 0.25, 92, 52, 16, C.stone);
    box(out, 0, -26.1, 0.25, 86, 0.3, 10, C.glassBronze, 0.85);
    box(out, 0, 0, 16.25, 90, 50, 0.4, C.lawn);
    for (const [x, H] of [[-24, p.renderH || 170], [24, (p.renderH || 170) * 0.82]]) {
      box(out, x, 0, 16.6, 34, 34, H - 16.6, C.glassBlue, 0.9);
      fins(out, 34, 34, 16.6, H, 3, C.slab, 0.7, 0.4, x, 0);
      for (let z = 20; z < H; z += 12.6) box(out, x, 0, z, 34.8, 34.8, 0.5, C.slab);
      // sloped crown made of stepped slices
      for (let i = 0; i < 6; i++) box(out, x, -6 + i * 2.6, H + i * 2.2, 34, 34 - i * 5.2, 2.2, C.glassBlue, 0.9);
    }
  }

  // Guggenheim Abu Dhabi (Frank Gehry): a cluster of stacked white gallery blocks and tall cones.
  function guggenheim(out, p, r) {
    box(out, 0, 0, 0, 170, 130, 0.3, C.paving);
    const blocks = [[-30, -10, 0, 60, 40, 14], [25, 5, 0, 70, 45, 16], [-5, 30, 0, 50, 35, 12], [10, -35, 0, 55, 30, 12],
      [-20, 5, 14, 45, 30, 14], [20, 15, 16, 40, 30, 12], [0, -15, 12, 35, 25, 12], [-10, 15, 28, 30, 22, 10], [15, -5, 28, 25, 20, 12]];
    for (const [x, y, z, w, d, h] of blocks) {
      box(out, x, y, 0.3 + z, w, d, h, C.white);
      box(out, x, y - d / 2 - 0.1, 0.3 + z + 2, w * 0.7, 0.3, h - 4, C.glassGrey, 0.8);
    }
    const cones = [[-45, 25, 14, 62], [40, -30, 16, 70], [55, 30, 12, 48], [-10, -50, 10, 40], [0, 45, 9, 36], [-55, -35, 8, 30]];
    for (const [x, y, rr, h] of cones) {
      cone(out, x, y, 0.3, rr, h, C.white, 0.15);
      cyl(out, x, y, 0.3, rr * 1.05, 2, C.paving);
    }
    for (let i = 0; i < 14; i++) tree(out, -80 + r() * 160, -62 + r() * 6, r, 'palm');
  }

  // Zayed National Museum (Foster + Partners): landscaped mound crowned by five steel "feather" towers.
  function zayedMuseum(out, p, r) {
    box(out, 0, 0, 0, 150, 120, 0.3, C.paving);
    ball(out, 0, 0, 0, 60, 18, C.garden);
    box(out, 0, -45, 0.3, 80, 20, 10, C.stone);
    box(out, 0, -55.1, 1, 70, 0.3, 7, C.glassBronze, 0.85);
    const H = p.renderH || 124;
    const feathers = [[-14, 4, 1.0, 10], [-6, -2, 0.92, 18], [2, 6, 0.85, 26], [10, 0, 0.78, 34], [17, 8, 0.7, 42]];
    for (const [x, y, k, rot] of feathers) {
      for (let i = 0; i < 6; i++) {
        const segH = (H * k - 10) / 6;
        rbox(out, x + i * 0.4, y, 10 + i * segH, 3.2 - i * 0.35, 18 - i * 2.2, segH, rot, [0.80, 0.81, 0.80], 0.55);
      }
    }
  }

  // Dar Al Funoon theatre: sculpted shells over a glass foyer.
  function darAlFunoon(out, p, r) {
    const w = p.footprint?.widthM || 110, d = p.footprint?.depthM || 80;
    plot(out, w, d, r, 16, 20);
    box(out, 0, 0, 0.25, w * 0.85, d * 0.8, 8, C.glassBronze, 0.85);
    ball(out, -w * 0.18, 0, 8, w * 0.32, 22, C.white, 0.2);
    ball(out, w * 0.22, d * 0.05, 8, w * 0.26, 17, C.white, 0.2);
    ball(out, 0, -d * 0.25, 8, w * 0.2, 11, C.white, 0.2);
    box(out, 0, -d / 2 - 6, 0.25, w * 0.7, 10, 0.4, C.pool, 0.95);
  }

  // AlMarkaz station: long glass hall under a wave of white roof ribs.

  // Courtyard housing block (the dominant mid-rise type in Modon's AlMarkaz render):
  // four white wings around a planted courtyard, with a glazed ground floor and roof gardens.
  function courtyard(out, p, r) {
    const w = p.footprint?.widthM || 58, d = p.footprint?.depthM || 40, H = p.renderH, fh = 3.5;
    const wall = [C.white, C.warm, C.white, C.sand][Math.floor(r() * 4)], t = 12;
    plot(out, w, d, r, 9, 8);
    const wings = [[0, -(d / 2 - t / 2), w, t], [0, d / 2 - t / 2, w, t], [-(w / 2 - t / 2), 0, t, d - 2 * t], [w / 2 - t / 2, 0, t, d - 2 * t]];
    const n = Math.max(2, Math.round(H / fh));
    wings.forEach(([x, y, ww, dd], wi) => {
      const nn = wi === 1 && n > 4 ? n - 2 : n; // one lower wing opens the courtyard to the sun
      box(out, x, y, 0.25, ww - 1, dd - 1, fh, C.glassGrey, 0.7);
      box(out, x, y, 0.25 + fh, ww, dd, (nn - 1) * fh, wall);
      for (let i = 1; i < nn; i++) {
        box(out, x, y, 0.25 + i * fh + 0.9, ww + 0.2, dd + 0.2, 1.6, C.glassSea, 0.75);
        box(out, x, y, 0.25 + i * fh, ww + 1.2, dd + 1.2, 0.3, C.slab);
      }
      box(out, x, y, 0.25 + nn * fh, ww - 2, dd - 2, 0.4, C.lawn);
      if (r() < 0.6) { const b = out.length; tree(out, x, y, r, 'tree'); for (let k = b; k < out.length; k++) out[k].z += 0.65 + nn * fh; }
    });
    box(out, 0, 0, 0.25, w - 2 * t, d - 2 * t, 0.3, C.lawn);
    box(out, (r() - 0.5) * 6, 0, 0.55, Math.min(10, w - 2 * t - 6), 4, 0.15, C.pool, 0.9);
    for (let i = 0; i < 4; i++) tree(out, (r() - 0.5) * (w - 2 * t - 6), (r() - 0.5) * (d - 2 * t - 6), r, r() < 0.4 ? 'palm' : 'tree');
  }

  // Equinox Hotel & Residences: slender white tower read as stacked horizontal bands.
  function equinox(out, p, r) {
    const w = p.footprint?.widthM || 40, d = p.footprint?.depthM || 40, H = p.renderH || 150, fh = 3.6;
    plot(out, w + 20, d + 20, r, 10, 12);
    box(out, 0, 0, 0.25, w + 18, d + 18, 10, C.white);
    box(out, 0, -(d + 18) / 2 - 0.1, 0.25, w + 14, 0.3, 7, C.glassBronze, 0.85);
    box(out, 0, 0, 10.25, w + 16, d + 16, 0.4, C.paving);
    box(out, -w * 0.25, 0, 10.65, w * 0.8, d * 0.35, 0.2, C.pool, 0.9);
    const n = Math.floor((H - 18) / fh);
    let z = 10.65;
    box(out, 0, 0, z, w - 4, d - 4, n * fh, C.glassBronze, 0.8);
    for (let i = 1; i <= n; i++) {
      const k = 1 + 0.06 * Math.sin(i / 4);
      box(out, 0, 0, z + i * fh - 0.9, (w + 1.5) * k, (d + 1.5) * k, 0.9, C.white);
    }
    z += n * fh;
    box(out, 0, 0, z, w * 0.8, d * 0.8, 6, C.white);
    box(out, 0, 0, z + 6, w * 0.6, d * 0.6, 0.3, C.pool, 0.9);
  }

  // School campus: low courtyard building, sports pitch and running track.
  function school(out, p, r) {
    const w = p.footprint?.widthM || 70, d = p.footprint?.depthM || 50;
    box(out, 0, 0, 0, w + 30, d + 50, 0.25, C.paving);
    courtyard(out, { footprint: { widthM: w, depthM: d * 0.7 }, renderH: 12 }, r);
    box(out, 0, d * 0.62, 0.25, w * 0.9, d * 0.5, 0.15, [0.82, 0.42, 0.33]);
    box(out, 0, d * 0.62, 0.4, w * 0.75, d * 0.36, 0.1, C.lawn);
  }

  function markazStation(out, p, r) {
    const w = p.footprint?.widthM || 140, d = p.footprint?.depthM || 60;
    plot(out, w, d, r, 12, 18);
    box(out, 0, 0, 0.25, w * 0.85, d * 0.6, 9, C.glassSea, 0.9);
    for (let i = 0; i < 24; i++) {
      const x = -w / 2 + (i + 0.5) * (w / 24), h = 10 + Math.sin((i / 23) * Math.PI) * 9;
      box(out, x, 0, h, 1.2, d, 0.8, C.white);
      for (const k of [-1, 1]) box(out, x, k * (d / 2 - 1), 0.25, 0.8, 0.8, h, C.white);
    }
    box(out, 0, 0, 0.25, w * 0.86, d * 0.62, 0.5, C.paving);
  }

  const BESPOKE = { limad, interlock, 'markaz-residence': markazResidence, 'one-maryah': oneMaryah, guggenheim, 'zayed-museum': zayedMuseum, 'dar-al-funoon': darAlFunoon, 'markaz-station': markazStation, equinox, school };

  function buildParts(p) {
    const r = rng(p.id || p.name || 'x');
    const out = [];
    const style = p.type;
    if (p.model && BESPOKE[p.model]) BESPOKE[p.model](out, p, r);
    else if (style === 'villa') villa(out, p, r);
    else if (style === 'transport') station(out, p, r);
    else if (style === 'cultural') cultural(out, p, r);
    else if (style === 'mixed' && p.renderH <= 25) podium(out, p, r);
    else if (p.renderH <= 45 && style === 'residential') ((p.footprint?.widthM || 0) >= 50 ? courtyard : midrise)(out, p, r);
    else tower(out, p, r, style === 'office' ? 'office' : style === 'hotel' ? 'hotel' : 'residential');
    return out;
  }

  window.BuildingModels = { buildParts, bespoke: Object.keys(BESPOKE), palette: C };
})();
