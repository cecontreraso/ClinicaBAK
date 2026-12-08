# Clínica BAK · Ejercicio 2

Prototipo funcional para PostgreSQL 18.7: muestra los 31 pabellones y su estado (libre, ocupado o en aseo) en el momento consultado, consulta la agenda diaria, registra y reprograma cirugías planificadas o urgentes, y rechaza reservas simultáneas del mismo pabellón. Usa únicamente datos ficticios. Aún no incluye autenticación, asignación de personal, creación de aseos, eventos, informes ni pruebas automatizadas.

## Estructura

- `Esquema_Clinica_BAK_PostgreSQL.sql`: esquema canónico de la aplicación; conserva los nombres del diseño `.dmd`.
- `seed.sql`: sede y 31 pabellones ficticios.
- `server.js`: servidor HTTP y acceso a PostgreSQL.
- `index.html`: interfaz HTML, CSS y JavaScript para agenda, registro y edición.

## Requisitos locales

- PostgreSQL 18.7 instalado y en ejecución.
- Node.js 24 y npm. El arranque se probó con Node 24.19.0.
- Una copia local del repositorio y un navegador actualizado.

Comprueba las versiones con `node --version`, `npm --version` y, si PostgreSQL está en la ruta habitual de Windows, `& 'C:\Program Files\PostgreSQL\18\bin\psql.exe' --version`.

## Instalación local

### 1. Obtener el código

```powershell
git clone https://github.com/cecontreraso/ClinicaBAK.git
cd .\ClinicaBAK
npm ci
```

Si ya tienes el clon en `E:\Proyectos\ClinicaBAK`, entra en esa carpeta y ejecuta solo `npm ci`. Las dependencias se guardan en `node_modules`, que Git ignora.

### 2. Crear y cargar PostgreSQL

Crea una base vacía llamada `clinica_bak`. En pgAdmin: **Databases → Create → Database**. Abre el **Query Tool de esa base** y ejecuta estos archivos en este orden:

1. `Esquema_Clinica_BAK_PostgreSQL.sql`: extensión `btree_gist`, tablas, relaciones y restricción contra reservas superpuestas.
2. `seed.sql`: sede ficticia y 31 pabellones.

También puedes hacerlo desde PowerShell, situado en la carpeta del repositorio:

```powershell
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
& $psql -U postgres -h localhost -p 5432 -d postgres -c 'CREATE DATABASE clinica_bak;'
& $psql -U postgres -h localhost -p 5432 -d clinica_bak -v ON_ERROR_STOP=1 -f .\Esquema_Clinica_BAK_PostgreSQL.sql
& $psql -U postgres -h localhost -p 5432 -d clinica_bak -v ON_ERROR_STOP=1 -f .\seed.sql
```

Si la base ya existe, omite `CREATE DATABASE`. El esquema está pensado para una base vacía; no lo ejecutes por segunda vez sobre las mismas tablas. Para crear `btree_gist`, usa una cuenta con permisos suficientes. En pgAdmin comprueba la carga:

```sql
SELECT COUNT(*) AS pabellones FROM "PABELLON";
```

El resultado esperado es **31**.

### 3. Configurar las credenciales locales

Copia la plantilla una sola vez:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Abre `.env` y reemplaza `usuario` y `clave` por los de tu PostgreSQL local:

```env
DATABASE_URL=postgresql://postgres:TU_CONTRASEÑA@localhost:5432/clinica_bak
PORT=3000
```

Cambia también el usuario, puerto o nombre de base si son distintos. En una URL, los caracteres especiales de la contraseña como `@`, `:`, `/` y `#` deben codificarse como porcentaje. Node lee `.env` al iniciar. `.env.example` contiene solo valores de ejemplo. **No subas `.env` ni la contraseña a GitHub o a la entrega.**

### 4. Iniciar y comprobar

```powershell
npm start
```

Abre **http://localhost:3000**. No abras `index.html` directamente: la interfaz necesita las rutas `/api/...` del servidor. Si cambias el código, detén el proceso con **Ctrl+C** y vuelve a iniciarlo.

Deben aparecer **31 pabellones** y el indicador «PostgreSQL conectado». La agenda estará vacía hasta registrar una cirugía ficticia. Puedes comprobar la API con:

```powershell
(Invoke-RestMethod http://localhost:3000/api/pabellones).Count
```

El resultado esperado es **31**. Prueba una referencia ficticia como `PAC-001`, luego un horario superpuesto para observar el rechazo y finalmente una reprogramación.

## Problemas frecuentes

| Síntoma | Revisión |
|---|---|
| Node inicia, pero la página indica error del servidor | Confirma que `clinica_bak` existe, que ejecutaste los dos SQL y que `DATABASE_URL` apunta a esa base. |
| Error de autenticación de PostgreSQL | Revisa usuario y contraseña en `.env`; no publiques el archivo. |
| No se pudo contactar el servidor | Abre `http://localhost:3000`, mantén `npm start` activo y comprueba `PORT`. |
| La agenda muestra 0 cirugías | Es normal después de `seed.sql`: ese archivo solo carga salas ficticias. |
| Error al crear `btree_gist` | Ejecuta el esquema con una cuenta autorizada a crear extensiones. |

## Regla de reservas

La tabla `RESERVA` usa una restricción de exclusión PostgreSQL sobre `RECURSO_ID` e intervalo `[INICIO, FIN)`. Si se intenta guardar otra reserva activa del mismo recurso durante ese intervalo, PostgreSQL la rechaza. El servidor crea `CIRUGIA` y `RESERVA` en una sola transacción, de modo que no queda una cirugía huérfana si hay conflicto.

## Relación con la pauta

El `.dmd` y el SQL cubren el modelamiento e identificación del motor. Este incremento aborda parcialmente RF02, RF03, RF04, RF05 y RF08. La solución completa descrita en el Ejercicio 1 requiere los flujos aún pendientes. Para esta evaluación, acompaña el modelo y el código con evidencia de la base ejecutada, pruebas funcionales y trabajo del equipo.

