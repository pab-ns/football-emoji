/**
 * i18n.js — all UI text, one block per language.
 * Any element with data-i18n="key" gets its text from here.
 * Placeholder / aria-label use data-i18n-placeholder / data-i18n-aria.
 */
const TRANSLATIONS = {
  es: {
    title:       "La Guía Futbolística de Emojis",
    subtitle:    "En español, hay un talento innato por los apodo... Desde animales,  objetos hasta condiciones físicas y mucho más. En forma de emojis, descubre los jugadores del fútbol que están detrás del apodo.",
    position:    "Posición",
    years:       "Años Activo",
    country:     "País",
    placeholder: "Escribe aquí",
    clear:       "Limpiar",
    hint:        "Haz clic en un jugador para ver su perfil.",
    loading:     "Cargando…",
    error:       "No se pudieron cargar los jugadores. Recarga la página.",
  },
  en: {
    title:       "The Football Emoji Guide",
    subtitle:    "There's a knack for nicknames in Spanish... for EVERYTHING. So, naturally players of the world’s most popular sport aren’t left out. From animals to objects, physical traits, and many (many) more. Discover the players who sit behind the nickname.",
    position:    "Position",
    years:       "Years Active",
    country:     "Country",
    placeholder: "Type here",
    clear:       "Clear search",
    hint:        "Click a player to see their profile.",
    loading:     "Loading…",
    error:       "Couldn't load the players. Please reload the page.",
  },
};