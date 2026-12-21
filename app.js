// ============================================================
// 1. COLORES EXACTOS DE TU MAPA ARCGIS
// ============================================================
const COLORES = {
    "muy alto": "#e60000",  // Rojo
    "alto":     "#ff9900",  // Naranja
    "medio":    "#ffff00",  // Amarillo
    "bajo":     "#33cc00",  // Verde
    "sin datos":"#cccccc"   // Gris
};

// ============================================================
// 2. RUTAS DE TUS ARCHIVOS GEOJSON
// ============================================================
const ARCHIVOS = {
    inundacion:      "inundacion.topojson",
    mov_masa:        "mov_masa.topojson",
    deficit_hidrico: "deficit_hidrico.topojson"
};

// ============================================================
// 3. NOMBRE DE LA COLUMNA DE RIESGO SEGÚN TU ARCGIS
// ============================================================
const CAMPOS_RIESGO = {
    inundacion:      "nriesg_inu",
    mov_masa:        "nriesg_mm",
    deficit_hidrico: "N_Riesgo"
};

// ============================================================
// 4. MAPA BASE
// ============================================================
const map = L.map('map').setView([-9.19, -75.0], 5);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap'
}).addTo(map);

let cache = {};
let capaActual = null;
let capaDepartamentos = null;

// ============================================================
// 5. FUNCIONES AUXILIARES
// ============================================================
function getCampoRiesgo(tipo) {
    return CAMPOS_RIESGO[tipo] || "N_Riesgo";
}

function colorPorNivel(nivel) {
    if (!nivel) return COLORES["sin datos"];
    const n = nivel.toString().toLowerCase();
    if (n.includes("muy alto")) return COLORES["muy alto"];
    if (n.includes("alto"))     return COLORES["alto"];
    if (n.includes("medio"))    return COLORES["medio"];
    if (n.includes("bajo"))     return COLORES["bajo"];
    return COLORES["sin datos"];
}

// ============================================================
// 6. CARGA Y DIBUJO DEL ESCENARIO
// ============================================================
async function cargarEscenario(tipo) {
    if (!cache[tipo]) {
        const r = await fetch(ARCHIVOS[tipo]);
        const topo = await r.json();
        const nombreObjeto = Object.keys(topo.objects)[0];
        cache[tipo] = topojson.feature(topo, topo.objects[nombreObjeto]);
    }
    dibujar(tipo, cache[tipo]);
    llenarDepartamentos(cache[tipo]);
    dibujarBordesDepartamentos(cache[tipo]);
}

function dibujar(tipo, geojson) {
    if (capaActual) map.removeLayer(capaActual);
    const campoRiesgo = getCampoRiesgo(tipo);

    capaActual = L.geoJSON(geojson, {
        style: feat => {
            const nivel = feat.properties[campoRiesgo];
            return {
                fillColor: colorPorNivel(nivel),
                fillOpacity: 0.9,
                color: "#666666",
                weight: 0.4
            };
        },
        onEachFeature: (feat, layer) => {
            const p = feat.properties || {};
            const nivel = p[campoRiesgo] || "Sin datos";
            layer.bindPopup(`
                <b>${p.NOMBDIST || "Distrito"}</b><br>
                Provincia: ${p.NOMBPROV || "-"}<br>
                Departamento: ${p.NOMBDEP || "-"}<br>
                Ubigeo: ${p.UBIGEO || "-"}<br>
                <b>Riesgo: ${nivel}</b>
            `);
        }
    }).addTo(map);
}

// ============================================================
// 7. BORDES NEGROS DE DEPARTAMENTOS (COMO EN TU MAPA)
// ============================================================
function dibujarBordesDepartamentos(geojson) {
    if (capaDepartamentos) map.removeLayer(capaDepartamentos);
    const grupos = {};
    geojson.features.forEach(f => {
        const d = f.properties.NOMBDEP;
        if (!d) return;
        if (!grupos[d]) grupos[d] = [];
        grupos[d].push(f);
    });

    const featuresDep = Object.keys(grupos).map(dep => {
        const multiCoords = [];
        grupos[dep].forEach(f => {
            if (!f.geometry) return;
            if (f.geometry.type === "Polygon") {
                multiCoords.push(f.geometry.coordinates);
            } else if (f.geometry.type === "MultiPolygon") {
                f.geometry.coordinates.forEach(poly => multiCoords.push(poly));
            }
        });
        return {
            type: "Feature",
            properties: { NOMBDEP: dep },
            geometry: { type: "MultiPolygon", coordinates: multiCoords }
        };
    });

    capaDepartamentos = L.geoJSON({ type: "FeatureCollection", features: featuresDep }, {
        style: { fill: false, color: "#000000", weight: 1.5 }
    }).addTo(map);
}

// ============================================================
// 8. LLENAR FILTROS EN CASCADA
// ============================================================
function llenarDepartamentos(geojson) {
    const deps = new Set();
    geojson.features.forEach(f => {
        if (f.properties.NOMBDEP) deps.add(f.properties.NOMBDEP);
    });
    const sel = document.getElementById('departamento');
    sel.innerHTML = '<option value="">-- Todos --</option>' +
        [...deps].sort().map(d => `<option value="${d}">${d}</option>`).join('');
    document.getElementById('provincia').innerHTML = '<option value="">-- Todas --</option>';
    document.getElementById('distrito').innerHTML  = '<option value="">-- Todos --</option>';
}

function llenarProvincias(dep) {
    const geojson = cache[document.getElementById('tipoPeligro').value];
    const provs = new Set();
    geojson.features.forEach(f => {
        if (f.properties.NOMBDEP === dep && f.properties.NOMBPROV) {
            provs.add(f.properties.NOMBPROV);
        }
    });
    document.getElementById('provincia').innerHTML = '<option value="">-- Todas --</option>' +
        [...provs].sort().map(p => `<option value="${p}">${p}</option>`).join('');
    document.getElementById('distrito').innerHTML = '<option value="">-- Todos --</option>';
}

function llenarDistritos(dep, prov) {
    const geojson = cache[document.getElementById('tipoPeligro').value];
    const dists = new Set();
    geojson.features.forEach(f => {
        if (f.properties.NOMBDEP === dep && f.properties.NOMBPROV === prov && f.properties.NOMBDIST) {
            dists.add(f.properties.NOMBDIST);
        }
    });
    document.getElementById('distrito').innerHTML = '<option value="">-- Todos --</option>' +
        [...dists].sort().map(d => `<option value="${d}">${d}</option>`).join('');
}

// ============================================================
// 9. EVENTOS DE LOS SELECTORES
// ============================================================
document.getElementById('tipoPeligro').addEventListener('change', e => {
    document.getElementById('resultado').style.display = "none";
    cargarEscenario(e.target.value);
});

document.getElementById('departamento').addEventListener('change', e => {
    if (e.target.value) llenarProvincias(e.target.value);
    else {
        document.getElementById('provincia').innerHTML = '<option value="">-- Todas --</option>';
        document.getElementById('distrito').innerHTML  = '<option value="">-- Todos --</option>';
    }
});

document.getElementById('provincia').addEventListener('change', e => {
    const dep = document.getElementById('departamento').value;
    if (e.target.value) llenarDistritos(dep, e.target.value);
    else document.getElementById('distrito').innerHTML = '<option value="">-- Todos --</option>';
});

// ============================================================
// 10. BOTÓN OK: FILTRA + HACE ZOOM
// ============================================================
document.getElementById('btnBuscar').addEventListener('click', () => {
    const tipo = document.getElementById('tipoPeligro').value;
    const dep  = document.getElementById('departamento').value;
    const prov = document.getElementById('provincia').value;
    const dist = document.getElementById('distrito').value;
    const campoRiesgo = getCampoRiesgo(tipo);

    let bounds = null;
    let encontrados = [];

    capaActual.eachLayer(layer => {
        const p = layer.feature.properties || {};
        const ok = (!dep || p.NOMBDEP === dep) &&
                   (!prov || p.NOMBPROV === prov) &&
                   (!dist || p.NOMBDIST === dist);

        if (ok) {
            layer.setStyle({ opacity: 1, fillOpacity: 0.95, weight: 0.8 });
            bounds = bounds ? bounds.extend(layer.getBounds()) : layer.getBounds();
            encontrados.push(p);
        } else {
            layer.setStyle({ opacity: 0.1, fillOpacity: 0.05, weight: 0.2 });
        }
    });

    if (bounds) map.fitBounds(bounds, { padding: [30, 30] });

    const box = document.getElementById('resultado');
    box.style.display = "block";
    if (encontrados.length === 0) {
        box.innerHTML = "No hay datos para ese filtro.";
        return;
    }
    if (dist) {
        const p = encontrados[0];
        const nivel = p[campoRiesgo] || "Sin datos";
        box.innerHTML = `
            <b>${p.NOMBDIST}</b><br>
            ${p.NOMBPROV} - ${p.NOMBDEP}<br>
            Ubigeo: ${p.UBIGEO}<br>
            <span class="badge" style="background:${colorPorNivel(nivel)}">Riesgo: ${nivel}</span>
        `;
    } else {
        box.innerHTML = `Mostrando ${encontrados.length} distrito(s).`;
    }
});

// ============================================================
// 11. INICIO
// ============================================================
cargarEscenario('inundacion');
