/* Smart Map logic */
// Elements
const mapRoot = document.getElementById('map');
const btnLocate = document.getElementById('btnLocate');
const reportModal = document.getElementById('reportModal');
const reportForm = document.getElementById('reportForm');
const cancelModal = document.getElementById('cancelModal');
const toast = document.getElementById('toast');
const menuBtn = document.getElementById('menuBtn');
const displayType = document.getElementById('displayType');
const hiddenType = document.getElementById('hiddenType');
const btnLiveTracking = document.getElementById('btnLiveTracking');
const btnToggleRoute = document.getElementById('btnToggleRoute');

// State
let map;
let pickingMode = false;
let tempMarker = null;
let trackingId = null;
let userMarker = null;
let routingControl = null;
let reports = [];
const markersLayer = L.layerGroup();
const poiLayers = {
  grocery: L.layerGroup(),
  mall: L.layerGroup(),
  shop: L.layerGroup()
};

// Utils
function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

function openSheet(typeLabel, typeValue) {
  if (!reportModal) return;
  hiddenType.value = typeValue;
  displayType.textContent = typeLabel;
  reportModal.classList.remove('hidden');
}

function closeSheet() {
  if (!reportModal) return;
  reportModal.classList.add('hidden');
  pickingMode = false;
  if (tempMarker) {
    markersLayer.removeLayer(tempMarker);
    tempMarker = null;
  }
}

async function fetchGlobalReports() {
  try {
    const res = await fetch('/api/reports');
    if (res.ok) {
      reports = await res.json();
      refreshMarkers();
      analyzeTraffic(reports);
    }
  } catch(e) {
    console.error('Failed to load global reports');
  }
}

function analyzeTraffic(data) {
  const aiBox = document.getElementById('aiSummary');
  if (!aiBox) return;
  const recent = data.filter(r => Date.now() - r.ts < 86400000); // 24 hours
  if (recent.length === 0) { aiBox.innerHTML = "Network clear. Safe travels."; return; }
  
  const f = recent.filter(r=>r.type==='Flood').length;
  const a = recent.filter(r=>r.type==='Accident').length;
  const t = recent.filter(r=>r.type==='Traffic').length;
  
  let rec = "Status Nominal.";
  if (f > 0) rec = `⚠️ High flood risk detected (${f} zones). Avoid low elevation routes.`;
  else if (a > 1) rec = `🚗 Collision cluster detected. Keep speed low and stay alert.`;
  else if (t > 1) rec = `⏳ Congestion rising. Expect 15-20 min delays locally.`;
  else rec = `✅ Minor anomalies detected. Routes are generally clear.`;
  
  aiBox.innerHTML = `<span style="color: #fff; font-weight: 600;">Insight:</span> ${rec}`;
}

function iconFor(type, severity) {
  const scale = severity === 'High' ? 1.05 : severity === 'Low' ? 0.9 : 1;
  const emoji = type === 'Flood' ? '🌊' : type === 'Traffic' ? '🚦' : '🚗';
  return L.divIcon({
    className: 'marker-emoji',
    html: `<div style="transform:scale(${scale});filter:drop-shadow(0 4px 10px rgba(0,0,0,.25));">${emoji}</div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  });
}

function addReportMarker(report) {
  const m = L.marker([report.lat, report.lng], { icon: iconFor(report.type, report.severity) })
    .bindPopup(`<b>${report.type}</b> • ${report.severity}<br>${report.notes ? report.notes : ''}<br><small>${new Date(report.ts).toLocaleString()}</small>`);
  m.addTo(markersLayer);
}

function refreshMarkers() {
  markersLayer.clearLayers();
  reports.forEach(addReportMarker);
}

// Initialization
function initMap() {
  map = L.map(mapRoot, { zoomControl: false }).setView([19.0760, 72.8777], 13);
  
  // Lightning Fast Google Maps (with CSS filter for Dark Mode)
  L.tileLayer('http://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
    maxZoom: 20,
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    attribution: '© Google Maps'
  }).addTo(map);

  L.control.zoom({ position: 'bottomright' }).addTo(map);
  markersLayer.addTo(map);
  poiLayers.grocery.addTo(map);
  poiLayers.mall.addTo(map);
  poiLayers.shop.addTo(map);

  L.control.zoom({ position: 'bottomright' }).addTo(map);

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition((pos) => {
      const { latitude, longitude } = pos.coords;
      map.setView([latitude, longitude], 14);
      showToast('Centered on your location');
    });
  }

  map.on('click', (e) => {
    if (!pickingMode) return;
    if (tempMarker) markersLayer.removeLayer(tempMarker);
    tempMarker = L.marker(e.latlng, { draggable: true });
    tempMarker.addTo(markersLayer);
    tempMarker.bindTooltip('Drag to fine-tune').openTooltip();
  });
}

// Events
function wireEvents() {
  document.querySelectorAll('.report-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!localStorage.getItem('smartMapToken')) {
        showToast('Please sign in to report incidents!');
        setTimeout(() => window.location.href = 'login.html', 1500);
        return;
      }
      const typeLabel = btn.textContent.trim();
      const typeValue = btn.getAttribute('data-type');
      pickingMode = true;
      openSheet(typeLabel, typeValue);
      showToast('Tap the map to drop a pin, then confirm');
    });
  });

  if (btnLocate) {
    btnLocate.addEventListener('click', () => {
      if (!navigator.geolocation) return showToast('Geolocation unavailable');
      navigator.geolocation.getCurrentPosition((pos) => {
        map.setView([pos.coords.latitude, pos.coords.longitude], 16, {animate: true});
        if(!userMarker) {
          userMarker = L.circleMarker([pos.coords.latitude, pos.coords.longitude], { radius: 8, color: '#3b82f6', fillColor: '#60a5fa', fillOpacity: 1 }).addTo(map);
        } else {
          userMarker.setLatLng([pos.coords.latitude, pos.coords.longitude]);
        }
        showToast('You are here');
      }, () => showToast('Location permission denied'));
    });
  }

  if (btnLiveTracking) {
    btnLiveTracking.addEventListener('click', () => {
      if (trackingId) {
        navigator.geolocation.clearWatch(trackingId);
        trackingId = null;
        btnLiveTracking.textContent = '📡 Start Live GPS Tracking';
        btnLiveTracking.classList.replace('btn-outlined', 'btn-primary');
        if(userMarker) { map.removeLayer(userMarker); userMarker = null; }
        showToast('Live tracking stopped');
      } else {
        if (!navigator.geolocation) return showToast('GPS not supported on this device');
        
        btnLiveTracking.textContent = '🛑 Stop Live Tracking';
        btnLiveTracking.classList.replace('btn-primary', 'btn-outlined');
        showToast('Acquiring satellite lock...');
        
        trackingId = navigator.geolocation.watchPosition((pos) => {
          const latlng = [pos.coords.latitude, pos.coords.longitude];
          if (!userMarker) {
            userMarker = L.circleMarker(latlng, { radius: 10, color: '#10b981', fillColor: '#34d399', fillOpacity: 1, weight: 3 }).addTo(map);
          } else {
            userMarker.setLatLng(latlng);
          }
          map.setView(latlng, 17, {animate: true});
        }, (err) => showToast('GPS Error: ' + err.message), { enableHighAccuracy: true, maximumAge: 0 });
      }
    });
  }

  if (btnToggleRoute) {
    btnToggleRoute.addEventListener('click', () => {
      if (routingControl) {
        map.removeControl(routingControl);
        routingControl = null;
        btnToggleRoute.textContent = '🗺️ Route Planner';
        btnToggleRoute.classList.replace('btn-primary', 'btn-outlined');
      } else {
        routingControl = L.Routing.control({
          waypoints: [null, null],
          routeWhileDragging: true,
          geocoder: L.Control.Geocoder.nominatim(),
          router: L.Routing.osrmv1({
            serviceUrl: 'https://router.project-osrm.org/route/v1'
          }),
          lineOptions: { styles: [{color: '#8b5cf6', opacity: 1, weight: 6}] },
          showAlternatives: false,
          addWaypoints: true
        }).addTo(map);
        btnToggleRoute.textContent = '❌ Close Router';
        btnToggleRoute.classList.replace('btn-outlined', 'btn-primary');
        showToast("Use the top-right box to enter trip locations!");
      }
    });
  }

  if (reportForm) {
    reportForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const token = localStorage.getItem('smartMapToken');
      if (!token) {
        showToast('Login required!');
        setTimeout(() => window.location.href = 'login.html', 1500);
        return;
      }
      const type = hiddenType.value;
      const severity = document.getElementById('severity').value;
      const notes = document.getElementById('notes').value.trim();
      let latlng;
      if (tempMarker) latlng = tempMarker.getLatLng();
      else latlng = map.getCenter();
      
      const payload = { type, severity, notes, lat: latlng.lat, lng: latlng.lng, ts: Date.now() };
      
      try {
        const res = await fetch('/api/reports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          fetchGlobalReports();
          closeSheet();
          showToast(`${type} added securely`);
          reportForm.reset();
        } else {
          showToast('Unauthorized - Session expired');
        }
      } catch(err) {
        showToast('Server offline');
      }
    });
  }

  if (cancelModal) cancelModal.addEventListener('click', closeSheet);

  // POI toggles
  document.querySelectorAll('.chip-toggle').forEach(btn => {
    btn.addEventListener('click', async () => {
      const key = btn.getAttribute('data-poi');
      const active = btn.getAttribute('aria-pressed') === 'true';
      const next = !active;
      btn.setAttribute('aria-pressed', String(next));
      if (next) {
        await loadPoisFor(key);
      } else {
        poiLayers[key].clearLayers();
      }
    });
  });
}

// Boot
document.addEventListener('DOMContentLoaded', () => {
  // Global Nav Auth State
  const topNav = document.querySelector('.nav');
  if (topNav && !window.location.pathname.includes('dashboard.html')) {
    const isLogged = !!localStorage.getItem('smartMapToken');
    const userStr = localStorage.getItem('smartMapUser');
    
    if (isLogged && userStr) {
      const u = JSON.parse(userStr);
      const initials = u.name.substring(0,2).toUpperCase();
      
      const avatarBtn = document.createElement('a');
      avatarBtn.className = 'avatar-pill';
      avatarBtn.href = '#';
      avatarBtn.innerHTML = `<div class="avatar-circle">${initials}</div><span class="avatar-text">Sign Out</span>`;
      
      avatarBtn.addEventListener('click', (e) => {
        e.preventDefault();
        localStorage.removeItem('smartMapToken');
        localStorage.removeItem('smartMapUser');
        window.location.reload();
      });
      topNav.appendChild(avatarBtn);
      
      const exactLogin = document.querySelector('a[href="login.html"]');
      if (exactLogin) exactLogin.remove();
    }
  }

  // Dynamic Mobile Hamburger Injection
  const topbar = document.querySelector('.topbar');
  if (topbar && topNav && !document.getElementById('menuBtn')) {
    const btn = document.createElement('button');
    btn.id = 'menuBtn';
    btn.className = 'menu-btn';
    btn.innerHTML = '☰';
    topbar.insertBefore(btn, topNav);
    
    btn.addEventListener('click', () => {
      topNav.classList.toggle('active-mobile');
    });
  }

  if (!mapRoot) return;
  initMap();
  fetchGlobalReports();
  wireEvents();
});

// Mobile nav toggle (works on all pages that include menuBtn)
if (menuBtn) {
  menuBtn.addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
}

// ----- POI fetching via Overpass API -----
let fetchTimer;
async function loadPoisFor(kind){
  // Debounce repeated calls
  clearTimeout(fetchTimer);
  fetchTimer = setTimeout(async () => {
    const bbox = map.getBounds();
    const s = bbox.getSouth(), w = bbox.getWest(), n = bbox.getNorth(), e = bbox.getEast();
    let query = '';
    if (kind === 'grocery') {
      query = `node[shop=supermarket](${s},${w},${n},${e});node[shop=convenience](${s},${w},${n},${e});`;
    } else if (kind === 'mall') {
      query = `node[shop=mall](${s},${w},${n},${e});way[shop=mall](${s},${w},${n},${e});`;
    } else if (kind === 'shop') {
      query = `node[shop](${s},${w},${n},${e});`;
    }
    const overpass = `[out:json][timeout:15];(${query});out center 200;`;
    try{
      const res = await fetch('https://overpass-api.de/api/interpreter', { method:'POST', body: overpass });
      const data = await res.json();
      renderPois(kind, data.elements||[]);
      showToast(`Loaded ${kind} places`);
    } catch(e){
      showToast('Failed to load places');
    }
  }, 250);
}

function poiIcon(kind){
  const emoji = kind==='grocery' ? '🛒' : kind==='mall' ? '🏬' : '🛍️';
  return L.divIcon({ className:'marker-emoji', html:`<div>${emoji}</div>`, iconSize:[24,24], iconAnchor:[12,12] });
}

function renderPois(kind, elements){
  const layer = poiLayers[kind];
  layer.clearLayers();
  elements.forEach(el => {
    const lat = el.lat || (el.center && el.center.lat);
    const lon = el.lon || (el.center && el.center.lon);
    if (lat && lon){
      const name = (el.tags && (el.tags.name || el.tags['brand'])) || 'Unnamed';
      L.marker([lat, lon], { icon: poiIcon(kind) })
        .bindPopup(`<b>${name}</b><br><small>${kind}</small>`)
        .addTo(layer);
    }
  });
}

