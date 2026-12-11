/* Rotate a Scene (Foundry VTT v14). Paste into a Script macro. */
(async () => {
  const DialogV2 = foundry.applications.api.DialogV2;
  const FilePicker = foundry.applications.apps.FilePicker;
  const fail = message => { throw new Error(message); };
  if (!game.user.isGM) return ui.notifications.error("A GM must run this macro.");
  if (Number(String(game.version).split('.')[0]) !== 14) return ui.notifications.error("This macro supports Foundry VTT v14 only.");
  // Snapshot the viewed scene and list, but resolve the selected ID again on submit.
  const viewedSceneId = canvas.scene?.id ?? null;
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const sceneOptions = [...game.scenes.contents].sort((a,b) => a.name.localeCompare(b.name)).map(s => {
    const rotation = s.flags?.world?.sceneRotationMacro?.degrees;
    const detail = Number.isFinite(rotation) ? ` • ${rotation}° from original` : ' • original or untracked';
    return `<option value="${escapeHTML(s.id)}"${s.id === viewedSceneId ? ' selected' : ''}>${escapeHTML(s.name + detail + ' • ID ' + s.id)}</option>`;
  }).join('');
  if (!sceneOptions) return ui.notifications.error("There are no scenes to rotate.");

  // Prepare a detached copy for both preview and creation; this makes no writes.
  async function prepareRotation(form) {
    const magnitude = Number(form.angle);
    const inverted = form.invert === true || form.invert === 'true' || form.invert === 'on' || form.invert === 1;
    const signedAngle = inverted ? -magnitude : magnitude;
    // Geometry uses a normalized clockwise angle; warnings retain the signed request.
    const clockwiseAngle = ((signedAngle % 360) + 360) % 360;
    const requestedLabel = `${signedAngle}° ${inverted ? 'counterclockwise' : 'clockwise'}`;

    if (![90,180,270].includes(magnitude)) fail("Invalid angle.");
    if (!['viewed', 'select'].includes(form.sceneSource)) fail("Invalid scene source.");
    const sceneId = form.sceneSource === 'viewed' ? viewedSceneId : form.sceneId;
    const scene = sceneId ? game.scenes.get(sceneId) : null;
    if (!scene) fail(form.sceneSource === 'viewed' ? "No viewed scene is available. Choose a scene from the list." : "The selected scene is no longer available.");
    const gridType = scene.grid.type;
    if (![CONST.GRID_TYPES.GRIDLESS, CONST.GRID_TYPES.SQUARE].includes(gridType)) fail("Hex grids are not supported; their orientation and stagger need special handling.");
    if (scene.shiftX || scene.shiftY) fail("Scenes with a shifted scene rectangle are not yet supported.");
    const src = scene.toObject();
    const imageKeys = ['background', 'foreground', 'fog'];
    const replaceArt = form.replaceArt === true || form.replaceArt === 'true' || form.replaceArt === 'on' || form.replaceArt === 1;
    const hasReplacement = replaceArt && (src.levels || []).some(level => ['background','foreground'].some(key => String(form[`art_${level._id}_${key}`] || '').trim()));
    const oldHistory = src.flags?.world?.sceneRotationMacro;
    // Copies made before history was introduced cannot be safely traced by name alone.
    if (!oldHistory && /\(-?(?:90|180|270)° (?:clockwise|counterclockwise)\)$/.test(scene.name)) {
      fail("This appears to be a copy from an older macro version without image history. Rotate its original scene again to create a traceable copy; if this is an unrelated scene, rename it first.");
    }
    let history, warning = null, rootScene = null;
    if (oldHistory) {
      if (![1,2].includes(oldHistory.version) || !oldHistory.rootSceneId || ![0,90,180,270].includes(oldHistory.degrees) || !oldHistory.assets || typeof oldHistory.assets !== 'object') fail("This scene has invalid rotation history.");
      rootScene = game.scenes.get(oldHistory.rootSceneId);
      if (!rootScene) fail("The original scene recorded for this copy no longer exists. Restore it before rotating this scene again.");
      const rootLevels = new Map((rootScene.toObject().levels || []).map(l => [l._id,l]));
      if (Object.keys(oldHistory.assets).length !== (src.levels || []).length) fail("The levels changed since this scene was rotated. Start again from the original scene.");
      for (const level of src.levels || []) {
        const saved = oldHistory.assets[level._id], root = rootLevels.get(level._id);
        if (!saved || !root) fail("A level is missing from the original scene or rotation history. Start again from the original scene.");
        for (const key of imageKeys) {
          const entry = saved[key];
          if (!entry || (entry.original !== null && typeof entry.original !== 'string') || (entry.output !== null && typeof entry.output !== 'string')) fail("This scene has incomplete image history.");
          if ((level[key]?.src || null) !== entry.output) fail(`The ${key} image on level '${level.name}' changed after rotation. Start from the original scene or make a fresh scene for the replacement image.`);
          const replacing = replaceArt && key !== 'fog' && String(form[`art_${level._id}_${key}`] || '').trim();
          if (!replacing && !entry.replacement && (root[key]?.src || null) !== entry.original) fail(`The original ${key} image on level '${level.name}' has changed. Start a new rotation from the original scene.`);
          if (entry.originalHash != null && !/^[a-f0-9]{64}$/.test(entry.originalHash)) fail("This scene has invalid image fingerprint data.");
          if (entry.baseAngle != null && ![0,90,180,270].includes(entry.baseAngle)) fail("This scene has invalid image orientation data.");
        }
      }
      history = foundry.utils.deepClone(oldHistory);
      const total = (history.degrees + clockwiseAngle) % 360;
      const message = hasReplacement
        ? 'Replacement art will use the chosen orientation; other images follow the selected image option.'
        : form.images === 'upload'
        ? 'Images use their tracked original sources and orientations, avoiding another compression of this copy.'
        : 'Image paths without replacement art will be removed from the new copy; their original-image history will be retained.';
      warning = `<p><strong>${escapeHTML(scene.name)}</strong> is already rotated relative to <strong>${escapeHTML(rootScene.name)}</strong>.</p><p>Previous rotation: ${history.degrees}° clockwise. This rotation: ${requestedLabel}. <strong>Total: ${total}° clockwise.</strong></p><p>${message}</p>`;
    } else {
      history = {version:1, rootSceneId:scene.id, degrees:0, assets:{}};
      for (const level of src.levels || []) {
        history.assets[level._id] = {};
        for (const key of imageKeys) {
          const path = level[key]?.src || null;
          history.assets[level._id][key] = {original:path, output:path};
        }
      }
    }
    const imageAngle = (history.degrees + clockwiseAngle) % 360;
    const imagePlan = {};
    let unverifiedHistory = false;
    for (const level of src.levels || []) {
      imagePlan[level._id] = {};
      for (const key of imageKeys) {
        let entry = history.assets[level._id][key];
        const replacement = replaceArt && key !== 'fog' ? String(form[`art_${level._id}_${key}`] || '').trim() : '';
        if (replacement) {
          const mode = form[`art_${level._id}_${key}_orientation`] || 'rotate';
          if (!['rotate','ready'].includes(mode)) fail(`Invalid replacement image orientation for '${level.name}'.`);
          entry = history.assets[level._id][key] = {
            original: replacement, output: null, originalHash: null,
            baseAngle: mode === 'ready' ? imageAngle : history.degrees,
            replacement: true
          };
        }
        const useImage = Boolean(replacement) || form.images === 'upload';
        if (oldHistory && useImage && entry.original && !entry.originalHash && !replacement) unverifiedHistory = true;
        imagePlan[level._id][key] = {
          path: useImage ? entry.original : null,
          angle: (imageAngle - (entry.baseAngle || 0) + 360) % 360
        };
      }
    }
    history.version = 2;
    if (unverifiedHistory) {
      warning = (warning || '') + '<p><strong>Older image history has no file fingerprints.</strong> The macro cannot verify whether those files changed since the earlier rotation. If you continue, their current contents will be fingerprinted for future rotations. Cancel and start from the original scene if you are unsure.</p>';
    }
    const w = src.width, h = src.height, size = src.grid.size;
    if (!(w > 0 && h > 0 && size > 0)) fail("Invalid scene dimensions or grid size.");
    if (gridType === CONST.GRID_TYPES.SQUARE && (Math.abs(w / size - Math.round(w / size)) > 1e-8 || Math.abs(h / size - Math.round(h / size)) > 1e-8)) fail("For a square grid, both scene dimensions must be whole multiples of the grid size so the grid stays aligned.");
    if (clockwiseAngle !== 180 && form.tokens === 'rotate' && (src.tokens || []).some(t => t.width !== t.height)) fail('Quarter turns with non-square tokens are not supported; clear tokens from the copy or use a 180° turn.');
    if (form.regions === 'rotate' && form.tokens === 'clear' && (src.regions || []).some(r => r.attachment?.token)) fail("A region is attached to a token. Rotate tokens too, or clear regions.");
    // A scene's image can be mirrored or shifted via its level texture settings.
    for (const level of src.levels || []) {
      const t = level.textures || {};
      if ((t.scaleX ?? 1) !== 1 || (t.scaleY ?? 1) !== 1 || (t.anchorX ?? 0.5) !== 0.5 || (t.anchorY ?? 0.5) !== 0.5) fail(`Level '${level.name}' has non-default texture transforms. Reset those before rotating.`);
    }
    const old = scene.dimensions;
    const data = foundry.utils.deepClone(src);
    delete data._id; delete data._stats;
    // Name descendants after the root and cumulative orientation, avoiding long
    // chains of suffixes. A sequence number keeps repeated copies identifiable.
    const baseName = `${rootScene?.name || scene.name} — rotated ${imageAngle}°`;
    const names = new Set(game.scenes.contents.map(s => s.name));
    data.name = baseName;
    for (let number = 2; names.has(data.name); number++) data.name = `${baseName} (${number})`;
    data.active = false; data.navigation = false; data.thumb = null;
    if (clockwiseAngle !== 180) [data.width, data.height] = [h, w];
    // Foundry coordinates include padding. Ask Foundry for the new padding before
    // translating points between the old and new scene-image rectangles.
    const probeData = foundry.utils.deepClone(data);
    for (const k of ['tokens','walls','regions','lights','tiles','drawings','notes','sounds']) probeData[k] = [];
    const probe = new CONFIG.Scene.documentClass(probeData, {strict: false});
    const dest = probe.getDimensions();
    const point = (x, y) => {
      const u = x - old.sceneX;
      const v = y - old.sceneY;
      if (clockwiseAngle === 90) return {x: dest.sceneX + h - v, y: dest.sceneY + u};
      if (clockwiseAngle === 180) return {x: dest.sceneX + w - u, y: dest.sceneY + h - v};
      return {x: dest.sceneX + v, y: dest.sceneY + w - u};
    };
    const turn = n => ((Number(n || 0) + clockwiseAngle) % 360 + 360) % 360;
    const pointItem = obj => Object.assign(obj, point(obj.x, obj.y));
    for (const key of ['lights','tokens','walls','regions','notes','sounds','tiles','drawings']) if (form[key] === 'clear') data[key] = [];
    for (const o of data.lights || []) {
      pointItem(o);
      o.rotation = turn(o.rotation);
    }
    for (const o of data.notes || []) pointItem(o);
    for (const o of data.sounds || []) {
      pointItem(o);
      if ('rotation' in o) o.rotation = turn(o.rotation);
    }
    for (const o of data.tiles || []) {
      pointItem(o);
      o.rotation = turn(o.rotation);
    }
    for (const o of data.drawings || []) {
      const dw = o.shape.width, dh = o.shape.height;
      if (!Number.isFinite(dw) || !Number.isFinite(dh)) fail(`Drawing '${o.name || o._id}' has unsupported shape dimensions.`);
      const p = point(o.x + dw / 2, o.y + dh / 2);
      o.x = p.x - dw / 2;
      o.y = p.y - dh / 2;
      o.rotation = turn(o.rotation);
    }
    for (const o of data.tokens || []) {
      // The token footprint rotates with the scene. Its visual facing is rotated too.
      const tw = o.width * size, th = o.height * size;
      const p = point(o.x + tw/2, o.y + th/2);
      if (clockwiseAngle !== 180) [o.width,o.height] = [o.height,o.width];
      o.x = p.x - o.width * size / 2;
      o.y = p.y - o.height * size / 2;
      o.rotation = turn(o.rotation);
      o._movementHistory = [];
      o._regions = [];
    }
    for (const o of data.walls || []) {
      const p = point(o.c[0],o.c[1]), q = point(o.c[2],o.c[3]);
      o.c = [p.x,p.y,q.x,q.y];
    }
    if (form.regions === 'rotate') {
      for (const out of data.regions || []) {
        const region = scene.regions.get(out._id);
        if (!region) fail(`Cannot read region ${out._id}.`);
        if (out._shapeConstraints?.length) fail(`Region '${out.name}' has shape constraints; clear it or remove its constraints first.`);
        out.shapes = [];
        for (const original of region.shapes) {
          // Grid- and token-based shapes can depend on grid-space orientation.
          if (['grid','token','emanation'].includes(original.type)) fail(`Region '${out.name}' uses a ${original.type} shape, which is not supported automatically.`);
          const shape = await original.clone({}, {parent: region});
          if (!shape || typeof shape.rotate !== 'function' || typeof shape.move !== 'function') fail(`Cannot transform a shape in region '${out.name}'.`);
          const origin = {x: shape.origin.x, y: shape.origin.y};
          shape.rotate(clockwiseAngle);
          shape.move(point(origin.x, origin.y), {snap: false});
          out.shapes.push(shape.toObject());
        }
      }
    }
    if (Number.isFinite(src.initial?.x) && Number.isFinite(src.initial?.y)) Object.assign(data.initial,point(src.initial.x,src.initial.y));
    else {
      data.initial.x = null;
      data.initial.y = null;
    }

    const fingerprint = JSON.stringify([src, rootScene?.toObject() ?? null]);
    return {scene, src, data, old, dest, point, history, imageAngle, imageKeys, imagePlan, warning, requestedLabel, fingerprint, rootScene};
  }

  // Preview uses the prepared copy, never the live canvas or database writes.
  const imageCache = new Map();
  const tintedImageCache = new WeakMap();
  function previewImage(path) {
    if (!path) return Promise.resolve(null);
    if (imageCache.has(path)) return imageCache.get(path);
    const result = new Promise(resolve => {
      const img = new Image();
      const timer = setTimeout(() => resolve(null), 10000);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = path;
    });
    imageCache.set(path, result);
    // Failed requests can be retried after the next preview refresh.
    result.then(image => {
      if (!image && imageCache.get(path) === result) imageCache.delete(path);
    });
    return result;
  }
  function previewMatchesLevel(item, level) {
    if (!level) return true;
    // Explicit level membership takes precedence over elevation: a token may
    // remain on a floor even when its elevation lies outside that range.
    if (item.level) return item.level === level._id;
    if (Array.isArray(item.levels) && item.levels.length) return item.levels.includes(level._id);
    if (item.levels instanceof Set && item.levels.size) return item.levels.has(level._id);
    if (typeof item.elevation === 'number' && level.elevation &&
        (item.elevation < level.elevation.bottom || item.elevation >= level.elevation.top)) return false;
    return true;
  }
  function previewTintedImage(image, tint) {
    if (tint == null || tint === '' || tint === '#ffffff' || tint === 0xffffff) return image;
    const color = typeof tint === 'number' ? `#${tint.toString(16).padStart(6,'0')}` : String(tint);
    if (!/^#[0-9a-f]{6}$/i.test(color)) return image;
    let cached = tintedImageCache.get(image);
    if (!cached) { cached = new Map(); tintedImageCache.set(image, cached); }
    if (cached.has(color)) return cached.get(color);
    // Preview tinting uses compositing only, so cross-origin images need not be read back.
    const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
    if (!width || !height) return image;
    const factor = Math.min(1, 1024 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * factor));
    canvas.height = Math.max(1, Math.round(height * factor));
    const context = canvas.getContext('2d');
    if (!context) return image;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'multiply';
    context.fillStyle = color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    cached.set(color, canvas);
    return canvas;
  }
  async function drawPreview(model, form, levelId, target, isCurrent) {
    const {data, scene, imagePlan, dest, point} = model;
    const level = (data.levels || []).find(l => l._id === levelId) || (data.levels || [])[0];
    const levelAssets = imagePlan[level?._id] || {};
    const levelPath = key => levelAssets[key]?.path;
    const candidates = [levelPath('background'), levelPath('foreground'), levelPath('fog'),
      ...(data.tiles || []).map(t => t.texture?.src), ...(data.tokens || []).map(t => t.texture?.src)].filter(Boolean);
    const unique = [...new Set(candidates)];
    const loaded = await Promise.all(unique.map(previewImage));
    if (!isCurrent()) return null;
    const images = new Map(unique.map((path,i) => [path, loaded[i]]));
    const missing = unique.filter((path,i) => !loaded[i]);
    // Draw to an off-screen canvas first; an outdated async render never touches the UI.
    const out = document.createElement('canvas');
    out.width = 1100;
    out.height = 720;
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('Your browser could not create a preview canvas.');
    const dw = dest.width || data.width;
    const dh = dest.height || data.height;
    const scale = Math.min((out.width - 40) / dw, (out.height - 40) / dh);
    const ox = (out.width - dw * scale) / 2;
    const oy = (out.height - dh * scale) / 2;
    ctx.fillStyle = '#20242a';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#383d44';
    ctx.fillRect(0, 0, dw, dh);
    ctx.fillStyle = level?.background?.color != null ? `#${Number(level.background.color).toString(16).padStart(6,'0')}` : (data.backgroundColor || '#999999');
    ctx.fillRect(dest.sceneX,dest.sceneY,data.width,data.height);
    const drawLevelImage = (key, alpha = 1) => {
      const asset = levelAssets[key];
      const img = images.get(asset?.path);
      if (!img) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(dest.sceneX + data.width / 2, dest.sceneY + data.height / 2);
      ctx.rotate(asset.angle * Math.PI / 180);
      const rw = asset.angle % 180 ? data.height : data.width;
      const rh = asset.angle % 180 ? data.width : data.height;
      ctx.drawImage(img, -rw / 2, -rh / 2, rw, rh);
      ctx.restore();
    };
    drawLevelImage('background');
    const grid = data.grid?.size || 100;
    if (data.grid?.type === CONST.GRID_TYPES.SQUARE && dw/grid + dh/grid < 500) {
      ctx.save();
      ctx.strokeStyle = 'rgba(0,0,0,.28)';
      ctx.lineWidth = 1 / scale;
      ctx.beginPath();
      for (let x = 0; x <= dw; x += grid) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, dh);
      }
      for (let y = 0; y <= dh; y += grid) {
        ctx.moveTo(0, y);
        ctx.lineTo(dw, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    const inLevel = item => previewMatchesLevel(item, level);
    for (const tile of data.tiles || []) {
      if (!inLevel(tile)) continue;
      const img = images.get(tile.texture?.src);
      ctx.save();
      ctx.translate(tile.x, tile.y);
      ctx.rotate((tile.rotation || 0) * Math.PI / 180);
      const w = tile.width || 0, h = tile.height || 0;
      const ax = tile.anchorX ?? 0.5, ay = tile.anchorY ?? 0.5;
      ctx.globalAlpha = (tile.alpha ?? 1) * (tile.hidden ? 0.5 : 1);
      if (img) {
        ctx.translate(w * (0.5 - ax), h * (0.5 - ay));
        ctx.scale(tile.texture?.scaleX ?? 1, tile.texture?.scaleY ?? 1);
        ctx.drawImage(previewTintedImage(img, tile.texture?.tint), -w / 2, -h / 2, w, h);
      }
      else {
        ctx.fillStyle = '#8b6b42';
        ctx.fillRect(-w * ax, -h * ay, w, h);
      }
      ctx.restore();
    }
    drawLevelImage('foreground');
    for (const drawing of data.drawings || []) {
      if (!inLevel(drawing)) continue;
      const w = drawing.shape?.width || 0, h = drawing.shape?.height || 0;
      ctx.save();
      ctx.translate(drawing.x + w / 2, drawing.y + h / 2);
      ctx.rotate((drawing.rotation || 0) * Math.PI / 180);
      ctx.strokeStyle = drawing.strokeColor ? `#${Number(drawing.strokeColor).toString(16).padStart(6, '0')}` : '#e9e9e9';
      ctx.lineWidth = Math.max(2 / scale, drawing.strokeWidth || 0);
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      if (drawing.text) {
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = `${Math.max(12 / scale, drawing.fontSize || 18)}px sans-serif`;
        ctx.fillText(String(drawing.text).slice(0, 60), -w / 2, 0);
      }
      ctx.restore();
    }
    // Region boundaries come from the source shape's real Foundry polygons and
    // are mapped by the same point transform used by the prepared documents.
    if (form.regions !== 'clear') {
      for (const region of scene.regions) {
        if (!inLevel(region)) continue;
        ctx.save();
        ctx.strokeStyle = '#5affbd';
        ctx.fillStyle = 'rgba(50,220,160,.18)';
        ctx.lineWidth = 3 / scale;
        for (const shape of region.shapes) {
          for (const polygon of shape.polygons || []) {
            const points = polygon.points || [];
            if (points.length < 4) continue;
            ctx.beginPath();
            for (let i = 0; i + 1 < points.length; i += 2) {
              const p = point(points[i], points[i + 1]);
              if (i === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }
    for (const wall of data.walls || []) {
      ctx.save();
      ctx.strokeStyle = wall.door ? '#e7b35a' : '#fff06a';
      ctx.lineWidth = 4 / scale;
      ctx.beginPath();
      ctx.moveTo(wall.c[0], wall.c[1]);
      ctx.lineTo(wall.c[2], wall.c[3]);
      ctx.stroke();
      ctx.restore();
    }
    const marker = (x, y, color, label) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 2 / scale;
      ctx.beginPath();
      ctx.arc(x, y, 7 / scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = `bold ${13 / scale}px sans-serif`;
      ctx.fillText(label, x + 9 / scale, y - 7 / scale);
      ctx.restore();
    };
    for (const light of data.lights || []) {
      if (!inLevel(light)) continue;
      marker(light.x, light.y, '#ffe769', 'L');
      ctx.save();
      ctx.strokeStyle = 'rgba(255,231,105,.8)';
      ctx.lineWidth = 2 / scale;
      const radius = grid * 0.45;
      const radians = ((light.rotation || 0) - 90) * Math.PI / 180;
      ctx.beginPath();
      ctx.moveTo(light.x, light.y);
      ctx.lineTo(light.x + Math.cos(radians) * radius, light.y + Math.sin(radians) * radius);
      ctx.stroke();
      ctx.restore();
    }
    for (const sound of data.sounds || []) {
      if (inLevel(sound)) marker(sound.x, sound.y, '#75c8ff', 'S');
    }
    for (const note of data.notes || []) {
      if (inLevel(note)) marker(note.x, note.y, '#ff96c7', 'N');
    }
    for (const token of data.tokens || []) {
      if (!inLevel(token)) continue;
      const w = (token.width || 1) * grid, h = (token.height || 1) * grid;
      const img = images.get(token.texture?.src);
      ctx.save();
      ctx.translate(token.x + w / 2, token.y + h / 2);
      ctx.globalAlpha = (token.alpha ?? 1) * (token.hidden ? 0.5 : 1);
      ctx.rotate((token.lockRotation ? 0 : (token.rotation || 0)) * Math.PI / 180);
      if (img) {
        ctx.save();
        ctx.scale(token.texture?.scaleX ?? 1, token.texture?.scaleY ?? 1);
        ctx.drawImage(previewTintedImage(img, token.texture?.tint), -w / 2, -h / 2, w, h);
        ctx.restore();
      }
      else {
        ctx.fillStyle = '#80bcff';
        ctx.beginPath();
        ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2 / scale;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    drawLevelImage('fog', 0.3);
    ctx.strokeStyle = '#dddddd';
    ctx.lineWidth = 2 / scale;
    ctx.strokeRect(dest.sceneX, dest.sceneY, data.width, data.height);
    ctx.restore();
    target.width = out.width;
    target.height = out.height;
    target.getContext('2d').drawImage(out, 0, 0);
    return {missing, levelName: level?.name || 'Default', width: data.width, height: data.height};
  }

  async function createRotatedScene(form, model) {
    const {data, history, imageAngle, imageKeys, imagePlan} = model;
    // Images are encoded and uploaded before scene creation. Uploaded files are
    // tracked so the error handler can report any left behind by a later failure.
    // Output filenames are content-addressed, allowing identical WebPs to be reused.
    const folder = String(form.folder || '').trim().replace(/^\/+|\/+$/g,'');
    const needsUpload = Object.values(imagePlan).some(level => imageKeys.some(key => level[key]?.path && level[key].angle !== 0));
    if (needsUpload && (!folder || folder.split('/').some(s => !s || s === '.' || s === '..' || !/^[\w .-]+$/.test(s)))) fail("Choose a valid relative Data folder, such as scene-rotations.");
    let existing = null;
    const cache = new Map();
    const sources = new Map();
    const sha256 = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2,'0')).join('');
    async function loadSource(path) {
      if (sources.has(path)) return sources.get(path);
      const response = await fetch(path, {cache:'no-store'});
      if (!response.ok) fail(`Could not read image '${path}' (HTTP ${response.status}).`);
      const blob = await response.blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const result = {blob, bytes, hash: await sha256(bytes)};
      sources.set(path, result);
      return result;
    }
    // Verify every source before uploading anything or creating a scene.
    for (const level of data.levels || []) {
      for (const key of imageKeys) {
        const plan = imagePlan[level._id][key];
        if (!plan.path) continue;
        const entry = history.assets[level._id][key];
        const source = await loadSource(plan.path);
        if (entry.originalHash && entry.originalHash !== source.hash) fail(`The original ${key} image on level '${level.name}' was replaced or changed at the same path. Start again from the original scene or select replacement art.`);
        entry.originalHash = source.hash;
      }
    }
    async function rotatedImage(path, angle) {
      const cacheKey = JSON.stringify([path, angle]);
      if (cache.has(cacheKey)) return cache.get(cacheKey);
      if (!/\.(png|jpe?g|webp)(?:[?#].*)?$/i.test(path)) fail(`Unsupported image '${path}'. Use a static PNG, JPEG, or WebP, or assign images manually.`);
      const {blob: sourceBlob, bytes} = await loadSource(path);
      const textAt = (i, n) => String.fromCharCode(...bytes.subarray(i, i+n));
      // Refuse animation rather than silently saving only its first frame.
      if (textAt(0,4) === 'RIFF' && textAt(8,4) === 'WEBP') {
        for (let i=12; i+8<=bytes.length;) {
          const tag = textAt(i,4), n = (bytes[i+4] | bytes[i+5]<<8 | bytes[i+6]<<16 | bytes[i+7]<<24) >>> 0;
          if (tag === 'ANIM' || tag === 'ANMF' || (tag === 'VP8X' && (bytes[i+8] & 2))) fail('Animated WebP images must be rotated separately.');
          i += 8+n+(n%2);
        }
      } else if (bytes[0] === 137 && textAt(1,3) === 'PNG') {
        for (let i=8; i+12<=bytes.length;) {
          const n = ((bytes[i]<<24 | bytes[i+1]<<16 | bytes[i+2]<<8 | bytes[i+3]) >>> 0);
          if (textAt(i+4,4) === 'acTL') fail('Animated PNG images must be rotated separately.');
          if (n > bytes.length-i-12) break;
          i += 12+n;
        }
      }
      const bitmap = await createImageBitmap(sourceBlob);
      const c = document.createElement('canvas');
      c.width = angle === 180 ? bitmap.width : bitmap.height;
      c.height = angle === 180 ? bitmap.height : bitmap.width;
      const ctx = c.getContext('2d');
      if (!ctx || c.width === 0 || c.height === 0) fail(`Cannot rotate image '${path}'; it may exceed browser canvas limits.`);
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(angle * Math.PI / 180);
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      bitmap.close();
      const blob = await new Promise(resolve => c.toBlob(resolve,'image/webp',0.9));
      if (!blob || blob.type !== 'image/webp') fail(`Could not encode '${path}' as WebP; check browser support and canvas size limits.`);
      const hash = await sha256(await blob.arrayBuffer());
      const name = `scene-rotation-${hash}.webp`;
      if (!existing) {
        try { existing = await FilePicker.browse('data', folder); }
        catch (e) { fail(`Cannot browse Data folder '${folder}'. Create it first and make sure you can upload files. ${e.message || e}`); }
      }
      let result = (existing.files || []).find(f => decodeURIComponent(f.split('/').pop().split('?')[0]) === name);
      if (result) {
        const previous = await fetch(result, {cache:'no-store'});
        if (!previous.ok || await sha256(await previous.arrayBuffer()) !== hash) {
          fail(`Existing output '${result}' does not match its filename. Choose a different folder or restore the correct file.`);
        }
      } else {
        const response = await FilePicker.upload('data',folder,new File([blob],name,{type:'image/webp'}),{}, {notify:false});
        result = response.path;
        if (!result) fail(`Upload did not return a path for ${name}.`);
        uploaded.push(result);
        existing.files.push(result);
      }
      cache.set(cacheKey, result);
      return result;
    }
    for (const level of data.levels || []) {
      for (const key of imageKeys) {
        const texture = level[key];
        const entry = history.assets[level._id][key];
        const plan = imagePlan[level._id][key];
        const output = !plan.path ? null : plan.angle === 0 ? plan.path : await rotatedImage(plan.path, plan.angle);
        if (texture) texture.src = output;
        entry.output = output;
      }
    }
    history.degrees = imageAngle;
    data.flags ??= {};
    data.flags.world ??= {};
    data.flags.world.sceneRotationMacro = history;
    const copy = await CONFIG.Scene.documentClass.create(data,{keepEmbeddedIds:true});
    if (!copy) fail("Foundry did not create the scene.");
    ui.notifications.info(`Created '${copy.name}'. Review it before activating.`);
  }

  // Dialog content is sanitized by Foundry, so attach scoped CSS after rendering.
  const dialogStyles = `
          .scene-rotate-ui {display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px;max-height:76vh;overflow:auto;padding:2px}
          .scene-rotate-ui .rotate-settings {flex:1 1 320px;min-width:260px}
          .scene-rotate-ui .rotate-preview {flex:1.5 1 440px;min-width:280px;max-width:100%}
          .scene-rotate-ui .rotate-intro {margin:0 0 10px;line-height:1.4}
          .scene-rotate-ui details {border:1px solid var(--color-border-light-tertiary, #777);border-radius:5px;margin:0 0 8px;overflow:hidden}
          .scene-rotate-ui summary {cursor:pointer;font-weight:bold;padding:8px 10px;background:rgba(128,128,128,.13);list-style-position:inside}
          .scene-rotate-ui details[open] > summary {border-bottom:1px solid var(--color-border-light-tertiary, #777);margin-bottom:8px}
          .scene-rotate-ui details > :not(summary) {margin-left:10px;margin-right:10px}
          .scene-rotate-ui details > :last-child:not(summary) {margin-bottom:10px}
          .scene-rotate-ui .form-group {gap:8px;margin-top:6px;margin-bottom:6px}
          .scene-rotate-ui .form-group > label {flex:0 0 38%;line-height:1.25;align-self:center}
          .scene-rotate-ui .form-fields {min-width:0}
          .scene-rotate-ui .notes {line-height:1.4;margin-top:5px;margin-bottom:8px}
          .scene-rotate-ui .rotate-source-status {padding:6px 8px;border-left:3px solid var(--color-border-highlight, #d9a75b);background:rgba(128,128,128,.1);overflow-wrap:anywhere}
          .scene-rotate-ui .rotate-toolbar {display:flex;gap:5px;align-items:center;flex-wrap:wrap;margin-top:8px}
          .scene-rotate-ui .rotate-toolbar button {flex:0 0 auto;width:auto;min-width:32px;padding:0 8px}
          .scene-rotate-ui .rotate-toolbar output {font-variant-numeric:tabular-nums;min-width:3em;text-align:center}
          .scene-rotate-ui .rotate-canvas {overflow:hidden;touch-action:none;cursor:grab;background:#20242a;border:1px solid var(--color-border-light-tertiary, #777);border-radius:4px}
          .scene-rotate-ui .rotate-canvas:focus-visible {outline:2px solid var(--color-border-highlight, #d9a75b);outline-offset:2px}
          .scene-rotate-ui .rotate-status {font-weight:bold;line-height:1.35}
          .scene-rotate-ui .rotate-legend {display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-top:8px;margin-bottom:8px}
          .scene-rotate-ui .rotate-legend-item {display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
          .scene-rotate-ui .rotate-swatch {display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;border:1px solid #252525;color:#181818;font:bold 11px sans-serif;flex:none}
          .scene-rotate-ui .rotate-swatch.line {width:19px;height:4px;border:0;border-radius:2px}
          .scene-rotate-ui .rotate-swatch.region {background:rgba(50,220,160,.25);border:2px solid #5affbd;border-radius:3px}
          .scene-rotate-ui .rotate-art-level {margin:8px 0}
          .scene-rotate-ui .rotate-art-level summary {font-size:.95em}
  `;
  const select = (name, label) => `<div class="form-group"><label for="scene-rotate-${name}">${label}</label><div class="form-fields"><select id="scene-rotate-${name}" name="${name}"><option value="rotate">Rotate</option><option value="clear">Clear from copy</option></select></div></div>`;
  const keys = ['sceneSource','sceneId','angle','invert','images','folder','replaceArt','lights','tokens','walls','regions','notes','sounds','tiles','drawings','previewLevel'];
  const booleanValue = v => v === true || v === 'true' || v === 'on' || v === 1;
  const signature = f => JSON.stringify([
    keys.map(k => ['invert','replaceArt'].includes(k) ? booleanValue(f[k]) : String(f[k] ?? '')),
    Object.keys(f).filter(k => k.startsWith('art_')).sort().map(k => [k,String(f[k] ?? '')])
  ]);
  let defaults = {}, form, model, rendered = false, lastPreview = null;
  const uploaded = [];
  try {
    while (true) {
      let generation = 0, timer = null, closed = false, levelSceneId = null;
      rendered = false; lastPreview = null;
      form = await DialogV2.input({
        window: {title:'Rotate scene'}, position:{width:1100}, modal:false, rejectClose:false,
        content: `<div class="scene-rotate-ui">
          <section class="rotate-settings" aria-label="Rotation settings">
          <p class="rotate-intro"><i class="fas fa-copy" aria-hidden="true"></i> Creates an inactive copy of the selected scene.</p>
          <details open><summary><i class="fas fa-rotate" aria-hidden="true"></i> Scene and rotation</summary>
          <div class="form-group"><label for="scene-rotate-source">Scene source</label><div class="form-fields"><select id="scene-rotate-source" name="sceneSource"><option value="viewed">Currently viewed scene</option><option value="select">Choose from scene list</option></select></div></div>
          <div class="form-group"><label for="scene-rotate-scene">Scene from list</label><div class="form-fields"><select id="scene-rotate-scene" name="sceneId" aria-describedby="scene-rotate-scene-help">${sceneOptions}</select></div></div>
          <p id="scene-rotate-scene-help" class="notes">The list is used only when “Choose from scene list” is selected. Entries show their ID and recorded rotation. Copies use the original name and total rotation, with a number if needed.</p>
          <p data-source-status class="notes rotate-source-status" aria-live="polite"></p>
          <div class="form-group"><label for="scene-rotate-angle">Rotation</label><div class="form-fields"><select id="scene-rotate-angle" name="angle" aria-describedby="scene-rotate-angle-help"><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></div></div>
          <p id="scene-rotate-angle-help" class="notes">180° has the same result in either direction.</p>
          <div class="form-group"><label for="scene-rotate-invert">Invert rotation direction</label><div class="form-fields"><input id="scene-rotate-invert" name="invert" type="checkbox"><input name="directionDisplay" type="text" value="⟳ Clockwise" aria-label="Rotation direction" readonly></div></div>
          </details>
          <details open><summary><i class="fas fa-image" aria-hidden="true"></i> Images and replacement art</summary>
          <div class="form-group"><label for="scene-rotate-images">Level images</label><div class="form-fields"><select id="scene-rotate-images" name="images"><option value="upload">Rotate and upload lossy WebP copies</option><option value="remove">Remove; I will assign rotated images manually</option></select></div></div>
          <div class="form-group"><label for="scene-rotate-folder">Upload folder (Foundry Data)</label><div class="form-fields"><input id="scene-rotate-folder" name="folder" value="scene-rotations" aria-describedby="scene-rotate-folder-help"></div></div>
          <p id="scene-rotate-folder-help" class="notes">Enter the relative path of an existing, writable folder in Foundry Data, such as <code>scene-rotations</code>. Create the folder in Foundry's file browser first. This is only needed when uploading images.</p>
          <div class="form-group"><label for="scene-rotate-replace">Use replacement art</label><div class="form-fields"><input id="scene-rotate-replace" name="replaceArt" type="checkbox"></div></div>
          <div data-art-fields hidden></div>
          </details>
          <details open><summary><i class="fas fa-layer-group" aria-hidden="true"></i> Scene contents</summary>
          ${select('lights','Ambient lights')}${select('tokens','Tokens')}${select('walls','Walls')}${select('regions','Regions')}
          ${select('notes','Notes')}${select('sounds','Ambient sounds')}${select('tiles','Tiles')}${select('drawings','Drawings')}
          </details>
          </section>
          <section class="rotate-preview" aria-label="Preview settings">
            <details open><summary><i class="fas fa-eye" aria-hidden="true"></i> Live preview</summary>
            <div class="form-group"><label for="scene-rotate-level">Preview level</label><div class="form-fields"><select id="scene-rotate-level" name="previewLevel" aria-describedby="scene-rotate-level-help"></select></div></div>
            <p id="scene-rotate-level-help" class="notes">This changes the preview only. The new scene includes and rotates every level. Tokens keep their assigned level, which may differ from their elevation.</p>
            <div role="group" aria-label="Preview zoom controls" class="rotate-toolbar">
              <button type="button" data-zoom-out aria-label="Zoom out">−</button><button type="button" data-zoom-in aria-label="Zoom in">+</button><button type="button" data-zoom-reset>Reset view</button><output data-zoom-status aria-live="polite">100%</output>
            </div>
            <p class="notes">Drag to pan; use the mouse wheel or zoom buttons. With the preview focused, use arrow keys to pan, +/− to zoom, and 0 to reset.</p>
            <div data-rotation-preview class="rotate-canvas" role="region" tabindex="0" aria-label="Scene preview; drag or use arrow keys to pan, plus and minus to zoom"></div>
            <p data-preview-status class="rotate-status" role="status" aria-live="polite">Preparing preview…</p>
            <div class="rotate-legend" role="group" aria-label="Preview legend">
              <span class="rotate-legend-item"><span class="rotate-swatch line" style="background:#fff06a" aria-hidden="true"></span> Wall</span>
              <span class="rotate-legend-item"><span class="rotate-swatch line" style="background:#e7b35a" aria-hidden="true"></span> Door</span>
              <span class="rotate-legend-item"><span class="rotate-swatch region" aria-hidden="true"></span> Region</span>
              <span class="rotate-legend-item"><span class="rotate-swatch" style="background:#ffe769" aria-hidden="true">L</span> Light</span>
              <span class="rotate-legend-item"><span class="rotate-swatch" style="background:#75c8ff" aria-hidden="true">S</span> Sound</span>
              <span class="rotate-legend-item"><span class="rotate-swatch" style="background:#ff96c7" aria-hidden="true">N</span> Note</span>
            </div>
            <p class="notes"><i class="fas fa-circle-info" aria-hidden="true"></i> Approximate GM view. Lighting, vision, fog masks, drawing shapes, hidden items and module effects may differ from the created scene.</p>
            </details>
          </section></div>`,
        render: (_event, dialog) => {
          rendered = true;
          const element = dialog.element;
          const style = document.createElement('style');
          style.textContent = dialogStyles;
          element.append(style);
          const controls = element.querySelector('form') || element;
          const field = name => controls.querySelector(`[name="${name}"]`);
          for (const [name, value] of Object.entries(defaults)) {
            const el = field(name);
            if (!el || name === 'previewLevel') continue;
            if (el.type === 'checkbox') el.checked = booleanValue(value);
            else el.value = value;
          }
          const invert = field('invert'), direction = field('directionDisplay'), angles = field('angle');
          const levelField = field('previewLevel'), status = element.querySelector('[data-preview-status]');
          const artFields = element.querySelector('[data-art-fields]');
          const artByScene = new Map();
          const box = element.querySelector('[data-rotation-preview]');
          const previewCanvas = document.createElement('canvas');
          previewCanvas.width = 1100;
          previewCanvas.height = 720;
          previewCanvas.style.cssText = 'display:block;width:100%;height:auto';
          previewCanvas.setAttribute('aria-label', 'Approximate rotated scene preview');
          box.appendChild(previewCanvas);

          // Zoom and pan transform only the displayed canvas, never scene data.
          const zoomStatus = element.querySelector('[data-zoom-status]');
          let zoom = 1, panX = 0, panY = 0, drag = null;
          const updateView = () => {
            const maxX = box.clientWidth * (zoom - 1) / 2;
            const maxY = box.clientHeight * (zoom - 1) / 2;
            panX = Math.max(-maxX, Math.min(maxX, panX));
            panY = Math.max(-maxY, Math.min(maxY, panY));
            previewCanvas.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
            previewCanvas.style.transformOrigin = 'center center';
            zoomStatus.textContent = `${Math.round(zoom * 100)}%`;
          };
          const changeZoom = (next, clientX, clientY) => {
            next = Math.max(1, Math.min(8, next));
            if (clientX != null && clientY != null) {
              // Keep the point beneath the pointer stationary while wheel-zooming.
              const rect = box.getBoundingClientRect();
              const x = clientX - (rect.left + rect.width / 2);
              const y = clientY - (rect.top + rect.height / 2);
              const ratio = next / zoom;
              panX = x - (x - panX) * ratio;
              panY = y - (y - panY) * ratio;
            }
            zoom = next;
            updateView();
          };
          element.querySelector('[data-zoom-in]').addEventListener('click', () => changeZoom(zoom * 1.25));
          element.querySelector('[data-zoom-out]').addEventListener('click', () => changeZoom(zoom / 1.25));
          element.querySelector('[data-zoom-reset]').addEventListener('click', () => {
            zoom = 1;
            panX = panY = 0;
            updateView();
          });
          box.addEventListener('wheel', event => {
            event.preventDefault();
            changeZoom(zoom * (event.deltaY < 0 ? 1.2 : 1 / 1.2), event.clientX, event.clientY);
          }, {passive: false});
          box.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            box.focus({preventScroll:true});
            if (zoom <= 1) return;
            drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
            box.setPointerCapture(event.pointerId);
            box.style.cursor = 'grabbing';
            event.preventDefault();
          });
          box.addEventListener('pointermove', event => {
            if (!drag || drag.id !== event.pointerId) return;
            panX += event.clientX - drag.x;
            panY += event.clientY - drag.y;
            drag.x = event.clientX;
            drag.y = event.clientY;
            updateView();
          });
          const endDrag = event => {
            if (drag?.id === event.pointerId) {
              drag = null;
              box.style.cursor = 'grab';
            }
          };
          box.addEventListener('pointerup', endDrag);
          box.addEventListener('pointercancel', endDrag);
          box.addEventListener('lostpointercapture', endDrag);
          box.addEventListener('keydown', event => {
            const step = 40;
            if (event.key === '+' || event.key === '=') changeZoom(zoom * 1.25);
            else if (event.key === '-' || event.key === '_') changeZoom(zoom / 1.25);
            else if (event.key === '0') { zoom = 1; panX = panY = 0; updateView(); }
            else if (event.key === 'ArrowLeft') { panX += step; updateView(); }
            else if (event.key === 'ArrowRight') { panX -= step; updateView(); }
            else if (event.key === 'ArrowUp') { panY += step; updateView(); }
            else if (event.key === 'ArrowDown') { panY -= step; updateView(); }
            else return;
            event.preventDefault();
            event.stopPropagation();
          });
          const readArt = () => Object.fromEntries([...artFields.querySelectorAll('[name^="art_"]')].map(el => [el.name, el.value]));
          const read = () => ({...Object.fromEntries(keys.map(key => {
            const el = field(key);
            return [key, el?.type === 'checkbox' ? el.checked : (el?.value ?? '')];
          })), ...readArt()});
          const buildArtFields = (levels, values) => {
            artFields.innerHTML = `<p class="notes">Blank fields keep the selected image option. Replacement art applies only to its named level; it also works when other image paths are removed.</p>` + levels.map(level => {
              const id = escapeHTML(level._id), label = escapeHTML(level.name || 'Level');
              return `<details class="rotate-art-level" open><summary>${label}</summary>${['background','foreground'].map(key => {
                const name = `art_${id}_${key}`;
                return `<div class="form-group"><label for="${name}">${key === 'background' ? 'Background' : 'Foreground'} replacement</label><div class="form-fields"><input id="${name}" name="${name}" type="text" placeholder="Keep existing option"><button type="button" data-art-pick="${name}" aria-label="Browse ${label} ${key} image"><i class="fas fa-file-import"></i> Browse</button></div></div><div class="form-group"><label for="${name}_orientation">Replacement orientation</label><div class="form-fields"><select id="${name}_orientation" name="${name}_orientation" aria-label="${label} ${key} replacement orientation"><option value="rotate">Rotate with selected scene</option><option value="ready">Already in final orientation</option></select></div></div>`;
              }).join('')}</details>`;
            }).join('');
            for (const el of artFields.querySelectorAll('[name^="art_"]')) if (values[el.name] != null) el.value = values[el.name];
          };
          const refreshDirection = () => {
            direction.value = angles.value==='180' ? '180° — same either direction' : (invert.checked ? '⟲ Counterclockwise' : '⟳ Clockwise');
            for (const option of angles.options) option.textContent = `${invert.checked ? '-' : ''}${option.value}°`;
          };
          const refreshSource = () => {
            const selectedId = field('sceneSource').value === 'viewed' ? viewedSceneId : field('sceneId').value;
            const selected = game.scenes.get(selectedId);
            const degrees = selected?.flags?.world?.sceneRotationMacro?.degrees;
            const rotation = Number.isFinite(degrees) ? `${degrees}° from original` : 'original or untracked';
            element.querySelector('[data-source-status]').textContent = selected
              ? `Selected: ${selected.name} • ID ${selected.id} • ${rotation}`
              : 'Selected scene is unavailable.';
          };
          // Only the most recent asynchronous preparation may update the preview.
          const update = async id => {
            const current = () => !closed && id === generation;
            try {
              let values = read();
              let prepared = await prepareRotation(values);
              if (!current()) return;
              if (levelSceneId !== prepared.scene.id) {
                if (levelSceneId) artByScene.set(levelSceneId, readArt());
                const savedArt = artByScene.get(prepared.scene.id) || (levelSceneId === null ? defaults : {});
                levelSceneId = prepared.scene.id;
                const previous = defaults.previewLevel || levelField.value;
                levelField.replaceChildren();
                for (const l of prepared.data.levels || []) {
                  const opt = document.createElement('option');
                  opt.value = l._id;
                  opt.textContent = l.name || 'Default';
                  levelField.appendChild(opt);
                }
                if ([...levelField.options].some(o => o.value === previous)) levelField.value=previous;
                else if ([...levelField.options].some(o => o.value === prepared.data.initialLevel)) levelField.value=prepared.data.initialLevel;
                buildArtFields(prepared.data.levels || [], savedArt);
                values=read();
                prepared = await prepareRotation(values);
                if (!current()) return;
              }
              status.textContent = 'Loading preview images…';
              const drawn = await drawPreview(prepared, values, values.previewLevel, previewCanvas, current);
              if (!current() || !drawn) return;
              const live = JSON.stringify([prepared.scene.toObject(),prepared.rootScene?.toObject() ?? null]);
              if (live !== prepared.fingerprint) {
                status.textContent = 'The scene changed. Adjust a control to refresh the preview.';
                return;
              }
              lastPreview = {signature: signature(values), fingerprint: prepared.fingerprint};
              const note = values.images === 'remove' ? ' Images without replacements will be removed; assign them later.' : '';
              const missing = drawn.missing.length ? ` ${drawn.missing.length} image(s) could not be displayed; placeholders are shown.` : '';
              const historyNote = prepared.warning ? ` Scene total: ${prepared.imageAngle}° clockwise.` : '';
              status.textContent = `${drawn.levelName} • ${drawn.width} × ${drawn.height}px.${historyNote}${note}${missing}`;
            } catch (err) {
              if (current()) {
                lastPreview = null;
                status.textContent = `Preview unavailable: ${err.message}`;
              }
            }
          };
          const schedule = () => {
            refreshDirection();
            refreshSource();
            artFields.hidden = !field('replaceArt').checked;
            lastPreview = null;
            status.textContent = 'Updating preview…';
            const id = ++generation;
            clearTimeout(timer);
            timer = setTimeout(() => void update(id), 100);
          };
          controls.addEventListener('change',schedule);
          // Text field changes (such as the upload folder) also invalidate the preview snapshot.
          controls.addEventListener('input', event => { if(event.target?.name === 'folder' || event.target?.name?.startsWith('art_')) schedule(); });
          artFields.addEventListener('click', event => {
            const button = event.target.closest('[data-art-pick]');
            if (!button) return;
            const input = field(button.dataset.artPick);
            const Picker = FilePicker.implementation || FilePicker;
            const picker = new Picker({type:'image', current:input.value, callback:path => {input.value=path;schedule();}});
            void dialog.renderChild(picker, {force:true});
          });
          refreshDirection();
          schedule();
        },
        close: () => {
          closed = true;
          ++generation;
          clearTimeout(timer);
        },
        ok: {label: 'Create rotated copy'}
      });
      if (!form) return;
      defaults = form;
      model = await prepareRotation(form);
      // The form must still match the displayed preview and current source.
      if (rendered && (!lastPreview || signature(form)!==lastPreview.signature || model.fingerprint!==lastPreview.fingerprint)) {
        ui.notifications.warn('The preview is still loading or the scene changed. Review the refreshed preview before creating the copy.');
        continue;
      }
      if (model.warning) {
        const proceed = await DialogV2.confirm({window:{title:'Already rotated scene'},modal:true,rejectClose:false,content:model.warning});
        if (!proceed) return;
        const live = JSON.stringify([model.scene.toObject(), model.rootScene?.toObject() ?? null]);
        if (live !== model.fingerprint) {
          ui.notifications.warn('The scene changed. Review the refreshed preview before creating the copy.');
          continue;
        }
      }
      break;
    }
    await createRotatedScene(form, model);
  } catch (error) {
    console.error('Rotate Scene macro:',error,{uploaded});
    ui.notifications.error(`Scene rotation stopped: ${error.message}. ${uploaded.length ? `${uploaded.length} uploaded image(s) remain; see console.` : 'No scene was created.'}`,{permanent:true});
  }
})();
