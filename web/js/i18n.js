// English is the base language; Italian when the browser asks for it (navigator.language it*). Dates and times always
// go through Intl in that locale, 24-hour clock, weeks from Monday.

const IT = {
  'Calendar': 'Calendario',
  'Skip to the calendar': 'Vai al calendario',
  'Loading...': 'Caricamento...',
  'Today': 'Oggi',
  'Previous': 'Indietro',
  'Next': 'Avanti',
  'Month': 'Mese',
  'Week': 'Settimana',
  'Day': 'Giorno',
  'View': 'Vista',
  'New event': 'Nuovo evento',
  'Menu': 'Menu',
  'Add to iPhone or Mac': 'Aggiungi a iPhone o Mac',
  'Sign out': 'Esci',
  'Sign in with raoulrondinella.dev': 'Entra con raoulrondinella.dev',
  'Your calendar, the same as on the phone and the Mac.': 'Il tuo calendario, lo stesso del telefono e del Mac.',
  'The sign-in did not work. Try again.': "L'accesso non è riuscito. Riprova.",
  'The sign-in took too long. Try again.': "L'accesso ha impiegato troppo. Riprova.",
  'The sign-in service does not answer right now. Try again in a few minutes.':
    "Il servizio di accesso ora non risponde. Riprova tra qualche minuto.",
  'This account cannot use this calendar.': 'Questo account non può usare questo calendario.',
  'You are signed out.': 'Sei uscito.',
  'All day': 'Tutto il giorno',
  '{n} more': 'altri {n}',
  '{n} events': '{n} eventi',
  '1 event': '1 evento',
  'No events': 'Nessun evento',
  'Nothing on this day.': 'Niente in questo giorno.',
  'Open {day}': 'Apri {day}',
  'Hours of {day}': 'Ore di {day}',
  'Edit event': 'Modifica evento',
  'Title': 'Titolo',
  'Starts': 'Inizio',
  'Ends': 'Fine',
  'Start date': 'Data di inizio',
  'Start time': 'Ora di inizio',
  'End date': 'Data di fine',
  'End time': 'Ora di fine',
  'Place': 'Luogo',
  'Notes': 'Note',
  'Save': 'Salva',
  'Cancel': 'Annulla',
  'Close': 'Chiudi',
  'Delete': 'Elimina',
  'Keep it': 'Tienilo',
  'Delete this event?': 'Eliminare questo evento?',
  'Delete every occurrence of this repeating event?': 'Eliminare tutte le ripetizioni di questo evento?',
  'Saving...': 'Salvataggio...',
  'Deleting...': 'Eliminazione...',
  'Event saved.': 'Evento salvato.',
  'Event deleted.': 'Evento eliminato.',
  'Write a title.': 'Scrivi un titolo.',
  'The end must come after the start.': "La fine deve venire dopo l'inizio.",
  'Check this value.': 'Controlla questo valore.',
  'Repeats': 'Si ripete',
  'A repeating event: change its times on the phone or the Mac; here only title, place and notes.':
    "Un evento che si ripete: gli orari si cambiano dal telefono o dal Mac; qui solo titolo, luogo e note.",
  'This event was changed somewhere else in the meantime: here is the latest version.':
    "Questo evento è stato cambiato altrove nel frattempo: ecco la versione aggiornata.",
  'This event is no longer there: it was deleted somewhere else.': 'Questo evento non c\'è più: è stato eliminato altrove.',
  'No connection: check the network and try again.': 'Connessione assente: controlla la rete e riprova.',
  'Something went wrong. Try again.': 'Qualcosa non ha funzionato. Riprova.',
  'Try again': 'Riprova',
  'Error': 'Errore',
  'Changed': 'Cambiato',
  'Done': 'Fatto',
  'Now': 'Adesso',
  'Days of the week': 'Giorni della settimana',
  'has events': 'con eventi',
  'Events of {day}': 'Eventi di {day}',
  'Add the calendar to iPhone or Mac': 'Aggiungi il calendario a iPhone o Mac',
  'The phone and the Mac sync with the same calendar through CalDAV. Each device has its own password, made only for the calendar: you get it as a QR code from the house tools, never on this page.':
    "Il telefono e il Mac si sincronizzano con lo stesso calendario tramite CalDAV. Ogni dispositivo ha la sua password, fatta solo per il calendario: la ricevi come codice QR dagli strumenti di casa, mai su questa pagina.",
  'Server': 'Server',
  'User name': 'Nome utente',
  'Password': 'Password',
  'the password of this device (from its QR code)': 'la password di questo dispositivo (dal suo codice QR)',
  'iPhone': 'iPhone',
  'Mac': 'Mac',
  'Open Settings, then Apps, then Calendar.': 'Apri Impostazioni, poi App, poi Calendario.',
  'Tap Calendar Accounts, then Add Account, then Other, then Add CalDAV Account.':
    'Tocca Account calendario, poi Aggiungi account, poi Altro, poi Aggiungi account CalDAV.',
  'Server: {host}. User name and password as above. Tap Next.':
    'Server: {host}. Nome utente e password come sopra. Tocca Avanti.',
  'Open Calendar, then Settings, then Accounts.': 'Apri Calendario, poi Impostazioni, poi Account.',
  'Click +, choose Other CalDAV Account, account type Manual.':
    'Clicca +, scegli Altro account CalDAV, tipo di account Manuale.',
  'User name and password as above, server address {host}. Click Sign In.':
    'Nome utente e password come sopra, indirizzo del server {host}. Clicca Accedi.',
  '{name} (shared with the family)': '{name} (condiviso con la famiglia)',
  '{name} is shared: everyone in the family sees it and can change it, also on their phones. Your other calendars are only yours.':
    '{name} è condiviso: tutta la famiglia lo vede e può modificarlo, anche dal telefono. Gli altri tuoi calendari sono solo tuoi.',
  'Event': 'Evento',
  'from {a} to {b}': 'dalle {a} alle {b}',
  'until {b}': 'fino alle {b}',
  'at {place}': 'a {place}',
  'repeating': 'si ripete',
};

export const LANG = (navigator.language || 'en').toLowerCase().startsWith('it') ? 'it' : 'en';
export const LOCALE = LANG === 'it' ? 'it-IT' : 'en-GB';

export function t(key, vars) {
  let s = (LANG === 'it' && IT[key]) || key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
