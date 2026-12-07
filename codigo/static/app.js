"use strict";
const $ = (id) => document.getElementById(id);
let recursos = [];

function avisar(texto, error = false) {
  $("alerta-reserva").textContent = texto;
  $("alerta-reserva").className = `alert ${error ? "alert-danger" : "alert-success"}`;
}
const fallo = (e) => avisar(e.message, true);

async function api(url, opciones = {}) {
  const res = await fetch(url, opciones);
  if (res.status === 204) return null;
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(datos.error || `Error ${res.status}. Revisa la terminal.`);
  return datos;
}

const enviar = (url, datos) => api(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(datos),
});

const limpiar = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function mostrar(area) {
  $("lista-tutorias").replaceChildren();
  for (const r of recursos) {
    if (area !== "todas" && limpiar(r.categoria) !== limpiar(area)) continue;
    const col = document.createElement("div");
    col.className = "col-md-4";
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "btn btn-light border shadow-sm w-100 p-4";
    boton.textContent = `${r.nombre} (${r.categoria})`;
    boton.addEventListener("click", () => {
      $("materia-select").value = r.id;
      horarios().catch(fallo);
      $("reservar").scrollIntoView();
    });
    col.append(boton);
    $("lista-tutorias").append(col);
  }
}

async function horarios() {
  $("hora").replaceChildren(new Option("Elige tutoría y fecha", ""));
  const recurso_id = $("materia-select").value;
  const fecha = $("fecha").value;
  if (!recurso_id || !fecha) return;
  const bloques = await api(`/api/disponibilidad?${new URLSearchParams({ recurso_id, fecha })}`);
  $("hora").replaceChildren(new Option("Selecciona una hora", ""));
  for (const b of bloques) {
    const opcion = new Option(`${b.hora} - ${b.estado}`, b.hora);
    opcion.disabled = !b.disponible;
    $("hora").add(opcion);
  }
}

async function listar() {
  const fecha = $("fecha").value;
  if (!fecha) return;
  const reservas = await api(`/api/reservas?${new URLSearchParams({ fecha })}`);
  $("lista-reservas").replaceChildren();
  if (!reservas.length) $("lista-reservas").textContent = "No hay tutorías en esta fecha.";
  for (const r of reservas) {
    const li = document.createElement("li");
    li.className = "list-group-item px-0";
    li.textContent = `${r.inicio.replace("T", " ")} - ${r.recurso} - ${r.persona} `;
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "btn btn-sm btn-outline-danger";
    boton.textContent = "Cancelar";
    boton.addEventListener("click", async () => {
      if (!confirm("¿Cancelar esta tutoría?")) return;
      try {
        await api(`/api/reservas/${r.id}`, { method: "DELETE" });
        await Promise.all([listar(), horarios()]);
      } catch (e) { fallo(e); }
    });
    li.append(boton);
    $("lista-reservas").append(li);
  }
}

$("form-reserva").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  try {
    const email = $("email").value.trim();
    const personas = await api("/api/personas");
    const persona = personas.find((p) => p.email.toLowerCase() === email.toLowerCase())
      || await enviar("/api/personas", { nombre: $("estudiante").value, email });
    await enviar("/api/reservas", {
      persona_id: String(persona.id),
      recurso_id: $("materia-select").value,
      fecha: $("fecha").value,
      hora: $("hora").value,
      motivo: `Nivel ${$("nivel").value}, modalidad ${$("modalidad").value}`,
    });
    avisar("Tutoría guardada.");
    await Promise.all([listar(), horarios()]);
  } catch (e) { fallo(e); }
});

$("materia-select").addEventListener("change", () => horarios().catch(fallo));
$("fecha").addEventListener("change", () => Promise.all([horarios(), listar()]).catch(fallo));

document.querySelectorAll(".filter-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelector(".filter-btn.active").classList.remove("active");
    btn.classList.add("active");
    mostrar(btn.dataset.area);
  });
});

async function iniciar() {
  recursos = await api("/api/recursos");
  $("materia-select").replaceChildren(new Option("Selecciona una tutoría", ""));
  for (const r of recursos) $("materia-select").add(new Option(r.nombre, r.id));
  mostrar("todas");
  await horarios();
}
iniciar().catch(fallo);