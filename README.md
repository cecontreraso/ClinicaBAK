# Clínica BAK · Ejercicio 2

Prototipo funcional para PostgreSQL 18.7: muestra los 31 pabellones y su estado (libre, ocupado o en aseo) en el momento consultado, consulta la agenda diaria, registra y reprograma cirugías planificadas o urgentes, y rechaza reservas simultáneas del mismo pabellón. Usa únicamente datos ficticios. Aún no incluye autenticación, asignación de personal, aseo, eventos, informes ni pruebas integradas.

## Estructura

- `Esquema_Clinica_BAK_PostgreSQL.sql`: esquema canónico de la aplicación; conserva los nombres del diseño `.dmd`.
- `seed.sql`: sede y 31 pabellones ficticios.
- `server.js`: servidor HTTP y acceso a PostgreSQL.
- `index.html`: interfaz HTML, CSS y JavaScript para agenda, registro y edición.

## Preparación

1. Crear una base vacía llamada `clinica_bak` en PostgreSQL.
2. Ejecutar `Esquema_Clinica_BAK_PostgreSQL.sql` y luego `seed.sql` en esa base. La extensión `btree_gist` debe estar disponible para impedir reservas superpuestas.
3. Trabajar en esta copia local del repositorio. `node_modules` queda excluido de Git mediante `.gitignore`.
4. Ejecutar `npm install` en esta carpeta.
5. Copiar `.env.example` a `.env` y reemplazar `usuario` y `clave` por las credenciales locales. `.env` está excluido de Git.
6. Ejecutar `npm start` y abrir `http://localhost:3000` en el navegador. Al cambiar el código, detener el servidor con Ctrl+C e iniciarlo de nuevo. No abrir `index.html` directamente como archivo.

En PowerShell, para una sesión local:

```powershell
Copy-Item .env.example .env
# Edita .env con tus credenciales antes de iniciar
npm start
```

Para PostgreSQL alojado, usar la cadena de conexión entregada por el proveedor y su configuración TLS indicada. La aplicación actual no está preparada para exposición pública: aún requiere autenticación y autorización antes de desplegarse.

## Regla de reservas

La tabla `RESERVA` usa una restricción de exclusión PostgreSQL sobre `RECURSO_ID` e intervalo `[INICIO, FIN)`. Si se intenta guardar otra reserva activa del mismo recurso durante ese intervalo, PostgreSQL la rechaza. El servidor crea `CIRUGIA` y `RESERVA` en una sola transacción, de modo que no queda una cirugía huérfana si hay conflicto.

## Relación con la pauta

El `.dmd` y el SQL cubren el modelamiento e identificación del motor. Este incremento ofrece una aplicación funcional de prueba para RF02, RF04, RF05 y RF08 en una parte acotada. Para completar el ejercicio se necesitan los demás flujos comprometidos, evidencia de la base ejecutada, capturas de la aplicación, registro de trabajo del equipo y resultados de pruebas reales.

