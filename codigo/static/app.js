
"use strict";

const $ = (id) => document.getElementById(id);

let recursos = [];
let consultaHorario = 0;

function informar(texto, error = false) {
    const alerta = $("alerta-reserva");
    alerta.textContent = texto;
    alerta.className = error
        ? "alert alert-danger"
        : "alert alert-success";
    alerta.classList.remove("d-none");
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
        throw new Error(datos.error || "Ocurrió un error.");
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

// Cargar catálogo de tutorías
function mostrarCatalogo() {
    const contenedor = $("catalogo-tutorias");
    contenedor.replaceChildren();

    for (const recurso of recursos) {
        const columna = document.createElement("div");
        columna.className = "col-md-6 col-lg-4";

        const tarjeta = document.createElement("div");
        tarjeta.className = "card shadow-sm h-100";

        const cuerpo = document.createElement("div");
        cuerpo.className = "card-body";

        const titulo = document.createElement("h5");
        titulo.className = "card-title";
        titulo.textContent = recurso.nombre;

        const categoria = document.createElement("p");
        categoria.className = "text-muted";
        categoria.textContent = recurso.categoria;

        const boton = document.createElement("button");
        boton.className = "btn btn-outline-primary";
        boton.textContent = "Seleccionar tutoría";

        boton.addEventListener("click", () => {
            $("materia-select").value = String(recurso.id);
            $("reservar").scrollIntoView({ behavior: "smooth" });
            horarios().catch(e => informar(e.message, true));
        });

        cuerpo.append(titulo, categoria, boton);
        tarjeta.append(cuerpo);
        columna.append(tarjeta);
        contenedor.append(columna);
    }
}

// Filtros del catálogo
document.querySelectorAll(".filter-btn").forEach(boton => {
    boton.addEventListener("click", () => {
        document.querySelectorAll(".filter-btn")
            .forEach(b => b.classList.remove("active"));

        boton.classList.add("active");

        const area = boton.dataset.area;

        document.querySelectorAll("#catalogo-tutorias .col-md-6")
            .forEach(columna => {
                const categoria = columna.querySelector(".text-muted")
                    .textContent;

                columna.classList.toggle(
                    "d-none",
                    area !== "todas" && categoria !== area
                );
            });
    });
});

// Cargar recursos desde Flask
async function cargarRecursos() {
    recursos = await api("/api/recursos");

    const select = $("materia-select");
    select.replaceChildren(
        new Option("Selecciona una tutoría", "")
    );

    for (const recurso of recursos) {
        select.add(
            new Option(
                `${recurso.nombre} — ${recurso.categoria}`,
                recurso.id
            )
        );
    }

    mostrarCatalogo();
}

// Buscar o registrar estudiante
async function obtenerPersona(nombre, email) {
    const personas = await api("/api/personas");

    const existente = personas.find(
        p => p.email.toLowerCase() === email.toLowerCase()
    );

    if (existente) return existente;

    return await enviar("/api/personas", {
        nombre,
        email
    });
}

// Consultar horarios disponibles
async function horarios() {
    const turno = ++consultaHorario;

    const select = $("hora");
    const boton = $("form-reserva").querySelector(
        'button[type="submit"]'
    );

    select.disabled = true;
    boton.disabled = true;

    select.replaceChildren(
        new Option("Selecciona una tutoría y fecha", "")
    );

    if (!$("materia-select").value || !$("fecha").value) {
        return;
    }

    const params = new URLSearchParams({
        recurso_id: $("materia-select").value,
        fecha: $("fecha").value
    });

    const bloques = await api(
        `/api/disponibilidad?${params}`
    );

    if (turno !== consultaHorario) return;

    select.replaceChildren(
        new Option("Selecciona una hora", "")
    );

    for (const bloque of bloques) {
        const opcion = new Option(
            `${bloque.hora} — ${bloque.estado}`,
            bloque.hora
        );

        opcion.disabled = !bloque.disponible;
        select.add(opcion);
    }

    const hayDisponibles = bloques.some(
        bloque => bloque.disponible
    );

    select.disabled = !hayDisponibles;

    $("ayuda-hora").textContent = hayDisponibles
        ? "Selecciona uno de los horarios disponibles."
        : "No hay horarios disponibles para esta fecha.";

    boton.disabled = true;
}

// Mostrar reservas
async function listar() {
    const params = new URLSearchParams({
        fecha: $("fecha").value
    });

    const reservas = await api(
        `/api/reservas?${params}`
    );

    const lista = $("lista-reservas");
    lista.replaceChildren();

    if (reservas.length === 0) {
        const li = document.createElement("li");
        li.className = "list-group-item text-muted";
        li.textContent = "Aún no tienes tutorías agregadas.";
        lista.append(li);
        return;
    }

    for (const reserva of reservas) {
        const li = document.createElement("li");
        li.className = "list-group-item";

        const titulo = document.createElement("h6");
        titulo.textContent =
            `${reserva.persona} — ${reserva.recurso}`;

        const detalle = document.createElement("p");
        detalle.className = "small text-muted";
        detalle.textContent =
            `${reserva.inicio.replace("T", " ")} | ${reserva.motivo}`;

        const cancelar = document.createElement("button");
        cancelar.type = "button";
        cancelar.className = "btn btn-sm btn-outline-danger";
        cancelar.textContent = "Cancelar tutoría";

        cancelar.addEventListener("click", async () => {
            if (!confirm("¿Deseas cancelar esta tutoría?")) {
                return;
            }

            cancelar.disabled = true;

            try {
                await api(`/api/reservas/${reserva.id}`, {
                    method: "DELETE"
                });

                informar("Tutoría cancelada correctamente.");

                await listar();
                await horarios();

            } catch (error) {
                informar(error.message, true);
                cancelar.disabled = false;
            }
        });

        li.append(titulo, detalle, cancelar);
        lista.append(li);
    }
}

// Cambiar selección de tutoría
$("materia-select").addEventListener("change", () => {
    horarios().catch(error => informar(error.message, true));
});

// Cambiar fecha
$("fecha").addEventListener("change", async () => {
    try {
        await Promise.all([
            horarios(),
            listar()
        ]);
    } catch (error) {
        informar(error.message, true);
    }
});

// Cambiar hora
$("hora").addEventListener("change", () => {
    const boton = $("form-reserva").querySelector(
        'button[type="submit"]'
    );

    boton.disabled = !$("hora").value;
});

// Registrar tutoría
$("form-reserva").addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const boton = evento.submitter;
    boton.disabled = true;

    try {
        const persona = await obtenerPersona(
            $("estudiante").value.trim(),
            $("email").value.trim()
        );

        const motivo = [
            $("motivo").value.trim(),
            `Nivel: ${$("nivel").value}`,
            `Modalidad: ${$("modalidad").value}`
        ].join(" | ");

        const reserva = await enviar("/api/reservas", {
            persona_id: persona.id,
            recurso_id: $("materia-select").value,
            fecha: $("fecha").value,
            hora: $("hora").value,
            motivo: motivo
        });

        informar(
            `¡Tutoría confirmada! Número de reserva: ${reserva.id}`
        );

        $("form-reserva").reset();

        await Promise.all([
            listar(),
            horarios()
        ]);

    } catch (error) {
        informar(error.message, true);

    } finally {
        boton.disabled = false;
    }
});

// Inicializar aplicación
async function iniciar() {
    const hoy = new Date();
    const fechaLocal = new Date(
        hoy.getTime() - hoy.getTimezoneOffset() * 60000
    ).toISOString().split("T")[0];

    $("fecha").min = fechaLocal;

    const maximo = new Date(hoy);
    maximo.setDate(maximo.getDate() + 30);

    $("fecha").max = new Date(
        maximo.getTime() - maximo.getTimezoneOffset() * 60000
    ).toISOString().split("T")[0];

    $("fecha").value = fechaLocal;

    $("hora").disabled = true;

    await cargarRecursos();

    await listar();

    $("ayuda-hora").textContent =
        "Selecciona una tutoría y una fecha para consultar los horarios.";
}

iniciar().catch(error => informar(error.message, true));

