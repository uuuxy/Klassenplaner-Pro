/** Kinder nach Nachname, dann Vorname: am Bildschirm, auf Papier und in jeder Ausgabe gleich. */
export const nachName = (a: { nachname: string; vorname: string }, b: { nachname: string; vorname: string }) =>
    a.nachname.localeCompare(b.nachname, 'de') || a.vorname.localeCompare(b.vorname, 'de');

/** Klassen nach ihrem Schlüssel, die 05G2 vor der 05G10. */
export const nachSchluessel = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de', { numeric: true });
