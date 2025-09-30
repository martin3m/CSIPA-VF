// ================== VARIABLES ==================
let rows = [], filtered = [];
let heatLayer;
let filteredData = [];   // 👈 NUEVA variable global para exportar CSV y análisis

const group = L.featureGroup();
const diag = document.getElementById('diag');


// ================== MAPAS ==================
const map = L.map('map').setView([19.405587,-99.173155], 11);
const mapHeat = L.map('mapHeat').setView([19.405587,-99.173155], 11);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(mapHeat);

group.addTo(map);

// Control de capas
const overlays = {};
const controlLayers = L.control.layers(null, overlays, {collapsed:false}).addTo(map);

// ================== PESTAÑAS ==================
document.querySelectorAll('.tab').forEach(btn=>{
  btn.onclick=()=>{
    document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.target).classList.add('active');

    if(btn.dataset.target==='chartsView' && rows.length){ buildCharts(filtered.length ? filtered : rows); }
    if(btn.dataset.target==='alcView' && rows.length){ buildAlcaldiaAnalysis(filtered.length ? filtered : rows); }
    if(btn.dataset.target==='mapView'){ map.invalidateSize(); }
    if(btn.dataset.target==='heatView'){ mapHeat.invalidateSize(); }
  };
});

// ================== MAPAS BASE ==================
const baseLayers = {
  "🗺️ OSM": L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', 
    { maxZoom: 19, attribution: '© OpenStreetMap'}),
  "🌍 Satélite": L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 
    { attribution: '© Esri, Maxar'}),
  "📐 Topográfico": L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', 
    { maxZoom: 17, attribution: '© OpenTopoMap'}),
  "🌌 Nocturno": L.tileLayer('https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png', 
    { maxZoom: 20, attribution: '© Stadia Maps'})
};
baseLayers["🗺️ OSM"].addTo(map);
L.control.layers(baseLayers, overlays, {collapsed:false, position:"topright"}).addTo(map);

// marcador de oficina
const officeLatLng = [19.405587,-99.173155];
L.marker(officeLatLng).bindPopup('Oficina: Altata 35').addTo(map);

// ================== CARGAR GEOJSON ==================
async function loadGeoJSON(){
  let resp = await fetch('data/BaseD.geojson');
  if(!resp.ok){ diag.innerHTML='<b>Diagnóstico</b> No se encontró BaseD.geojson'; return; }
  
  const data = await resp.json();
  rows = data.features || [];
  
  if(!rows.length){ diag.innerHTML='<b>Diagnóstico</b> GeoJSON vacío'; return; }

  const sel = document.getElementById('fltModo');
  const uniqueModes = Array.from(new Set(rows.map(f=>(f.properties.MTU_IDA || f.properties.Especifique || 'Otro'))));
  sel.innerHTML = '';
  uniqueModes.forEach(m=>{
    const opt = document.createElement('option');
    opt.value = m; opt.textContent = m;
    sel.appendChild(opt);
  });

  drawMaps(rows);
  buildCharts(rows);
  buildAlcaldiaAnalysis(rows);

  diag.innerHTML = `<b>Diagnóstico</b><br>Registros: <b>${rows.length}</b>`;
}

// ================== MAPAS ==================
function drawMaps(data){
  group.clearLayers(); if(heatLayer) mapHeat.removeLayer(heatLayer);
  const heat=[]; 

  data.forEach(f=>{
    const coords = f.geometry?.coordinates;
    if(!coords) return;

    const lon = Number(coords[0]);
    const lat = Number(coords[1]);

    if(isNaN(lat) || isNaN(lon)) return;

    L.circleMarker([lat,lon],{
      radius:7,color:'#0b4a82',fillColor:'#4cc9f0',fillOpacity:.7,weight:1
    })
    .addTo(group)
    .bindPopup(`
      <b>${f.properties.Name || 'Registro'}</b><br>
      Sexo: ${f.properties.Sexo || 'N/D'}<br>
      Edad: ${f.properties.Edad || 'N/D'}<br>
      Alcaldía: ${f.properties.Alc_Mpio || 'N/D'}<br>
      Modo: ${f.properties.MTU_IDA || f.properties.Especifique || 'N/D'}<br>
      Costo ida: ${f.properties.Costo_D_IDA || 'N/D'} MXN<br>
      Vehículo particular: ${f.properties.Veh_Part || 'N/D'}<br>
      MXN/mes: ${f.properties["MXN/mes"] || 'N/D'}<br>
      Estatus: ${f.properties.Act_Inac || 'N/D'}
    `);

    heat.push([lat,lon,0.5]);
  });

  if(group.getLayers().length) map.fitBounds(group.getBounds().pad(0.1));
  heatLayer=L.heatLayer(heat,{radius:22,blur:10,maxZoom:14}).addTo(mapHeat);
}

//================== CAPAS DE RUTAS Y ESTACIONES ==================
function addMetroLines(url){
  const colores = {
    "1": "#e71d73", // Rosa
    "2": "#0039a6", // Azul
    "3": "#9bbf3b", // Verde olivo
    "4": "#a45a2a", // Café
    "5": "#f5a800", // Amarillo
    "6": "#d52b1e", // Rojo
    "7": "#ff7f00", // Naranja
    "8": "#00985f", // Verde bandera
    "9": "#9d2449", // Vino
    "12": "#c6b12f" // Dorado
  };

  fetch(url)
    .then(res => res.json())
    .then(data => {
      const layer = L.geoJSON(data, {
        style: feature => ({
          color: colores[feature.properties.LINEA] || "gray",
          weight: 7,
          opacity: 0.9
        }),
        onEachFeature: (feature, layer)=>{
          let info = feature.properties ? 
            Object.entries(feature.properties).map(([k,v])=>`<b>${k}</b>: ${v}`).join("<br>") : "Sin datos";
          layer.bindPopup(`<h4>Línea ${feature.properties.LINEA}</h4><br>${info}`);
        }
      }).addTo(map);
      overlays["🚇 Metro"] = layer;
      controlLayers.addOverlay(layer, "🚇 Metro");
    });
}

function addMetroStations(url, name, color){
  fetch(url)
    .then(res => res.json())
    .then(data => {
      const layer = L.geoJSON(data, {
        pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 5, color: color, fillColor: color, fillOpacity: 0.8 }),
        onEachFeature: (feature, layer)=>{
          let info = feature.properties ? Object.entries(feature.properties).map(([k,v])=>`<b>${k}</b>: ${v}`).join("<br>") : "Sin datos";
          layer.bindPopup(`<h4>${name}</h4><br>${info}`);
        }
      }).addTo(map);
      overlays["📍 Estaciones Metro"] = layer;
      controlLayers.addOverlay(layer,"📍 Estaciones Metro");
    });
}


function addMetrobusLines(url){
  fetch(url)
    .then(res => res.json())
    .then(data => {
      const layer = L.geoJSON(data, {
        style: {
          color: "#cc0000",
          weight: 3,
          opacity: 0.9
        },
        onEachFeature: (feature, layer)=>{
          let info = feature.properties ? Object.entries(feature.properties).map(([k,v])=>`<b>${k}</b>: ${v}`).join("<br>") : "Sin datos";
          layer.bindPopup(`<h4>Línea de Metrobús</h4><br>${info}`);
        }
      }).addTo(map);
      overlays["🚌 Líneas Metrobús"] = layer;
      controlLayers.addOverlay(layer, "🚌 Líneas Metrobús");
    });
}

function addMetrobusStations(url){
  fetch(url)
    .then(res => res.json())
    .then(data => {
      const layer = L.geoJSON(data, {
        pointToLayer: (feature, latlng) => L.circleMarker(latlng, {
          radius: 5,
          color: "green",
          fillColor: "green",
          fillOpacity: 0.8
        }),
        onEachFeature: (feature, layer)=>{
          let info = feature.properties ? Object.entries(feature.properties).map(([k,v])=>`<b>${k}</b>: ${v}`).join("<br>") : "Sin datos";
          layer.bindPopup(`<h4>Estación de Metrobús</h4><br>${info}`);
        }
      }).addTo(map);
      overlays["📍 Estaciones Metrobús"] = layer;
      controlLayers.addOverlay(layer, "📍 Estaciones Metrobús");
    });
}



// ================== FILTROS ==================
function passes(f){
  const props = f.properties;
  const modoSel = Array.from(document.getElementById('fltModo').selectedOptions).map(o=>o.value);
  const modo = props.MTU_IDA || props.Especifique;
  if(modoSel.length && !modoSel.includes(modo)) return false;

  const alc = document.getElementById('fltAlc').value.trim().toLowerCase();
  if(alc && !((props.Alc_Mpio||'')+'').toLowerCase().includes(alc)) return false;

  const cmax = Number(document.getElementById('fltCosto').value);
  if(cmax && (Number(props.Costo_D_IDA)||0) > cmax) return false;

  return true;
}

function applyFilters(){
  filtered = rows.filter(passes);
  drawMaps(filtered);
  buildCharts(filtered);
  buildAlcaldiaAnalysis(filtered);
}
document.getElementById('aplicar').onclick = applyFilters;
document.getElementById('limpiar').onclick = ()=>{
  document.getElementById('fltModo').selectedIndex=-1;
  document.getElementById('fltAlc').value='';
  document.getElementById('fltCosto').value='';
  applyFilters();
};

// ================== FUNCIONES AUX ==================
function avg(a){ return a.length? a.reduce((x,y)=>x+(Number(y)||0),0)/a.length : 0; }

// ================== GRÁFICAS ==================
let pieChart,barsChart,radarChart,scatterChart;
function buildCharts(data=rows){
  const sexos = {};
  data.forEach(f=>{ sexos[f.properties.Sexo] = (sexos[f.properties.Sexo]||0)+1; });

  const costos = data.map(f => Number(f.properties.Costo_D_IDA)||0);
  const edades = data.map(f => Number(f.properties.Edad)||0);
  const gastos = data.map(f => Number(f.properties["MXN/mes"])||0);

  document.getElementById('kpiGlobal').innerHTML = `
    <div class="card">👥 <b>Registros</b><div>${data.length}</div></div>
    <div class="card">🎂 <b>Edad prom</b><div>${avg(edades).toFixed(1)} años</div></div>
    <div class="card">💰 <b>Costo prom</b><div>${avg(costos).toFixed(2)} MXN</div></div>
    <div class="card">🚘 <b>Gasto mensual</b><div>${avg(gastos).toFixed(2)} MXN</div></div>
  `;

  if(pieChart) pieChart.destroy();
  pieChart=new Chart(document.getElementById('pie'),{
    type:'pie',
    data:{labels:Object.keys(sexos),datasets:[{data:Object.values(sexos)}]}
  });

  if(barsChart) barsChart.destroy();
  barsChart=new Chart(document.getElementById('bars'),{
    type:'bar',
    data:{
      labels:data.map((f,i)=>f.properties.Name||`#${i+1}`),
      datasets:[{label:'Costo ida (MXN)',data:costos,backgroundColor:'#3b82f6'}]
    },
    options:{scales:{x:{ticks:{display:false}}}}
  });

  if(radarChart) radarChart.destroy();
  radarChart=new Chart(document.getElementById('radar'),{
    type:'radar',
    data:{
      labels:['Edad','Costo ida','Gasto mensual'],
      datasets:[{label:'Promedio',data:[avg(edades),avg(costos),avg(gastos)],backgroundColor:'rgba(59,130,246,0.3)',borderColor:'#2563eb'}]
    }
  });

  if(scatterChart) scatterChart.destroy();
  scatterChart=new Chart(document.getElementById('scatter'),{
    type:'scatter',
    data:{
      datasets:[{
        label:'Edad vs Costo',
        data:data.map(f=>({x:Number(f.properties.Edad)||0, y:Number(f.properties.Costo_D_IDA)||0})),
        backgroundColor:'rgba(59,130,246,0.6)'
      }]
    },
    options:{scales:{x:{title:{display:true,text:'Edad'}},y:{title:{display:true,text:'Costo Ida (MXN)'}}}}
  });
}

// ================== ANÁLISIS POR ALCALDÍA ==================
function buildAlcaldiaAnalysis(data=rows){
  const grouped = {};
  data.forEach(f=>{
    const a = f.properties.Alc_Mpio || "Desconocido";
    if(!grouped[a]) grouped[a] = {reg:0, edad:[], costo:[], gasto:[]};
    grouped[a].reg++;
    grouped[a].edad.push(Number(f.properties.Edad)||0);
    grouped[a].costo.push(Number(f.properties.Costo_D_IDA)||0);
    grouped[a].gasto.push(Number(f.properties["MXN/mes"])||0);
  });

  const labels = Object.keys(grouped);
  const regs   = labels.map(a=>grouped[a].reg);
  const edades = labels.map(a=>avg(grouped[a].edad));
  const costos = labels.map(a=>avg(grouped[a].costo));
  const gastos = labels.map(a=>avg(grouped[a].gasto));

  let html = "<table border='1'><tr><th>Alcaldía</th><th>Registros</th><th>Edad prom.</th><th>Costo prom.</th><th>Gasto mensual prom.</th></tr>";
  labels.forEach((a,i)=>{
    html += `<tr><td>${a}</td><td>${regs[i]}</td><td>${edades[i].toFixed(1)}</td><td>${costos[i].toFixed(2)}</td><td>${gastos[i].toFixed(2)}</td></tr>`;
  });
  html += "</table>";
  document.getElementById("alcTable").innerHTML = html;

  new Chart(document.getElementById("alcBarRegistros"), { type:"bar", data:{labels, datasets:[{label:"Registros",data:regs}] }});
  new Chart(document.getElementById("alcBarCosto"), { type:"bar", data:{labels, datasets:[{label:"Costo prom. (MXN)",data:costos}] }});
  new Chart(document.getElementById("alcBarTiempo"), { type:"bar", data:{labels, datasets:[{label:"Edad prom.",data:edades}] }});
  new Chart(document.getElementById("alcBarEmisiones"), { type:"bar", data:{labels, datasets:[{label:"Gasto mensual prom. (MXN)",data:gastos}] }});
}

// ================== INIT ==================
// Aquí cargas tu archivo único de líneas de metro
addMetroLines("geo/Metro.geojson");
addMetroStations("geo/MetroEst.geojson");
addMetrobusLines("geo/Metrobus.geojson");
addMetrobusStations("geo/MetrobusEst.geojson");

loadGeoJSON();
