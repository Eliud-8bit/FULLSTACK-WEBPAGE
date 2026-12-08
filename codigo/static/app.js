"use strict";

const $ = (id) => document.getElementById(id);
const BLOQUES_POR_DIA = 9;

let recursos = [];
let consultaHorario = 0;
let consultaLista = 0;

const botonEnviar = () =>
    $("form-reserva").querySelector('button[type="submit"]');

function informar(texto, error = false) {
    const alerta = $("alerta-reserva");
    alerta.textContent = texto;
    alerta.className = error ? "alert alert-danger" : "alert alert-success";
    if (error) alerta.focus();
}

function limpiarAviso() {
    $("alerta-reserva").className = "alert d-none";
}

async function api(url, opciones = {}) {
    let respuesta;

    try {
        respuesta = await fetch(url, opciones);
    } catch {
        throw new Error("No hay conexión con Flask. Verifica el servidor.");
    }

    if (respuesta.status === 204) return null;

    const datos = await respuesta.json();

    if (!respuesta.ok) {
        const fallo = new Error(datos.error || "Ocurrió un error.");
        fallo.status = respuesta.status;
        throw fallo;
    }

    return datos;
}

function enviar(url, datos) {
    return api(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(datos)
    });
}

function crear(etiqueta, clase, texto) {
    const nodo = document.createElement(etiqueta);
    nodo.className = clase;
    if (texto !== undefined) nodo.textContent = texto;
    return nodo;
}

// Catálogo de tutorías
function mostrarCatalogo() {
    const contenedor = $("catalogo-tutorias");
    contenedor.replaceChildren();

    for (const recurso of recursos) {
        const columna = crear("div", "col-md-6 col-lg-4");
        columna.dataset.categoria = recurso.categoria;

        const tarjeta = crear("div", "card shadow-sm h-100");
        const cuerpo = crear("div", "card-body");
        const boton = crear("button", "btn btn-outline-primary", "Seleccionar tutoría");
        boton.type = "button";

        boton.addEventListener("click", () => {
            $("materia-select").value = String(recurso.id);
            $("reservar").scrollIntoView({ behavior: "smooth" });
            horarios().catch(error => informar(error.message, true));
        });

        cuerpo.append(
            crear("h3", "card-title h5", recurso.nombre),
            crear("p", "text-muted", recurso.categoria),
            boton
        );
        tarjeta.append(cuerpo);
        columna.append(tarjeta);
        contenedor.append(columna);
    }
}

// Filtros del catálogo por materia
document.querySelectorAll(".filter-btn").forEach(boton => {
    boton.addEventListener("click", () => {
        document.querySelectorAll(".filter-btn")
            .forEach(b => b.classList.remove("active"));
        boton.classList.add("active");

        const area = boton.dataset.area;

        for (const columna of $("catalogo-tutorias").children) {
            columna.classList.toggle(
                "d-none",
                area !== "todas" && columna.dataset.categoria !== area
            );
        }
    });
});

async function cargarRecursos() {
    recursos = await api("/api/recursos");

    $("materia-select").replaceChildren(new Option("Selecciona una tutoría", ""));

    for (const recurso of recursos) {
        const texto = `${recurso.nombre} — ${recurso.categoria}`;
        $("materia-select").add(new Option(texto, recurso.id));
        $("filtro-recurso").add(new Option(texto, recurso.id));
    }

    mostrarCatalogo();
}

// Buscar o registrar estudiante
async function obtenerPersona(nombre, email) {
    const correo = email.toLowerCase();
    const personas = await api("/api/personas");
    const existente = personas.find(p => p.email.toLowerCase() === correo);

    return existente || enviar("/api/personas", { nombre, email: correo });
}

// Horarios disponibles
async function horarios() {
    const turno = ++consultaHorario;
    const select = $("hora");

    select.disabled = true;
    botonEnviar().disabled = true;
    select.replaceChildren(new Option("Selecciona una tutoría y fecha", ""));
    $("ayuda-hora").textContent = "Selecciona una tutoría y una fecha.";

    if (!$("materia-select").value || !$("fecha").value) return;

    const params = new URLSearchParams({
        recurso_id: $("materia-select").value,
        fecha: $("fecha").value
    });

    const bloques = await api(`/api/disponibilidad?${params}`);

    if (turno !== consultaHorario) return;

    select.replaceChildren(new Option("Selecciona una hora", ""));

    for (const bloque of bloques) {
        const opcion = new Option(`${bloque.hora} — ${bloque.estado}`, bloque.hora);
        opcion.disabled = !bloque.disponible;
        select.add(opcion);
    }

    const hayDisponibles = bloques.some(bloque => bloque.disponible);
    select.disabled = !hayDisponibles;
    $("ayuda-hora").textContent = hayDisponibles
        ? "Selecciona uno de los horarios disponibles."
        : "No hay horarios disponibles para esta fecha.";
}

// Resumen diario: siempre cuenta todas las reservas de la fecha
function mostrarResumen(reservas) {
    const capacidad = recursos.length * BLOQUES_POR_DIA;
    const porcentaje = capacidad ? (reservas.length / capacidad) * 100 : 0;

    $("resumen-total").textContent =
        `${reservas.length} de ${capacidad} bloques reservados (${porcentaje.toFixed(1)} %).`;

    $("resumen-lista").replaceChildren(...recursos.map(recurso => {
        const total = reservas.filter(r => r.recurso === recurso.nombre).length;
        return crear("li", "list-group-item px-0", `${recurso.nombre}: ${total}`);
    }));
}

// Lista de reservas
async function listar() {
    const fecha = $("fecha").value;
    if (!fecha) return;

    const turno = ++consultaLista;
    const params = new URLSearchParams({ fecha });
    const paramsLista = new URLSearchParams(params);
    const filtro = $("filtro-recurso").value;
    if (filtro) paramsLista.set("recurso_id", filtro);

    const [reservas, todas] = await Promise.all([
        api(`/api/reservas?${paramsLista}`),
        api(`/api/reservas?${params}`)
    ]);

    if (turno !== consultaLista) return;

    mostrarResumen(todas);

    const lista = $("lista-reservas");
    lista.replaceChildren();

    if (reservas.length === 0) {
        lista.append(crear("li", "list-group-item text-muted px-0", filtro
            ? "Este tutor no tiene tutorías en la fecha elegida."
            : "No hay tutorías para la fecha elegida."));
        return;
    }

    for (const reserva of reservas) {
        const li = crear("li", "list-group-item px-0");
        const cancelar = crear("button", "btn btn-sm btn-outline-danger", "Cancelar tutoría");
        cancelar.type = "button";
        cancelar.addEventListener("click", () => cancelarReserva(reserva.id, cancelar));

        li.append(
            crear("h3", "h6", `${reserva.persona} — ${reserva.recurso}`),
            crear("p", "small text-muted", `${reserva.inicio.replace("T", " ")} | ${reserva.motivo}`),
            cancelar
        );
        lista.append(li);
    }
}

async function cancelarReserva(id, boton) {
    if (!confirm("¿Deseas cancelar esta tutoría?")) return;

    boton.disabled = true;

    try {
        await api(`/api/reservas/${id}`, { method: "DELETE" });
        await listar();
        await horarios();
        informar("Tutoría cancelada correctamente.");
        $("titulo-lista").focus();
    } catch (error) {
        informar(error.message, true);
        boton.disabled = false;
    }
}

$("materia-select").addEventListener("change", () => {
    horarios().catch(error => informar(error.message, true));
});

$("filtro-recurso").addEventListener("change", () => {
    listar().catch(error => informar(error.message, true));
});

$("fecha").addEventListener("change", async () => {
    limpiarAviso();

    try {
        await horarios();
        await listar();
    } catch (error) {
        informar(error.message, true);
    }
});

$("hora").addEventListener("change", () => {
    botonEnviar().disabled = !$("hora").value;
});

// Registrar tutoría
$("form-reserva").addEventListener("submit", async (evento) => {
    evento.preventDefault();
    limpiarAviso();
    botonEnviar().disabled = true;

    // Se leen antes de las esperas para que no cambien durante el envío
    const fecha = $("fecha").value;
    const hora = $("hora").value;
    const recursoId = Number($("materia-select").value);
    const motivo = [
        $("motivo").value.trim(),
        `Nivel: ${$("nivel").value}`,
        `Modalidad: ${$("modalidad").value}`
    ].join(" | ");

    try {
        const persona = await obtenerPersona(
            $("estudiante").value.trim(),
            $("email").value.trim()
        );

        const reserva = await enviar("/api/reservas", {
            persona_id: persona.id,
            recurso_id: recursoId,
            fecha,
            hora,
            motivo
        });

        $("form-reserva").reset();
        $("fecha").value = fecha;

        await horarios();
        await listar();

        informar(`¡Tutoría confirmada! Número de reserva: ${reserva.id}`);
    } catch (error) {
        // Los datos se conservan. Solo un conflicto (409) obliga a recargar horarios
        if (error.status === 409) await horarios().catch(() => {});
        botonEnviar().disabled = !$("hora").value;
        informar(error.message, true);
    }
});

function aTextoLocal(fecha) {
    return new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000)
        .toISOString()
        .split("T")[0];
}

async function iniciar() {
    const hoy = new Date();
    const maximo = new Date(hoy);
    maximo.setDate(maximo.getDate() + 30);

    $("fecha").min = aTextoLocal(hoy);
    $("fecha").max = aTextoLocal(maximo);
    $("fecha").value = aTextoLocal(hoy);

    await cargarRecursos();
    await horarios();
    await listar();
}

iniciar().catch(error => informar(error.message, true));