<script lang="ts">
    import { uiState, domainState } from '../state/index';
    import type { sammleWarnungen } from '../state/warnungen.svelte';

    /**
     * Die Rubrik "Warnungen & Daten-Probleme" unter der Auswertung.
     *
     * Die Erhebung selbst steht in state/warnungen.svelte.ts; hier wird nur
     * dargestellt und nach der Suchanfrage gefiltert.
     */
    let { warnungen, rStats, isJ5, trackNames }: {
        warnungen: ReturnType<typeof sammleWarnungen>;
        rStats: any;
        isJ5: boolean;
        trackNames: { R: string; H: string };
    } = $props();

    /** Filtert eine Warnungsliste nach der Suchanfrage im Dashboard. */
    function nachSuche<T>(liste: T[], treffer: (eintrag: T, suche: string) => boolean): T[] {
        const suche = uiState.searchQuery.trim().toLowerCase();
        if (!suche) return liste;
        return liste.filter(e => treffer(e, suche));
    }

    let filteredSeparationConflicts = $derived(nachSuche(warnungen.separationConflicts,
        (c, q) => c.s1.fullname.toLowerCase().includes(q) || c.s2.fullname.toLowerCase().includes(q)));
    let filteredTypoWarnings = $derived(nachSuche(warnungen.typoWarnings,
        (w, q) => w.s.fullname.toLowerCase().includes(q) || w.name.toLowerCase().includes(q)));
    let filteredAmbiguityWarnings = $derived(nachSuche(warnungen.ambiguityWarnings,
        (w, q) => w.s.fullname.toLowerCase().includes(q) || w.name.toLowerCase().includes(q) || w.candidates.some(c => c.toLowerCase().includes(q))));
    let filteredTrackWarnings = $derived(nachSuche(warnungen.trackWarnings,
        (w, q) => w.s.fullname.toLowerCase().includes(q) || w.name.toLowerCase().includes(q)));
    let filteredContradictionWarnings = $derived(nachSuche(warnungen.contradictionWarnings,
        (w, q) => w.s1.fullname.toLowerCase().includes(q) || w.s2.fullname.toLowerCase().includes(q)));
    let filteredSelbstwunschWarnings = $derived(nachSuche(warnungen.selbstwunschWarnings,
        (w, q) => w.s.fullname.toLowerCase().includes(q)));
</script>

        {#if warnungen.separationConflicts.length > 0 || warnungen.typoWarnings.length > 0 || warnungen.trackWarnings.length > 0 || warnungen.contradictionWarnings.length > 0 || warnungen.selbstwunschWarnings.length > 0 || warnungen.overloadWarnings.length > 0 || warnungen.kapazitaetsbedarf.length > 0 || warnungen.emptyClassWarnings.length > 0 || warnungen.profilWarnungen.length > 0 || warnungen.schwebendStudents.length > 0 || warnungen.geratenesGeschlecht.length > 0 || rStats.maxBku > 15 || (domainState.klassen.some(k => k.typ === 'R') && rStats.spanDiff > 2)}
            <div class="border-t border-md-outline-variant/20 pt-6 space-y-4">
                <h4 class="text-sm font-bold text-md-on-surface uppercase tracking-wider m-0 font-google">Warnungen & Daten-Probleme</h4>
                
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <!-- Schwebende Schüler warning -->
                    {#if warnungen.schwebendStudents.length > 0}
                        <div class="bg-orange-50 border border-orange-200 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-orange-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-orange-600">warning</span> SCHÜLER MIT SCHWEBENDEM ZWEIG ({warnungen.schwebendStudents.length})
                            </h5>
                            <p class="text-xs text-orange-800 m-0 leading-relaxed">
                                Folgende Schüler haben keinen eindeutigen Schulzweig. Klärung erforderlich:
                            </p>
                            <ul class="list-disc pl-5 text-xs text-orange-800 mt-2">
                                {#each warnungen.schwebendStudents as s}
                                    <li>{s.fullname}</li>
                                {/each}
                            </ul>
                        </div>
                    {/if}
                    <!-- Geratenes Geschlecht -->
                    {#if warnungen.geratenesGeschlecht.length > 0}
                        <div class="bg-amber-50 border border-amber-200 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">warning</span>
                                Geschlecht geschätzt ({warnungen.geratenesGeschlecht.length})
                            </h5>
                            <p class="text-xs text-amber-800 m-0 leading-relaxed">
                                Für diese Schüler gab es keine verwertbare Geschlechts-Spalte. Der Wert wurde aus der
                                Endung des Vornamens abgeleitet und fliesst so in den Geschlechter-Mix ein &ndash;
                                bei Namen wie Andrea, Luca, Noah oder Elia liegt das oft daneben.
                                Bitte prüfen oder die Spalte in der Datei ergänzen.
                            </p>
                            <ul class="list-disc pl-5 text-xs text-amber-800 mt-2 max-h-40 overflow-y-auto">
                                {#each warnungen.geratenesGeschlecht as s (s.id)}
                                    <li>{s.fullname} &rarr; angenommen: {s.geschlecht === 'W' ? 'weiblich' : 'männlich'}</li>
                                {/each}
                            </ul>
                        </div>
                    {/if}
                    <!-- Spanish warning detail -->
                    {#if domainState.klassen.some(k => k.typ === 'R') && rStats.spanDiff > 2}
                        <div class="bg-amber-50 border border-amber-200 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">warning</span> Spanisch-Verteilung
                            </h5>
                            <p class="text-xs text-amber-800 m-0 leading-relaxed">
                                Spanisch-Verteilung ungleichmäßig (Differenz von {rStats.spanDiff} Schülern zwischen den Klassen).
                            </p>
                        </div>
                    {/if}

                    <!-- Left: Separation conflicts -->
                    {#if warnungen.separationConflicts.length > 0}
                        <div class="bg-md-error-container text-md-on-error-container border border-md-error/20 rounded-md-small p-4 space-y-2">
                            <h5 class="text-xs font-bold text-md-on-error-container uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-md-error">block</span> Trennungs-Konflikte 
                                {#if uiState.searchQuery.trim()}
                                    ({filteredSeparationConflicts.length} von {warnungen.separationConflicts.length})
                                {:else}
                                    ({warnungen.separationConflicts.length})
                                {/if}
                            </h5>
                            <p class="text-xs text-md-on-error-container/80 m-0 leading-relaxed">
                                Diese Kinder sollen getrennt sein, sitzen aber in derselben Klasse:
                            </p>
                            {#if filteredSeparationConflicts.length > 0}
                                <div class="max-h-40 overflow-y-auto pr-1 text-xs text-md-on-error-container flex flex-col leading-relaxed">
                                    {#each filteredSeparationConflicts as conflict}
                                        <div class="py-1.5 border-b border-md-error/20 last:border-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 font-medium">
                                            <span class="font-bold bg-md-error/15 text-md-on-error-container px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider">{domainState.anzeigeName(conflict.klasse)}</span>
                                            <span class="font-semibold text-md-on-error-container">{conflict.s1.fullname}{domainState.getStudentSuffix(conflict.s1.fullname, conflict.s1.schulform)}</span>
                                            <span class="text-md-on-error-container/50 text-[10px] font-bold uppercase tracking-wider px-0.5">und</span>
                                            <span class="font-semibold text-md-on-error-container">{conflict.s2.fullname}{domainState.getStudentSuffix(conflict.s2.fullname, conflict.s2.schulform)}</span>
                                            {#if conflict.grund}<span class="basis-full font-normal text-md-on-error-container/80">{conflict.grund}</span>{/if}
                                        </div>
                                    {/each}
                                </div>
                            {:else}
                                <p class="text-xs text-md-on-error-container/60 italic m-0">
                                    Keine passenden Konflikte gefunden für "{uiState.searchQuery}".
                                </p>
                            {/if}
                        </div>
                    {/if}

                    <!-- Right: Typo/Data warning list -->
                    {#if warnungen.typoWarnings.length > 0}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">warning</span> Unbekannte Wünsche & Trennungen
                                {#if uiState.searchQuery.trim()}
                                    ({filteredTypoWarnings.length} von {warnungen.typoWarnings.length})
                                {:else}
                                    ({warnungen.typoWarnings.length})
                                {/if}
                            </h5>
                            <p class="text-xs text-amber-800/80 m-0 leading-relaxed">
                                Die folgenden Namen wurden bei Wünschen oder Trennungen angegeben, existieren aber nicht im Schülerdatensatz (Tippfehler?):
                            </p>
                            {#if filteredTypoWarnings.length > 0}
                                <div class="max-h-40 overflow-y-auto pr-1 text-xs flex flex-col leading-relaxed">
                                    {#each filteredTypoWarnings as warn}
                                        <div class="py-1.5 border-b border-amber-500/20 last:border-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                            <span class="font-semibold text-amber-900">{warn.s.fullname}{domainState.getStudentSuffix(warn.s.fullname, warn.s.schulform)}</span>
                                            {#if warn.s.alteKlasse}
                                                <span class="text-amber-900 text-[10px] bg-amber-100/70 px-1 py-0.5 rounded font-bold uppercase tracking-wider">{warn.s.alteKlasse}</span>
                                            {/if}
                                            <span class="text-amber-600/60 font-normal">&rarr;</span>
                                            <span class="text-sm text-amber-800 opacity-80">{warn.field}:</span>
                                            <span class="underline decoration-wavy decoration-md-error font-medium text-amber-900">{warn.name}</span>
                                        </div>
                                    {/each}
                                </div>
                            {:else}
                                <p class="text-xs text-amber-800/60 italic m-0">
                                    Keine unbekannten Wünsche/Trennungen gefunden für "{uiState.searchQuery}".
                                </p>
                            {/if}
                        </div>
                    {/if}

                    <!-- Selbstwunsch -->
                    {#if warnungen.selbstwunschWarnings.length > 0}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">person</span> Wunsch auf sich selbst
                                {#if uiState.searchQuery.trim()}
                                    ({filteredSelbstwunschWarnings.length} von {warnungen.selbstwunschWarnings.length})
                                {:else}
                                    ({warnungen.selbstwunschWarnings.length})
                                {/if}
                            </h5>
                            <p class="text-xs text-amber-800/80 m-0 leading-relaxed">
                                Diese Schüler wünschen sich ihren eigenen Namen (Tippfehler oder verrutschte Spalte?). Der Wunsch wird bei der Verteilung und in den Kennzahlen nicht gezählt:
                            </p>
                            {#if filteredSelbstwunschWarnings.length > 0}
                                <div class="max-h-40 overflow-y-auto pr-1 text-xs flex flex-col leading-relaxed">
                                    {#each filteredSelbstwunschWarnings as warn}
                                        <div class="py-1.5 border-b border-amber-500/20 last:border-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                            <span class="font-semibold text-amber-900">{warn.s.fullname}{domainState.getStudentSuffix(warn.s.fullname, warn.s.schulform)}</span>
                                            {#if warn.s.alteKlasse}
                                                <span class="text-amber-900 text-[10px] bg-amber-100/70 px-1 py-0.5 rounded font-bold uppercase tracking-wider">{warn.s.alteKlasse}</span>
                                            {/if}
                                            <span class="text-amber-600/60 font-normal">&rarr;</span>
                                            <span class="text-sm text-amber-800 opacity-80">{warn.field}</span>
                                        </div>
                                    {/each}
                                </div>
                            {:else}
                                <p class="text-xs text-amber-800/60 italic m-0">
                                    Keine Selbstwünsche gefunden für "{uiState.searchQuery}".
                                </p>
                            {/if}
                        </div>
                    {/if}

                    <!-- Ambiguity warnings -->
                    {#if warnungen.ambiguityWarnings.length > 0}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">group</span> Mehrdeutige Wünsche
                                {#if uiState.searchQuery.trim()}
                                    ({filteredAmbiguityWarnings.length} von {warnungen.ambiguityWarnings.length})
                                {:else}
                                    ({warnungen.ambiguityWarnings.length})
                                {/if}
                            </h5>
                            <p class="text-xs text-amber-800/80 m-0 leading-relaxed">
                                Die folgenden Wünsche oder Trennungen passen auf mehrere Schüler. Der Algorithmus nimmt den erstbesten Treffer. Bitte im Wunsch Vor- und Nachnamen genauer angeben!
                            </p>
                            {#if filteredAmbiguityWarnings.length > 0}
                                <div class="max-h-40 overflow-y-auto pr-1 text-xs flex flex-col leading-relaxed">
                                    {#each filteredAmbiguityWarnings as warn}
                                        <div class="py-2 border-b border-amber-500/20 last:border-0 flex flex-col gap-1">
                                            <div class="flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                                <span class="font-semibold text-amber-900">{warn.s.fullname}{domainState.getStudentSuffix(warn.s.fullname, warn.s.schulform)}</span>
                                                <span class="text-amber-600/60 font-normal">&rarr;</span>
                                                <span class="text-sm text-amber-800 opacity-80">{warn.field}:</span>
                                                <span class="font-medium text-amber-900 underline decoration-amber-600">{warn.name}</span>
                                            </div>
                                            <div class="text-[10px] text-amber-800/80 bg-amber-100/55 px-2 py-1 rounded flex items-center gap-1.5">
                                                <span class="font-bold uppercase tracking-wider text-[9px] text-amber-900/60 shrink-0">Mehrdeutig:</span>
                                                <span class="italic font-medium">{warn.candidates.join(', ')}</span>
                                            </div>
                                        </div>
                                    {/each}
                                </div>
                            {:else}
                                <p class="text-xs text-amber-800/60 italic m-0">
                                    Keine mehrdeutigen Namen gefunden für "{uiState.searchQuery}".
                                </p>
                            {/if}
                        </div>
                    {/if}

                    <!-- Track mix warnings -->
                    {#if warnungen.trackWarnings.length > 0}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">warning</span> Unmögliche Schulzweig-Wünsche
                                {#if uiState.searchQuery.trim()}
                                    ({filteredTrackWarnings.length} von {warnungen.trackWarnings.length})
                                {:else}
                                    ({warnungen.trackWarnings.length})
                                {/if}
                            </h5>
                            <p class="text-xs text-amber-800/80 m-0 leading-relaxed">
                                Diese Schüler wünschen sich Partner aus einem anderen Schulzweig ({trackNames.R} vs. {trackNames.H}):
                            </p>
                            {#if filteredTrackWarnings.length > 0}
                                <div class="max-h-40 overflow-y-auto pr-1 text-xs flex flex-col leading-relaxed">
                                    {#each filteredTrackWarnings as warn}
                                        <div class="py-1.5 border-b border-amber-500/20 last:border-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                            <span class="font-semibold text-amber-900">{warn.s.fullname}</span>
                                            <span class="text-[10px] bg-amber-100 text-amber-800/80 px-1 py-0.5 rounded font-bold uppercase tracking-wider">{warn.s.schulform}</span>
                                            <span class="text-amber-600/60 font-normal">&rarr;</span>
                                            <span class="text-sm text-amber-800 opacity-80">{warn.field}:</span>
                                            <span class="font-medium text-amber-900 underline decoration-amber-600">{warn.name}</span>
                                            <span class="text-amber-900 text-xs font-normal">({warn.targetTrack})</span>
                                        </div>
                                    {/each}
                                </div>
                            {:else}
                                <p class="text-xs text-amber-800/60 italic m-0">
                                    Keine passenden Zweig-Wünsche gefunden für "{uiState.searchQuery}".
                                </p>
                            {/if}
                        </div>
                    {/if}

                    <!-- Contradiction warnings -->
                    {#if warnungen.contradictionWarnings.length > 0}
                        <div class="bg-md-error-container text-md-on-error-container border border-md-error/20 rounded-md-small p-4 space-y-2">
                            <h5 class="text-xs font-bold text-md-on-error-container uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-md-error">block</span> Widersprüchliche Wünsche & Trennungen
                                {#if uiState.searchQuery.trim()}
                                    ({filteredContradictionWarnings.length} von {warnungen.contradictionWarnings.length})
                                {:else}
                                    ({warnungen.contradictionWarnings.length})
                                {/if}
                            </h5>
                            <p class="text-xs text-md-on-error-container/80 m-0 leading-relaxed">
                                Bei diesen Schülern widersprechen sich Wunsch und Trennung:
                            </p>
                            {#if filteredContradictionWarnings.length > 0}
                                <div class="max-h-40 overflow-y-auto pr-1 text-xs flex flex-col leading-relaxed">
                                    {#each filteredContradictionWarnings as warn}
                                        <div class="py-1.5 border-b border-md-error/20 last:border-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                            {#if warn.type === 'self'}
                                                <span class="font-semibold text-md-on-error-container">{warn.s1.fullname}</span>
                                                <span class="text-md-on-error-container/70">wünscht sich</span>
                                                <span class="font-semibold text-md-on-error-container">{warn.s2.fullname}</span>
                                                <span class="text-md-on-error-container/70">, hat aber gleichzeitig eine</span>
                                                <span class="font-bold text-md-on-error-container underline decoration-md-error decoration-2">Trennung</span>
                                                <span class="text-md-on-error-container/70">eingetragen!</span>
                                            {:else}
                                                <span class="font-semibold text-md-on-error-container">{warn.s1.fullname}</span>
                                                <span class="text-md-on-error-container/70">wünscht sich</span>
                                                <span class="font-semibold text-md-on-error-container">{warn.s2.fullname}</span>
                                                <span class="text-md-on-error-container/70">, aber</span>
                                                <span class="font-semibold text-md-on-error-container">{warn.s2.fullname}</span>
                                                <span class="font-bold text-md-on-error-container underline decoration-md-error decoration-2">trennt</span>
                                                <span class="text-md-on-error-container/70">sie/ihn!</span>
                                            {/if}
                                        </div>
                                    {/each}
                                </div>
                            {:else}
                                <p class="text-xs text-md-on-error-container/60 italic m-0">
                                    Keine passenden Widersprüche gefunden für "{uiState.searchQuery}".
                                </p>
                            {/if}
                        </div>
                    {/if}

                    <!-- Ursache vor Wirkung: Reichen die Plätze rechnerisch nicht, ist die
                         Überbelegung darunter kein Verteilungsfehler, sondern unvermeidlich.
                         Ohne diesen Hinweis sieht man nur mehrere rote Klassen. -->
                    {#each warnungen.kapazitaetsbedarf as bedarf}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">production_quantity_limits</span>
                                Zu wenige Plätze im {bedarf.zweig}
                            </h5>
                            <p class="text-xs text-amber-800/90 m-0 leading-relaxed">
                                {bedarf.klassenAnzahl} Klassen bieten zusammen <strong>{bedarf.summeKapazitaet} Plätze</strong>,
                                gebraucht werden <strong>{bedarf.effektiveLast}</strong>. Es fehlen also
                                <strong>{bedarf.fehlendePlaetze}</strong> – die Überbelegung lässt sich nicht wegverteilen.
                                {#if bedarf.effektiveLast !== domainState.rawStudentsData.filter(s => s.schulform === bedarf.typ).length}
                                    (Die Zahl liegt über der Kopfzahl, weil Kinder mit Förderschwerpunkt zwei Plätze belegen.)
                                {/if}
                            </p>
                            <p class="text-xs text-amber-900 m-0 font-semibold">
                                Abhilfe: Klassenstärke auf {bedarf.noetigProKlasse} erhöhen –
                                oder eine {bedarf.klassenAnzahl + 1}. Klasse anlegen.
                            </p>
                        </div>
                    {/each}

                    <!-- Class overload warnings -->
                    {#if warnungen.overloadWarnings.length > 0}
                        <div class="bg-md-error-container text-md-on-error-container border border-md-error/20 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-md-on-error-container uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-md-error">warning</span> Klassen-Überbelegung
                            </h5>
                            <p class="text-xs text-md-on-error-container/90 m-0 leading-relaxed">
                                Folgende Klassen überschreiten ihre maximale Sollgröße (effektive Schüleranzahl inklusive FSP-Doppelzählung):
                            </p>
                            <div class="flex flex-col text-xs mt-1">
                                {#each warnungen.overloadWarnings as warn}
                                    <div class="py-1.5 border-b border-md-error/20 last:border-0 flex items-center flex-wrap gap-2">
                                        <span class="font-bold bg-md-error/15 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider">{domainState.anzeigeName(warn.name)}</span>
                                        <span class="font-medium text-md-on-error-container">{warn.size} Schüler (effektive Größe: <span class="font-bold">{warn.effSize}</span> / Soll-Max: <span class="font-bold">{warn.max}</span>)</span>
                                    </div>
                                {/each}
                            </div>
                        </div>
                    {/if}

                    <!-- Profilkinder ausserhalb ihrer Profilklasse. Die Verteilung setzt
                         sie zuverlässig richtig; übrig bleiben von Hand gezogene (und
                         damit fixierte) Kinder sowie der Fall einer vollen Profilklasse. -->
                    {#if warnungen.profilWarnungen.length > 0}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">warning</span>
                                Musikprofil nicht in seiner Klasse ({warnungen.profilWarnungen.length})
                            </h5>
                            <p class="text-xs text-amber-800/80 m-0 leading-relaxed">
                                Diese Kinder sitzen nicht in der Klasse ihres Musikprofils. Meist wurden sie von Hand
                                dorthin gezogen – das fixiert sie, und die nächste Verteilung lässt sie dort:
                            </p>
                            <div class="max-h-40 overflow-y-auto pr-1 text-xs flex flex-col leading-relaxed">
                                {#each warnungen.profilWarnungen as warn}
                                    <div class="py-1.5 border-b border-amber-500/20 last:border-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                                        <span class="font-semibold text-amber-900">{warn.schueler.fullname}</span>
                                        {#if warn.schueler.isLocked}
                                            <span class="material-symbols-rounded text-[13px] text-amber-700" title="fixiert">lock</span>
                                        {/if}
                                        <span class="text-amber-600/60">&rarr;</span>
                                        <span class="text-amber-800">gehört in die <strong>{warn.profil}</strong>, sitzt in</span>
                                        <span class="font-bold bg-amber-100 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider text-amber-900">{warn.sitztIn}</span>
                                    </div>
                                {/each}
                            </div>
                        </div>
                    {/if}

                    <!-- Leer gebliebene Klassen: fast immer ist die Klassenzahl zu hoch
                         eingestellt. Ohne Hinweis fällt das erst im Ausdruck auf. -->
                    {#if warnungen.emptyClassWarnings.length > 0}
                        <div class="bg-amber-50 border border-amber-200 text-amber-800 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-amber-900 uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-amber-600">warning</span> Leere Klassen ({warnungen.emptyClassWarnings.length})
                            </h5>
                            <p class="text-xs text-amber-800/80 m-0 leading-relaxed">
                                Diesen Klassen wurde kein einziger Schüler zugewiesen. Meist steht die Klassenzahl unter
                                &bdquo;Einstellungen&ldquo; höher, als der Jahrgang Klassen braucht:
                            </p>
                            <div class="flex flex-wrap gap-2 text-xs mt-1">
                                {#each warnungen.emptyClassWarnings as warn}
                                    <span class="font-bold bg-amber-100 px-2 py-1 rounded text-[10px] uppercase tracking-wider text-amber-900">
                                        {domainState.anzeigeName(warn.name)}
                                        <span class="font-medium normal-case tracking-normal opacity-70">
                                            ({warn.typ === 'R' ? trackNames.R : trackNames.H})
                                        </span>
                                    </span>
                                {/each}
                            </div>
                        </div>
                    {/if}

                    <!-- BKU warning detail if not triggered elsewhere -->
                    {#if rStats.maxBku > 15}
                        <div class="bg-md-error-container text-md-on-error-container border border-md-error/20 rounded-md-small p-4 space-y-2 col-span-1 md:col-span-2">
                            <h5 class="text-xs font-bold text-md-on-error-container uppercase tracking-wide m-0 flex items-center gap-1.5 font-google">
                                <span class="material-symbols-rounded text-[16px] text-md-error">warning</span> BKU-Limit verletzt
                            </h5>
                            <p class="text-xs text-md-on-error-container/90 m-0 leading-relaxed">
                                Folgende Klassen überschreiten das BKU-Limit von maximal 15 Schülern:
                            </p>
                            <div class="flex flex-col text-xs mt-1">
                                {#each rStats.classes as c}
                                    {#if c.bkuCount > 15}
                                        <div class="py-1.5 border-b border-md-error/20 last:border-0 flex items-center flex-wrap gap-2">
                                            <span class="font-bold bg-md-error/15 px-1.5 py-0.5 rounded text-[10px] uppercase tracking-wider">{domainState.anzeigeName(c.name)}</span>
                                            <span class="font-medium text-md-on-error-container">{c.bkuCount} Schüler mit BKU-Status</span>
                                        </div>
                                    {/if}
                                {/each}
                            </div>
                        </div>
                    {/if}
                </div>
            </div>
        {/if}
