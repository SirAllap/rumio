/**
 * "Típico de aquí": what's typical to eat, drink or take home where you finish
 * the walk. Curated by hand from tourism offices, official quality labels
 * (DOP/IGP/ETG, mapa.gob.es) and regional guides — never generated on the fly.
 * Town entries win over the province; the province fills in elsewhere.
 *
 * Sources (summary): andalucia.org (Junta de Andalucía tourism), cazorla.es,
 * turismodeubeda.com, turismo.baeza.net, cadizturismo.com, mapa.gob.es
 * (IGP Alfajor de Medina Sidonia, IGP Mantecados de Estepa, ETG Tortas de
 * Aceite de Castilleja de la Cuesta, IGP Mollete de Antequera, IGP Jamón de
 * Trevélez, DOP Jabugo…), Wikipedia (Payoyo cheese), regional press.
 */

export type TypicalKind = "sweet" | "charcuterie" | "cheese" | "dish" | "drink" | "product";

export interface Typical {
  /** Name as you'd ask for it ("ochíos", "alfajores de Medina"). */
  name: string;
  kind: TypicalKind;
  /** One short line: what it is. */
  note: string;
  /** Words to look for it on Google Maps near you (defaults to `name`). */
  search?: string;
}

const t = (name: string, kind: TypicalKind, note: string, search?: string): Typical => ({
  name,
  kind,
  note,
  search,
});

/** Lowercase, no accents, single spaces: "Úbeda" → "ubeda". */
export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Towns (and the villages of a comarca) known for something in particular. */
const TOWNS: Record<string, Typical[]> = {};
const town = (names: string[], items: Typical[]) => {
  for (const n of names) TOWNS[norm(n)] = items;
};

// ── Jaén ──────────────────────────────────────────────────────────────────
town(["Úbeda", "Baeza"], [
  t("ochíos", "sweet", "Panecillo de aceite con pimentón (o dulce, con anís): solo en hornos de La Loma.", "ochíos"),
  t("andrajos", "dish", "Guiso de tortas de harina con bacalao, liebre o setas."),
  t("pipirrana", "dish", "Ensalada fría de tomate, pimiento y huevo."),
]);
town(["Cazorla", "La Iruela", "Arroyo Frío", "Quesada", "Peal de Becerro", "Coto Ríos", "Santiago-Pontones", "Segura de la Sierra", "Hornos", "Pozo Alcón"], [
  t("papajotes", "sweet", "Dulce de sartén de la sierra, rebozado en azúcar y canela."),
  t("gachamiga", "dish", "Masa de harina y aceite a la sartén, típica de la sierra."),
  t("rin-rán", "dish", "Guiso de patata, pimiento seco y bacalao."),
  t("andrajos", "dish", "Guiso de tortas de harina con caza o bacalao."),
]);
town(["Arjona", "Alcaudete"], [t("hojaldrinas y mantecados", "sweet", "Repostería tradicional de la zona.", "hojaldrinas")]);
town(["Guarromán"], [t("hojaldres de Guarromán", "sweet", "Hojaldre relleno de bizcocho y crema.", "hojaldres Guarromán")]);

// ── Málaga ────────────────────────────────────────────────────────────────
town(["Ronda", "Arriate", "Benaoján", "Montejaque", "El Burgo", "Atajate", "Algatocín", "Júzcar", "Cartajima", "Igualeja", "Parauta"], [
  t("yemas del Tajo", "sweet", "Bolitas de yema y azúcar, de origen conventual (Ronda).", "yemas Ronda"),
  t("dulces de convento", "sweet", "Gañotes, pestiños, roscos y magdalenas de las monjas de Ronda.", "dulces convento Ronda"),
  t("rabo de toro a la rondeña", "dish", "Guisado con vino tinto."),
  t("chacinas de la Serranía", "charcuterie", "Chorizo, salchichón, morcón y lomo ibéricos."),
]);
town(["Antequera"], [
  t("bienmesabe", "sweet", "Dulce conventual de almendra, bizcocho y canela.", "bienmesabe Antequera"),
  t("angelorum", "sweet", "Dulce conventual de bizcocho, merengue y yema.", "angelorum Antequera"),
  t("mollete de Antequera", "product", "Pan tierno con IGP: el del desayuno andaluz.", "mollete Antequera"),
  t("porra antequerana", "dish", "Crema fría de tomate, pan, ajo y aceite."),
]);
town(["Frigiliana", "Nerja", "Torrox", "Cómpeta", "Sayalonga", "Canillas de Albaida", "Canillas de Aceituno", "Árchez", "Salares", "Sedella", "Alcaucín", "Periana", "Vélez-Málaga", "Riogordo", "Colmenar", "Comares", "El Borge", "Moclinejo", "Almáchar", "Benamargosa", "Cútar", "Iznate", "Arenas", "Algarrobo", "Viñuela"], [
  t("miel de caña", "product", "De Frigiliana, la última fábrica de Europa que la hace.", "miel de caña"),
  t("arropía y marcochas", "sweet", "Caramelos artesanos de miel de caña.", "arropía"),
  t("vino moscatel y pasas", "drink", "Moscatel de la Axarquía (DOP Málaga) y pasas, patrimonio agrícola FAO.", "moscatel Axarquía"),
  t("berenjenas con miel de caña", "dish", "Fritas, para tapear.", "berenjenas con miel"),
  t("chivo lechal malagueño", "dish", "Frito o en salsa de almendras."),
]);
town(["Álora", "El Chorro", "Ardales", "Carratraca", "Valle de Abdalajís"], [
  t("sopas perotas", "dish", "La sopa de Álora, con fiesta propia en octubre."),
  t("chivo malagueño", "dish", "Asado o frito."),
]);

// ── Cádiz ─────────────────────────────────────────────────────────────────
town(["Grazalema", "Villaluenga del Rosario", "Benaocaz", "Ubrique", "El Bosque", "Zahara de la Sierra", "Prado del Rey", "El Gastor", "Algodonales", "Benamahoma"], [
  t("queso payoyo", "cheese", "De cabra payoya y oveja merina grazalemeña (Villaluenga, El Bosque).", "queso payoyo"),
  t("sopa de Grazalema", "dish", "Con chorizo y huevo."),
  t("trucha a la serrana", "dish", "Con jamón, típica de la sierra."),
  t("chivo o venado", "dish", "Carnes de la Sierra de Grazalema."),
]);
town(["Medina Sidonia"], [
  t("alfajores de Medina", "sweet", "Miel, almendra y especias; IGP, solo se hacen aquí.", "alfajores Medina Sidonia"),
  t("torta pardas y amarguillos", "sweet", "Dulces de tradición árabe y conventual (convento de San Cristóbal).", "dulces convento Medina Sidonia"),
]);
town(["Jerez de la Frontera"], [t("vino de Jerez", "drink", "Fino, amontillado, oloroso… DO Jerez.", "bodega Jerez")]);
town(["Sanlúcar de Barrameda"], [
  t("manzanilla", "drink", "Vino de Sanlúcar (DO Manzanilla)."),
  t("langostinos de Sanlúcar", "dish", "Cocidos o a la plancha."),
]);
town(["Barbate", "Zahara de los Atunes", "Conil de la Frontera"], [t("atún rojo de almadraba", "dish", "En temporada (primavera), crudo, en manteca o encebollado.", "atún almadraba")]);

// ── Granada ───────────────────────────────────────────────────────────────
town(["Trevélez", "Capileira", "Bubión", "Pampaneira", "Pórtugos", "Busquístar", "Lanjarón", "Órgiva", "Bérchules", "Cádiar", "Válor", "Ugíjar", "Soportújar", "Pitres", "Mecina Bombarón"], [
  t("jamón de Trevélez", "charcuterie", "IGP, curado al aire de Sierra Nevada.", "jamón Trevélez"),
  t("plato alpujarreño", "dish", "Patatas a lo pobre, huevos, jamón, chorizo, morcilla y lomo."),
  t("habas con jamón", "dish", "El plato de Capileira."),
  t("trucha con jamón", "dish", "De los ríos de la Alpujarra."),
]);
town(["Santa Fe"], [t("piononos", "sweet", "Bizcocho enrollado con crema tostada, nacido en Santa Fe.", "piononos Santa Fe")]);
town(["Loja"], [t("roscos de Loja", "sweet", "Roscos de huevo glaseados, el dulce de Loja.", "roscos de Loja")]);

// ── Córdoba ───────────────────────────────────────────────────────────────
town(["Rute", "Iznájar", "Encinas Reales"], [
  t("anís de Rute", "drink", "La tradición anisera del pueblo."),
  t("mantecados y turrones de Rute", "sweet", "Fábricas y museos del dulce navideño, todo el año.", "mantecados Rute"),
  t("jamón y chacinas de Rute", "charcuterie", "Curados al aire de la sierra."),
]);
town(["Priego de Córdoba", "Carcabuey", "Zuheros", "Luque", "Doña Mencía", "Cabra", "Lucena", "Baena"], [
  t("aceite de la Subbética", "product", "DOP Priego de Córdoba / Baena / Lucena.", "aceite almazara"),
  t("queso de Zuheros", "cheese", "Queso de cabra artesano.", "queso Zuheros"),
  t("migas y chanfainas", "dish", "Platos de matanza de la Subbética."),
]);
town(["Montilla", "Moriles"], [t("vino Montilla-Moriles", "drink", "Finos y pedro ximénez (DOP).", "bodega Montilla")]);
town(["Pozoblanco", "Villanueva de Córdoba", "Hinojosa del Duque", "Belalcázar", "Dos Torres", "Pedroche"], [
  t("jamón de Los Pedroches", "charcuterie", "Ibérico de bellota (DOP Los Pedroches).", "jamón Los Pedroches"),
]);

// ── Sevilla ───────────────────────────────────────────────────────────────
town(["Estepa"], [t("mantecados y polvorones de Estepa", "sweet", "IGP; se hacen desde hace más de un siglo.", "mantecados Estepa")]);
town(["Castilleja de la Cuesta"], [t("tortas de aceite", "sweet", "Especialidad Tradicional Garantizada.", "tortas de aceite")]);
town(["Utrera"], [
  t("mostachones de Utrera", "sweet", "El bizcochito que se vendía en los trenes.", "mostachones Utrera"),
  t("lenguas de nata", "sweet", "Otro clásico de Utrera.", "lenguas de nata Utrera"),
]);
town(["Carmona"], [t("torta inglesa", "sweet", "Hojaldre con cabello de ángel.", "torta inglesa Carmona")]);
town(["Cazalla de la Sierra", "Constantina", "El Pedroso", "San Nicolás del Puerto", "Alanís", "Guadalcanal"], [
  t("anís de Cazalla", "drink", "Aguardiente de la Sierra Norte."),
  t("queso de cabra de la Sierra Norte", "cheese", "Quesos de corral de la zona.", "queso de cabra"),
  t("ibéricos de la sierra", "charcuterie", "Chacinas de la Sierra Norte de Sevilla."),
]);

// ── Huelva ────────────────────────────────────────────────────────────────
town(["Aracena", "Jabugo", "Cortegana", "Alájar", "Almonaster la Real", "Fuenteheridos", "Galaroza", "Castaño del Robledo", "Linares de la Sierra", "Cumbres Mayores", "Aroche", "Santa Ana la Real"], [
  t("jamón de Jabugo", "charcuterie", "DOP Jabugo, ibérico de bellota de las dehesas.", "jamón Jabugo"),
  t("presa y secreto ibéricos", "dish", "A la brasa, en cualquier mesón de la sierra."),
  t("queso de cabra con miel", "cheese", "Queso de Aracena."),
  t("setas de temporada", "dish", "Gurumelos y tanas en otoño-primavera."),
]);

/** What a province is known for (used when the town has no entry of its own). */
const PROVINCES: Record<string, Typical[]> = {};
const prov = (names: string[], items: Typical[]) => {
  for (const n of names) PROVINCES[norm(n)] = items;
};

// Andalucía
prov(["Jaén"], [
  t("aceite de oliva virgen extra", "product", "La provincia con más olivar del mundo.", "almazara"),
  t("andrajos", "dish", "Guiso de tortas de harina."),
  t("pipirrana", "dish", "Ensalada fría de tomate y pimiento."),
  t("ochíos", "sweet", "Panecillos de aceite y pimentón de La Loma.", "ochíos"),
]);
prov(["Málaga"], [
  t("vino dulce de Málaga", "drink", "Moscatel y pedro ximénez (DOP Málaga).", "vino de Málaga"),
  t("borrachuelos y roscos de vino", "sweet", "Dulces caseros malagueños.", "borrachuelos"),
  t("ajoblanco", "dish", "Sopa fría de almendra con uvas."),
  t("chivo lechal malagueño", "dish", "Frito o asado."),
]);
prov(["Cádiz"], [
  t("pestiños", "sweet", "Masa frita con ajonjolí y miel.", "pestiños"),
  t("alfajores de Medina", "sweet", "IGP de Medina Sidonia.", "alfajores Medina Sidonia"),
  t("queso payoyo", "cheese", "De la Sierra de Grazalema.", "queso payoyo"),
  t("vino de Jerez y manzanilla", "drink", "DO Jerez y Manzanilla de Sanlúcar."),
  t("tortillitas de camarones", "dish", "Clásico de la costa gaditana."),
]);
prov(["Granada"], [
  t("piononos", "sweet", "De Santa Fe.", "piononos"),
  t("jamón de Trevélez", "charcuterie", "IGP de la Alpujarra.", "jamón Trevélez"),
  t("habas con jamón", "dish", "Clásico granadino."),
  t("plato alpujarreño", "dish", "Para reponer fuerzas."),
]);
prov(["Córdoba"], [
  t("salmorejo", "dish", "Crema fría de tomate, pan y aceite."),
  t("flamenquín", "dish", "Rollo de lomo y jamón empanado."),
  t("pastel cordobés", "sweet", "Hojaldre con cabello de ángel.", "pastel cordobés"),
  t("vino Montilla-Moriles", "drink", "Finos y pedro ximénez."),
]);
prov(["Sevilla"], [
  t("tortas de aceite", "sweet", "De Castilleja de la Cuesta (ETG).", "tortas de aceite"),
  t("mantecados de Estepa", "sweet", "IGP.", "mantecados Estepa"),
  t("yemas y dulces de convento", "sweet", "Los conventos sevillanos venden repostería.", "dulces convento"),
  t("espinacas con garbanzos", "dish", "Tapa sevillana por excelencia."),
]);
prov(["Huelva"], [
  t("jamón de Jabugo", "charcuterie", "DOP Jabugo.", "jamón Jabugo"),
  t("gamba blanca de Huelva", "dish", "Cocida, en la costa.", "gamba blanca"),
  t("choco frito", "dish", "Sepia frita, el plato de Huelva capital."),
  t("fresas de Huelva", "product", "En temporada (invierno-primavera)."),
]);
prov(["Almería"], [
  t("gurullos", "dish", "Pasta casera en guiso, de la Almería de interior."),
  t("migas almerienses", "dish", "Con harina, para el invierno."),
  t("tomate raf", "product", "De la vega almeriense."),
]);

// Resto de España (productos con DOP/IGP o platos emblemáticos)
prov(["Asturias", "Principado de Asturias"], [
  t("fabada", "dish", "Con compango."),
  t("cachopo", "dish", "Filetes con jamón y queso, empanados."),
  t("queso Cabrales", "cheese", "Azul, DOP.", "queso Cabrales"),
  t("sidra", "drink", "Escanciada, en sidrería.", "sidrería"),
  t("casadielles", "sweet", "Empanadillas de nuez y anís.", "casadielles"),
]);
prov(["Cantabria"], [
  t("sobaos y quesadas pasiegas", "sweet", "IGP Sobao Pasiego.", "sobaos pasiegos"),
  t("cocido montañés", "dish", "Alubias, berza y compango."),
  t("anchoas de Santoña", "product", "En salazón.", "anchoas Santoña"),
]);
prov(["León"], [
  t("cecina de León", "charcuterie", "IGP.", "cecina"),
  t("botillo del Bierzo", "dish", "IGP, en invierno."),
  t("mantecadas de Astorga", "sweet", "IGP.", "mantecadas Astorga"),
]);
prov(["Burgos"], [t("morcilla de Burgos", "charcuterie", "Con arroz.", "morcilla de Burgos"), t("queso de Burgos", "cheese", "Fresco.")]);
prov(["Segovia"], [t("cochinillo asado", "dish", "En horno de leña.", "cochinillo"), t("ponche segoviano", "sweet", "Pastel de mazapán y crema.", "ponche segoviano")]);
prov(["Ávila"], [t("yemas de Santa Teresa", "sweet", "Dulce de yema abulense.", "yemas de Santa Teresa"), t("chuletón de Ávila", "dish", "Ternera de Ávila (IGP).")]);
prov(["Salamanca"], [t("hornazo", "dish", "Empanada de lomo, chorizo y huevo.", "hornazo"), t("jamón de Guijuelo", "charcuterie", "DOP.", "jamón Guijuelo")]);
prov(["Soria"], [t("torreznos de Soria", "dish", "Panceta frita crujiente.", "torreznos"), t("mantequilla de Soria", "product", "DOP.", "mantequilla de Soria")]);
prov(["Zamora"], [t("queso zamorano", "cheese", "DOP, de oveja.", "queso zamorano"), t("arroz a la zamorana", "dish", "Con productos de matanza.")]);
prov(["Valladolid"], [t("lechazo asado", "dish", "IGP Lechazo de Castilla y León.", "lechazo"), t("vino de Ribera, Rueda o Cigales", "drink", "DOs de la provincia.")]);
prov(["Palencia"], [t("lechazo asado", "dish", "IGP Lechazo de Castilla y León.", "lechazo")]);
prov(["Madrid", "Comunidad de Madrid"], [
  t("cocido madrileño", "dish", "En tres vuelcos."),
  t("bocadillo de calamares", "dish", "Clásico madrileño."),
  t("rosquillas", "sweet", "Tontas y listas (San Isidro).", "rosquillas"),
]);
prov(["Toledo"], [t("mazapán de Toledo", "sweet", "IGP.", "mazapán de Toledo"), t("carcamusas", "dish", "Guiso de magro con tomate y guisantes.")]);
prov(["Cuenca"], [t("morteruelo", "dish", "Paté caliente de caza.", "morteruelo"), t("alajú", "sweet", "Torta de miel y almendra.", "alajú")]);
prov(["Ciudad Real"], [t("queso manchego", "cheese", "DOP.", "queso manchego"), t("pisto manchego", "dish", "Verduras guisadas."), t("berenjenas de Almagro", "product", "IGP, aliñadas.", "berenjenas de Almagro")]);
prov(["Albacete"], [t("gazpacho manchego", "dish", "Guiso con torta cenceña y caza."), t("miguelitos de La Roda", "sweet", "Hojaldre con crema.", "miguelitos")]);
prov(["Guadalajara"], [t("miel de la Alcarria", "product", "DOP.", "miel de la Alcarria"), t("bizcochos borrachos", "sweet", "Empapados en almíbar.", "bizcochos borrachos")]);
prov(["Cáceres"], [t("torta del Casar", "cheese", "DOP, cremosa.", "torta del Casar"), t("migas extremeñas", "dish", "Con pimentón de la Vera."), t("cerezas del Jerte", "product", "DOP, en temporada.")]);
prov(["Badajoz"], [t("jamón Dehesa de Extremadura", "charcuterie", "DOP.", "jamón ibérico"), t("técula mécula", "sweet", "Pastel de almendra de Olivenza.", "técula mécula")]);
prov(["Navarra", "Comunidad Foral de Navarra"], [
  t("espárragos de Navarra", "product", "IGP."),
  t("pimientos del piquillo de Lodosa", "product", "DOP."),
  t("queso de Roncal o Idiazábal", "cheese", "DOP.", "queso Roncal"),
  t("chistorra y pacharán", "charcuterie", "Para el aperitivo."),
]);
prov(["La Rioja"], [t("patatas a la riojana", "dish", "Con chorizo."), t("vino de Rioja", "drink", "DOCa Rioja.", "bodega"), t("fardelejos", "sweet", "De Arnedo, hojaldre de almendra.", "fardelejos")]);
prov(["Gipuzkoa", "Guipúzcoa"], [t("pintxos", "dish", "En la barra.", "pintxos"), t("txakoli", "drink", "Vino blanco joven."), t("queso Idiazábal", "cheese", "DOP.", "queso Idiazábal")]);
prov(["Bizkaia", "Vizcaya"], [t("bacalao al pil pil", "dish", "Clásico vizcaíno."), t("carolinas", "sweet", "Pastel de merengue de Bilbao.", "carolinas")]);
prov(["Álava", "Araba"], [t("goxua", "sweet", "Postre de nata, bizcocho y crema.", "goxua"), t("patatas a la riojana alavesa", "dish", "Con chorizo.")]);
prov(["Huesca"], [t("trenza de Almudévar", "sweet", "Hojaldre trenzado con frutos secos.", "trenza de Almudévar"), t("ternasco de Aragón", "dish", "IGP.")]);
prov(["Zaragoza"], [t("frutas de Aragón", "sweet", "Fruta escarchada bañada en chocolate.", "frutas de Aragón"), t("ternasco de Aragón", "dish", "IGP.")]);
prov(["Teruel"], [t("jamón de Teruel", "charcuterie", "DOP.", "jamón de Teruel"), t("melocotón de Calanda", "product", "DOP, en temporada.")]);
prov(["Barcelona"], [t("pa amb tomàquet y embutidos", "dish", "Con fuet o butifarra."), t("crema catalana", "sweet", "Postre emblemático.")]);
prov(["Girona", "Gerona"], [t("xuixos", "sweet", "Masa frita rellena de crema.", "xuixos"), t("ratafía", "drink", "Licor de nueces y hierbas.")]);
prov(["Lleida", "Lérida"], [t("caracoles a la llauna", "dish", "A la brasa."), t("coca de recapte", "dish", "Con verduras asadas.")]);
prov(["Tarragona"], [t("calçots con romesco", "dish", "De Valls, en invierno.", "calçotada"), t("vino del Priorat", "drink", "DOQ.")]);
prov(["Valencia"], [t("paella valenciana", "dish", "La de verdad, a mediodía."), t("horchata con fartons", "sweet", "De chufa de Valencia (DOP).", "horchatería")]);
prov(["Alicante"], [t("turrón de Jijona y Alicante", "sweet", "IGP.", "turrón"), t("arroz con costra", "dish", "Del Baix Vinalopó.")]);
prov(["Castellón", "Castelló"], [t("langostino de Vinaròs", "dish", "Del Maestrat costero."), t("naranjas de Castellón", "product", "Cítricos valencianos (IGP).")]);
prov(["Murcia", "Región de Murcia"], [t("paparajotes", "sweet", "Hoja de limonero rebozada.", "paparajotes"), t("pastel de carne", "dish", "Hojaldre relleno de carne.", "pastel de carne"), t("zarangollo", "dish", "Calabacín y cebolla con huevo.")]);
prov(["Illes Balears", "Islas Baleares", "Baleares"], [t("ensaimada", "sweet", "IGP Ensaïmada de Mallorca.", "ensaimada"), t("sobrasada", "charcuterie", "IGP de Mallorca."), t("queso de Mahón", "cheese", "DOP.")]);
prov(["Las Palmas", "Santa Cruz de Tenerife"], [t("papas arrugadas con mojo", "dish", "Clásico canario."), t("queso majorero o palmero", "cheese", "DOP canarios."), t("bienmesabe canario", "sweet", "Crema de almendra.", "bienmesabe")]);
prov(["A Coruña", "La Coruña"], [t("pulpo á feira", "dish", "Con pimentón y aceite."), t("tarta de Santiago", "sweet", "IGP, de almendra.", "tarta de Santiago"), t("queso tetilla", "cheese", "DOP.")]);
prov(["Lugo"], [t("cocido gallego", "dish", "En invierno."), t("queso San Simón da Costa", "cheese", "DOP, ahumado.")]);
prov(["Ourense", "Orense"], [t("vino del Ribeiro", "drink", "DO."), t("almendrados de Allariz", "sweet", "Pastas de almendra.", "almendrados Allariz")]);
prov(["Pontevedra"], [t("mejillones y marisco de las Rías", "dish", "Rías Baixas."), t("vino albariño", "drink", "DO Rías Baixas."), t("empanada gallega", "dish", "De zamburiñas o atún.")]);

export interface TypicalHere {
  /** Where it's typical: the town or the province. */
  place: string;
  /** True when the items are the town's own (not the province's). */
  local: boolean;
  items: Typical[];
}

/**
 * What's typical where you finish: the town's own specialities if it has
 * them, else its province's. Region is a last resort for one-province regions
 * (Google sometimes returns only "Asturias" / "Comunidad de Madrid").
 */
export function typicalFor(town?: string, province?: string, region?: string): TypicalHere | null {
  if (town) {
    const own = TOWNS[norm(town)];
    if (own) return { place: town, local: true, items: own };
  }
  for (const p of [province, region]) {
    if (!p) continue;
    const items = PROVINCES[norm(p)];
    if (items) return { place: p, local: false, items };
  }
  return null;
}

/** Café/pastry kind for sweets; bar/restaurant for the rest. */
export const isSweet = (x: Typical) => x.kind === "sweet";

/** What to search on Google Maps for one typical thing, near where you are. */
export function typicalQuery(item: Typical, town?: string): string {
  const what = item.search ?? item.name;
  // "ochíos en Úbeda" finds the bakeries; plain "ochíos" finds one.
  return town && !what.toLowerCase().includes(town.toLowerCase()) ? `${what} en ${town}` : what;
}

const GENERIC: Record<TypicalKind, string> = {
  sweet: "pastelería",
  charcuterie: "embutidos y jamones",
  cheese: "quesería",
  dish: "restaurante de cocina tradicional",
  drink: "bodega",
  product: "tienda de productos típicos",
};

/**
 * Where that kind of thing is sold, for when Google doesn't know the dish by
 * name (homemade papajotes aren't on any menu online): "pastelería en Cazorla".
 */
export function typicalFallbackQuery(item: Typical, town?: string): string {
  return town ? `${GENERIC[item.kind]} en ${town}` : GENERIC[item.kind];
}
