import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { getLang, setLang, type Lang } from './prefs'

type Bundle = Record<string, string>
export type Resources = { en: Bundle; nl: Bundle }

// Keys used by the shell and shared components in every app.
const shared: Resources = {
  en: {
    'app.core': 'Body',
    'app.food': 'Food',
    'app.coach': 'Coach',
    'app.core.long': 'Body and progress',
    'app.food.long': 'Food log',
    'app.coach.long': 'Training',
    'shell.switch': 'Switch app',
    'shell.account': 'Account',
    'shell.language': 'Language',
    'shell.theme': 'Lights',
    'shell.theme.light': 'Day game',
    'shell.theme.dark': 'Night game',
    'shell.signOut': 'Sign out',
    'shell.loading': 'Loading',
    'shell.offline': 'Can’t reach the server. Check your connection and reload.',
    'shell.reload': 'Reload',
    'common.save': 'Save',
    'common.saved': 'Saved',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.deleted': 'Deleted',
    'common.edit': 'Edit',
    'common.add': 'Add',
    'common.close': 'Close',
    'common.confirm': 'Confirm',
    'common.back': 'Back',
    'common.next': 'Next',
    'common.done': 'Done',
    'common.search': 'Search',
    'common.today': 'Today',
    'common.yesterday': 'Yesterday',
    'common.loading': 'Loading…',
    'common.none': 'Nothing here yet',
    'common.error': 'Something went wrong. Try again.',
    'common.areYouSure': 'Are you sure?',
    'unit.kcal': 'kcal',
    'unit.g': 'g',
    'unit.kg': 'kg',
    'unit.ml': 'ml',
    'unit.cm': 'cm',
    'unit.min': 'min',
    'macro.protein': 'Protein',
    'macro.carbs': 'Carbs',
    'macro.fat': 'Fat',
    'macro.calories': 'Calories',
  },
  nl: {
    'app.core': 'Lichaam',
    'app.food': 'Voeding',
    'app.coach': 'Coach',
    'app.core.long': 'Lichaam en voortgang',
    'app.food.long': 'Voedingslog',
    'app.coach.long': 'Training',
    'shell.switch': 'Wissel van app',
    'shell.account': 'Account',
    'shell.language': 'Taal',
    'shell.theme': 'Verlichting',
    'shell.theme.light': 'Dagwedstrijd',
    'shell.theme.dark': 'Avondwedstrijd',
    'shell.signOut': 'Afmelden',
    'shell.loading': 'Laden',
    'shell.offline': 'De server is niet bereikbaar. Controleer je verbinding en herlaad.',
    'shell.reload': 'Herladen',
    'common.save': 'Opslaan',
    'common.saved': 'Opgeslagen',
    'common.cancel': 'Annuleren',
    'common.delete': 'Verwijderen',
    'common.deleted': 'Verwijderd',
    'common.edit': 'Bewerken',
    'common.add': 'Toevoegen',
    'common.close': 'Sluiten',
    'common.confirm': 'Bevestigen',
    'common.back': 'Terug',
    'common.next': 'Volgende',
    'common.done': 'Klaar',
    'common.search': 'Zoeken',
    'common.today': 'Vandaag',
    'common.yesterday': 'Gisteren',
    'common.loading': 'Laden…',
    'common.none': 'Nog niets hier',
    'common.error': 'Er ging iets mis. Probeer opnieuw.',
    'common.areYouSure': 'Weet je het zeker?',
    'unit.kcal': 'kcal',
    'unit.g': 'g',
    'unit.kg': 'kg',
    'unit.ml': 'ml',
    'unit.cm': 'cm',
    'unit.min': 'min',
    'macro.protein': 'Eiwit',
    'macro.carbs': 'Koolhydraten',
    'macro.fat': 'Vet',
    'macro.calories': 'Calorieën',
  },
}

export function initI18n(app: Resources) {
  const lang = getLang()
  document.documentElement.lang = lang
  i18n.use(initReactI18next).init({
    resources: {
      en: { translation: { ...shared.en, ...app.en } },
      nl: { translation: { ...shared.nl, ...app.nl } },
    },
    lng: lang,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  })
  return i18n
}

export function changeLanguage(lang: Lang) {
  setLang(lang)
  document.documentElement.lang = lang
  i18n.changeLanguage(lang)
}

/** Locale for Intl/date-fns formatting. */
export function locale(): string {
  return i18n.language === 'nl' ? 'nl-BE' : 'en-GB'
}
