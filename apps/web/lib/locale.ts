import 'server-only';
import { cookies, headers } from 'next/headers';
import { translator, type Locale } from './i18n';

export async function getLocale(): Promise<Locale> {
  const c = (await cookies()).get('locale')?.value;
  if (c === 'hi' || c === 'en') return c;
  const accept = (await headers()).get('accept-language') ?? '';
  return /^hi\b/.test(accept) ? 'hi' : 'en';
}

export async function getT() {
  const locale = await getLocale();
  return { locale, t: translator(locale) };
}
