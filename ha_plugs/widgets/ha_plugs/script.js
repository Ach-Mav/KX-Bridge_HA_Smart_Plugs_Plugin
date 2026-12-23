(function(){
  plugin.log('=== HA PLUGS WIDGET LOADED ===');

  if (!plugin.state.discovered) plugin.state.discovered = [];
  if (!plugin.state.channels)   plugin.state.channels = [];

  // ── helpers ──────────────────────────────────────────────────────────
  function esc(s){
    return String(s == null ? '' : s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;')
      .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function q(root, sel){ return root.querySelector(sel); }
  function val(root, sel){ var e = q(root, sel); return e ? (e.value || '') : ''; }

  // ── rilevamento contesto (settings modal vs dashboard card) ──────────
  function isDashCls(s){
    return s.indexOf('grid-stack') !== -1 || s.indexOf('gridstack') !== -1 ||
           s.indexOf('grid-item')  !== -1 || s.indexOf('plugin-card') !== -1 ||
           s.indexOf('dash')       !== -1;
  }
  function isModalCls(s){
    return s.indexOf('modal') !== -1 || s.indexOf('dialog') !== -1 ||
           s.indexOf('overlay') !== -1;
  }
  function resolveMode(ctx){
    if (ctx.dashboard === true || ctx.inDashboard === true || ctx.mode === 'dashboard') return 'dashboard';
    if (ctx.dashboard === false || ctx.mode === 'settings') return 'settings';
    var el = ctx.container, hops = 0;
    while (el && hops < 40) {
      var cls = (el.className && el.className.toString) ? el.className.toString().toLowerCase() : '';
      var id  = (el.id || '').toLowerCase();
      if (isDashCls(cls) || isDashCls(id)) return 'dashboard';
      if (isModalCls(cls) || isModalCls(id)) return 'settings';
      el = el.parentNode; hops++;
    }
    return null;
  }
  function logAncestors(ctx){
    var out = [], el = ctx.container, i = 0;
    while (el && i < 8) {
      out.push(el.tagName + '#' + (el.id || '') + '.' + ((el.className || '') + '').replace(/\s+/g, '.'));
      el = el.parentNode; i++;
    }
    plugin.log('mode UNKNOWN, ancestors: ' + out.join(' < '));
  }

  // ── registrazione slot ───────────────────────────────────────────────
  plugin.registerSlot('settings', 'ha_plugs', function(ctx){
    var root = ctx.container.querySelector('.hap-root');
    if (!root) return;

    function decide(mode){
      root.__hapMode = mode;
      var s = q(root, '.hap-settings'), d = q(root, '.hap-dashboard');
      if (mode === 'dashboard') {
        if (s) s.style.display = 'none';
        if (d) d.style.display = 'block';
        renderDashboardTiles(root);
      } else {
        if (s) s.style.display = 'block';
        if (d) d.style.display = 'none';
        loadConfig(root);
        bindEvents(root);
      }
    }

    var m = resolveMode(ctx);
    if (m) { decide(m); return; }

    // container ancora detached (il core lo aggancia dopo): riprova
    var hs = q(root, '.hap-settings'), hd = q(root, '.hap-dashboard');
    if (hs) hs.style.display = 'none';
    if (hd) hd.style.display = 'none';
    var tries = 0;
    function retry(){
      tries++;
      var m2 = resolveMode(ctx);
      if (m2) { decide(m2); return; }
      if (tries < 10) { setTimeout(retry, 100); }
      else { logAncestors(ctx); decide('settings'); }
    }
    setTimeout(retry, 50);
  });

  // ── SETTINGS ─────────────────────────────────────────────────────────
  function loadConfig(root){
    plugin.fetchJSON('config').then(function(d){
      var u = q(root, '.hap-url');
      if (u) u.value = d.ha_url || '';
      plugin.state.channels = (d.channels || []).slice();
      renderList(root);
      var st = q(root, '.hap-status');
      if (st) {
        if (d.token_set) { st.textContent = 'token configured'; st.style.color = 'var(--ok)'; }
        else { st.textContent = 'not connected'; st.style.color = 'var(--txt2)'; }
      }
    }).catch(function(e){ plugin.log('Config load error: ' + e); });
  }

  function setSt(root, txt, color){
    var st = q(root, '.hap-status');
    if (st) { st.textContent = txt; st.style.color = color; }
  }

  function bindEvents(root){
    if (root.__hapBound) return;
    root.__hapBound = true;

    root.onclick = function(e){
      var t = e.target;
      var cls = (t.className || '') + '';
      if (cls.indexOf('hap-connect') !== -1) doConnect(root);
      else if (cls.indexOf('hap-add') !== -1) addChannel(root);
      else if (cls.indexOf('hap-save') !== -1) saveChannels(root);
      else if (t.getAttribute('data-del') === '1') removeChannel(root, parseInt(t.getAttribute('data-idx'), 10));
    };
    root.oninput = function(e){
      var t = e.target;
      if ((t.className || '') + '' === 'hap-lbl') {
        plugin.state.channels[parseInt(t.getAttribute('data-idx'), 10)].label = t.value;
      }
    };
    root.onchange = function(e){
      var t = e.target;
      if ((t.className || '') + '' === 'hap-ent') {
        var idx = parseInt(t.getAttribute('data-idx'), 10);
        plugin.state.channels[idx].entity = t.value;
        var lbl = root.querySelector('.hap-lbl[data-idx="' + idx + '"]');
        if (lbl && !plugin.state.channels[idx].label) {
          var disc = plugin.state.discovered;
          for (var k = 0; k < disc.length; k++) {
            if (disc[k].entity_id === t.value) {
              plugin.state.channels[idx].label = disc[k].name;
              lbl.value = disc[k].name; break;
            }
          }
        }
      }
    };
  }

  function doConnect(root){
    setSt(root, 'connecting...', 'var(--txt2)');
    plugin.post('save_config', {
      ha_url: val(root, '.hap-url'),
      ha_token: val(root, '.hap-token')
    }).then(function(){ return plugin.fetchJSON('switches'); })
      .then(function(d){
        plugin.state.discovered = d.entities || [];
        setSt(root, 'connected (' + plugin.state.discovered.length + ' devices)', 'var(--ok)');
        renderList(root);
      })
      .catch(function(){ setSt(root, 'connection failed', 'var(--err)'); });
  }

  function addChannel(root){ plugin.state.channels.push({ entity: '', label: '' }); renderList(root); }
  function removeChannel(root, idx){ plugin.state.channels.splice(idx, 1); renderList(root); }

  function isKnown(id){
    var disc = plugin.state.discovered;
    for (var i = 0; i < disc.length; i++) { if (disc[i].entity_id === id) return true; }
    return false;
  }

  function entityOptions(selected){
    var disc = plugin.state.discovered;
    var html = '<option value="">-- select device --</option>';
    for (var i = 0; i < disc.length; i++) {
      var e = disc[i];
      var sel = (e.entity_id === selected) ? ' selected' : '';
      html += '<option value="' + esc(e.entity_id) + '"' + sel + '>' +
              esc(e.name) + ' (' + esc(e.entity_id) + ')</option>';
    }
    if (selected && !isKnown(selected)) {
      html += '<option value="' + esc(selected) + '" selected>' + esc(selected) + ' (missing)</option>';
    }
    return html;
  }

  function renderList(root){
    var host = q(root, '.hap-list');
    if (!host) return;
    var chans = plugin.state.channels;
    if (!chans.length) {
      host.innerHTML = '<div style="font-size:12px;color:var(--txt2)">No channels yet. Click "+ Add channel".</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < chans.length; i++) {
      var ch = chans[i];
      html += '<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px">' +
        '<select data-idx="' + i + '" class="hap-ent" style="flex:2;min-width:0">' + entityOptions(ch.entity) + '</select>' +
        '<input data-idx="' + i + '" class="hap-lbl" type="text" placeholder="Label" value="' + esc(ch.label) + '" style="flex:1;min-width:0">' +
        '<button data-idx="' + i + '" data-del="1" type="button" style="background:var(--err);color:#fff;border:none;border-radius:4px;width:26px;cursor:pointer">x</button>' +
      '</div>';
    }
    host.innerHTML = html;
  }

  function collectChannels(){
    var out = [], chans = plugin.state.channels;
    for (var i = 0; i < chans.length; i++) {
      if (chans[i].entity) out.push({ entity: chans[i].entity, label: chans[i].label || chans[i].entity });
    }
    return out;
  }

  function saveChannels(root){
    var btn = q(root, '.hap-save');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
    plugin.post('save_config', { channels: collectChannels() }).then(function(){
      if (btn) { btn.disabled = false; btn.textContent = 'Save channels'; }
      setSt(root, 'channels saved ✓', 'var(--ok)');
    }).catch(function(){
      if (btn) { btn.disabled = false; btn.textContent = 'Save channels'; }
      setSt(root, 'save failed', 'var(--err)');
    });
  }

  // ── DASHBOARD: toggle tiles ──────────────────────────────────────────
  function renderDashboardTiles(root){
    var grid = q(root, '.hap-grid');
    if (!grid) return;
    plugin.fetchJSON('status').then(function(data){
      if (root.__hapMode !== 'dashboard') return;
      if (!data.configured) {
        grid.innerHTML = '<span style="color:var(--txt2);font-size:12px">Not configured. Open Settings → Plugins.</span>';
        return;
      }
      var chans = data.channels || [];
      if (!chans.length) {
        grid.innerHTML = '<span style="color:var(--txt2);font-size:12px">No channels. Add them in Settings → Plugins.</span>';
        return;
      }
      var html = '';
      for (var i = 0; i < chans.length; i++) {
        var c = chans[i], on = !!c.on;
        var border = on ? 'var(--ok)' : 'var(--border)';
        var dot    = on ? '#4caf50' : '#888';
        var bg     = on ? 'rgba(76,175,80,0.12)' : 'var(--raised)';
        html += '<div class="hap-tile" data-entity="' + esc(c.entity) + '" data-on="' + (on ? '1' : '0') + '" ' +
          'style="flex:1 1 130px;min-width:120px;padding:12px;border-radius:10px;background:' + bg + ';' +
          'border:2px solid ' + border + ';cursor:pointer;user-select:none;text-align:center;' +
          'transition:background .2s,border-color .2s,opacity .15s">' +
          '<div style="width:14px;height:14px;border-radius:50%;background:' + dot + ';' +
            'margin:0 auto 6px;box-shadow:0 0 8px ' + dot + ';transition:all .2s"></div>' +
          '<div style="font-size:13px;font-weight:600;color:var(--txt)">' + esc(c.label) + '</div>' +
          '<div style="font-size:11px;color:' + (on ? 'var(--ok)' : 'var(--txt2)') + ';margin-top:4px;font-weight:700">' + (on ? 'ON' : 'OFF') + '</div>' +
        '</div>';
      }
      grid.innerHTML = html;

      var tiles = grid.querySelectorAll('.hap-tile');
      for (var j = 0; j < tiles.length; j++) {
        (function(tile, rootRef){
          tile.onmouseenter = function(){ tile.style.opacity = '0.85'; };
          tile.onmouseleave = function(){ tile.style.opacity = '1'; };
          tile.onclick = function(){
            var entity = tile.getAttribute('data-entity');
            var cur = tile.getAttribute('data-on') === '1';
            var next = !cur;
            tile.setAttribute('data-on', next ? '1' : '0');
            tile.style.opacity = '0.6';
            plugin.post('toggle', { entity: entity, on: next }).then(function(){
              setTimeout(function(){ renderDashboardTiles(rootRef); }, 700);
            }).catch(function(){
              tile.style.opacity = '1';
              renderDashboardTiles(rootRef);
            });
          };
        })(tiles[j], root);
      }
    }).catch(function(){
      grid.innerHTML = '<span style="color:var(--err);font-size:12px">Error reading HA</span>';
    });
  }

  // ── polling: solo istanze dashboard, solo se visibili ────────────────
  plugin.setInterval(function(){
    if (document.hidden) return;
    var roots = document.querySelectorAll('.hap-root');
    for (var i = 0; i < roots.length; i++) {
      if (roots[i].__hapMode === 'dashboard') renderDashboardTiles(roots[i]);
    }
  }, 4000);
})();