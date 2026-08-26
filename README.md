# TaskManager — Aplicación de gestión de tareas

Aplicación web completa de gestión y administración de tareas (TodoList), moderna,
profesional y responsive, construida **100% del lado del cliente** con:

- **HTML5**
- **CSS3**
- **JavaScript (ES6+)**
- **Bootstrap 5**
- **Bootstrap Icons**
- **FullCalendar** (vía CDN)
- **localStorage** (persistencia)

No requiere backend, Node.js ni base de datos.

## Estructura

```
todo-list/
├── index.html
├── css/
│   └── styles.css
└── js/
    └── app.js
```

## Ejecución

La aplicación funciona abriendo `index.html` directamente en el navegador o,
preferiblemente, mediante un servidor local:

```bash
# Opción A — Python
python3 -m http.server 5500
# Abrir http://localhost:5500

# Opción B — Extensión "Live Server" de Visual Studio Code
# Botón derecho sobre index.html → "Open with Live Server"
```

> Los recursos de Bootstrap, Bootstrap Icons y FullCalendar se cargan desde CDN,
> por lo que se necesita conexión a internet la primera vez.

## Funcionalidades

- CRUD completo de tareas (crear, leer, editar, eliminar).
- Estados: Pendiente, En progreso, Completada y Cancelada.
- Prioridades: Baja, Media, Alta y Urgente.
- Categorías personalizables (Trabajo, Personal, Estudios, Compras, Finanzas, Salud, Otros).
- Etiquetas por tarea.
- Búsqueda en tiempo real, filtros por estado/prioridad/categoría/fecha y ordenación.
- Vista lista y vista tarjetas (preferencia guardada).
- Calendario interactivo con FullCalendar (mes, semana, día y lista).
- Dashboard con estadísticas, tareas de hoy, próximas tareas y resúmenes.
- Detección automática de tareas vencidas.
- Modo claro y oscuro (preferencia guardada en localStorage).
- Notificaciones (toasts) y validación de formularios.
- Diseño responsive (desktop, tablet y móvil) y accesible.
- Datos de demostración en la primera carga.
