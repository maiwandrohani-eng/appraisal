'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { NextIntlClientProvider } from 'next-intl'
import en from '@/messages/en.json'
import ar from '@/messages/ar.json'
import { setCurrentLocale } from '@/lib/i18n'

export type { Locale } from '@/lib/i18n'
import type { Locale } from '@/lib/i18n'
const MESSAGES = { en, ar }
const KEY = 'inara.locale'

const LocaleContext = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({ locale: 'en', setLocale: () => {} })
export const useLocale = () => useContext(LocaleContext)

// English / Arabic. Arabic switches the page to right-to-left. The choice is
// remembered on this device.
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('en')
  // tr() reads the language synchronously, so set it before children render
  setCurrentLocale(locale)

  useEffect(() => {
    const saved = window.localStorage.getItem(KEY)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the device preference once after mount
    if (saved === 'ar' || saved === 'en') setLocaleState(saved)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr'
  }, [locale])

  const setLocale = (l: Locale) => {
    window.localStorage.setItem(KEY, l)
    setLocaleState(l)
  }

  return (
    <LocaleContext.Provider value={{ locale, setLocale }}>
      <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="UTC">
        {children}
      </NextIntlClientProvider>
    </LocaleContext.Provider>
  )
}
