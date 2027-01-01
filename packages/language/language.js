// The language of all pages: one choice for all, kept in the browser.

/** The languages to choose from, each by the name it has in itself. */
export const LANGUAGES = Object.freeze({ en: 'English', ja: '日本語' });

/** The link from every other page to the page list. */
export const TO_PAGES = Object.freeze({ name: { en: '‹ Pages', ja: '‹ ページ一覧' } });

const STORE = 'language';

/** The language a page opens in: the one chosen last, or else the browser's. */
export const readLanguage = (kept = localStorage.getItem(STORE), locale = navigator.language) =>
  Object.hasOwn(LANGUAGES, kept) ? kept : /^ja\b/i.test(locale) ? 'ja' : 'en';

/** The language the button changes to. */
export const otherLanguage = language => language === 'en' ? 'ja' : 'en';

/** Makes `button` change the language of the page. `write(language)` puts the texts on the screen: now, and at each click. */
export function languageButton(button, write) {
  const show = language => {
    const other = otherLanguage(language);
    document.documentElement.lang = language;
    button.lang = other;
    button.textContent = LANGUAGES[other];
    button.onclick = () => { localStorage.setItem(STORE, other); show(other); };
    write(language);
  };
  show(readLanguage());
}
