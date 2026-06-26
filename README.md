# Rumio

Plataforma para compartir y descubrir rutas GPS al aire libre (senderismo,
ciclismo, trail running). Backend en Django + GeoDjango sobre PostGIS, web en
Next.js (SSR para SEO) y app móvil en Expo, todas sobre la misma API.

```
rumio/
├── rumio-api/          # Backend Django (DRF + GeoDjango, PostGIS)
├── rumio-web/          # Web Next.js 14 (App Router, TypeScript, Tailwind)
├── rumio-mobile/       # App móvil Expo (React Native, TypeScript)
├── docker-compose.yml  # PostGIS + API para desarrollo
├── render.yaml         # Blueprint de despliegue del backend (Render)
└── DEPLOY.md           # Guía de despliegue gratuito (Render + Vercel)
```

## Funcionalidades

- **Rutas**: subir un GPX **o** dibujar la ruta en el mapa; métricas (distancia,
  desnivel, duración) y dificultad calculadas automáticamente; thumbnail del
  track autogenerado; perfil de elevación; clima en tiempo real (Open-Meteo).
- **Descubrimiento**: explorar con mapa + filtros (actividad, dificultad,
  rangos de distancia/desnivel), búsqueda por título y descripción, búsqueda
  espacial (bbox / cercanía), heatmap de zonas populares, paginación.
- **Social**: likes, comentarios, seguir usuarios, feed de seguidos, guardar
  rutas (bookmarks), fotos y waypoints, retos comunitarios con progreso.
- **Cuentas**: registro/login (JWT), edición de perfil, cambio de contraseña.
- **Móvil**: grabación de track por GPS y subida, además de explorar, ver,
  dar like/comentar, guardar y retos.

## Apps

| Carpeta | Qué es | Cómo arrancar |
|---|---|---|
| `rumio-api/` | API Django/GeoDjango | `docker compose up` (ver abajo) |
| `rumio-web/` | Web Next.js (SSR/SEO) | `cd rumio-web && npm install && npm run dev` |
| `rumio-mobile/` | App Expo | `cd rumio-mobile && npm install && npx expo start` |

CI (GitHub Actions) ejecuta los tests del backend y el typecheck/tests/build de
web y móvil en cada PR. Despliegue gratuito documentado en
[`DEPLOY.md`](./DEPLOY.md).

## Stack

- **Django 5 + Django REST Framework + GeoDjango**
- **PostgreSQL + PostGIS** para geometrías y consultas espaciales
- **SimpleJWT** para autenticación
- **drf-spectacular** para el esquema OpenAPI / Swagger
- **gpxpy** para parsear archivos GPX
- **django-storages + boto3** (preparado para Cloudflare R2; almacenamiento
  local por defecto en desarrollo)

## Puesta en marcha (Docker)

```bash
cp .env.example .env          # ajusta valores si quieres
docker compose up --build
```

- API: <http://localhost:8000>
- Swagger UI: <http://localhost:8000/api/docs/>
- Admin: <http://localhost:8000/admin/>

La extensión PostGIS se habilita automáticamente al aplicar las migraciones
(el usuario de BD tiene permisos de superuser en desarrollo).

Crear un superusuario:

```bash
docker compose exec api python manage.py createsuperuser
```

## Endpoints principales

```
POST   /api/auth/register/
POST   /api/auth/login/            → JWT (access + refresh)
POST   /api/auth/refresh/

GET    /api/routes/                → listado + filtros + búsqueda espacial
POST   /api/routes/                → crear ruta (subida de GPX, métricas auto)
GET    /api/routes/{id}/           → detalle (geometría GeoJSON)
PATCH  /api/routes/{id}/           → editar (solo owner)
DELETE /api/routes/{id}/           → eliminar (solo owner)
GET    /api/routes/{id}/gpx/       → descargar GPX original
POST   /api/routes/{id}/like/      DELETE para quitar
GET    /api/routes/{id}/comments/  POST para comentar

GET    /api/users/{username}/
GET    /api/users/{username}/routes/
POST   /api/users/{username}/follow/   DELETE para dejar de seguir

GET    /api/challenges/
POST   /api/challenges/{id}/join/
```

### Búsqueda espacial

```bash
# Rutas cuyo punto de inicio cae dentro de un bounding box (Sevilla)
GET /api/routes/?bbox=-5.9,37.3,-5.8,37.4

# Rutas cerca de un punto (lng,lat) dentro de un radio en km
GET /api/routes/?near=-5.89,37.31&radius_km=20

# Filtros combinables
GET /api/routes/?activity_type=hiking&difficulty=moderate&search=sierra
```

### Subir una ruta

```bash
curl -X POST http://localhost:8000/api/routes/ \
  -H "Authorization: Bearer <token>" \
  -F "gpx_file=@test.gpx" \
  -F "title=Mi primera ruta" \
  -F "activity_type=hiking"
# → devuelve distance_km, elevation_gain_m, duration_min y difficulty calculados,
#   y la geometría guardada en PostGIS.
```

## Tests

```bash
docker compose run --rm api python manage.py test
```

## Deploy (free)

See [`DEPLOY.md`](./DEPLOY.md) — backend on Render (free PostGIS via the
`render.yaml` blueprint) and the web app on Vercel.

## Almacenamiento (Cloudflare R2)

En desarrollo se usa almacenamiento local (`media/`). Para usar R2 en producción,
en `.env`:

```
USE_R2=True
R2_ACCESS_KEY_ID=...
R2_SECRET_ACCESS_KEY=...
R2_BUCKET_NAME=...
R2_ENDPOINT_URL=https://<account>.r2.cloudflarestorage.com
```

No hace falta tocar código: el cambio es solo de configuración.
