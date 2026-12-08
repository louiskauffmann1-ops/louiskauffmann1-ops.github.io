// Rend face/dos en projection orthographique : identifiants de pièces (couleurs exactes) + ombrage gris.
const { chromium } = require('playwright'); const fs = require('fs');
const MM = 1; // mm par pixel
(async () => { const br = await chromium.launch(); const p = await br.newPage({ viewport: { width: 800, height: 1800 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://127.0.0.1:8765/nexus/lab/'); await p.setContent('<html><body style="margin:0"></body></html>');
  for (const f of ['vendor/three-ares.min.js', 'ares-3d.js']) await p.addScriptTag({ url: 'http://127.0.0.1:8765/nexus/' + f });
  await p.evaluate(() => AresTroisD.charger('http://127.0.0.1:8765/nexus/ares-corps.bin'));
  const res = await p.evaluate((MM) => {
    const T = TroisD, mod = AresTroisD.modele(); let lo = [1e9, 1e9], hi = [-1e9, -1e9];
    const liste = []; mod.pieces.forEach((pc, i) => (pc.milieu ? [false] : [false, true]).forEach((g) => liste.push([pc, g, i])));
    for (const [pc, g] of liste) for (let k = 0; k < pc.pos.length; k += 3) { const x = g ? -pc.pos[k] : pc.pos[k]; lo[0] = Math.min(lo[0], x); hi[0] = Math.max(hi[0], x); lo[1] = Math.min(lo[1], pc.pos[k + 1]); hi[1] = Math.max(hi[1], pc.pos[k + 1]); }
    const marge = 0.01; lo = lo.map((v) => v - marge); hi = hi.map((v) => v + marge);
    const W = Math.ceil((hi[0] - lo[0]) * 1000 / MM), H = Math.ceil((hi[1] - lo[1]) * 1000 / MM);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; document.body.append(canvas);
    const r = new T.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true }); r.outputColorSpace = 'srgb-linear'; r.setPixelRatio(1); r.setSize(W, H, false);
    const sc = new T.Scene(), geos = [];
    liste.forEach(([pc, g, i], n) => {
      const pos = new Float32Array(pc.pos); if (g) for (let k = 0; k < pos.length; k += 3) pos[k] = -pos[k];
      const idx = new Uint16Array(pc.idx); if (g) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setIndex(new T.BufferAttribute(idx, 1)); geo.computeVertexNormals();
      const id = n + 1, c = new T.Color(); c.setRGB((id & 255) / 255, ((id >> 8) & 255) / 255, 0, 'srgb-linear');
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); m.userData.id = id; sc.add(m); geos.push(m);
    });
    const out = { W, H, lo, hi, liste: liste.map(([pc, g, i]) => ({ i, gauche: g })), vues: {} };
    for (const vue of ['face', 'dos']) {
      const cam = new T.OrthographicCamera(lo[0], hi[0], hi[1], lo[1], 0.01, 10);
      if (vue === 'face') { cam.position.set(0, 0, 3); cam.left = lo[0]; cam.right = hi[0]; } else { cam.position.set(0, 0, -3); cam.left = -hi[0]; cam.right = -lo[0]; }
      cam.lookAt(cam.position.x, cam.position.y, 0); cam.updateProjectionMatrix();
      // ids
      r.setClearColor(0x000000, 1); sc.children.forEach((m) => { m.material = m.userData.mb || (m.userData.mb = m.material); }); r.render(sc, cam);
      const gl = r.getContext(), px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const ids = new Uint16Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = ((H - 1 - y) * W + x) * 4; ids[y * W + x] = px[k] | (px[k + 1] << 8); }
      // ombrage
      const gris = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 });
      const l1 = new T.DirectionalLight(0xffffff, 2.4); l1.position.set(vue === 'face' ? 1.2 : -1.2, 2, vue === 'face' ? 2 : -2); const l2 = new T.HemisphereLight(0xffffff, 0x404040, 0.9);
      sc.add(l1, l2); sc.children.forEach((m) => { if (m.isMesh) m.material = gris; }); r.setClearColor(0x000000, 0); r.render(sc, cam);
      const px2 = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px2); sc.remove(l1, l2);
      const om = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) om[y * W + x] = px2[((H - 1 - y) * W + x) * 4];
      out.vues[vue] = { ids: Array.from(ids), ombre: Array.from(om) };
    }
    return out;
  }, MM);
  fs.writeFileSync('/tmp/corps/rendu2d.json', JSON.stringify(res));
  console.log(errs, res.W, res.H); await br.close(); })();
