# Rumio

Plataforma para compartir y descubrir rutas GPS al aire libre (senderismo,
ciclismo, trail running). Backend en Django + GeoDjango, base de datos PostGIS.

Este monorepo contiene, por ahora, el **backend** (FASE 1). El frontend web
(Next.js) y la app móvil (React Native) llegan en fases posteriores.

```
rumio/
├── rumio-api/         # Backend Django (DRF + GeoDjango)
└── docker-compose.yml # PostGIS + API
```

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
