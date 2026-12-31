/* =====================================================================
   CONFIGURACIÓN: ESTO ES LO ÚNICO QUE TENÉS QUE EDITAR
   ===================================================================== */
const CONFIG = {
  // >>> PEGÁ ACÁ, ENTRE LAS COMILLAS, EL ENLACE DE TU HOJA DE GOOGLE <<<
  // Ejemplo: "https://docs.google.com/spreadsheets/d/XXXXXXXX/edit"
  LINK_HOJA: "https://docs.google.com/spreadsheets/d/1_U1n6nCATDMe7PuaZti8q7yAT1MuXxYgfLCWHlM7DuM/edit?usp=sharing",

  // Nombre y WhatsApp se cambian desde la pestaña Config de la hoja
  NOMBRE_TIENDA: "Grow Shop Diagonales",
  WHATSAPP_TELEFONO: "",

  // true = agrega un parámetro a las URLs para evitar la caché del navegador.
  // Google igual puede tardar unos minutos en actualizar lo publicado.
  ANTI_CACHE: true
};

/* No tocar: arma las direcciones de lectura a partir del enlace de la hoja. */
(function () {
  const id = (CONFIG.LINK_HOJA.match(/\/d\/([\w-]{20,})/) || [])[1];
  const url = (pestana) => id
    ? `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=1&sheet=${pestana}`
    : "";
  CONFIG.CSV_CATEGORIAS_URL = url("Categorias");
  CONFIG.CSV_PRODUCTOS_URL = url("Productos");
  CONFIG.CSV_CONFIG_URL = url("Config");
})();


/* =====================================================================
   Utilidades
   ===================================================================== */
const PLACEHOLDER = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#22152c"/>' +
  '<text x="200" y="158" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#c3b2cf">Sin foto</text></svg>'
);
const CLAVE_CARRITO = "growshop_carrito_v1";
const CLAVE_CLIENTE = "growshop_cliente_v1";
const TIEMPO_MAX_CSV = 15000;
const TIEMPO_MAX_IMAGEN = 9000;

const $ = (id) => document.getElementById(id);

/** Crea un elemento. El texto siempre va con textContent (no se interpreta HTML). */
function crear(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

/** Minúsculas, sin acentos ni espacios sobrantes. */
function normalizar(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function esSi(valor) { return ["si", "true", "1", "x"].includes(normalizar(valor)); }
function esNo(valor) { return ["no", "false", "0"].includes(normalizar(valor)); }

/** Acepta 18500, 18.500, $ 18.500,50, 18,500.00 */
function parsearNumero(valor) {
  let s = String(valor ?? "").replace(/[^\d.,-]/g, "");
  if (!s) return NaN;
  const punto = s.lastIndexOf(".");
  const coma = s.lastIndexOf(",");
  if (punto !== -1 && coma !== -1) {
    const decimal = punto > coma ? "." : ",";
    const miles = decimal === "." ? "," : ".";
    s = s.split(miles).join("").replace(decimal, ".");
  } else if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) {
    s = s.replace(/[.,]/g, "");
  } else {
    s = s.replace(",", ".");
  }
  return Number(s);
}

const formatoNumero = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
function formatearPrecio(n) { return "$ " + formatoNumero.format(n); }

function leerStorage(clave) {
  try { return JSON.parse(localStorage.getItem(clave)) || {}; } catch { return {}; }
}
function guardarStorage(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* modo privado o sin espacio */ }
}


/* =====================================================================
   Imágenes (Drive y URLs directas)
   ===================================================================== */
function extraerIdDrive(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/(^|\.)(drive|docs)\.google\.com$|(^|\.)googleusercontent\.com$/.test(u.hostname)) return null;
  const enRuta = u.pathname.match(/\/d\/([\w-]{10,})/);
  if (enRuta) return enRuta[1];
  const id = u.searchParams.get("id");
  return id && /^[\w-]{10,}$/.test(id) ? id : null;
}

/** Lista de direcciones a probar, en orden. La última siempre es el placeholder. */
function candidatosImagen(url) {
  const limpia = String(url ?? "").trim();
  if (!limpia) return [PLACEHOLDER];
  const id = extraerIdDrive(limpia);
  if (id) {
    return [
      `https://drive.google.com/thumbnail?id=${id}&sz=w1000`,
      `https://lh3.googleusercontent.com/d/${id}=w1000`,
      `https://drive.google.com/uc?export=view&id=${id}`,
      PLACEHOLDER
    ];
  }
  return /^https?:\/\//i.test(limpia) ? [limpia, PLACEHOLDER] : [PLACEHOLDER];
}

/** Devuelve una dirección usable en <img> a partir de lo que se haya pegado en la planilla. */
function normalizeImageUrl(url) {
  return candidatosImagen(url)[0];
}

/** <img> con respaldo: si falla (onerror) o tarda demasiado, prueba la siguiente opción. */
function crearImagen(url, alt) {
  const img = document.createElement("img");
  const opciones = candidatosImagen(url);
  let indice = 0;
  let reloj = null;

  const siguiente = () => {
    clearTimeout(reloj);
    if (indice >= opciones.length - 1) return;
    indice += 1;
    img.src = opciones[indice];
    vigilar();
  };
  const vigilar = () => {
    clearTimeout(reloj);
    if (indice >= opciones.length - 1) return;
    reloj = setTimeout(() => { if (!img.complete || !img.naturalWidth) siguiente(); }, TIEMPO_MAX_IMAGEN);
  };

  img.alt = alt;
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.addEventListener("error", siguiente);
  img.addEventListener("load", () => clearTimeout(reloj));
  img.src = opciones[0];

  // El reloj arranca recién cuando la imagen está por verse en pantalla
  if ("IntersectionObserver" in window) {
    const observador = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) {
        observador.disconnect();
        if (!img.complete || !img.naturalWidth) vigilar();
      }
    });
    observador.observe(img);
  }
  return img;
}


/* =====================================================================
   CSV
   ===================================================================== */
/** Parser según RFC 4180: comillas, comas internas, comillas dobles y saltos de línea. */
function parsearCSV(texto) {
  const filas = [];
  let fila = [];
  let campo = "";
  let entreComillas = false;
  const t = texto.replace(/^\uFEFF/, "");

  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (entreComillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') entreComillas = false;
      else campo += c;
    } else if (c === '"' && campo === "") {
      entreComillas = true;
    } else if (c === ",") {
      fila.push(campo); campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      fila.push(campo); filas.push(fila);
      fila = []; campo = "";
    } else {
      campo += c;
    }
  }
  if (entreComillas) throw new Error("El CSV está incompleto (hay comillas sin cerrar).");
  if (campo !== "" || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter((f) => f.some((v) => v.trim() !== ""));
}

/** Convierte el CSV en objetos usando la primera fila como nombres de columna. */
function csvAObjetos(texto, requeridas, pestana) {
  const [encabezado = [], ...resto] = parsearCSV(texto);
  const columnas = encabezado.map((c) => normalizar(c).replace(/\s+/g, "_"));
  const faltan = requeridas.filter((c) => !columnas.includes(c));
  if (faltan.length) throw new Error(`En "${pestana}" faltan las columnas: ${faltan.join(", ")}.`);
  return resto.map((fila) => Object.fromEntries(columnas.map((c, i) => [c, (fila[i] ?? "").trim()])));
}

/** Respaldo para Google Sheets: carga los datos como <script>, que funciona aunque
    el navegador bloquee fetch (por ejemplo al abrir el archivo con doble clic). */
function descargarPorScript(url, pestana) {
  return new Promise((resolver, rechazar) => {
    const nombre = "__hoja_" + pestana + "_" + Date.now();
    const script = document.createElement("script");
    const terminar = (error, csv) => {
      clearTimeout(reloj);
      delete window[nombre];
      script.remove();
      if (error) rechazar(new Error(error)); else resolver(csv);
    };
    const fallo = `No se pudo leer "${pestana}". Revisá tu conexión y que la hoja esté compartida con el enlace.`;
    const reloj = setTimeout(() => terminar(fallo), TIEMPO_MAX_CSV);
    window[nombre] = (respuesta) => {
      if (!respuesta || respuesta.status === "error" || !respuesta.table) return terminar(fallo);
      const celda = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const filas = [respuesta.table.cols.map((c) => celda(c.label))];
      respuesta.table.rows.forEach((r) => filas.push(r.c.map((c) => celda(c ? c.v : ""))));
      terminar(null, filas.map((f) => f.join(",")).join("\n"));
    };
    script.onerror = () => terminar(fallo);
    script.src = url.replace("tqx=out:csv", "tqx=out:json;responseHandler:" + nombre) + "&_=" + Date.now();
    document.head.append(script);
  });
}

async function descargarCSV(url, pestana) {
  try {
    return await descargarPorFetch(url, pestana);
  } catch (error) {
    if (url.includes("/gviz/tq?tqx=out:csv")) return descargarPorScript(url, pestana);
    throw error;
  }
}

async function descargarPorFetch(url, pestana) {
  let destino = url.trim();
  if (CONFIG.ANTI_CACHE && /^https?:/i.test(destino)) {
    destino += (destino.includes("?") ? "&" : "?") + "_=" + Date.now();
  }
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TIEMPO_MAX_CSV);
  try {
    const respuesta = await fetch(destino, { signal: control.signal, cache: "no-store" });
    if (!respuesta.ok) throw new Error(`No se pudo descargar "${pestana}" (error ${respuesta.status}).`);
    const texto = await respuesta.text();
    if (/^\s*<(!doctype|html)/i.test(texto)) {
      throw new Error(`El enlace de "${pestana}" no es un CSV. Usá "Publicar en la web" con formato CSV.`);
    }
    return texto;
  } catch (error) {
    if (error.name === "AbortError") throw new Error(`La descarga de "${pestana}" tardó demasiado.`);
    if (error instanceof TypeError) throw new Error(`No se pudo conectar para leer "${pestana}". Revisá tu conexión y el enlace.`);
    throw error;
  } finally {
    clearTimeout(reloj);
  }
}


/* =====================================================================
   Estado
   ===================================================================== */
const estado = {
  nombre: CONFIG.NOMBRE_TIENDA,
  telefono: CONFIG.WHATSAPP_TELEFONO,
  categorias: [],
  productos: [],
  porId: new Map(),
  carrito: {},          // { idProducto: cantidad }
  categoria: "",        // "" = Todas
  busqueda: "",
  envio: 5000,
  orden: "destacados",
  cargado: false
};


/* =====================================================================
   Carga de datos
   ===================================================================== */
function prepararCategorias(filas) {
  const vistas = new Set();
  return filas
    .filter((f) => {
      const clave = normalizar(f.id);
      if (!clave || !f.nombre || vistas.has(clave)) return false;
      vistas.add(clave);
      return !esNo(f.activa);
    })
    .map((f, i) => {
      const orden = parsearNumero(f.orden);
      return { id: normalizar(f.id), nombre: f.nombre, imagen: f.imagen_url || "", orden: Number.isFinite(orden) ? orden : 9999, fila: i };
    })
    .sort((a, b) => a.orden - b.orden || a.fila - b.fila);
}

function prepararProductos(filas, categorias) {
  const nombres = new Map(categorias.map((c) => [c.id, c.nombre]));
  const vistos = new Set();
  const productos = [];
  filas.forEach((f, i) => {
    const numeroFila = i + 2;
    if (esNo(f.activo)) return;
    const categoriaId = normalizar(f.categoria_id);
    if (!nombres.has(categoriaId)) return; // categoría oculta o inexistente
    const precio = parsearNumero(f.precio);
    if (!f.id || !f.nombre || !Number.isFinite(precio) || precio <= 0) {
      console.warn(`Productos, fila ~${numeroFila}: falta id, nombre o precio válido. No se muestra.`);
      return;
    }
    if (vistos.has(f.id)) {
      console.warn(`Productos, fila ~${numeroFila}: el id "${f.id}" está repetido. No se muestra.`);
      return;
    }
    vistos.add(f.id);
    const stock = Math.floor(parsearNumero(f.stock));
    productos.push({
      id: f.id,
      categoriaId,
      categoria: nombres.get(categoriaId),
      nombre: f.nombre,
      descripcion: f.descripcion || "",
      precio,
      stock: Number.isFinite(stock) && stock > 0 ? stock : 0,
      imagen: f.imagen_url || "",
      destacado: esSi(f.destacado),
      fila: i,
      texto: normalizar(`${f.nombre} ${f.descripcion} ${nombres.get(categoriaId)}`)
    });
  });
  return productos;
}

/** La pestaña Config puede ser "clave,valor" o tener las claves como columnas. */
function leerConfigRemota(texto) {
  const filas = parsearCSV(texto);
  if (!filas.length) return {};
  const primera = filas[0].map((c) => normalizar(c));
  if (primera[0] === "clave") {
    return Object.fromEntries(filas.slice(1).map((f) => [normalizar(f[0]), (f[1] ?? "").trim()]));
  }
  return Object.fromEntries(primera.map((c, i) => [c, (filas[1]?.[i] ?? "").trim()]));
}

function aplicarConfig(remota) {
  estado.nombre = remota.nombre_tienda || CONFIG.NOMBRE_TIENDA;

  const telefono = String(remota.whatsapp ?? "").replace(/[\s+\-()]/g, "");
  // Si Sheets lo convirtió a notación científica (5,49E+12) se usa el de CONFIG
  estado.telefono = /^\d{10,15}$/.test(telefono) ? telefono : CONFIG.WHATSAPP_TELEFONO;
  if (remota.whatsapp && !/^\d{10,15}$/.test(telefono)) console.warn("Config: el valor de whatsapp no es válido.");

  document.title = estado.nombre;
  $("marca").textContent = estado.nombre;
  $("footerNombre").textContent = estado.nombre;

  if (remota.logo_url) {
    const logo = crearImagen(remota.logo_url, "");
    const original = $("logo").innerHTML;
    logo.addEventListener("error", () => { if (logo.src === PLACEHOLDER) $("logo").innerHTML = original; });
    $("logo").replaceChildren(logo);
  }

  const envio = parsearNumero(remota.costo_envio);
  estado.envio = Number.isFinite(envio) && envio >= 0 ? envio : 5000;
  $("textoEnvio").textContent = `Envío a domicilio (+ ${formatearPrecio(estado.envio)})`;
  const wa = String(estado.telefono).replace(/\D/g, "");
  $("redWhatsapp").hidden = !/^\d{10,15}$/.test(wa);
  $("redWhatsapp").href = `https://wa.me/${wa}`;

  const texto = remota.banner_texto || "";
  const imagen = remota.banner_imagen_url || "";
  $("bannerTexto").textContent = texto;
  $("bannerImagen").replaceChildren(...(imagen ? [crearImagen(imagen, "")] : []));
  $("bannerImagen").hidden = !imagen;
  $("banner").hidden = !texto && !imagen;
}

function mostrarEstado(mensaje, { error = false, accion = null, textoAccion = "" } = {}) {
  const caja = $("estado");
  caja.hidden = false;
  caja.className = "estado" + (error ? " estado--error" : "");
  caja.replaceChildren(crear("p", "", mensaje));
  if (accion) {
    const boton = crear("button", "boton boton--auto", textoAccion);
    boton.type = "button";
    boton.addEventListener("click", accion);
    caja.append(boton);
  }
}

async function cargarDatos() {
  estado.cargado = false;
  mostrarEstado("Cargando productos…");
  $("productos").replaceChildren();

  const urlCategorias = CONFIG.CSV_CATEGORIAS_URL.trim();
  const urlProductos = CONFIG.CSV_PRODUCTOS_URL.trim();
  const urlConfig = CONFIG.CSV_CONFIG_URL.trim();

  try {
    if (!urlCategorias || !urlProductos) {
      throw new Error("Falta conectar la hoja: abrí app.js con el Bloc de notas y pegá el enlace en LINK_HOJA.");
    }
    const [csvCategorias, csvProductos, csvConfig] = await Promise.all([
      descargarCSV(urlCategorias, "Categorias"),
      descargarCSV(urlProductos, "Productos"),
      urlConfig
        ? descargarCSV(urlConfig, "Config").catch((e) => { console.warn(e.message); return ""; })
        : ""
    ]);

    aplicarConfig(csvConfig ? leerConfigRemota(csvConfig) : {});
    estado.categorias = prepararCategorias(
      csvAObjetos(csvCategorias, ["id", "nombre", "orden", "activa"], "Categorias")
    );
    estado.productos = prepararProductos(
      csvAObjetos(csvProductos, ["id", "categoria_id", "nombre", "precio", "stock", "activo"], "Productos"),
      estado.categorias
    );
    estado.porId = new Map(estado.productos.map((p) => [p.id, p]));
    if (!estado.categorias.some((c) => c.id === estado.categoria)) estado.categoria = "";
    estado.cargado = true;

    ajustarCarritoAlStock();
    dibujarCategorias();
    dibujarProductos();
    dibujarCarrito();
  } catch (error) {
    console.error(error);
    $("categorias").replaceChildren();
    $("resultado").textContent = "";
    mostrarEstado(error.message || "No se pudo cargar el catálogo.", {
      error: true, accion: cargarDatos, textoAccion: "Reintentar"
    });
    dibujarCarrito();
  }
}



/* =====================================================================
   Entrega: retiro en el local o envío
   ===================================================================== */
function costoEnvio() {
  return $("entregaEnvio").checked ? estado.envio : 0;
}

/* =====================================================================
   Catálogo
   ===================================================================== */
function dibujarCategorias() {
  const todas = [{ id: "", nombre: "Todas", imagen: "" }, ...estado.categorias];
  $("categorias").replaceChildren(...todas.map((categoria) => {
    const chip = crear("button", "chip");
    chip.type = "button";
    chip.setAttribute("aria-pressed", String(estado.categoria === categoria.id));
    if (categoria.imagen) {
      const foto = crear("span", "chip__foto");
      foto.append(crearImagen(categoria.imagen, ""));
      chip.append(foto);
    }
    chip.append(crear("span", "", categoria.nombre));
    chip.addEventListener("click", () => {
      estado.categoria = categoria.id;
      [...$("categorias").children].forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      dibujarProductos();
    });
    return chip;
  }));
}

function productosVisibles() {
  const palabras = normalizar(estado.busqueda).split(/\s+/).filter(Boolean);
  const comparadores = {
    "destacados": (a, b) => Number(b.destacado) - Number(a.destacado) || a.fila - b.fila,
    "precio-asc": (a, b) => a.precio - b.precio,
    "precio-desc": (a, b) => b.precio - a.precio,
    "az": (a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base", numeric: true })
  };
  return estado.productos
    .filter((p) => !estado.categoria || p.categoriaId === estado.categoria)
    .filter((p) => palabras.every((palabra) => p.texto.includes(palabra)))
    .sort(comparadores[estado.orden]);
}

function crearTarjeta(producto) {
  const card = crear("article", "card" + (producto.stock ? "" : " card--agotada"));

  const media = crear("div", "card__media");
  media.append(crearImagen(producto.imagen, producto.nombre));
  if (producto.destacado) media.append(crear("span", "badge", "Destacado"));

  const cuerpo = crear("div", "card__cuerpo");
  cuerpo.append(
    crear("span", "card__categoria", producto.categoria),
    crear("h3", "", producto.nombre),
    crear("p", "card__descripcion", producto.descripcion)
  );

  const pie = crear("div", "card__pie");
  const stock = !producto.stock ? "Sin stock"
    : producto.stock === 1 ? "¡Última unidad!"
    : producto.stock <= 5 ? `Quedan ${producto.stock}`
    : "Disponible";
  const boton = crear("button", "boton");
  boton.type = "button";
  boton.dataset.id = producto.id;
  boton.addEventListener("click", () => agregar(producto.id, boton));
  pie.append(crear("span", "card__precio", formatearPrecio(producto.precio)), crear("span", "card__stock", stock), boton);

  cuerpo.append(pie);
  card.append(media, cuerpo);
  actualizarBoton(boton);
  return card;
}

function actualizarBoton(boton) {
  const producto = estado.porId.get(boton.dataset.id);
  if (!producto || boton.classList.contains("boton--ok")) return;
  const enCarrito = estado.carrito[producto.id] || 0;
  boton.disabled = enCarrito >= producto.stock;
  boton.textContent = !producto.stock ? "Sin stock" : boton.disabled ? "Máximo en el carrito" : "+ Agregar";
  boton.setAttribute("aria-label", `${boton.textContent.replace("+ ", "")}: ${producto.nombre}`);
}

function dibujarProductos() {
  if (!estado.cargado) return;
  const lista = productosVisibles();
  $("productos").replaceChildren(...lista.map(crearTarjeta));
  $("resultado").textContent = lista.length === 1 ? "1 producto" : `${lista.length} productos`;

  if (lista.length) {
    $("estado").hidden = true;
  } else if (!estado.productos.length) {
    mostrarEstado("Todavía no hay productos publicados.", { accion: cargarDatos, textoAccion: "Actualizar" });
  } else {
    mostrarEstado("No encontramos productos con esa búsqueda.", {
      textoAccion: "Ver todos",
      accion: () => {
        estado.busqueda = "";
        estado.categoria = "";
        $("buscador").value = "";
        dibujarCategorias();
        dibujarProductos();
      }
    });
  }
}


/* =====================================================================
   Carrito
   ===================================================================== */
function leerCarrito() {
  return Object.fromEntries(
    Object.entries(leerStorage(CLAVE_CARRITO)).filter(([, n]) => Number.isInteger(n) && n > 0)
  );
}

/** Quita productos que ya no existen y recorta cantidades según el stock actual. */
function ajustarCarritoAlStock() {
  let cambios = false;
  for (const [id, cantidad] of Object.entries(estado.carrito)) {
    const producto = estado.porId.get(id);
    const nueva = producto ? Math.min(cantidad, producto.stock) : 0;
    if (nueva !== cantidad) {
      cambios = true;
      if (nueva) estado.carrito[id] = nueva;
      else delete estado.carrito[id];
    }
  }
  if (cambios) {
    guardarStorage(CLAVE_CARRITO, estado.carrito);
    avisarCarrito("Actualizamos tu pedido porque cambió el stock o la disponibilidad.");
    toast("Se actualizó tu carrito según el stock");
  }
}

function cambiarCantidad(id, cantidad) {
  const producto = estado.porId.get(id);
  const nueva = producto ? Math.max(0, Math.min(cantidad, producto.stock)) : 0;
  if (nueva) estado.carrito[id] = nueva;
  else delete estado.carrito[id];
  avisarCarrito("");
  guardarStorage(CLAVE_CARRITO, estado.carrito);
  dibujarCarrito();
}

function agregar(id, boton) {
  const producto = estado.porId.get(id);
  const actual = estado.carrito[id] || 0;
  if (!producto || actual >= producto.stock) return;

  boton.classList.add("boton--ok");
  boton.textContent = "✓ Agregado";
  boton.disabled = true;
  cambiarCantidad(id, actual + 1);
  toast(`Agregaste ${producto.nombre}`);
  setTimeout(() => { boton.classList.remove("boton--ok"); actualizarBoton(boton); }, 800);
}

function lineasDelPedido() {
  return Object.entries(estado.carrito)
    .map(([id, cantidad]) => ({ producto: estado.porId.get(id), cantidad }))
    .filter((l) => l.producto)
    .map((l) => ({ ...l, subtotal: Math.round(l.producto.precio * l.cantidad * 100) / 100 }));
}

function totalDelPedido(lineas) {
  return Math.round(lineas.reduce((suma, l) => suma + l.subtotal, 0) * 100) / 100;
}

function crearItem({ producto, cantidad, subtotal }) {
  const li = crear("li", "item");
  const foto = crear("div", "item__foto");
  foto.append(crearImagen(producto.imagen, ""));

  const info = crear("div", "item__info");
  const controles = crear("div", "item__controles");

  const control = (texto, etiqueta, accion, nuevaCantidad, deshabilitado) => {
    const boton = crear("button", "boton-icono", texto);
    boton.type = "button";
    boton.dataset.accion = accion;
    boton.dataset.id = producto.id;
    boton.setAttribute("aria-label", `${etiqueta} ${producto.nombre}`);
    boton.disabled = deshabilitado;
    boton.addEventListener("click", () => cambiarCantidad(producto.id, nuevaCantidad));
    return boton;
  };

  controles.append(
    control("−", "Restar uno de", "restar", cantidad - 1, cantidad <= 1),
    crear("span", "item__cantidad", String(cantidad)),
    control("+", "Sumar uno de", "sumar", cantidad + 1, cantidad >= producto.stock),
    crear("span", "item__subtotal", formatearPrecio(subtotal))
  );

  const quitar = crear("button", "item__quitar", "Eliminar");
  quitar.type = "button";
  quitar.setAttribute("aria-label", `Eliminar ${producto.nombre}`);
  quitar.addEventListener("click", () => cambiarCantidad(producto.id, 0));

  info.append(
    crear("strong", "", producto.nombre),
    crear("span", "item__unitario", `${formatearPrecio(producto.precio)} c/u`),
    controles,
    quitar
  );
  li.append(foto, info);
  return li;
}

function dibujarCarrito() {
  const lineas = estado.cargado ? lineasDelPedido() : [];
  const unidades = Object.values(estado.carrito).reduce((a, b) => a + b, 0);
  const foco = document.activeElement?.dataset?.accion
    ? { accion: document.activeElement.dataset.accion, id: document.activeElement.dataset.id }
    : null;

  $("contador").textContent = String(unidades);
  $("abrirCarrito").setAttribute("aria-label", `Abrir carrito, ${unidades} ${unidades === 1 ? "unidad" : "unidades"}`);
  $("items").replaceChildren(...lineas.map(crearItem));
  $("carritoVacio").hidden = lineas.length > 0;
  $("carritoVacio").textContent = !estado.cargado && unidades
    ? "No pudimos cargar el catálogo. Tu pedido sigue guardado."
    : "Todavía no agregaste productos.";
  const envio = lineas.length ? costoEnvio() : 0;
  $("lineaEnvio").hidden = !envio;
  $("montoEnvio").textContent = formatearPrecio(envio);
  const total = formatearPrecio(totalDelPedido(lineas) + envio);
  $("total").textContent = total;
  $("flotante").hidden = !lineas.length;
  $("flotanteTotal").textContent = total;
  $("enviarPedido").disabled = !lineas.length;
  $("vaciarCarrito").disabled = !unidades;

  if (foco && $("drawer").open) {
    const mismo = [...$("items").querySelectorAll("button[data-accion]")]
      .find((b) => b.dataset.id === foco.id && b.dataset.accion === foco.accion && !b.disabled);
    (mismo || $("cerrarCarrito")).focus();
  }
  document.querySelectorAll(".card button[data-id]").forEach(actualizarBoton);
}

function avisarCarrito(mensaje) {
  $("avisoCarrito").textContent = mensaje;
  $("avisoCarrito").hidden = !mensaje;
}

let relojToast = null;
function toast(mensaje) {
  const caja = $("toast");
  caja.textContent = mensaje;
  caja.classList.add("toast--visible");
  clearTimeout(relojToast);
  relojToast = setTimeout(() => caja.classList.remove("toast--visible"), 1800);
}


/* =====================================================================
   Checkout por WhatsApp
   ===================================================================== */
function armarMensaje() {
  const lineas = lineasDelPedido();
  const nombre = $("clienteNombre").value.trim();
  const nota = $("clienteNota").value.trim();
  const partes = [`¡Hola! Quiero hacer este pedido en *${estado.nombre}*:`, ""];

  lineas.forEach(({ producto, cantidad, subtotal }) => {
    partes.push(`• ${cantidad} x ${producto.nombre}`);
    partes.push(`   ${formatearPrecio(producto.precio)} c/u = ${formatearPrecio(subtotal)}`);
  });
  const envio = costoEnvio();
  partes.push("", envio ? `Envío a domicilio: ${formatearPrecio(envio)}` : "Retiro en el local");
  partes.push(`*Total: ${formatearPrecio(totalDelPedido(lineas) + envio)}*`);
  if (nombre) partes.push("", `Nombre: ${nombre}`);
  if (nota) partes.push(`Dirección / nota: ${nota}`);
  return partes.join("\n");
}

function enviarPedido() {
  if (!estado.cargado || !lineasDelPedido().length) return;
  const telefono = String(estado.telefono).replace(/\D/g, "");
  if (!/^\d{10,15}$/.test(telefono)) {
    avisarCarrito("Falta configurar el número de WhatsApp de la tienda.");
    return;
  }
  const enlace = `https://wa.me/${telefono}?text=${encodeURIComponent(armarMensaje())}`;
  const ventana = window.open(enlace, "_blank");
  if (ventana) ventana.opener = null;
  else window.location.href = enlace; // ventana emergente bloqueada
}


/* =====================================================================
   Inicio y eventos
   ===================================================================== */
function cerrarDrawer() { $("drawer").close(); }

function iniciar() {
  estado.carrito = leerCarrito();
  aplicarConfig({});

  const cliente = leerStorage(CLAVE_CLIENTE);
  $("clienteNombre").value = cliente.nombre || "";
  $("clienteNota").value = cliente.nota || "";
  const guardarCliente = () => guardarStorage(CLAVE_CLIENTE, {
    nombre: $("clienteNombre").value, nota: $("clienteNota").value
  });
  $("clienteNombre").addEventListener("input", guardarCliente);
  $("clienteNota").addEventListener("input", guardarCliente);

  $("buscador").addEventListener("input", (e) => { estado.busqueda = e.target.value; dibujarProductos(); });
  $("orden").addEventListener("change", (e) => { estado.orden = e.target.value; dibujarProductos(); });
  estado.orden = $("orden").value; // algunos navegadores recuerdan la selección al recargar

  const abrirDrawer = () => {
    $("drawer").showModal();
    document.body.classList.add("sin-scroll");
  };
  $("abrirCarrito").addEventListener("click", abrirDrawer);
  $("flotante").addEventListener("click", abrirDrawer);
  $("cerrarCarrito").addEventListener("click", cerrarDrawer);
  $("drawer").addEventListener("click", (e) => { if (e.target === $("drawer")) cerrarDrawer(); });
  $("drawer").addEventListener("close", () => document.body.classList.remove("sin-scroll"));

  $("vaciarCarrito").addEventListener("click", () => {
    if (!confirm("¿Vaciar el carrito?")) return;
    estado.carrito = {};
    guardarStorage(CLAVE_CARRITO, estado.carrito);
    avisarCarrito("");
    dibujarCarrito();
  });
  $("enviarPedido").addEventListener("click", enviarPedido);

  // Mantiene sincronizadas varias pestañas abiertas
  window.addEventListener("storage", (e) => {
    if (e.key !== CLAVE_CARRITO) return;
    estado.carrito = leerCarrito();
    if (estado.cargado) ajustarCarritoAlStock();
    dibujarCarrito();
  });

  $("entregaLocal").addEventListener("change", dibujarCarrito);
  $("entregaEnvio").addEventListener("change", dibujarCarrito);

  dibujarCarrito();
  cargarDatos();
}

iniciar();
