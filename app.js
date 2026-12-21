// ============================================================
// 1. COLORES DE RIESGO (según tu mapa CENEPRED)
// ============================================================
const COLORES = {
    "muy alto": "#e60000",
    "alto":     "#ff9900",
    "medio":    "#ffff00",
    "bajo":     "#33cc00",
    "sin datos":"#cccccc"
};

// ============================================================
// 2. ARCHIVOS TOPOJSON EN LA RAÍZ
// ============================================================
const ARCHIVOS = {
    inundacion:      "inundacion.topojson",
    mov_masa:        "mov_masa.topojson",
    deficit_hidrico: "deficit_hidrico.topojson"
};

// ============================================================
// 3. CAMPOS DE RIESGO SEGÚN TU ARCGIS
// ============================================================
const CAMPOS_RIESGO = {
    inundacion:      "nriesg_inu",
    mov_masa:        "nriesg_mm",
    deficit_hidrico: "N_Riesgo"
};

// ============================================================
// 4. MAPA BASE Y CAPAS
// ============================================================
const map = L.map('map', { zoomControl: true }).setView([-9.19, -75.0], 5);

const capasBase = {
    claro: L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '© OpenStreetMap © CARTO'
    }),
    satelite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '© Esri'
    })
};

// Iniciar con basemap claro
let capaBaseActual = capasBase.claro.addTo(map);

// ============================================================
// 5. VARIABLES DE ESTADO
// ============================================================
let cache = {};
let capaActual = null;
let capaDepartamentos = null;
let capaEtiquetasDep = null;
let capaEtiquetasDist = null;
let mostrarEtiquetasDist = false; // se activa con zoom >= 10 o con OK

// ============================================================
// 6. FUNCIONES AUXILIARES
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
// 7. CARGA DE ESCENARIO (TopoJSON -> GeoJSON)
// ============================================================
async function cargarEscenario(tipo, mantenerFiltros = false) {
    if (!cache[tipo]) {
        const r = await fetch(ARCHIVOS[tipo]);
        const topo = await r.json();
        const nombreObjeto = Object.keys(topo.objects)[0];
        cache[tipo] = topojson.feature(topo, topo.objects[nombreObjeto]);
    }

    dibujar(tipo, cache[tipo]);

    if (!mantenerFiltros) {
        llenarDepartamentos(cache[tipo]);
    }
    dibujarBordesDepartamentos(cache[tipo]);
    prepararEtiquetasDepartamentos(cache[tipo]);
}

// ============================================================
// 8. DIBUJAR DISTRITOS
// ============================================================
function dibujar(tipo, geojson) {
    if (capaActual) map.removeLayer(capaActual);
    const campoRiesgo = getCampoRiesgo(tipo);

    capaActual = L.geoJSON(geojson, {
        style: feat => {
            const nivel = feat.properties[campoRiesgo];
            return {
                fillColor: colorPorNivel(nivel),
                fillOpacity: 0.88,
                color: "#9e9e9e",   // borde plomo ligero
                weight: 0.4         // delgado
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
// 9. BORDES DEPARTAMENTALES (negro ligero)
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
        interactive: false,
        style: { fill: false, color: "#222222", weight: 1.1 }
    }).addTo(map);
}

// ============================================================
// 10. ETIQUETAS DE DEPARTAMENTOS (por defecto)
// ============================================================
function prepararEtiquetasDepartamentos(geojson) {
    if (capaEtiquetasDep) map.removeLayer(capaEtiquetasDep);
    const centros = {};
    geojson.features.forEach(f => {
        const dep = f.properties.NOMBDEP;
        if (!dep || !f.geometry) return;
        const bounds = L.geoJSON(f).getBounds();
        if (!bounds.isValid()) return;
        const c = bounds.getCenter();
        if (!centros[dep]) centros[dep] = { lat: 0, lng: 0, n: 0 };
        centros[dep].lat += c.lat;
        centros[dep].lng += c.lng;
        centros[dep].n += 1;
    });

    capaEtiquetasDep = L.layerGroup().addTo(map);
    Object.keys(centros).forEach(dep => {
        const c = centros[dep];
        const lat = c.lat / c.n;
        const lng = c.lng / c.n;
        L.marker([lat, lng], {
            interactive: false,
            icon: L.divIcon({
                className: 'label-dep',
                html: dep,
                iconSize: [1, 1]
            })
        }).addTo(capaEtiquetasDep);
    });
}

// ============================================================
// 11. ETIQUETAS DE DISTRITOS (solo con zoom o búsqueda)
// ============================================================
function actualizarEtiquetasDistritos(geojson, campoRiesgo) {
    if (capaEtiquetasDist) map.removeLayer(capaEtiquetasDist);
    capaEtiquetasDist = null;

    if (!mostrarEtiquetasDist) return;

    capaEtiquetasDist = L.layerGroup().addTo(map);
    geojson.features.forEach(f => {
        const p = f.properties || {};
        const nombre = p.NOMBDIST;
        if (!nombre || !f.geometry) return;
        const bounds = L.geoJSON(f).getBounds();
        if (!bounds.isValid()) return;
        const c = bounds.getCenter();
        L.marker([c.lat, c.lng], {
            interactive: false,
            icon: L.divIcon({
                className: 'label-dist',
                html: nombre,
                iconSize: [1, 1]
            })
        }).addTo(capaEtiquetasDist);
    });
}

// ============================================================
// 12. LLENAR SELECTS EN CASCADA
// ============================================================
function llenarDepartamentos(geojson) {
    const deps = new Set();
    geojson.features.forEach(f => {
        if (f.properties.NOMBDEP) deps.add(f.properties.NOMBDEP);
    });
    const sel = document.getElementById('departamento');
    const valorPrevio = sel.value;
    sel.innerHTML = '<option value="">-- Todos --</option>' +
        [...deps].sort().map(d => `<option value="${d}">${d}</option>`).join('');
    if (valorPrevio && deps.has(valorPrevio)) sel.value = valorPrevio;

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
// 13. EVENTOS
// ============================================================
document.getElementById('tipoPeligro').addEventListener('change', async e => {
    const dep  = document.getElementById('departamento').value;
    const prov = document.getElementById('provincia').value;
    const dist = document.getElementById('distrito').value;

    await cargarEscenario(e.target.value, true);

    // Restaurar filtros si existían
    if (dep) {
        document.getElementById('departamento').value = dep;
        llenarProvincias(dep);
    }
    if (prov) {
        document.getElementById('provincia').value = prov;
        llenarDistritos(dep, prov);
    }
    if (dist) {
        document.getElementById('distrito').value = dist;
        // Reejecutar búsqueda automáticamente
        document.getElementById('btnBuscar').click();
    } else {
        document.getElementById('resultado').style.display = "none";
    }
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
// 14. BOTÓN OK: FILTRA + ZOOM + ETIQUETAS DISTRITO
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
            layer.setStyle({ opacity: 0.15, fillOpacity: 0.05, weight: 0.2 });
        }
    });

    if (bounds) map.fitBounds(bounds, { padding: [30, 30] });

    if (dist) {
        mostrarEtiquetasDist = true;
        actualizarEtiquetasDistritos(cache[tipo], campoRiesgo);
    }

    const box = document.getElementById('resultado');
    box.style.display = "block";
    if (encontrados.length === 0) {
        box.innerHTML = "No hay datos para ese filtro en este escenario.";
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
// 15. ZOOM: MOSTRAR/OCULTAR ETIQUETAS DE DISTRITOS Y DEPARTAMENTOS
// ============================================================
map.on('zoomend', () => {
    const z = map.getZoom();
    const tipo = document.getElementById('tipoPeligro').value;
    const campoRiesgo = getCampoRiesgo(tipo);

    if (z >= 10) {
        mostrarEtiquetasDist = true;
    } else {
        mostrarEtiquetasDist = false;
    }

    // Mostrar departamentos solo si NO hay etiquetas de distrito activas
    if (capaEtiquetasDep) {
        if (mostrarEtiquetasDist) {
            map.removeLayer(capaEtiquetasDep);
            capaEtiquetasDep = null;
        } else {
            // Recrear si no están
            prepararEtiquetasDepartamentos(cache[tipo]);
        }
    }

    if (cache[tipo]) {
        actualizarEtiquetasDistritos(cache[tipo], campoRiesgo);
    }
});

// ============================================================
// 16. BASEMAP + TEMA CLARO/OSCURO
// ============================================================
document.getElementById('basemapSelect').addEventListener('change', e => {
    const valor = e.target.value;
    if (capaBaseActual) map.removeLayer(capaBaseActual);
    if (valor === 'satelite') {
        capaBaseActual = capasBase.satelite.addTo(map);
        capaBaseActual.bringToBack();
    } else {
        // Claro/oscuro según tema actual
        const esOscuro = document.body.classList.contains('dark-mode');
        capaBaseActual = (esOscuro
            ? L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { attribution: '© OpenStreetMap © CARTO' })
            : capasBase.claro
        ).addTo(map);
        capaBaseActual.bringToBack();
    }
});

document.getElementById('btnTema').addEventListener('click', () => {
    const body = document.body;
    body.classList.toggle('dark-mode');
    const esOscuro = body.classList.contains('dark-mode');
    document.getElementById('btnTema').textContent = esOscuro ? '☀️' : '🌙';

    // Cambiar basemap si es modo calles
    const baseSel = document.getElementById('basemapSelect').value;
    if (baseSel !== 'satelite') {
        if (capaBaseActual) map.removeLayer(capaBaseActual);
        capaBaseActual = (esOscuro
            ? L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { attribution: '© OpenStreetMap © CARTO' })
            : capasBase.claro
        ).addTo(map);
        capaBaseActual.bringToBack();
    }
});

// ============================================================
// 17. TOGGLE PANEL (MÓVIL / ESCRITORIO)
// ============================================================
document.getElementById('togglePanel').addEventListener('click', () => {
    const panel = document.getElementById('panelFiltros');
    panel.classList.toggle('collapsed');
    const colapsado = panel.classList.contains('collapsed');
    document.getElementById('togglePanel').textContent = colapsado ? '☰' : '✕';
});

// ============================================================
// 18. INICIO
// ============================================================
cargarEscenario('inundacion');
