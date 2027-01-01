"""Photos for the points of the planned green routes: Google Maps places, picked by hand.

Only the place ids are stored; the app loads the photos live.
"""

from django.db import migrations
from django.utils import timezone

# Route title -> point name -> Google place id.
PLACES = {
    "Río Majaceite desde Benamahoma (ida y vuelta por el río)": {
        "Inicio: Venta El Bujío (Benamahoma)": "ChIJs1HV-HIUDQ0RRa7gSr5F2Yg",
        "Batán y molino en ruinas": "ChIJyaQPDckVDQ0RxiLst4yP1r0",
        "Bosque de galería": "ChIJbVLd_YgTDQ0Rj387ISttkUg",
        "Canchal del Labradillo": "ChIJlV7AwQgTDQ0Rws7ey-4jnpI",
        "Molino de Arriba": "ChIJ9VeXHb4TDQ0ROe_NIlnXmAI",
        "El Bosque: Molino de Enmedio": "ChIJcz3oib4TDQ0RueAjrtroK_A",
    },
    "Río Majaceite circular oficial (desde El Bosque)": {
        "Inicio: Molino de Enmedio (El Bosque)": "ChIJcz3oib4TDQ0RueAjrtroK_A",
        "Molino de Arriba": "ChIJ9VeXHb4TDQ0ROe_NIlnXmAI",
        "Bosque de galería": "ChIJbVLd_YgTDQ0Rj387ISttkUg",
        "Molino en ruinas y batán": "ChIJyaQPDckVDQ0RxiLst4yP1r0",
        "Benamahoma": "ChIJs1HV-HIUDQ0RRa7gSr5F2Yg",
    },
    "Arroyo del Descansadero y El Tesorillo (Benamahoma)": {
        "Inicio: entrada alta de Benamahoma (A-372)": "ChIJq9qQfBEUDQ0RELi2RAQOh6Q",
        "Molino del Susto": "ChIJT9nQpg8VDQ0RGMFkWpNnOiM",
        "Fuente del Descansadero": "ChIJdS3K5BYUDQ0ROCnWEsMGes4",
        "Los Llanos del Campo": "ChIJ3-xmGD0UDQ0R2T9lTzNFD-k",
        "Casas ganaderas abandonadas": "ChIJ3_MqdZwVDQ0R08YNE4OGo2s",
    },
    "Garganta de Barrida (Ubrique)": {
        "Al pie de la Sierra de Ubrique": "ChIJrbRLfCwYDQ0Rfm74FXeCkIg",
        "Zona alta: cruce de la cañada": "ChIJZU3sFtQZDQ0RpowoIvAhIgE",
        "Segundo vado": "ChIJiwkDJi8YDQ0RDyVYr8X4W9I",
        "Pista de vuelta a Ubrique": "ChIJkVKRXM8ZDQ0RN6mWAmVsGOw",
    },
    "Ribera del Gaidóvar (Grazalema)": {
        "Inicio: CA-9123 (Grazalema)": "ChIJX_3Jh7U_DQ0RYhz8lc37mWM",
        "Atajo por el valle": "ChIJ90prEnU_DQ0RTfchPtl_SFo",
        "Fuente de Aguafría": "ChIJQUK6Hso_DQ0RORP8QuYeh7g",
        "Vuelta: Fuente de Aguafría": "ChIJmdbsQlw-DQ0RImJG5q1nSNo",
    },
    "Camino de los Charcones (Grazalema – Puerto del Boyar)": {
        "Inicio: puente del Guadalete (Grazalema)": "ChIJt9tQuhM-DQ0RzC3PFhFv0_Q",
        "Vieja calera": "ChIJ51NZf_gVDQ0Rya-OiDm2qM8",
        "Puerto del Boyar": "ChIJY793E_gVDQ0RVMR95FMb-9I",
    },
    "Garganta del Arroyo de la Ventilla (Arriate – Ronda)": {
        "Vereda del Molino Cantos": "ChIJr_-j4ww1DQ0RplwK1oSGOmU",
        "Entrada en la garganta": "ChIJQ-8SjzM0DQ0RRi_23erk-Ko",
        "Manantial y Puente de la Ventilla": "ChIJ_7mlRFg0DQ0Rgo_m3xofxmE",
    },
    "Molinos de Agua de Santa Lucía (Vejer)": {
        "Inicio: iglesia de Santa Lucía": "ChIJq84d5yVFDA0RKSGwaB6omW8",
        "Molino El Hoyo y primera cascada": "ChIJlXVOpYRFDA0RRrIw4fZ57Og",
        "Molino El Batán y acueducto": "ChIJ8fX4BytFDA0RIT4y3SuMdNs",
        "Tramo junto a la carretera": "ChIJSzDOOqRFDA0RmaxZst8q9ms",
    },
    "Sendero de Patrite o Ruta de los Molinos (Alcalá de los Gazules)": {
        "Inicio: final de la CA-6201 (Patrite)": "ChIJW8b5FxD-DA0RAdMJPBgCnlc",
        "Camino excavado en la roca": "ChIJ55ZonIH_DA0ReZKB-bbkCs0",
    },
    "Garganta de Puerto Oscuro (El Picacho, Alcalá de los Gazules)": {
        "Inicio: área recreativa El Picacho": "ChIJp8vT234BDQ0RwmT_pAXG4sE",
        "Laguna del Picacho": "ChIJN44GqH8BDQ0RhvwOVSCrqYs",
        "Canuto de Puerto Oscuro": "ChIJi_e9jgIBDQ0R_wHZEoe0fZ8",
    },
    "Nacimiento del Genal: Igualeja – Parauta (PR-A 226)": {
        "Inicio: Nacimiento del río Genal (Igualeja)": "ChIJk9mxcLQtDQ0RF7qJlfudMew",
        "Vado del arroyo de los Granados": "ChIJ4fWCjsQtDQ0RurajRIECK5w",
        "Cerca del Bosque Encantado de Parauta": "ChIJuZUInFktDQ0R6lIcCTc4YnY",
        "Parauta": "ChIJkdN91egtDQ0Rpfi9mBzMIiY",
    },
    "Chorreras de Balastar (Faraján)": {
        "Inicio: plaza de la iglesia de Faraján": "ChIJ06vvQAMvDQ0R7TUfC6hSxKg",
        "Pista entre bancales": "ChIJQ9nQwsIvDQ0Rn87rcogP6WE",
        "Cancela y bajada": "ChIJyVIpZZ8vDQ0R13pZtuC8BmU",
        "Chorrera de Balastar": "ChIJP8292gUvDQ0R6O9NIcMk1qY",
        "Segunda chorrera": "ChIJA-G4E5QvDQ0R0dt8tx2pdVg",
    },
    "El Pinsapar (CA-9104 Grazalema – Benamahoma)": {
        "Inicio: acceso al Pinsapar en la CA-9104": "ChIJQWkf1xc-DQ0RYxJ2zOo-0PQ",
        "Nevero": "ChIJFYba7_EVDQ0RgJX3xSLpRCs",
        "El pinsapar": "ChIJM24c8owVDQ0RIpSyEGHu-vk",
        "Camping Los Linares": "ChIJ0eraa20UDQ0R4XbTduCmF1U",
        "Final: Benamahoma": "ChIJOd6XagAVDQ0Ryz5awLoKnhw",
    },
    "Sendero del Río de la Miel (Algeciras)": {
        "Inicio: entrada del Sendero Río de la Miel": "ChIJ2ZnpEKCUDA0RrgX_kEQLhio",
        "Puente sobre el río": "ChIJtarik0uTDA0RVtlDtmpBEvE",
        "Sendero de montaña hasta la cascada": "ChIJZRmOzhSTDA0RFkwlsxeWHEQ",
        "Cascada del río de la Miel y mirador": "ChIJ_SdFzBSTDA0RhxXWnK5z5tw",
    },
    "Sendero del Río Guadalmesí (Tarifa)": {
        "Inicio: panel de Venta Vieja": "ChIJy694l7WTDA0RjMSrqEcqYlw",
        "Río Guadalmesí: bosque de galería": "ChIJ69LhLvaSDA0RoPE-HkeVLYk",
    },
    "Pasarelas del río Genal (Venta San Juan – Prado de la Escribana)": {
        "Inicio: Venta San Juan": "ChIJqejrAhMmDQ0REKG7fr5kmuw",
        "Fin de las Pasarelas: vega de la Escribana": "ChIJKWXJRUUmDQ0RUNKqQplmDoc",
    },
}


def forwards(apps, schema_editor):
    Waypoint = apps.get_model("routes", "Waypoint")
    for title, points in PLACES.items():
        for name, place in points.items():
            Waypoint.objects.filter(route__title=title, name=name).update(
                google_place_id=place, photos_checked_at=timezone.now()
            )


class Migration(migrations.Migration):
    dependencies = [("routes", "0015_realistic_durations")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
