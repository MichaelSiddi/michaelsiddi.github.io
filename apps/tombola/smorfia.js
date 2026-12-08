// Traditional calls cross-checked against https://nap.wikipedia.org/wiki/Smorfia
// and https://www.portanapoli.com/Ita/Cultura/smorfia_napoletana_3.html.
// Each number indexes its Neapolitan call, Italian rendering, and English meaning.
export const smorfia = [
  null,
  ["L’Italia", "L’Italia", "Italy"],
  ["’A piccerella", "La bambina", "The little girl"],
  ["’A jatta", "La gatta", "The cat"],
  ["’O puorco", "Il maiale", "The pig"],
  ["’A mano", "La mano", "The hand"],
  ["Chella ca guarda ’nterra", "Quella che guarda a terra", "She who looks at the ground"],
  ["’O vasetto", "Il vasetto", "The little pot"],
  ["’A Maronna", "La Madonna", "The Madonna"],
  ["’A figliata", "La figliolanza", "The brood"],
  ["’E fasule", "I fagioli", "The beans"],
  ["’E surice", "I topi", "The mice"],
  ["’E surdate", "I soldati", "The soldiers"],
  ["Sant’Antuono", "Sant’Antonio", "Saint Anthony"],
  ["’O ’mbriaco", "L’ubriaco", "The drunk"],
  ["’O guaglione", "Il ragazzo", "The boy"],
  ["’O culo", "Il sedere", "The backside"],
  ["’A disgrazia", "La disgrazia", "Misfortune"],
  ["’O sanghe", "Il sangue", "Blood"],
  ["’A resata", "La risata", "Laughter"],
  ["’A festa", "La festa", "The party"],
  ["’A femmena annura", "La donna nuda", "The naked woman"],
  ["’O pazzo", "Il pazzo", "The madman"],
  ["’O scemo", "Lo sciocco", "The fool"],
  ["’E gguardie", "Le guardie", "The guards"],
  ["Natale", "Il Natale", "Christmas"],
  ["Nanninella", "Sant’Anna", "Saint Anne"],
  ["’O cantero", "Il pitale", "The chamber pot"],
  ["’E zizze", "Il seno", "The breasts"],
  ["’O pate d’’e criature", "Il padre dei bambini", "The father of the children"],
  ["’E palle d’’o tenente", "Le palle del tenente", "The lieutenant’s balls"],
  ["’O padrone ’e casa", "Il padrone di casa", "The landlord"],
  ["’O capitone", "Il capitone", "The big eel"],
  ["Ll’anne ’e Cristo", "Gli anni di Cristo", "The age of Christ"],
  ["’A capa", "La testa", "The head"],
  ["L’aucielluzzo", "L’uccellino", "The little bird"],
  ["’E castagnelle", "Le nacchere", "The castanets"],
  ["’O monaco", "Il monaco", "The monk"],
  ["’E mazzate", "Le bastonate", "A beating"],
  ["’A funa ’nganna", "La corda al collo", "A rope around the neck"],
  ["’A paposcia", "L’ernia", "The hernia"],
  ["’O curtiello", "Il coltello", "The knife"],
  ["’O ccafè", "Il caffè", "Coffee"],
  ["’Onna Pereta fore ’o barcone", "La donna al balcone", "The woman on the balcony"],
  ["’E ccancelle", "Le sbarre della prigione", "Prison bars"],
  ["’O vino bbuono", "Il buon vino", "Good wine"],
  ["’E denare", "I soldi", "Money"],
  ["’O muorto", "Il morto", "The dead man"],
  ["’O muorto che parla", "Il morto che parla", "The dead man who talks"],
  ["’O piezzo ’e carne", "Il pezzo di carne", "A cut of meat"],
  ["’O ppane", "Il pane", "Bread"],
  ["’O ciardino", "Il giardino", "The garden"],
  ["’A mamma", "La mamma", "Mum"],
  ["’O viecchio", "Il vecchio", "The old man"],
  ["’O cappiello", "Il cappello", "The hat"],
  ["’A museca", "La musica", "Music"],
  ["’A caruta", "La caduta", "The fall"],
  ["’O scartellato", "Il gobbo", "The hunchback"],
  ["’O paccotto", "Il pacco", "The parcel"],
  ["’E pile", "I peli", "Body hair"],
  ["’O lamiento", "Il lamento", "The lament"],
  ["’O cacciatore", "Il cacciatore", "The hunter"],
  ["’O muorto acciso", "Il morto ammazzato", "The murdered man"],
  ["’A sposa", "La sposa", "The bride"],
  ["’A sciammeria", "La marsina", "The tailcoat"],
  ["’O chianto", "Il pianto", "Weeping"],
  ["’E ddoje zetelle", "Le due zitelle", "The two spinsters"],
  ["’O totaro dint’ ’a chitarra", "Il totano nella chitarra", "The squid in the guitar"],
  ["’A zuppa cotta", "La zuppa cotta", "The cooked soup"],
  ["Sott’e ’ncoppa", "Sottosopra", "Upside down"],
  ["’O palazzo", "Il palazzo", "The palace"],
  ["L’ommo ’e mmerda", "L’uomo spregevole", "The scoundrel"],
  ["’A maraviglia", "La meraviglia", "Wonder"],
  ["’O spitale", "L’ospedale", "The hospital"],
  ["’A rotta", "La grotta", "The cave"],
  ["Pullecenella", "Pulcinella", "Pulcinella"],
  ["’A funtana", "La fontana", "The fountain"],
  ["’E riavulille", "I diavoletti", "The little devils"],
  ["’A bella figliola", "La bella ragazza", "The beautiful young woman"],
  ["’O mariuolo", "Il ladro", "The thief"],
  ["’A vocca", "La bocca", "The mouth"],
  ["’E sciure", "I fiori", "The flowers"],
  ["’A tavula ’mbandita", "La tavola imbandita", "The table set for a feast"],
  ["’O maletiempo", "Il maltempo", "Stormy weather"],
  ["’A cchiesa", "La chiesa", "The church"],
  ["Ll’aneme d’’o priatorio", "Le anime del purgatorio", "The souls in purgatory"],
  ["’A puteca", "La bottega", "The shop"],
  ["’E perucchie", "I pidocchi", "The lice"],
  ["’E casecavalle", "I caciocavalli", "The caciocavallo cheeses"],
  ["’A vecchia", "La vecchia", "The old woman"],
  ["’A paura", "La paura", "Fear"],
];

export const callModes = ['pop', 'nap', 'it', 'arbus', 'off'];

const popular = {
  27: ['La paga', 'Payday'],
  44: ['Le seggioline', 'The little chairs'],
  77: ['Le gambe delle donne', 'Women’s legs'],
  88: ['Le tette', 'Boobs'],
};

// The published account of the Museo Antonio Corda game identifies these eight calls.
const arbus = {
  39: ['Su meri', 'Il proprietario', 'The owner'],
  43: ['Su casiddu', 'L’arnia di sughero', 'The cork beehive'],
  45: ['Sa musciglia', 'Il tascapane', 'The haversack'],
  66: ['Sa pingiada', 'La pentola', 'The cooking pot'],
  77: ['Su baddarincu', 'La trottola', 'The spinning top'],
  84: ['Sa frullana', 'La falce da fieno', 'The scythe'],
  86: ['Su carru', 'Il carro', 'The cart'],
  87: ['Sa mariga', 'La brocca', 'The jug'],
};

export function numberCall(n, mode, lang) {
  if (mode === 'off') return [];
  const english = lang === 'en';
  if (mode === 'nap' || mode === 'arbus') {
    const entry = mode === 'nap' ? smorfia[n] : arbus[n];
    return entry ? entry.slice(0, english ? 3 : 2) : [];
  }
  if (mode === 'pop' && popular[n]) return [popular[n][english ? 1 : 0]];
  return [smorfia[n][english ? 2 : 1]];
}
